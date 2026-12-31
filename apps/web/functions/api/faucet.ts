import {
  createPublicClient,
  createWalletClient,
  fallback,
  formatEther,
  http,
  isAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
}

export interface FaucetEnv {
  TESTNET_FAUCET_PRIVATE_KEY?: string;
  BSC_TESTNET_RPC?: string;
  FAUCET_KV?: KVNamespaceLike;
}

export interface CfContext {
  request: Request;
  env: FaucetEnv;
}

export interface FaucetPublicClient {
  getBalance(args: { address: Address }): Promise<bigint>;
  getGasPrice(): Promise<bigint>;
  getTransactionCount(args: { address: Address; blockTag?: "pending" | "latest" }): Promise<number>;
  waitForTransactionReceipt(args: { hash: Hex; timeout?: number }): Promise<{ status: string; blockNumber: bigint }>;
}

export interface FaucetWalletClient {
  sendTransaction(args: {
    account: ReturnType<typeof privateKeyToAccount>;
    chain: typeof bscTestnet;
    to: Address;
    value: bigint;
    gas: bigint;
    gasPrice: bigint;
    nonce: number;
  }): Promise<Hex>;
}

export interface FaucetClients {
  publicClient: FaucetPublicClient;
  walletClient: FaucetWalletClient | null;
  account: ReturnType<typeof privateKeyToAccount> | null;
}

export interface SharedLimitStore {
  getJson<T>(key: string): Promise<T | null>;
  putJson(key: string, value: unknown, ttlSec: number): Promise<void>;
}

const CHAIN_97_ID = 97;
const DRIP_WEI = 1_800_000_000_000_000n; // 0.0018 tBNB (~2x needed for mint+approve+wrap+setOperator+submitBuy at 0.1 gwei)
const MAX_RECIPIENT_BAL_WEI = 1_500_000_000_000_000n; // 0.0015 tBNB
const IP_WINDOW_MS = 24 * 60 * 60 * 1000;
const IP_WINDOW_SEC = 24 * 60 * 60;
const MAX_DRIPS_PER_IP = 4;
const LOW_DRIP_THRESHOLD = 20;

const SAFE_GET_ERROR = "Unable to inspect testnet gas faucet right now.";
const SAFE_POST_ERROR =
  "Unable to send testnet gas drip right now. Please retry shortly or connect your own BSC Testnet wallet.";

const RPCS = [
  "https://bsc-testnet-rpc.publicnode.com",
  "https://bsc-testnet.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
];

const ALLOWED_STATIC_ORIGINS = new Set([
  "https://firstcall.sidecoo.com",
  "https://firstcall-app.pages.dev",
]);

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      vary: "Origin",
    },
  });
}

function isOriginTrusted(candidate: string, requestOrigin: string | null): boolean {
  if (requestOrigin && candidate === requestOrigin) return true;
  if (ALLOWED_STATIC_ORIGINS.has(candidate)) return true;
  if (/^https:\/\/[a-z0-9-]+\.firstcall-app\.pages\.dev$/i.test(candidate)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(candidate)) return true;
  return false;
}

export function isSameOriginPostRequest(request: Request): boolean {
  let requestOrigin: string | null = null;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    requestOrigin = null;
  }

  const originHeader = request.headers.get("Origin")?.trim();
  if (originHeader) {
    return isOriginTrusted(originHeader, requestOrigin);
  }

  const refererHeader = request.headers.get("Referer")?.trim();
  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      return isOriginTrusted(refOrigin, requestOrigin);
    } catch {
      return false;
    }
  }

  const secFetchSite = request.headers.get("Sec-Fetch-Site")?.trim().toLowerCase();
  if (secFetchSite === "same-origin") {
    return true;
  }

  return false;
}

function defaultGetClients(env: FaucetEnv): FaucetClients {
  const rpcList = env.BSC_TESTNET_RPC ? [env.BSC_TESTNET_RPC, ...RPCS] : RPCS;
  const transport = fallback(rpcList.map((u) => http(u, { timeout: 12_000, retryCount: 1 })));
  const publicClient = createPublicClient({ chain: bscTestnet, transport }) as unknown as FaucetPublicClient;
  const rawKey = (env.TESTNET_FAUCET_PRIVATE_KEY ?? "").trim();
  if (!rawKey) {
    return { publicClient, walletClient: null, account: null };
  }
  const key = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex;
  const account = privateKeyToAccount(key);
  const walletClient = createWalletClient({
    account,
    chain: bscTestnet,
    transport,
  }) as unknown as FaucetWalletClient;
  return { publicClient, walletClient, account };
}

function createSharedStore(env: FaucetEnv): SharedLimitStore | null {
  if (env.FAUCET_KV) {
    const kv = env.FAUCET_KV;
    return {
      async getJson<T>(key: string): Promise<T | null> {
        try {
          const raw = await kv.get(key);
          return raw ? (JSON.parse(raw) as T) : null;
        } catch {
          return null;
        }
      },
      async putJson(key: string, value: unknown, ttlSec: number): Promise<void> {
        try {
          await kv.put(key, JSON.stringify(value), { expirationTtl: ttlSec });
        } catch {
          // Non-fatal fallback to in-memory isolate limiter
        }
      },
    };
  }

  const cfCaches = (globalThis as unknown as { caches?: { default?: Cache } }).caches;
  const edgeCache = cfCaches?.default;
  if (!edgeCache) return null;

  const cacheUrl = (key: string) => `https://faucet-rl.firstcall.internal/${encodeURIComponent(key)}`;
  return {
    async getJson<T>(key: string): Promise<T | null> {
      try {
        const hit = await edgeCache.match(new Request(cacheUrl(key)));
        if (!hit) return null;
        return (await hit.json()) as T;
      } catch {
        return null;
      }
    },
    async putJson(key: string, value: unknown, ttlSec: number): Promise<void> {
      try {
        const res = new Response(JSON.stringify(value), {
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": `public, max-age=${ttlSec}`,
          },
        });
        await edgeCache.put(new Request(cacheUrl(key)), res);
      } catch {
        // Non-fatal fallback to in-memory isolate limiter
      }
    },
  };
}

interface ReservationRecord {
  id: string;
  ts: number;
}

export function createFaucetHandlers(deps?: {
  getClients?: (env: FaucetEnv) => FaucetClients;
  getStore?: (env: FaucetEnv) => SharedLimitStore | null;
  now?: () => number;
}) {
  const resolveClients = deps?.getClients ?? defaultGetClients;
  const resolveStore = deps?.getStore ?? createSharedStore;
  const nowFn = deps?.now ?? (() => Date.now());

  // Per-isolate synchronous reservation tables prevent concurrent in-flight bursts
  const addressDrips = new Map<string, ReservationRecord>();
  const ipDrips = new Map<string, ReservationRecord[]>();

  // Serialized per-isolate transaction queue & monotonic pending nonce tracker
  let sendQueue: Promise<unknown> = Promise.resolve();
  let trackedNonceAccount: string | null = null;
  let trackedNextNonce: number | null = null;
  let reservationSeq = 0;

  function enqueueSend<T>(task: () => Promise<T>): Promise<T> {
    const run = sendQueue.then(task, task);
    sendQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function pruneRecords(list: ReservationRecord[], now: number): ReservationRecord[] {
    return list.filter((entry) => now - entry.ts < IP_WINDOW_MS);
  }

  function mergeRecords(a: ReservationRecord[], b: ReservationRecord[], now: number): ReservationRecord[] {
    const byId = new Map<string, ReservationRecord>();
    for (const item of [...a, ...b]) {
      if (now - item.ts < IP_WINDOW_MS) {
        byId.set(item.id, item);
      }
    }
    return Array.from(byId.values()).sort((x, y) => x.ts - y.ts);
  }

  async function onRequestGet(context: CfContext): Promise<Response> {
    try {
      const { publicClient, account } = resolveClients(context.env);
      if (!account) {
        return jsonResponse({
          ok: true,
          configured: false,
          chainId: CHAIN_97_ID,
          dripAmountEth: formatEther(DRIP_WEI),
          faucetAddress: null,
          faucetBalanceEth: "0",
          estimatedDripsRemaining: 0,
          lowBalanceWarning: true,
        });
      }
      const bal = await publicClient.getBalance({ address: account.address });
      const estimatedDripsRemaining = Number(bal / (DRIP_WEI + 20_000_000_000_000n));
      return jsonResponse({
        ok: true,
        configured: true,
        chainId: CHAIN_97_ID,
        dripAmountEth: formatEther(DRIP_WEI),
        faucetAddress: account.address,
        faucetBalanceEth: formatEther(bal),
        estimatedDripsRemaining,
        lowBalanceWarning: estimatedDripsRemaining < LOW_DRIP_THRESHOLD,
      });
    } catch {
      return jsonResponse({ ok: false, error: SAFE_GET_ERROR }, 502);
    }
  }

  async function onRequestPost(context: CfContext): Promise<Response> {
    if (!isSameOriginPostRequest(context.request)) {
      return jsonResponse(
        { ok: false, error: "Cross-origin faucet requests are not permitted." },
        403
      );
    }

    let reservedAddrKey: string | null = null;
    let reservedIpKey: string | null = null;
    let reservationId: string | null = null;
    let store: SharedLimitStore | null = null;

    const releaseReservation = async () => {
      if (!reservationId) return;
      const rid = reservationId;
      reservationId = null;

      if (reservedAddrKey) {
        const cur = addressDrips.get(reservedAddrKey);
        if (cur?.id === rid) {
          addressDrips.delete(reservedAddrKey);
        }
        if (store) {
          const remoteAddr = await store.getJson<ReservationRecord>(`addr:${reservedAddrKey}`);
          if (remoteAddr?.id === rid) {
            await store.putJson(`addr:${reservedAddrKey}`, null, 60);
          }
        }
      }

      if (reservedIpKey) {
        const now = nowFn();
        const remaining = pruneRecords(ipDrips.get(reservedIpKey) ?? [], now).filter((r) => r.id !== rid);
        if (remaining.length > 0) ipDrips.set(reservedIpKey, remaining);
        else ipDrips.delete(reservedIpKey);

        if (store) {
          const remoteIp = await store.getJson<ReservationRecord[]>(`ip:${reservedIpKey}`);
          if (Array.isArray(remoteIp)) {
            const cleaned = pruneRecords(remoteIp, now).filter((r) => r.id !== rid);
            await store.putJson(`ip:${reservedIpKey}`, cleaned, IP_WINDOW_SEC);
          }
        }
      }
    };

    try {
      const { publicClient, walletClient, account } = resolveClients(context.env);
      if (!walletClient || !account) {
        return jsonResponse(
          {
            ok: false,
            error: "Testnet gas faucet is not configured on this deployment. Connect a BSC Testnet wallet instead.",
          },
          503
        );
      }

      let payload: { address?: string } = {};
      try {
        payload = (await context.request.json()) as { address?: string };
      } catch {
        return jsonResponse({ ok: false, error: "Invalid JSON body; expected { address }." }, 400);
      }

      const rawAddr = (payload.address ?? "").trim();
      if (!isAddress(rawAddr)) {
        return jsonResponse({ ok: false, error: "Invalid BSC Testnet address." }, 400);
      }
      const recipient = rawAddr as Address;
      const recipientKey = recipient.toLowerCase();
      const clientIp =
        context.request.headers.get("CF-Connecting-IP") ??
        context.request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
        "unknown";
      const now = nowFn();

      // 1. Synchronous pre-reservation BEFORE any await to stop same-isolate burst races
      const existingLocalAddr = addressDrips.get(recipientKey);
      if (existingLocalAddr && now - existingLocalAddr.ts < IP_WINDOW_MS) {
        return jsonResponse(
          { ok: false, error: "This ephemeral address already received testnet gas recently." },
          429
        );
      }

      const localIpRecords = pruneRecords(ipDrips.get(clientIp) ?? [], now);
      if (localIpRecords.length >= MAX_DRIPS_PER_IP) {
        ipDrips.set(clientIp, localIpRecords);
        return jsonResponse(
          {
            ok: false,
            error: `Daily guest gas limit reached (${MAX_DRIPS_PER_IP} burner bids/24h per IP). Connect your own BSC Testnet wallet to continue.`,
          },
          429
        );
      }

      const rec: ReservationRecord = {
        id: `${now}-${++reservationSeq}-${recipientKey.slice(2, 10)}`,
        ts: now,
      };
      addressDrips.set(recipientKey, rec);
      ipDrips.set(clientIp, [...localIpRecords, rec]);
      reservedAddrKey = recipientKey;
      reservedIpKey = clientIp;
      reservationId = rec.id;

      // 2. Cross-request / cross-isolate reinforcement via KV (if bound) or Cloudflare Edge Cache API
      store = resolveStore(context.env);
      if (store) {
        const [remoteAddr, remoteIp] = await Promise.all([
          store.getJson<ReservationRecord | null>(`addr:${recipientKey}`),
          store.getJson<ReservationRecord[] | null>(`ip:${clientIp}`),
        ]);

        if (remoteAddr && remoteAddr.id !== rec.id && now - remoteAddr.ts < IP_WINDOW_MS) {
          await releaseReservation();
          return jsonResponse(
            { ok: false, error: "This ephemeral address already received testnet gas recently." },
            429
          );
        }

        const mergedIp = mergeRecords(
          Array.isArray(remoteIp) ? remoteIp : [],
          ipDrips.get(clientIp) ?? [],
          now
        );
        ipDrips.set(clientIp, mergedIp);

        const priorCount = mergedIp.filter((r) => r.id !== rec.id).length;
        if (priorCount >= MAX_DRIPS_PER_IP) {
          await releaseReservation();
          return jsonResponse(
            {
              ok: false,
              error: `Daily guest gas limit reached (${MAX_DRIPS_PER_IP} burner bids/24h per IP). Connect your own BSC Testnet wallet to continue.`,
            },
            429
          );
        }

        await Promise.all([
          store.putJson(`addr:${recipientKey}`, rec, IP_WINDOW_SEC),
          store.putJson(`ip:${clientIp}`, mergedIp, IP_WINDOW_SEC),
        ]);
      }

      // 3. On-chain balance verification
      const [recipientBal, faucetBal] = await Promise.all([
        publicClient.getBalance({ address: recipient }),
        publicClient.getBalance({ address: account.address }),
      ]);

      if (recipientBal >= MAX_RECIPIENT_BAL_WEI) {
        await releaseReservation();
        return jsonResponse({
          ok: true,
          alreadyFunded: true,
          chainId: CHAIN_97_ID,
          address: recipient,
          amountEth: "0",
          currentBalanceEth: formatEther(recipientBal),
        });
      }

      if (faucetBal < DRIP_WEI + 50_000_000_000_000n) {
        await releaseReservation();
        return jsonResponse(
          {
            ok: false,
            error: "Testnet gas faucet float is temporarily depleted. Connect a BSC Testnet wallet with ~0.002 tBNB.",
          },
          503
        );
      }

      // 4. Serialized transaction queue with explicit pending nonce tracking
      const txHash = await enqueueSend(async () => {
        const acctLower = account.address.toLowerCase();
        const [pendingNonce, gasPrice] = await Promise.all([
          publicClient.getTransactionCount({ address: account.address, blockTag: "pending" }),
          publicClient.getGasPrice().catch(() => 100_000_000n),
        ]);
        const effectiveGasPrice = gasPrice < 120_000_000n ? 120_000_000n : gasPrice;
        const nonce =
          trackedNonceAccount === acctLower && trackedNextNonce !== null && trackedNextNonce > pendingNonce
            ? trackedNextNonce
            : pendingNonce;

        try {
          const sent = await walletClient.sendTransaction({
            account,
            chain: bscTestnet,
            to: recipient,
            value: DRIP_WEI,
            gas: 21_000n,
            gasPrice: effectiveGasPrice,
            nonce,
          });
          trackedNonceAccount = acctLower;
          trackedNextNonce = nonce + 1;
          return sent;
        } catch (sendErr) {
          if (trackedNonceAccount === acctLower) {
            trackedNextNonce = null;
          }
          throw sendErr;
        }
      });

      // Wait briefly for fast BSC Testnet block confirmation (~1-3s); browser also polls if still pending
      let confirmedBlock: number | null = null;
      try {
        const rc = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 12_000 });
        if (rc.status === "success") confirmedBlock = Number(rc.blockNumber);
      } catch {
        // Non-fatal: browser polls until balance arrives
      }

      return jsonResponse({
        ok: true,
        alreadyFunded: false,
        chainId: CHAIN_97_ID,
        address: recipient,
        amountEth: formatEther(DRIP_WEI),
        txHash,
        confirmedBlock,
        note: "BSC Testnet tBNB has zero real monetary value (gas-only for ephemeral guest FHE bidding).",
      });
    } catch {
      await releaseReservation();
      return jsonResponse({ ok: false, error: SAFE_POST_ERROR }, 500);
    }
  }

  return { onRequestGet, onRequestPost };
}

const defaultHandlers = createFaucetHandlers();

export const onRequestGet = defaultHandlers.onRequestGet;
export const onRequestPost = defaultHandlers.onRequestPost;
