export const LADDER_LEVELS = 32;
export const MAX_PRICE = (1n << 23n) - 1n;
export const QUOTE_RATE_WEI = 1_000_000_000_000n; // 1e12 wei per cWBNB raw unit (6 decimals)
export const MIN_FUNDED_ORDERS = 3;
export const PORTAL_BASE_FLOOR_BNB_RAW = 1_250_000n; // 1.25 BNB = 750 USD / 600 USD/BNB

export interface LaunchConfig {
  name: string;
  symbol: string;
  supplyLots: number; // S (50% pool, 50% subscribers; U = 2S)
  tokensPerLot: number; // whole tokens per lot
  basePriceRaw: number; // p_0 in cWBNB raw units (1 raw = 1e12 wei)
  stepBps: number; // step in bps (e.g. 500 = 5%)
  buyTaxBps: number;
  sellTaxBps: number;
  marketingBps: number;
  wrapTaxBps?: number; // optional transfer tax on wrap for W % S != 0 simulation (0 in real Flap fork)
  wrapDustRaw?: number; // optional odd fee-on-transfer remainder so W % S != 0
}

export interface SimOrderInput {
  id: string;
  label: string;
  wallet: string;
  quantity: number; // q lots
  limitTier: number; // L in [0, 31]
  funded: boolean; // false simulates unfunded / spam order (zeroed homomorphically)
  preWrappedBnb: number; // cWBNB balance wrapped prior to submission
}

export type FailureMode = "none" | "salt-frontrun-timeout";

export interface SimOrderOutcome {
  orderIndex: number;
  id: string;
  label: string;
  wallet: string;
  quantity: number;
  limitTier: number;
  limitPriceRaw: bigint;
  funded: boolean;
  effectiveQ: bigint;
  needRaw: bigint;
  escrowRaw: bigint;
  bucket: "priority" | "marginal" | "out-of-money" | "unfunded" | "refunded";
  fillLots: bigint;
  deliveredTokenRaw: bigint; // 6-dec ERC-7984 wrapped base units
  deliveredWholeTokens: bigint;
  paymentRaw: bigint;
  refundRaw: bigint;
  claimMode: "full-batch-6" | "rationed-batch-2" | "scaled-2step" | "refund-only";
}

export interface TierDemandRow {
  tier: number;
  priceRaw: bigint;
  priceBnbPerLot: string;
  tierOwnQty: bigint;
  cumulativeDemand: bigint; // DL_k
  coversSupply: boolean; // f_k = DL_k >= S
  isClearingTier: boolean;
}

export interface BatchSimulationResult {
  prices: bigint[];
  tiers: TierDemandRow[];
  fundedCount: number;
  totalRequestedLots: bigint;
  ok: boolean;
  finalState: "SETTLED" | "REFUNDING";
  abortReason: string | null;
  clearingTier: number; // k* (0 if !ok)
  clearingPriceRaw: bigint; // p* (0 if !ok)
  clearingPriceWei: bigint;
  volumeLots: bigint; // S if ok else 0
  priorityDemand: bigint; // A_p = DL[k*+1]
  clearingLevelDemand: bigint; // A_lvl = DL[k*]
  marginalQuota: bigint; // S - A_p
  marginalDemand: bigint; // A_lvl - A_p
  isRationed: boolean;
  raisedRaw: bigint; // R = S * p* (in cWBNB raw)
  raisedWei: bigint;
  floorRaiseWei: bigint; // S * p_0 * 1e12
  poolTokensWhole: bigint;
  subscriberTokensWhole: bigint;
  wrappedBaseRaw: bigint; // W in 6-dec ERC-7984 units
  exactDivisibleW: boolean; // W % S == 0
  poolPriceWeiPerLot: bigint;
  poolParityDeltaWei: bigint; // exact 0n when settled
  invariants: {
    sumFillsEqualsS: boolean;
    sumPaymentsEqualsR: boolean;
    zeroPoolSpread: boolean;
    sumDeliveredEqualsW: boolean;
    escrowConserved: boolean;
  };
  orders: SimOrderOutcome[];
}

/**
 * Exact TypeScript mirror of FirstcallLauncherFactory.buildLadder(basePriceRaw, stepBps).
 */
export function buildLadder(basePriceRaw: number, stepBps: number): bigint[] {
  if (!Number.isInteger(basePriceRaw) || basePriceRaw <= 0) {
    throw new Error("basePriceRaw must be a positive integer");
  }
  if (!Number.isInteger(stepBps) || stepBps < 100 || stepBps > 2000) {
    throw new Error("stepBps must be between 100 and 2000");
  }
  const grid: bigint[] = new Array<bigint>(LADDER_LEVELS);
  grid[0] = BigInt(basePriceRaw);
  const mult = 10000n + BigInt(stepBps);
  for (let i = 1; i < LADDER_LEVELS; i++) {
    const prev = grid[i - 1]!;
    const scaled = (prev * mult) / 10000n;
    const next = scaled > prev ? scaled : prev + 1n;
    if (next > MAX_PRICE) {
      throw new Error(`Ladder tier ${i} exceeds MAX_PRICE (${MAX_PRICE.toString()})`);
    }
    grid[i] = next;
  }
  return grid;
}

/**
 * Exact TypeScript mirror of Clearing.sol + Orders.sol fixed-supply mode.
 */
export function simulateBatch(
  config: LaunchConfig,
  orders: SimOrderInput[],
  failureMode: FailureMode = "none"
): BatchSimulationResult {
  const prices = buildLadder(config.basePriceRaw, config.stepBps);
  const S = BigInt(Math.max(1, Math.floor(config.supplyLots)));
  const tokensPerLot = BigInt(Math.max(1, Math.floor(config.tokensPerLot)));
  const unitScale = tokensPerLot * 1_000_000n; // 6-dec ERC-7984 wrapper units per lot (1e18 / 1e12 = 1e6)
  const fullWrappedW = S * unitScale;
  const wrapTaxBps = BigInt(Math.max(0, Math.min(1000, Math.floor(config.wrapTaxBps ?? 0))));
  const wrapDustRaw = BigInt(
    Math.max(0, Math.floor(config.wrapDustRaw ?? (wrapTaxBps > 0n ? 13_337 : 0)))
  );
  const taxCut = (fullWrappedW * wrapTaxBps) / 10000n + wrapDustRaw;
  const wrappedBaseRaw = fullWrappedW > taxCut ? fullWrappedW - taxCut : 1n;

  // Per-order effective q & snapshots matching Orders.take + _add
  const totals: bigint[] = new Array<bigint>(LADDER_LEVELS).fill(0n);
  const tierOwn: bigint[] = new Array<bigint>(LADDER_LEVELS).fill(0n);
  const snapshots: bigint[][] = [];
  let fundedCount = 0;
  let totalRequestedLots = 0n;

  const normalized = orders.map((order) => {
    const clampedL = Math.max(0, Math.min(LADDER_LEVELS - 1, Math.floor(order.limitTier)));
    const reqQ = BigInt(Math.max(0, Math.floor(order.quantity)));
    const pL = prices[clampedL]!;
    const needRaw = reqQ * pL;
    const escrowRaw = order.funded && reqQ > 0n ? needRaw : 0n;
    const isFunded = reqQ > 0n && needRaw > 0n && escrowRaw === needRaw;
    const effectiveQ = isFunded ? reqQ : 0n;

    if (isFunded) fundedCount += 1;
    totalRequestedLots += effectiveQ;

    const snap = totals.slice();
    snapshots.push(snap);
    if (effectiveQ > 0n) {
      tierOwn[clampedL] = tierOwn[clampedL]! + effectiveQ;
      for (let k = 0; k <= clampedL; k++) {
        totals[k] = totals[k]! + effectiveQ;
      }
    }

    return {
      order,
      clampedL,
      pL,
      needRaw,
      escrowRaw,
      isFunded,
      effectiveQ,
    };
  });

  // Clearing._flags: f_k = DL_k >= S
  let coverCount = 0;
  for (let k = 0; k < LADDER_LEVELS; k++) {
    if (totals[k]! >= S) coverCount += 1;
  }

  const clearingOk = fundedCount >= MIN_FUNDED_ORDERS && coverCount > 0;
  const kStar = clearingOk ? coverCount - 1 : 0;
  const pStar = clearingOk ? prices[kStar]! : 0n;
  const priorityDemand = clearingOk ? (kStar + 1 < LADDER_LEVELS ? totals[kStar + 1]! : 0n) : 0n;
  const clearingLevelDemand = clearingOk ? totals[kStar]! : 0n;
  const marginalQuota = clearingOk ? S - priorityDemand : 0n;
  const marginalDemand = clearingOk ? clearingLevelDemand - priorityDemand : 0n;
  const isRationed = clearingOk && S < clearingLevelDemand;
  const raisedRaw = clearingOk ? S * pStar : 0n;
  const raisedWei = raisedRaw * QUOTE_RATE_WEI;
  const floorRaiseWei = S * prices[0]! * QUOTE_RATE_WEI;

  let finalState: "SETTLED" | "REFUNDING" = "SETTLED";
  let abortReason: string | null = null;

  if (!clearingOk) {
    finalState = "REFUNDING";
    abortReason =
      fundedCount < MIN_FUNDED_ORDERS
        ? `Funded order count (${fundedCount}) is below the minimum of ${MIN_FUNDED_ORDERS} orders; Clearing masks all numeric handles to 0 and enters REFUNDING.`
        : `Total demand at floor tier p_0 (${totals[0]!.toLocaleString()} lots) is below fixed supply S (${S.toLocaleString()} lots); Clearing masks all numeric handles to 0 and enters REFUNDING.`;
  } else if (failureMode === "salt-frontrun-timeout") {
    finalState = "REFUNDING";
    abortReason =
      `Clearing succeeded at k* = ${kStar} (p* = ${pStar.toString()} raw/lot, R = ${formatBnbFromWei(raisedWei)}) and unwrapped cWBNB -> WBNB -> BNB. Front-runner locked vanity 0x7777 salt on Portal (SaltAlreadyLockedByAnotherUser), reverting execute() atomically in UNWRAPPED. After closeAt + deadline, abort(1) rewrapped native BNB -> WBNB -> cWBNB for 100% escrow recovery.`;
  }

  const exactDivisibleW = wrappedBaseRaw % S === 0n;

  const outcomes: SimOrderOutcome[] = normalized.map((item, idx) => {
    const snap = snapshots[idx]!;
    if (finalState === "REFUNDING") {
      return {
        orderIndex: idx,
        id: item.order.id,
        label: item.order.label,
        wallet: item.order.wallet,
        quantity: item.order.quantity,
        limitTier: item.clampedL,
        limitPriceRaw: item.pL,
        funded: item.isFunded,
        effectiveQ: item.effectiveQ,
        needRaw: item.needRaw,
        escrowRaw: item.escrowRaw,
        bucket: item.isFunded ? "refunded" : "unfunded",
        fillLots: 0n,
        deliveredTokenRaw: 0n,
        deliveredWholeTokens: 0n,
        paymentRaw: 0n,
        refundRaw: item.escrowRaw,
        claimMode: "refund-only",
      };
    }

    // Exact Orders._endpoints + _partial + deliver
    const allBefore = snap[kStar]!;
    let start: bigint;
    let end: bigint;

    if (!isRationed) {
      const eligible = item.clampedL >= kStar;
      start = allBefore;
      end = allBefore + (eligible ? item.effectiveQ : 0n);
    } else {
      const priorBefore = kStar < LADDER_LEVELS - 1 ? snap[kStar + 1]! : 0n;
      const prefix = allBefore - priorBefore;
      const w = item.clampedL === kStar ? item.effectiveQ : 0n;
      const better = item.clampedL > kStar;
      const cum = (v: bigint): bigint => {
        if (marginalQuota === marginalDemand) return v;
        if (marginalQuota === 0n) return 0n;
        return (v * marginalQuota) / marginalDemand;
      };
      start = priorBefore + cum(prefix);
      const afterPrior = priorBefore + (better ? item.effectiveQ : 0n);
      end = afterPrior + cum(prefix + w);
    }

    const fillLots = end - start;
    const deliveredTokenRaw = exactDivisibleW
      ? fillLots * (wrappedBaseRaw / S)
      : (end * wrappedBaseRaw) / S - (start * wrappedBaseRaw) / S;
    const deliveredWholeTokens = deliveredTokenRaw / 1_000_000n;
    const paymentRaw = fillLots * pStar;
    const refundRaw = item.escrowRaw - paymentRaw;

    let bucket: SimOrderOutcome["bucket"];
    if (!item.isFunded) bucket = "unfunded";
    else if (item.clampedL > kStar) bucket = "priority";
    else if (item.clampedL === kStar) bucket = "marginal";
    else bucket = "out-of-money";

    const claimMode: SimOrderOutcome["claimMode"] = !exactDivisibleW
      ? "scaled-2step"
      : isRationed
        ? "rationed-batch-2"
        : "full-batch-6";

    return {
      orderIndex: idx,
      id: item.order.id,
      label: item.order.label,
      wallet: item.order.wallet,
      quantity: item.order.quantity,
      limitTier: item.clampedL,
      limitPriceRaw: item.pL,
      funded: item.isFunded,
      effectiveQ: item.effectiveQ,
      needRaw: item.needRaw,
      escrowRaw: item.escrowRaw,
      bucket,
      fillLots,
      deliveredTokenRaw,
      deliveredWholeTokens,
      paymentRaw,
      refundRaw,
      claimMode,
    };
  });

  const sumFills = outcomes.reduce((acc, o) => acc + o.fillLots, 0n);
  const sumPayments = outcomes.reduce((acc, o) => acc + o.paymentRaw, 0n);
  const sumDelivered = outcomes.reduce((acc, o) => acc + o.deliveredTokenRaw, 0n);
  const escrowConserved = outcomes.every((o) => o.paymentRaw + o.refundRaw === o.escrowRaw);

  const poolPriceWeiPerLot = finalState === "SETTLED" ? raisedWei / S : 0n;
  const clearingPriceWei = clearingOk ? pStar * QUOTE_RATE_WEI : 0n;
  const poolParityDeltaWei = finalState === "SETTLED" ? poolPriceWeiPerLot - clearingPriceWei : 0n;

  const tiers: TierDemandRow[] = prices.map((priceRaw, tier) => ({
    tier,
    priceRaw,
    priceBnbPerLot: formatBnbFromRaw(priceRaw),
    tierOwnQty: tierOwn[tier]!,
    cumulativeDemand: totals[tier]!,
    coversSupply: totals[tier]! >= S,
    isClearingTier: clearingOk && tier === kStar,
  }));

  return {
    prices,
    tiers,
    fundedCount,
    totalRequestedLots,
    ok: clearingOk,
    finalState,
    abortReason,
    clearingTier: kStar,
    clearingPriceRaw: pStar,
    clearingPriceWei,
    volumeLots: clearingOk ? S : 0n,
    priorityDemand,
    clearingLevelDemand,
    marginalQuota,
    marginalDemand,
    isRationed,
    raisedRaw,
    raisedWei,
    floorRaiseWei,
    poolTokensWhole: finalState === "SETTLED" ? S * tokensPerLot : 0n,
    subscriberTokensWhole: finalState === "SETTLED" ? sumDelivered / 1_000_000n : 0n,
    wrappedBaseRaw: finalState === "SETTLED" ? wrappedBaseRaw : 0n,
    exactDivisibleW,
    poolPriceWeiPerLot,
    poolParityDeltaWei,
    invariants: {
      sumFillsEqualsS: finalState === "SETTLED" ? sumFills === S : sumFills === 0n,
      sumPaymentsEqualsR: finalState === "SETTLED" ? sumPayments === raisedRaw : sumPayments === 0n,
      zeroPoolSpread: finalState === "SETTLED" ? poolParityDeltaWei === 0n : true,
      sumDeliveredEqualsW: finalState === "SETTLED" ? sumDelivered === wrappedBaseRaw : sumDelivered === 0n,
      escrowConserved,
    },
    orders: outcomes,
  };
}

export interface SplitParityRow {
  poolPct: number;
  subscriberPct: number;
  label: string;
  floorBnb: string;
  subToPoolMultiple: string;
  parityVerdict: string;
  isFirstcallDefault: boolean;
}

/**
 * Exact 50% Fixed Split Parity Table from FLAP-SPEC.md §3.6.
 * Portal creation floor = 1.25 BNB * (Total / Pool) [750 USD / 600 USD/BNB].
 * With 100% of raised BNB entering the V2 pool:
 *   Subscription Price / Initial Pool Price = poolPct / (100 - poolPct).
 */
export const SPLIT_PARITY_ROWS: SplitParityRow[] = [
  {
    poolPct: 100,
    subscriberPct: 0,
    label: "100% Pool / 0% Subscribers",
    floorBnb: "1.25 BNB",
    subToPoolMultiple: "N/A",
    parityVerdict: "No reserved tokens remain to allocate to subscribers.",
    isFirstcallDefault: false,
  },
  {
    poolPct: 80,
    subscriberPct: 20,
    label: "80% Pool / 20% Subscribers",
    floorBnb: "1.56 BNB",
    subToPoolMultiple: "4.0x",
    parityVerdict: "Subscribers pay 4.0x the opening V2 pool price (instant 75% markdown at open).",
    isFirstcallDefault: false,
  },
  {
    poolPct: 67,
    subscriberPct: 33,
    label: "67% Pool / 33% Subscribers",
    floorBnb: "1.88 BNB",
    subToPoolMultiple: "2.0x",
    parityVerdict: "Subscribers pay 2.0x the opening V2 pool price (instant 50% markdown at open).",
    isFirstcallDefault: false,
  },
  {
    poolPct: 50,
    subscriberPct: 50,
    label: "50% Pool / 50% Subscribers (Fixed)",
    floorBnb: "2.50 BNB",
    subToPoolMultiple: "1.0x",
    parityVerdict: "Unique zero-spread parity point: 100% of R enters V2 pool with S tokens -> initial pool price == p* (0 wei spread).",
    isFirstcallDefault: true,
  },
  {
    poolPct: 40,
    subscriberPct: 60,
    label: "40% Pool / 60% Subscribers",
    floorBnb: "3.13 BNB",
    subToPoolMultiple: "0.67x (requires partial pool)",
    parityVerdict: "Matching initial pool price forces withholding part of raised BNB off-pool; total raise must reach >= 4.69 BNB.",
    isFirstcallDefault: false,
  },
];

export function formatBnbFromRaw(raw: bigint): string {
  const neg = raw < 0n;
  const abs = neg ? -raw : raw;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  const text = frac ? `${whole.toString()}.${frac}` : whole.toString();
  return `${neg ? "-" : ""}${text} BNB`;
}

export function formatBnbFromWei(wei: bigint): string {
  const neg = wei < 0n;
  const abs = neg ? -wei : wei;
  const whole = abs / 1_000_000_000_000_000_000n;
  const frac = (abs % 1_000_000_000_000_000_000n)
    .toString()
    .padStart(18, "0")
    .slice(0, 6)
    .replace(/0+$/, "");
  const text = frac ? `${whole.toString()}.${frac}` : whole.toString();
  return `${neg ? "-" : ""}${text} BNB`;
}

export function formatInt(val: bigint | number): string {
  return val.toLocaleString("en-US");
}
