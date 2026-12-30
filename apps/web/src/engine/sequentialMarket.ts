import { simulateBatch, type LaunchConfig, type SimOrderInput } from "./clearing";

export interface SequentialFillRow {
  id: string;
  label: string;
  role: "sniper" | "community";
  position: number;
  budgetUsd: number;
  avgPriceUsdPerLot: number;
  tokensLotsReceived: number;
  vsFirstBuyerPct: number;
}

export interface ComparisonSnapshot {
  orders: SimOrderInput[];
  sequential: {
    rows: SequentialFillRow[];
    firstBuyerAvgPrice: number;
    lastBuyerAvgPrice: number;
    lateBuyerPremiumPct: number;
    curveNote: string;
  };
  firstcall: {
    clearingTier: number;
    clearingPriceRaw: bigint;
    clearingPriceUsdPerLot: number;
    allWinnersSamePrice: boolean;
    spreadWei: bigint;
    rows: Array<{
      id: string;
      label: string;
      role: "sniper" | "community";
      fillLots: number;
      pricePaidUsdPerLot: number;
      bucket: string;
    }>;
  };
}

export const HERO_COMPARISON_CONFIG: LaunchConfig = {
  name: "Fair Launch Demo",
  symbol: "FCLV",
  supplyLots: 3_000,
  tokensPerLot: 100_000,
  basePriceRaw: 1_000_000, // 1.00 USD / lot
  stepBps: 300, // 3% per tier
  buyTaxBps: 300,
  sellTaxBps: 500,
  marketingBps: 5000,
  wrapTaxBps: 0,
};

export interface HeroBidder extends SimOrderInput {
  role: "sniper" | "community";
}

export const HERO_DEFAULT_BIDDERS: HeroBidder[] = [
  {
    id: "community-a",
    label: "Community Buyer A",
    wallet: "0x83dC...4eF9",
    role: "community",
    quantity: 1_100,
    limitTier: 8,
    funded: true,
    preWrappedBnb: 2.5,
  },
  {
    id: "community-b",
    label: "Community Buyer B",
    wallet: "0xDa3C...27A0",
    role: "community",
    quantity: 1_200,
    limitTier: 6,
    funded: true,
    preWrappedBnb: 2.5,
  },
  {
    id: "community-c",
    label: "Community Buyer C",
    wallet: "0x45C6...BEea",
    role: "community",
    quantity: 900,
    limitTier: 5,
    funded: true,
    preWrappedBnb: 2.5,
  },
  {
    id: "block0-bot",
    label: "Fast Block-0 Buyer",
    wallet: "0xB070...0001",
    role: "sniper",
    quantity: 1_000,
    limitTier: 12,
    funded: true,
    preWrappedBnb: 3.0,
  },
];

/**
 * Transparent sequential constant-product benchmark (interactive simulation) vs. Firstcall sealed batch clearing.
 * Parameters: virtual pool seeded at p0 = 1.00 USD/lot with virtual reserve (3,000 lots, 3,000 USD), 0% fee.
 * Demonstrates purely how execution-order sensitivity affects first-come sequential pricing vs. uniform clearing.
 */
export function runFairLaunchComparison(bidders: HeroBidder[]): ComparisonSnapshot {
  // 1. Sequential first-come constant-product simulation (same lot budgets, arrival order matters)
  let xLots = 3_000;
  let yUsd = 3_000;
  const kConst = xLots * yUsd;
  const seqRows: SequentialFillRow[] = [];

  bidders.forEach((b, idx) => {
    const budgetUsd = b.quantity * 1.15; // proportional USD spend deployed in arrival order
    const newY = yUsd + budgetUsd;
    const newX = kConst / newY;
    const lotsOut = Math.max(0, xLots - newX);
    const avgPrice = lotsOut > 0 ? budgetUsd / lotsOut : 0;
    yUsd = newY;
    xLots = newX;
    seqRows.push({
      id: b.id,
      label: b.label,
      role: b.role,
      position: idx + 1,
      budgetUsd,
      avgPriceUsdPerLot: avgPrice,
      tokensLotsReceived: Math.round(lotsOut),
      vsFirstBuyerPct: 0,
    });
  });

  const firstPrice = seqRows[0]?.avgPriceUsdPerLot ?? 1;
  const lastPrice = seqRows[seqRows.length - 1]?.avgPriceUsdPerLot ?? firstPrice;
  for (const row of seqRows) {
    row.vsFirstBuyerPct = firstPrice > 0 ? ((row.avgPriceUsdPerLot - firstPrice) / firstPrice) * 100 : 0;
  }
  const lateBuyerPremiumPct = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;

  // 2. Firstcall exact 32-tier sealed uniform clearing (identical clearing price across every permutation)
  const batch = simulateBatch(HERO_COMPARISON_CONFIG, bidders, "none");
  const clearingUsdPerLot = Number(batch.clearingPriceRaw) / 1_000_000;

  const fcRows = batch.orders.map((o, idx) => ({
    id: o.id,
    label: o.label,
    role: bidders[idx]?.role ?? "community",
    fillLots: Number(o.fillLots),
    pricePaidUsdPerLot: o.fillLots > 0n ? clearingUsdPerLot : 0,
    bucket: o.bucket,
  }));

  return {
    orders: bidders,
    sequential: {
      rows: seqRows,
      firstBuyerAvgPrice: firstPrice,
      lastBuyerAvgPrice: lastPrice,
      lateBuyerPremiumPct,
      curveNote:
        "Interactive constant-product benchmark (virtual reserves 3,000 lots / 3,000 USD, 0% fee). Arrival order determines each buyer's entry price.",
    },
    firstcall: {
      clearingTier: batch.clearingTier,
      clearingPriceRaw: batch.clearingPriceRaw,
      clearingPriceUsdPerLot: clearingUsdPerLot,
      allWinnersSamePrice: batch.ok,
      spreadWei: batch.poolParityDeltaWei,
      rows: fcRows,
    },
  };
}
