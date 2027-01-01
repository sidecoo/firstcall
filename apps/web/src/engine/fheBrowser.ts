import type { Address, Hex } from "viem";
import {
  CHAIN_97_ID,
  CHAIN_97_RPCS,
  MAX_Q,
  getActiveEip1193Provider,
  getActiveWalletClient,
  getPublicTestnetClient,
} from "./chain97";

export interface BrowserFheSession {
  sdkVersion: string;
  chainId: number;
  relayerUrl: string;
  signerAddress: Address | null;
  initMs: number;
  usedCachedKey: boolean;
  crossOriginIsolated: boolean;
  encryptBid(params: {
    launcherAddress: Address;
    bidderAddress: Address;
    lots: number;
    limitTier: number;
  }): Promise<{
    encryptedQuantity: Hex;
    encryptedLimit: Hex;
    inputProof: Hex;
    encryptMs: number;
  }>;
  encryptAmount64(params: {
    contractAddress: Address;
    userAddress: Address;
    rawAmount: bigint;
  }): Promise<{
    encryptedAmount: Hex;
    inputProof: Hex;
    encryptMs: number;
  }>;
  decryptPublicValues(handles: readonly Hex[]): Promise<{
    abiEncodedClearValues: Hex;
    decryptionProof: Hex;
    clearValues: Record<string, unknown>;
  }>;
  decryptUserHandles(
    items: ReadonlyArray<{ encryptedValue: Hex; contractAddress: Address }>
  ): Promise<Record<string, bigint>>;
  clearCache(): Promise<void>;
  dispose(): void;
}

const BYTES32_HEX_RE = /^0x[0-9a-fA-F]{64}$/;
const NON_EMPTY_HEX_RE = /^0x[0-9a-fA-F]{2,}$/;
const KEY_CACHE_DB = "firstcall-fhe-key-cache";
const KEY_CACHE_KEY = "bsc97-fhe-key-v1";
const KEY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const SEPOLIA_KEY_VERIFICATION_RPCS = [
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://sepolia.drpc.org",
  "https://rpc.sepolia.org",
] as const;

interface CachedKeyEntry {
  savedAt: number;
  relayerUrl: string;
  keyBytes: unknown;
}

let singletonPromise: Promise<BrowserFheSession> | null = null;
let singletonSignerKey: string | null = null;
let activeSessionInstance: BrowserFheSession | null = null;
let inMemoryCachedKey: CachedKeyEntry | null = null;

/**
 * Triggers idle background preloading of the Zama FHE public key, CRS, and `/encrypt.worker.js`
 * before the user connects a wallet, eliminating cold-start wait when clicking Submit Bid.
 */
export function preloadBrowserFheSession(rpcUrl?: string): Promise<BrowserFheSession> {
  if (singletonPromise) return singletonPromise;
  return getOrInitializeBrowserFheSession({ rpcUrl, walletAddress: null });
}

function openKeyCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(KEY_CACHE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("kv")) {
        req.result.createObjectStore("kv");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetKey(): Promise<CachedKeyEntry | null> {
  try {
    const db = await openKeyCacheDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction("kv", "readonly").objectStore("kv").get(KEY_CACHE_KEY);
      req.onsuccess = () => resolve((req.result as CachedKeyEntry | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSetKey(entry: CachedKeyEntry): Promise<void> {
  try {
    const db = await openKeyCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(entry, KEY_CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Best-effort cache only
  }
}

async function idbClearKey(): Promise<void> {
  try {
    const db = await openKeyCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").delete(KEY_CACHE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cache clear failure
  }
}

/**
 * Singleton-guarded initializer for `@zama-fhe/sdk@3.9.2` on BSC Testnet (chain 97).
 * Prevents React 19 StrictMode double-init, caches the ~4.6 MB FHE public key & CRS in IndexedDB,
 * fails over across Sepolia keyVerification RPCs, and uses `/encrypt.worker.js` when COOP/COEP isolates threads.
 */
export function getOrInitializeBrowserFheSession(options?: {
  rpcUrl?: string;
  walletAddress?: Address | null;
  localWalletClient?: unknown;
}): Promise<BrowserFheSession> {
  const key = options?.localWalletClient
    ? `local:${(options?.walletAddress ?? "ephemeral").toLowerCase()}`
    : (options?.walletAddress ?? "readonly").toLowerCase();
  if (singletonPromise && singletonSignerKey === key) {
    return singletonPromise;
  }
  // Dispose previous readonly/stale session cleanly before creating a wallet-bound session
  // (inMemoryCachedKey retains the verified CRS bytes so upgrade avoids re-fetching ~4.6 MB).
  if (activeSessionInstance && singletonSignerKey !== key) {
    try {
      activeSessionInstance.dispose();
    } catch {
      // Ignore best-effort cleanup error
    }
    activeSessionInstance = null;
  }
  singletonSignerKey = key;
  const currentPromise = initializeBrowserZamaSdk(options)
    .then((session) => {
      if (singletonPromise === currentPromise) {
        activeSessionInstance = session;
      } else {
        session.dispose();
      }
      return session;
    })
    .catch((err) => {
      if (singletonPromise === currentPromise) {
        singletonPromise = null;
        singletonSignerKey = null;
      }
      throw err;
    });
  singletonPromise = currentPromise;
  return currentPromise;
}

export async function initializeBrowserZamaSdk(options?: {
  rpcUrl?: string;
  walletAddress?: Address | null;
  localWalletClient?: unknown;
}): Promise<BrowserFheSession> {
  const startedAt = performance.now();
  const rpcUrl = options?.rpcUrl ?? CHAIN_97_RPCS[0];
  const signerAddress = options?.walletAddress ?? null;
  const localWalletClient = options?.localWalletClient ?? null;
  const isolated = typeof window !== "undefined" ? Boolean(window.crossOriginIsolated) : false;

  const [
    { createConfig, ZamaSDK },
    { bscTestnet: bscTestnetFhe },
    { createConfig: createViemConfig, ViemProvider, ViemSigner },
    { web },
  ] = await Promise.all([
    import("@zama-fhe/sdk"),
    import("@zama-fhe/sdk/chains"),
    import("@zama-fhe/sdk/viem"),
    import("@zama-fhe/sdk/web"),
  ]);

  const relayerUrl = bscTestnetFhe.relayerUrl;
  const publicClient = getPublicTestnetClient(rpcUrl);

  const buildSdkInstance = (sepoliaRpc: string, cachedKeyBytes?: unknown) => {
    const baseKeyVerif = (
      bscTestnetFhe as unknown as {
        keyVerification?: { chain?: Record<string, unknown> };
      }
    ).keyVerification;
    const fheChain = {
      ...bscTestnetFhe,
      network: rpcUrl,
      relayerUrl,
      ...(baseKeyVerif?.chain
        ? {
            keyVerification: {
              ...baseKeyVerif,
              chain: {
                ...baseKeyVerif.chain,
                network: sepoliaRpc,
              },
            },
          }
        : {}),
    };

    const relayerCfg = web({
      offloadEncrypt: "auto",
      offloadWorker: "/encrypt.worker.js",
      timeout: 120_000,
      ...(cachedKeyBytes ? { fheEncryptionKey: cachedKeyBytes as never } : {}),
    });

    if (localWalletClient) {
      return new ZamaSDK(
        createConfig({
          chains: [fheChain as typeof bscTestnetFhe],
          provider: new ViemProvider({ publicClient }),
          signer: new ViemSigner({ walletClient: localWalletClient as never }),
          permitTTL: 1,
          transportKeyPairTTL: 86_400,
          relayers: { [fheChain.id]: relayerCfg },
        })
      );
    }

    const ethereum = signerAddress ? getActiveEip1193Provider() : null;
    if (signerAddress && ethereum) {
      const walletClient = getActiveWalletClient(signerAddress);
      return new ZamaSDK(
        createViemConfig({
          chains: [fheChain as typeof bscTestnetFhe],
          publicClient,
          walletClient,
          ethereum: ethereum as never,
          permitTTL: 1,
          transportKeyPairTTL: 86_400,
          clearCredentialsOnWalletChange: true,
          relayers: { [fheChain.id]: relayerCfg },
        })
      );
    }

    return new ZamaSDK(
      createConfig({
        chains: [fheChain as typeof bscTestnetFhe],
        provider: new ViemProvider({ publicClient }),
        permitTTL: 1,
        transportKeyPairTTL: 86_400,
        relayers: { [fheChain.id]: relayerCfg },
      })
    );
  };

  const cached = inMemoryCachedKey ?? (await idbGetKey());
  const hasValidCache =
    cached !== null &&
    cached.relayerUrl === relayerUrl &&
    Date.now() - cached.savedAt < KEY_CACHE_TTL_MS;

  const attempts: Array<{ useCache: boolean; sepoliaRpc: string }> = [];
  if (hasValidCache) {
    attempts.push({ useCache: true, sepoliaRpc: SEPOLIA_KEY_VERIFICATION_RPCS[0] });
  }
  for (const sepoliaRpc of SEPOLIA_KEY_VERIFICATION_RPCS) {
    attempts.push({ useCache: false, sepoliaRpc });
  }

  let sdk: InstanceType<typeof ZamaSDK> | null = null;
  let usedCachedKey = false;
  let lastError: unknown = null;

  for (const attempt of attempts) {
    const candidate = buildSdkInstance(attempt.sepoliaRpc, attempt.useCache ? cached?.keyBytes : undefined);
    try {
      const keyBytes = await Promise.race([
        candidate.relayer.fetchFheEncryptionKeyBytes(),
        new Promise<never>((_, reject) =>
          window.setTimeout(
            () => reject(new Error("Timed out after 60s fetching Zama FHE encryption key for BSC Testnet (chain 97).")),
            60_000
          )
        ),
      ]);
      sdk = candidate;
      usedCachedKey = attempt.useCache;
      if (!attempt.useCache && keyBytes) {
        inMemoryCachedKey = { savedAt: Date.now(), relayerUrl, keyBytes };
        void idbSetKey(inMemoryCachedKey);
      } else if (attempt.useCache && cached) {
        inMemoryCachedKey = cached;
      }
      break;
    } catch (err) {
      lastError = err;
      candidate.dispose();
      if (attempt.useCache) {
        inMemoryCachedKey = null;
        await idbClearKey();
      }
    }
  }

  if (!sdk) {
    throw lastError instanceof Error
      ? lastError
      : new Error("Failed to initialize @zama-fhe/sdk on BSC Testnet (chain 97).");
  }

  const activeSdk = sdk;
  const initMs = Math.round(performance.now() - startedAt);

  return {
    sdkVersion: "@zama-fhe/sdk@3.9.2",
    chainId: CHAIN_97_ID,
    relayerUrl,
    signerAddress,
    initMs,
    usedCachedKey,
    crossOriginIsolated: isolated,
    async encryptBid({ launcherAddress, bidderAddress, lots, limitTier }) {
      if (!Number.isInteger(lots) || lots < 1 || BigInt(lots) > MAX_Q) {
        throw new Error(`Invalid lot quantity (${lots}): expected integer in [1, ${MAX_Q}].`);
      }
      if (!Number.isInteger(limitTier) || limitTier < 0 || limitTier > 31) {
        throw new Error(`Invalid limit tier (${limitTier}): expected integer in [0, 31].`);
      }
      const t0 = performance.now();
      const result = await activeSdk.encrypt(
        {
          values: [
            { type: "euint64", value: BigInt(lots) },
            { type: "euint8", value: BigInt(limitTier) },
          ],
          contractAddress: launcherAddress,
          userAddress: bidderAddress,
        },
        { timeout: 120_000 }
      );
      const encryptMs = Math.round(performance.now() - t0);
      if (result.encryptedValues.length !== 2) {
        throw new Error(`Expected 2 ciphertext handles (q, L), received ${result.encryptedValues.length}.`);
      }
      const encryptedQuantity = result.encryptedValues[0];
      const encryptedLimit = result.encryptedValues[1];
      if (!encryptedQuantity || !encryptedLimit || !BYTES32_HEX_RE.test(encryptedQuantity) || !BYTES32_HEX_RE.test(encryptedLimit)) {
        throw new Error("Zama SDK returned malformed bytes32 ciphertext handles.");
      }
      if (!NON_EMPTY_HEX_RE.test(result.inputProof)) {
        throw new Error("Zama SDK returned an empty or malformed inputProof.");
      }
      return {
        encryptedQuantity,
        encryptedLimit,
        inputProof: result.inputProof,
        encryptMs,
      };
    },
    async encryptAmount64({ contractAddress, userAddress, rawAmount }) {
      if (rawAmount <= 0n || rawAmount > (1n << 64n) - 1n) {
        throw new Error("Raw confidential transfer amount must be a positive uint64.");
      }
      const t0 = performance.now();
      const result = await activeSdk.encrypt(
        {
          values: [{ type: "euint64", value: rawAmount }],
          contractAddress,
          userAddress,
        },
        { timeout: 120_000 }
      );
      const encryptMs = Math.round(performance.now() - t0);
      const encryptedAmount = result.encryptedValues[0];
      if (!encryptedAmount || !BYTES32_HEX_RE.test(encryptedAmount) || !NON_EMPTY_HEX_RE.test(result.inputProof)) {
        throw new Error("Zama SDK returned malformed ciphertext handle or proof.");
      }
      return {
        encryptedAmount,
        inputProof: result.inputProof,
        encryptMs,
      };
    },
    async decryptPublicValues(handles) {
      const res = await activeSdk.decryption.decryptPublicValues([...handles], { timeout: 90_000 });
      return {
        abiEncodedClearValues: res.abiEncodedClearValues as Hex,
        decryptionProof: res.decryptionProof as Hex,
        clearValues: (res.clearValues ?? {}) as Record<string, unknown>,
      };
    },
    async decryptUserHandles(items) {
      if (!signerAddress && !localWalletClient) {
        throw new Error("Connect a BSC Testnet wallet (or use a local burner signer) to sign EIP-712 user decryption.");
      }
      const res = await activeSdk.decryption.decryptValues(
        items.map((item) => ({
          encryptedValue: item.encryptedValue,
          contractAddress: item.contractAddress,
        })),
        { timeout: 90_000 }
      );
      const out: Record<string, bigint> = {};
      for (const [k, v] of Object.entries(res as Record<string, unknown>)) {
        out[k] = typeof v === "bigint" ? v : BigInt(String(v ?? 0));
      }
      return out;
    },
    async clearCache() {
      await activeSdk.permits.clear();
      await idbClearKey();
    },
    dispose() {
      activeSdk.dispose();
      singletonPromise = null;
      singletonSignerKey = null;
    },
  };
}
