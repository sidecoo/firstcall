import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";
import {
  createFaucetHandlers,
  type FaucetClients,
  type SharedLimitStore,
} from "../../functions/api/faucet";

const TEST_FAUCET_KEY =
  "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef" as Hex;
const TEST_ACCOUNT = privateKeyToAccount(TEST_FAUCET_KEY);

function addrFor(index: number): Address {
  return (`0x${(index + 1).toString(16).padStart(40, "0")}`) as Address;
}

function makeMemoryStore(): SharedLimitStore {
  const map = new Map<string, string>();
  return {
    async getJson<T>(key: string): Promise<T | null> {
      const v = map.get(key);
      return v ? (JSON.parse(v) as T) : null;
    },
    async putJson(key: string, value: unknown): Promise<void> {
      map.set(key, JSON.stringify(value));
    },
  };
}

function makePostRequest(address: string, ip: string, origin = "https://firstcall.sidecoo.com"): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "CF-Connecting-IP": ip,
  };
  if (origin) headers.Origin = origin;
  return new Request("https://firstcall.sidecoo.com/api/faucet", {
    method: "POST",
    headers,
    body: JSON.stringify({ address }),
  });
}

describe("Cloudflare Pages /api/faucet security, concurrency, and error redaction", () => {
  it("caps 10 concurrent requests from the same IP to at most 4 successful drips (pre-reserved before tx)", async () => {
    const sentNonces: number[] = [];
    const store = makeMemoryStore();
    const clients: FaucetClients = {
      account: TEST_ACCOUNT,
      publicClient: {
        async getBalance({ address }) {
          return address.toLowerCase() === TEST_ACCOUNT.address.toLowerCase()
            ? 200_000_000_000_000_000n
            : 0n;
        },
        async getGasPrice() {
          return 120_000_000n;
        },
        async getTransactionCount() {
          return sentNonces.length;
        },
        async waitForTransactionReceipt() {
          return { status: "success", blockNumber: 151_600_000n };
        },
      },
      walletClient: {
        async sendTransaction({ nonce }) {
          await new Promise((r) => setTimeout(r, 15));
          sentNonces.push(nonce);
          return (`0x${(nonce + 1).toString(16).padStart(64, "0")}`) as Hex;
        },
      },
    };

    const { onRequestPost } = createFaucetHandlers({
      getClients: () => clients,
      getStore: () => store,
    });

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        onRequestPost({
          request: makePostRequest(addrFor(100 + i), "203.0.113.10"),
          env: { TESTNET_FAUCET_PRIVATE_KEY: TEST_FAUCET_KEY },
        })
      )
    );

    const okCount = responses.filter((r) => r.status === 200).length;
    const rateLimitedCount = responses.filter((r) => r.status === 429).length;
    expect(okCount).toBe(4);
    expect(rateLimitedCount).toBe(6);
    expect(sentNonces).toEqual([0, 1, 2, 3]);
  });

  it("serializes 5 concurrent requests from distinct IPs with strictly monotonic nonces (zero collisions)", async () => {
    const sentNonces: number[] = [];
    let rpcPendingNonce = 7;
    const store = makeMemoryStore();
    const clients: FaucetClients = {
      account: TEST_ACCOUNT,
      publicClient: {
        async getBalance({ address }) {
          return address.toLowerCase() === TEST_ACCOUNT.address.toLowerCase()
            ? 200_000_000_000_000_000n
            : 0n;
        },
        async getGasPrice() {
          return 120_000_000n;
        },
        async getTransactionCount() {
          // Simulate stale RPC pending nonce that lags behind fast broadcasts
          return rpcPendingNonce;
        },
        async waitForTransactionReceipt() {
          return { status: "success", blockNumber: 151_600_001n };
        },
      },
      walletClient: {
        async sendTransaction({ nonce }) {
          await new Promise((r) => setTimeout(r, 10));
          sentNonces.push(nonce);
          return (`0x${(nonce + 10).toString(16).padStart(64, "0")}`) as Hex;
        },
      },
    };

    const { onRequestPost } = createFaucetHandlers({
      getClients: () => clients,
      getStore: () => store,
    });

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        onRequestPost({
          request: makePostRequest(addrFor(200 + i), `198.51.100.${i + 1}`),
          env: { TESTNET_FAUCET_PRIVATE_KEY: TEST_FAUCET_KEY },
        })
      )
    );

    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(sentNonces).toEqual([7, 8, 9, 10, 11]);
    expect(new Set(sentNonces).size).toBe(5);
  });

  it("never leaks RPC URLs or raw exception text on GET or POST failure, and rejects cross-origin POSTs", async () => {
    const secretRpcUrl = "https://private-rpc.example.invalid/v2/super-secret-api-key-999";
    const failingClients: FaucetClients = {
      account: TEST_ACCOUNT,
      publicClient: {
        async getBalance() {
          throw new Error(`HTTP request failed at URL: ${secretRpcUrl}`);
        },
        async getGasPrice() {
          throw new Error(`RPC timeout at ${secretRpcUrl}`);
        },
        async getTransactionCount() {
          throw new Error(`RPC error at ${secretRpcUrl}`);
        },
        async waitForTransactionReceipt() {
          throw new Error(`Receipt error at ${secretRpcUrl}`);
        },
      },
      walletClient: {
        async sendTransaction() {
          throw new Error(`Broadcast error at ${secretRpcUrl}`);
        },
      },
    };

    const { onRequestGet, onRequestPost } = createFaucetHandlers({
      getClients: () => failingClients,
      getStore: () => makeMemoryStore(),
    });

    // Cross-origin POST blocked with 403
    const crossOriginRes = await onRequestPost({
      request: makePostRequest(addrFor(300), "192.0.2.5", "https://evil-drainer.example"),
      env: { TESTNET_FAUCET_PRIVATE_KEY: TEST_FAUCET_KEY },
    });
    expect(crossOriginRes.status).toBe(403);

    // GET error redacted
    const getRes = await onRequestGet({
      request: new Request("https://firstcall.sidecoo.com/api/faucet", { method: "GET" }),
      env: { TESTNET_FAUCET_PRIVATE_KEY: TEST_FAUCET_KEY },
    });
    expect(getRes.status).toBe(502);
    const getBody = await getRes.text();
    expect(getBody).not.toContain("private-rpc");
    expect(getBody).not.toContain("super-secret-api-key");

    // POST error redacted and reservation released
    const postRes = await onRequestPost({
      request: makePostRequest(addrFor(301), "192.0.2.6"),
      env: { TESTNET_FAUCET_PRIVATE_KEY: TEST_FAUCET_KEY },
    });
    expect(postRes.status).toBe(500);
    const postBody = await postRes.text();
    expect(postBody).not.toContain("private-rpc");
    expect(postBody).not.toContain("super-secret-api-key");
  });

  it("releases reserved IP/address quota when sendTransaction fails", async () => {
    let shouldFail = true;
    const store = makeMemoryStore();
    const clients: FaucetClients = {
      account: TEST_ACCOUNT,
      publicClient: {
        async getBalance({ address }) {
          return address.toLowerCase() === TEST_ACCOUNT.address.toLowerCase()
            ? 200_000_000_000_000_000n
            : 0n;
        },
        async getGasPrice() {
          return 120_000_000n;
        },
        async getTransactionCount() {
          return 0;
        },
        async waitForTransactionReceipt() {
          return { status: "success", blockNumber: 151_600_002n };
        },
      },
      walletClient: {
        async sendTransaction() {
          if (shouldFail) throw new Error("transient node hiccup");
          return ("0x" + "aa".repeat(32)) as Hex;
        },
      },
    };

    const { onRequestPost } = createFaucetHandlers({
      getClients: () => clients,
      getStore: () => store,
    });

    const targetAddr = addrFor(400);
    const first = await onRequestPost({
      request: makePostRequest(targetAddr, "198.51.100.55"),
      env: { TESTNET_FAUCET_PRIVATE_KEY: TEST_FAUCET_KEY },
    });
    expect(first.status).toBe(500);

    // Retry for the same address & IP succeeds because failed attempt released reservation
    shouldFail = false;
    const second = await onRequestPost({
      request: makePostRequest(targetAddr, "198.51.100.55"),
      env: { TESTNET_FAUCET_PRIVATE_KEY: TEST_FAUCET_KEY },
    });
    expect(second.status).toBe(200);
  });
});
