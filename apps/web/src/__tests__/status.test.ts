import { describe, expect, it } from "vitest";
import type { Address } from "viem";
import { createStatusHandlers, type StatusPublicClient } from "../../functions/api/status";

describe("Cloudflare Pages /api/status read-only Chain-97 telemetry endpoint", () => {
  it("returns dual-factory launcher counts, live open demo status, opening spread, and faucet float", async () => {
    const mockClient: StatusPublicClient = {
      async getChainId() {
        return 97;
      },
      async getBalance() {
        return 139_394_960_000_000_000n;
      },
      async readContract({ address, functionName }) {
        const lower = address.toLowerCase();
        if (functionName === "launcherCount") {
          return lower === "0xbe2a2bd902788b366250e962497a046158e6199d" ? 4n : 1n;
        }
        if (functionName === "batchState") return 1n;
        if (functionName === "orderCount") return 3n;
        if (functionName === "closeAt") return 1801138498n;
        if (functionName === "lockedSalt") return ("0x" + "ab".repeat(32)) as `0x${string}`;
        if (functionName === "clearingPriceWei") return 1_159_273_000_000_000_000n;
        if (functionName === "raisedWei") return 3_477_819_000_000_000_000_000n;
        if (functionName === "launchedToken") return "0x8807C62935c2C4B854da9B77Eb1208488e177777";
        if (functionName === "launchedPool") return "0x28a488AB859BaAF18C18bD38A2677F247782C0B6";
        if (functionName === "result") return [true, 6, 3000n, true, 1600n, 4400n];
        return 0n;
      },
    };

    const { onRequestGet } = createStatusHandlers({
      getClient: () => mockClient,
      getFaucetAddress: () => "0x1155860F104617e9C2b83A7161f0434E97C51C38" as Address,
    });

    const res = await onRequestGet({
      request: new Request("https://firstcall.sidecoo.com/api/status", { method: "GET" }),
      env: {},
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      chainId: number;
      factories: { usd: { launcherCount: number }; bnb: { launcherCount: number } };
      openDemo: { orderCount: number; saltLocked: boolean };
      settledFclv: { openingSpreadPerLotWei: string };
      faucet: { configured: boolean; estimatedDripsRemaining: number };
    };
    expect(body.ok).toBe(true);
    expect(body.chainId).toBe(97);
    expect(body.factories.usd.launcherCount).toBe(4);
    expect(body.factories.bnb.launcherCount).toBe(1);
    expect(body.openDemo.orderCount).toBe(3);
    expect(body.openDemo.saltLocked).toBe(true);
    expect(body.settledFclv.openingSpreadPerLotWei).toBe("0");
    expect(body.faucet.configured).toBe(true);
    expect(body.faucet.estimatedDripsRemaining).toBe(76);
  });

  it("redacts raw RPC URLs and internal exceptions on upstream RPC failure", async () => {
    const failingClient: StatusPublicClient = {
      async getChainId() {
        throw new Error("RPC failed at https://secret-rpc.internal/v2/api-key-12345");
      },
      async getBalance() {
        return 0n;
      },
      async readContract() {
        throw new Error("RPC failed at https://secret-rpc.internal/v2/api-key-12345");
      },
    };

    const { onRequestGet } = createStatusHandlers({
      getClient: () => failingClient,
      getFaucetAddress: () => null,
    });

    const res = await onRequestGet({
      request: new Request("https://firstcall.sidecoo.com/api/status", { method: "GET" }),
      env: {},
    });
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain("secret-rpc");
    expect(text).not.toContain("api-key-12345");
  });
});
