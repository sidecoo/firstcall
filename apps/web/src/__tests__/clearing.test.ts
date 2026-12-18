import { describe, expect, it } from "vitest";
import {
  LADDER_LEVELS,
  QUOTE_RATE_WEI,
  SPLIT_PARITY_ROWS,
  buildLadder,
  simulateBatch,
} from "../engine/clearing";
import { DEFAULT_CONFIG, SCENARIO_PRESETS } from "../engine/presets";

describe("Firstcall K=32 clearing engine parity", () => {
  it("matches FirstcallLauncherFactory.buildLadder(50, 500) bit-for-bit", () => {
    const grid = buildLadder(50, 500);
    expect(grid).toHaveLength(LADDER_LEVELS);
    expect(grid[0]).toBe(50n);
    expect(grid[1]).toBe(52n);
    expect(grid[2]).toBe(54n);
    expect(grid[3]).toBe(56n);
    expect(grid[4]).toBe(58n);
    expect(grid[5]).toBe(60n);
    for (let i = 1; i < grid.length; i++) {
      expect(grid[i]! > grid[i - 1]!).toBe(true);
    }
  });

  it("reproduces the BSC Testnet 97 Flap Portal fork scenario with 0-wei pool parity", () => {
    const forkPreset = SCENARIO_PRESETS.find((p) => p.id === "fork-proof")!;
    const res = simulateBatch(forkPreset.config, forkPreset.orders, forkPreset.failureMode);

    expect(res.ok).toBe(true);
    expect(res.finalState).toBe("SETTLED");
    expect(res.clearingTier).toBe(5);
    expect(res.clearingPriceRaw).toBe(60n);
    expect(res.clearingPriceWei).toBe(60n * QUOTE_RATE_WEI);
    expect(res.raisedWei).toBe(3_000_000_000_000_000_000n);
    expect(res.poolParityDeltaWei).toBe(0n);
    expect(res.poolTokensWhole).toBe(500_000_000n);
    expect(res.orders.map((o) => o.fillLots)).toEqual([15_000n, 20_000n, 10_000n, 5_000n, 0n]);
    expect(res.invariants).toEqual({
      sumFillsEqualsS: true,
      sumPaymentsEqualsR: true,
      zeroPoolSpread: true,
      sumDeliveredEqualsW: true,
      escrowConserved: true,
    });
  });

  it("cancels and masks numeric fields to 0 when undersubscribed (< S)", () => {
    const under = SCENARIO_PRESETS.find((p) => p.id === "undersubscribed")!;
    const res = simulateBatch(under.config, under.orders, under.failureMode);

    expect(res.ok).toBe(false);
    expect(res.finalState).toBe("REFUNDING");
    expect(res.clearingTier).toBe(0);
    expect(res.clearingPriceRaw).toBe(0n);
    expect(res.raisedWei).toBe(0n);
    expect(res.orders.every((o) => o.fillLots === 0n && o.refundRaw === o.escrowRaw)).toBe(true);
  });

  it("cancels when funded order count < 3 even if demand >= S", () => {
    const res = simulateBatch(DEFAULT_CONFIG, [
      { id: "a", label: "A", wallet: "0x1", quantity: 30_000, limitTier: 10, funded: true, preWrappedBnb: 5 },
      { id: "b", label: "B", wallet: "0x2", quantity: 30_000, limitTier: 10, funded: true, preWrappedBnb: 5 },
      { id: "c", label: "Unfunded", wallet: "0x3", quantity: 20_000, limitTier: 10, funded: false, preWrappedBnb: 0 },
    ]);
    expect(res.ok).toBe(false);
    expect(res.fundedCount).toBe(2);
    expect(res.finalState).toBe("REFUNDING");
  });

  it("conserves exact S lots with prefix telescoping on non-divisible rationed tier", () => {
    const rationed = SCENARIO_PRESETS.find((p) => p.id === "rationed")!;
    const res = simulateBatch(rationed.config, rationed.orders, rationed.failureMode);

    expect(res.ok).toBe(true);
    expect(res.isRationed).toBe(true);
    expect(res.clearingTier).toBe(14);
    expect(res.invariants.sumFillsEqualsS).toBe(true);
    expect(res.invariants.sumPaymentsEqualsR).toBe(true);
    expect(res.invariants.zeroPoolSpread).toBe(true);
    expect(res.invariants.escrowConserved).toBe(true);
  });

  it("conserves exact wrapped supply W when transfer tax makes W % S != 0", () => {
    const rationed = SCENARIO_PRESETS.find((p) => p.id === "rationed")!;
    const res = simulateBatch({ ...rationed.config, wrapTaxBps: 137 }, rationed.orders, "none");

    expect(res.ok).toBe(true);
    expect(res.exactDivisibleW).toBe(false);
    expect(res.invariants.sumDeliveredEqualsW).toBe(true);
    expect(res.orders.every((o) => o.claimMode === "scaled-2step")).toBe(true);
  });

  it("models salt front-run revert + post-deadline cWBNB rewrap refund", () => {
    const frontrun = SCENARIO_PRESETS.find((p) => p.id === "salt-frontrun")!;
    const res = simulateBatch(frontrun.config, frontrun.orders, frontrun.failureMode);

    expect(res.ok).toBe(true);
    expect(res.clearingTier).toBe(3);
    expect(res.clearingPriceRaw).toBe(56n);
    expect(res.raisedWei).toBe(2_800_000_000_000_000_000n);
    expect(res.finalState).toBe("REFUNDING");
    expect(res.orders.every((o) => o.refundRaw === o.escrowRaw && o.fillLots === 0n)).toBe(true);
  });

  it("identifies 50% as the unique 1.0x parity split row", () => {
    const defaults = SPLIT_PARITY_ROWS.filter((r) => r.isFirstcallDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0]?.poolPct).toBe(50);
    expect(defaults[0]?.subToPoolMultiple).toBe("1.0x");
    expect(defaults[0]?.floorBnb).toBe("2.50 BNB");
  });
});
