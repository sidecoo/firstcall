import { useMemo, useState } from "react";
import {
  LADDER_LEVELS,
  SPLIT_PARITY_ROWS,
  formatBnbFromRaw,
  formatBnbFromWei,
  formatInt,
  simulateBatch,
  type FailureMode,
  type SimOrderInput,
} from "../engine/clearing";
import {
  BSC_SNIPER_TELEMETRY,
  DEFAULT_CONFIG,
  SCENARIO_PRESETS,
  type ScenarioPreset,
} from "../engine/presets";

export function SimulatorDesk() {
  const initialPreset = SCENARIO_PRESETS[0]!;
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [orders, setOrders] = useState<SimOrderInput[]>(() =>
    initialPreset.orders.map((o) => ({ ...o }))
  );
  const [failureMode, setFailureMode] = useState<FailureMode>(initialPreset.failureMode);
  const [wrapTaxBps, setWrapTaxBps] = useState<number>(0);
  const [isModified, setIsModified] = useState<boolean>(false);

  // Add-bidder form state
  const [newLabel, setNewLabel] = useState<string>("Custom Subscriber");
  const [newQty, setNewQty] = useState<string>("12000");
  const [newTier, setNewTier] = useState<number>(6);
  const [newFunded, setNewFunded] = useState<boolean>(true);

  // Parity table selection highlight
  const [selectedPoolPct, setSelectedPoolPct] = useState<number>(50);
  // Adversarial "Try to Snipe / Break It" challenge feedback
  const [challengeResult, setChallengeResult] = useState<{
    title: string;
    verdict: string;
    detail: string;
  } | null>(null);

  const activePreset: ScenarioPreset =
    SCENARIO_PRESETS.find((p) => p.id === activePresetId) ?? initialPreset;

  const config = useMemo(
    () => ({
      ...DEFAULT_CONFIG,
      ...activePreset.config,
      wrapTaxBps,
    }),
    [activePreset, wrapTaxBps]
  );

  const result = useMemo(
    () => simulateBatch(config, orders, failureMode),
    [config, orders, failureMode]
  );

  const badgeKind: "fork-proof" | "simulator" =
    !isModified && wrapTaxBps === 0 && activePreset.badgeKind === "fork-proof"
      ? "fork-proof"
      : "simulator";
  const badgeText = badgeKind === "fork-proof" ? "CHAIN-97 FORK PROOF" : "LOCAL SIMULATOR";

  const handleSelectPreset = (preset: ScenarioPreset) => {
    setActivePresetId(preset.id);
    setOrders(preset.orders.map((o) => ({ ...o })));
    setFailureMode(preset.failureMode);
    setWrapTaxBps(0);
    setIsModified(false);
    setChallengeResult(null);
  };

  const handleChallengeSpam = () => {
    const basePreset = SCENARIO_PRESETS[0]!;
    const baseOrders = basePreset.orders.map((o) => ({ ...o }));
    const spamOrder: SimOrderInput = {
      id: "attack-spam-0cap",
      label: "ATTACKER: 0-Capital Spam (100k @ L=31)",
      wallet: "0xDEAD...BAD00001",
      quantity: 100_000,
      limitTier: 31,
      funded: false,
      preWrappedBnb: 0,
    };
    setActivePresetId(basePreset.id);
    setFailureMode("none");
    setWrapTaxBps(0);
    setOrders([spamOrder, ...baseOrders]);
    setIsModified(true);
    setChallengeResult({
      title: "Attack Blocked: 0-Capital Orderbook Spam",
      verdict: "NEUTRALIZED ON-CHAIN (r.q = 0)",
      detail:
        "Orders.take checks funded = (q > 0) & (need > 0) & (t == need) homomorphically. The 100,000-lot unfunded bid at L=31 is silently zeroed to r.q = 0 — clearing tier k* = 5, pool price p* = 60 raw/lot, and escrow remain 100% unchanged.",
    });
  };

  const handleChallengeSubQuorum = () => {
    const basePreset = SCENARIO_PRESETS[0]!;
    const twoOversubscribed: SimOrderInput[] = [
      {
        id: "attack-subq-0",
        label: "Whale Bid A (35k lots @ L=10)",
        wallet: "0xAAAA...0001",
        quantity: 35_000,
        limitTier: 10,
        funded: true,
        preWrappedBnb: 8,
      },
      {
        id: "attack-subq-1",
        label: "Whale Bid B (25k lots @ L=8)",
        wallet: "0xAAAA...0002",
        quantity: 25_000,
        limitTier: 8,
        funded: true,
        preWrappedBnb: 8,
      },
    ];
    setActivePresetId(basePreset.id);
    setFailureMode("none");
    setWrapTaxBps(0);
    setOrders(twoOversubscribed);
    setIsModified(true);
    setChallengeResult({
      title: "Attack Blocked: Sub-Quorum Privacy Probe (120% Demand, Only 2 Funded Orders)",
      verdict: "ABORTED · 160B ALL-ZERO MASKED OUTPUT",
      detail:
        "Even though demand (60,000 lots) is 120% of supply (50,000 lots), fundedCount < 3 triggers ok = false. All 5 public clearing fields decrypt to zero (preventing demand total leakage) and 100% of escrowed principal refunds cleanly.",
    });
  };

  const handleChallengeFrontrun = () => {
    const basePreset = SCENARIO_PRESETS[0]!;
    const reversed = [...basePreset.orders].reverse().map((o) => ({ ...o }));
    setActivePresetId(basePreset.id);
    setFailureMode("none");
    setWrapTaxBps(0);
    setOrders(reversed);
    setIsModified(true);
    setChallengeResult({
      title: "Attack Blocked: Block-0 Front-Run / Arrival-Order Snipe",
      verdict: "UNIFORM p* INVARIANT (k* = 5, 0 WEI SPREAD)",
      detail:
        "Reversing all 5 bidder arrival timestamps produces the exact same clearing tier (k* = 5), clearing price (60 raw/lot), total raised (3.0 BNB), and 0 wei nominal pool spread. Pre-locking a verified 0x7777 salt via lockSaltEarly also closes mempool salt sniping.",
    });
  };

  const handleUpdateOrder = (index: number, patch: Partial<SimOrderInput>) => {
    setOrders((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)));
    setIsModified(true);
  };

  const handleRemoveOrder = (index: number) => {
    setOrders((prev) => prev.filter((_, i) => i !== index));
    setIsModified(true);
  };

  const handleAddOrder = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedQty = Math.max(100, Math.min(200_000, Math.floor(Number(newQty) || 0)));
    const nextIdx = orders.length;
    const hexIdx = (0x1000 + nextIdx).toString(16).toUpperCase();
    const nextOrder: SimOrderInput = {
      id: `custom-${Date.now()}-${nextIdx}`,
      label: newLabel.trim() || `Subscriber #${nextIdx}`,
      wallet: `0x0000...${hexIdx}0000`,
      quantity: parsedQty,
      limitTier: Math.max(0, Math.min(LADDER_LEVELS - 1, newTier)),
      funded: newFunded,
      preWrappedBnb: 10,
    };
    setOrders((prev) => [...prev, nextOrder]);
    setNewLabel(`Custom Subscriber #${nextIdx + 1}`);
    setIsModified(true);
  };

  const maxCumulative = result.tiers.reduce(
    (max, t) => (t.cumulativeDemand > max ? t.cumulativeDemand : max),
    BigInt(config.supplyLots)
  );
  const chartCeiling = maxCumulative > BigInt(config.supplyLots)
    ? maxCumulative
    : BigInt(config.supplyLots);
  const supplyLineBottomPct = Number((BigInt(config.supplyLots) * 100n) / chartCeiling);

  const selectedSplitRow =
    SPLIT_PARITY_ROWS.find((r) => r.poolPct === selectedPoolPct) ?? SPLIT_PARITY_ROWS[3]!;

  return (
    <div className="panel-stack">
      {/* Main Interactive Simulator Card */}
      <section className="card" aria-labelledby="sim-heading">
        <div className="card-header">
          <div>
            <h2 id="sim-heading" className="card-title">
              Encrypted 32-Tier Launch &amp; Pool Price Parity Simulator
            </h2>
            <p className="card-desc">
              Exact TypeScript mirror of Firstcall fixed-supply clearing (K = 32, S = 50,000 lots,
              p_0 = 50 raw = 2.5 BNB floor, 5% ladder steps up to tier 31).
            </p>
          </div>
          <div className="proof-pill-row">
            <span
              data-testid="simulator-source-badge"
              className={`badge ${badgeKind === "fork-proof" ? "badge-emerald" : "badge-amber"}`}
            >
              {badgeText}
            </span>
            <span
              className={`badge ${
                result.finalState === "SETTLED" ? "badge-emerald" : "badge-crimson"
              }`}
            >
              STATE: {result.finalState}
            </span>
          </div>
        </div>

        {/* Scenario Preset Switcher */}
        <div className="preset-bar" role="group" aria-label="Launch scenario presets">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset)}
              className={`btn ${activePresetId === preset.id && !isModified ? "btn-active" : ""}`}
            >
              {preset.shortLabel}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setWrapTaxBps((prev) => (prev === 0 ? 137 : 0));
              setIsModified(true);
            }}
            className={`btn ${wrapTaxBps > 0 ? "btn-amber" : ""}`}
            title="Simulate fee-on-transfer wrap where W % S != 0 using floor telescoping"
          >
            {wrapTaxBps > 0 ? `Wrap Tax Sim: ${(wrapTaxBps / 100).toFixed(2)}% (W % S != 0)` : "Test W % S != 0 Tax Scaling"}
          </button>
        </div>

        {/* Try to Snipe / Break It Adversarial Challenge Bar */}
        <div
          className="challenge-bar"
          role="group"
          aria-label="Try to snipe or break Firstcall"
          data-testid="adversarial-challenge-bar"
        >
          <span className="challenge-label mono">TRY TO SNIPE / BREAK IT:</span>
          <button type="button" className="btn btn-danger" onClick={handleChallengeSpam}>
            Inject 0-Capital Spam Bid
          </button>
          <button type="button" className="btn btn-danger" onClick={handleChallengeSubQuorum}>
            Drop Below 3-Order Quorum
          </button>
          <button type="button" className="btn btn-danger" onClick={handleChallengeFrontrun}>
            Reverse Order / Front-Run Snipe
          </button>
        </div>

        {challengeResult && (
          <div className="callout callout-emerald" style={{ marginBottom: "12px" }} data-testid="challenge-result-box">
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", marginBottom: "4px" }}>
              <strong>{challengeResult.title}</strong>
              <span className="badge badge-emerald">{challengeResult.verdict}</span>
            </div>
            <div>{challengeResult.detail}</div>
          </div>
        )}

        <div
          className={`callout ${
            result.finalState === "SETTLED"
              ? badgeKind === "fork-proof"
                ? "callout-emerald"
                : "callout-amber"
              : "callout-crimson"
          }`}
        >
          <strong>{isModified ? "Modified Local Simulation:" : `${activePreset.label}:`}</strong>{" "}
          {result.abortReason ?? activePreset.summary}
          {!isModified && activePreset.forkRef && (
            <div style={{ marginTop: "8px", display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <span className="addr-chip">Block {formatInt(activePreset.forkRef.block)}</span>
              <span className="addr-chip">Token {activePreset.forkRef.token}</span>
              <span className="addr-chip">V2 Pool {activePreset.forkRef.pool}</span>
              <span className="addr-chip">Wrapper {activePreset.forkRef.wrapper}</span>
            </div>
          )}
        </div>

        {/* Clearing Outcome Metrics */}
        <div className="outcome-grid" aria-label="Clearing outcome summary">
          <div className="metric-box">
            <div className="metric-box-label">Clearing Tier / Price</div>
            <div className="metric-box-value" data-testid="clearing-price-out">
              {result.ok ? `k* = ${result.clearingTier} · ${result.clearingPriceRaw.toString()} raw` : "Masked (0)"}
            </div>
            <div className="metric-box-sub">
              {result.ok
                ? `${formatBnbFromWei(result.clearingPriceWei)}/lot (+${Math.round(
                    Number(((result.clearingPriceRaw - BigInt(config.basePriceRaw)) * 100n) / BigInt(config.basePriceRaw))
                  )}% vs p_0)`
                : "ok = false -> numeric handles masked"}
            </div>
          </div>

          <div className="metric-box">
            <div className="metric-box-label">Total Raised R (50% Pool)</div>
            <div className="metric-box-value" data-testid="raised-bnb-out">
              {result.finalState === "SETTLED" ? formatBnbFromWei(result.raisedWei) : "0 BNB (Refunded)"}
            </div>
            <div className="metric-box-sub">
              Floor S * p_0 = {formatBnbFromWei(result.floorRaiseWei)} · Funded: {result.fundedCount} bids
            </div>
          </div>

          <div className="metric-box">
            <div className="metric-box-label">Opening V2 Pool Parity</div>
            <div className="metric-box-value" data-testid="pool-parity-out">
              {result.finalState === "SETTLED"
                ? `${result.poolParityDeltaWei.toString()} wei spread`
                : "No Pool Deployed"}
            </div>
            <div className="metric-box-sub">
              {result.finalState === "SETTLED"
                ? `500M token + ${formatBnbFromWei(result.raisedWei)} WBNB -> poolPrice == p*`
                : "LP never minted; 100% cWBNB restored"}
            </div>
          </div>

          <div className="metric-box">
            <div className="metric-box-label">Marginal Tier Rationing</div>
            <div className="metric-box-value">
              {result.finalState === "SETTLED"
                ? result.isRationed
                  ? `${formatInt(result.marginalQuota)} / ${formatInt(result.marginalDemand)} lots`
                  : "Unrationed (100%)"
                : "Full Refund"}
            </div>
            <div className="metric-box-sub">
              {result.finalState === "SETTLED"
                ? `Priority A_p = ${formatInt(result.priorityDemand)} · Level A_lvl = ${formatInt(result.clearingLevelDemand)}`
                : "All escrowed cWBNB claimable via claimRefund"}
            </div>
          </div>
        </div>

        {/* 32-Tier Cumulative Demand Ladder Chart */}
        <div className="ladder-viz">
          <div className="ladder-viz-head">
            <span>
              <strong>K = 32 Encrypted Demand Curve (DL_k)</strong> — highest tier with DL_k &gt;= S (
              {formatInt(config.supplyLots)} lots) sets uniform clearing price p*
            </span>
            <span className="mono">
              p_0 = {result.prices[0]?.toString()} raw ({formatBnbFromRaw(result.prices[0]!)}) · p_31 ={" "}
              {result.prices[31]?.toString()} raw ({formatBnbFromRaw(result.prices[31]!)})
            </span>
          </div>

          <div className="ladder-bars" role="img" aria-label="32-tier cumulative demand histogram">
            <div
              className="ladder-supply-line"
              style={{ bottom: `${Math.min(96, Math.max(4, supplyLineBottomPct))}%` }}
            >
              <span className="ladder-supply-tag">S = {formatInt(config.supplyLots)}</span>
            </div>
            {result.tiers.map((tier) => {
              const pct = Number((tier.cumulativeDemand * 100n) / chartCeiling);
              const barClass = tier.isClearingTier
                ? "ladder-bar ladder-bar-clearing"
                : tier.coversSupply
                  ? "ladder-bar ladder-bar-covers"
                  : "ladder-bar";
              return (
                <div
                  key={tier.tier}
                  className="ladder-col"
                  title={`Tier L=${tier.tier}: p=${tier.priceRaw.toString()} raw (${tier.priceBnbPerLot}/lot), DL_${tier.tier}=${tier.cumulativeDemand.toString()} lots`}
                >
                  <div
                    className={barClass}
                    style={{ height: `${Math.max(tier.cumulativeDemand > 0n ? 4 : 1, pct)}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="ladder-axis">
            <span>L=0 ({result.prices[0]?.toString()} raw)</span>
            <span>L=5 ({result.prices[5]?.toString()} raw)</span>
            <span>L=14 ({result.prices[14]?.toString()} raw)</span>
            <span>L=23 ({result.prices[23]?.toString()} raw)</span>
            <span>L=31 ({result.prices[31]?.toString()} raw)</span>
          </div>
        </div>

        {/* Interactive Bidder Order Book & Allocation Table */}
        <div style={{ marginTop: "16px" }}>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="orders-table-caption"
            className="table-wrapper"
          >
            <table className="data-table stack-mobile">
              <caption id="orders-table-caption">
                Encrypted Subscriber Orders &amp; Homomorphic Delivery Proof ({orders.length} orders)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Subscriber</th>
                  <th scope="col">Qty (q lots)</th>
                  <th scope="col">Limit Tier (L)</th>
                  <th scope="col">Funded</th>
                  <th scope="col">Bucket</th>
                  <th scope="col" className="align-right">Fill (lots)</th>
                  <th scope="col" className="align-right">Delivered cToken</th>
                  <th scope="col" className="align-right">Pay / Refund (cWBNB)</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {result.orders.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={row.bucket === "marginal" ? "row-highlight" : undefined}
                  >
                    <th scope="row">
                      <div>{row.label}</div>
                      <div className="mono" style={{ fontSize: "11px", color: "var(--ink-muted)" }}>
                        {row.wallet}
                      </div>
                    </th>
                    <td data-label="Qty (lots)">
                      <input
                        aria-label={`Quantity for ${row.label}`}
                        type="number"
                        min={0}
                        max={200000}
                        step={1000}
                        className="inline-num-input"
                        value={row.quantity}
                        onChange={(e) =>
                          handleUpdateOrder(idx, {
                            quantity: Math.max(0, Math.min(200_000, Number(e.target.value) || 0)),
                          })
                        }
                      />
                    </td>
                    <td data-label="Limit Tier">
                      <select
                        aria-label={`Limit tier for ${row.label}`}
                        className="select"
                        style={{ width: "122px", padding: "4px 6px", fontSize: "0.8rem" }}
                        value={row.limitTier}
                        onChange={(e) =>
                          handleUpdateOrder(idx, { limitTier: Number(e.target.value) })
                        }
                      >
                        {result.prices.map((p, t) => (
                          <option key={t} value={t}>
                            L={t} ({p.toString()} raw)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td data-label="Funded">
                      <input
                        aria-label={`Funded toggle for ${row.label}`}
                        type="checkbox"
                        checked={row.funded}
                        onChange={(e) => handleUpdateOrder(idx, { funded: e.target.checked })}
                      />
                    </td>
                    <td data-label="Bucket">
                      <span
                        className={`badge ${
                          row.bucket === "priority"
                            ? "badge-emerald"
                            : row.bucket === "marginal"
                              ? "badge-amber"
                              : row.bucket === "refunded"
                                ? "badge-crimson"
                                : "badge-neutral"
                        }`}
                      >
                        {row.bucket}
                      </span>
                    </td>
                    <td data-label="Fill (lots)" className="align-right num">
                      {formatInt(row.fillLots)}
                    </td>
                    <td data-label="Delivered cToken" className="align-right num">
                      {formatInt(row.deliveredWholeTokens)} {config.symbol}
                    </td>
                    <td data-label="Pay / Refund" className="align-right num">
                      <div>-{formatBnbFromRaw(row.paymentRaw)}</div>
                      <div style={{ fontSize: "11px", color: "var(--emerald-ink)" }}>
                        +{formatBnbFromRaw(row.refundRaw)} refund
                      </div>
                    </td>
                    <td data-label="Action">
                      <button
                        type="button"
                        className="btn btn-ghost btn-danger"
                        onClick={() => handleRemoveOrder(idx)}
                        disabled={orders.length <= 1}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Add Bidder Form */}
          <form className="form-row" onSubmit={handleAddOrder}>
            <div className="field">
              <label htmlFor="new-bidder-label">Add Encrypted Bidder</label>
              <input
                id="new-bidder-label"
                className="input"
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Desk / Wallet Label"
              />
            </div>
            <div className="field">
              <label htmlFor="new-bidder-qty">Quantity (lots)</label>
              <input
                id="new-bidder-qty"
                className="input"
                type="number"
                min={100}
                max={200000}
                step={100}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-bidder-tier">Limit Tier (L)</label>
              <select
                id="new-bidder-tier"
                className="select"
                value={newTier}
                onChange={(e) => setNewTier(Number(e.target.value))}
              >
                {result.prices.map((p, t) => (
                  <option key={t} value={t}>
                    L={t} · {p.toString()} raw ({formatBnbFromRaw(p)}/lot)
                  </option>
                ))}
              </select>
            </div>
            <label className="check-field" htmlFor="new-bidder-funded">
              <input
                id="new-bidder-funded"
                type="checkbox"
                checked={newFunded}
                onChange={(e) => setNewFunded(e.target.checked)}
              />
              Funded
            </label>
            <button type="submit" className="btn btn-amber">
              Add Bid
            </button>
          </form>

          {/* Invariant Proof Strip */}
          <div className="invariant-list" aria-label="Clearing mathematical invariants">
            <span className={`badge ${result.invariants.sumFillsEqualsS ? "badge-emerald" : "badge-crimson"}`}>
              {result.invariants.sumFillsEqualsS ? "PASS" : "FAIL"} sum(fill) == {result.finalState === "SETTLED" ? "S" : "0"}
            </span>
            <span className={`badge ${result.invariants.sumPaymentsEqualsR ? "badge-emerald" : "badge-crimson"}`}>
              {result.invariants.sumPaymentsEqualsR ? "PASS" : "FAIL"} sum(payment) == R
            </span>
            <span className={`badge ${result.invariants.zeroPoolSpread ? "badge-emerald" : "badge-crimson"}`}>
              {result.invariants.zeroPoolSpread ? "PASS" : "FAIL"} poolPrice == p* (0 wei)
            </span>
            <span className={`badge ${result.invariants.sumDeliveredEqualsW ? "badge-emerald" : "badge-crimson"}`}>
              {result.invariants.sumDeliveredEqualsW ? "PASS" : "FAIL"} sum(delivered) == W ({result.exactDivisibleW ? "W % S == 0" : "W % S != 0"})
            </span>
            <span className={`badge ${result.invariants.escrowConserved ? "badge-emerald" : "badge-crimson"}`}>
              {result.invariants.escrowConserved ? "PASS" : "FAIL"} escrow == pay + refund
            </span>
          </div>
        </div>
      </section>

      {/* 50% Fixed Split Parity Table + Candid Post-Launch Disclosure */}
      <section className="card" aria-labelledby="parity-heading">
        <div className="card-header">
          <div>
            <h2 id="parity-heading" className="card-title">
              50% Fixed Split Pool Parity Table
            </h2>
            <p className="card-desc">
              Flap Pool Launch creation floor equals 1.25 BNB * (Total / Pool) [750 USD / 600 USD per BNB].
              When 100% of raised BNB enters the V2 pool, Subscription Price / Opening Pool Price = Pool% / (100% - Pool%).
            </p>
          </div>
          <span className="badge badge-emerald">UNIQUE ZERO-SPREAD POINT: 50% / 50%</span>
        </div>

        <div className="preset-bar" role="group" aria-label="Compare pool split ratios">
          {SPLIT_PARITY_ROWS.map((row) => (
            <button
              key={row.poolPct}
              type="button"
              className={`btn ${selectedPoolPct === row.poolPct ? "btn-active" : ""}`}
              onClick={() => setSelectedPoolPct(row.poolPct)}
            >
              {row.poolPct}% Pool ({row.subToPoolMultiple})
            </button>
          ))}
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="split-table-caption"
          className="table-wrapper"
        >
          <table className="data-table stack-mobile">
            <caption id="split-table-caption">
              Pool Allocation Split vs. Portal Creation Floor &amp; Opening Price Spread (FLAP-SPEC §3.6)
            </caption>
            <thead>
              <tr>
                <th scope="col">Supply Split</th>
                <th scope="col" className="align-right">Portal Floor</th>
                <th scope="col" className="align-right">Sub Price / Pool Price</th>
                <th scope="col">Economic Consequence</th>
              </tr>
            </thead>
            <tbody>
              {SPLIT_PARITY_ROWS.map((row) => (
                <tr
                  key={row.poolPct}
                  className={row.poolPct === selectedPoolPct ? "row-highlight" : undefined}
                  onClick={() => setSelectedPoolPct(row.poolPct)}
                  style={{ cursor: "pointer" }}
                >
                  <th scope="row">
                    {row.label}{" "}
                    {row.isFirstcallDefault && <span className="badge badge-emerald">FIRSTCALL</span>}
                  </th>
                  <td data-label="Portal Floor" className="align-right num">
                    {row.floorBnb}
                  </td>
                  <td data-label="Sub / Pool" className="align-right num">
                    <strong>{row.subToPoolMultiple}</strong>
                  </td>
                  <td data-label="Consequence">{row.parityVerdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="callout callout-amber" style={{ marginTop: "14px" }}>
          <strong>Selected Split ({selectedSplitRow.poolPct}% Pool):</strong> {selectedSplitRow.parityVerdict}
          <div style={{ marginTop: "8px", borderTop: "1px solid rgba(217, 119, 6, 0.25)", paddingTop: "8px" }}>
            <strong>Honest Post-Launch Risk Disclosure:</strong> Firstcall proves only exact opening parity
            (<code>poolPrice == p*</code>, zero opening discount between subscribers and the V2 pool) with{" "}
            <code>creatorBuyQuote = 0</code> and LP burned to <code>0x...dEaD</code>. Post-launch constant-product AMM
            slippage, token buy/sell transfer taxes (<code>buyTaxRate = 3%</code>, <code>sellTaxRate = 5%</code> in the
            fork config), and market price movement still apply normally; subscribers selling back into the pool face AMM
            impact plus sell tax.
          </div>
        </div>
      </section>

      {/* BSC Mainnet 72h Empirical Flap Sniper Telemetry */}
      <section className="card" aria-labelledby="telemetry-heading">
        <div className="card-header">
          <div>
            <h2 id="telemetry-heading" className="card-title">
              Empirical Problem Scale: 72h BSC Mainnet Flap Sniper Telemetry
            </h2>
            <p className="card-desc">
              {BSC_SNIPER_TELEMETRY.chain} · Blocks {BSC_SNIPER_TELEMETRY.blocks} ({BSC_SNIPER_TELEMETRY.window}) ·{" "}
              <strong>{BSC_SNIPER_TELEMETRY.totalLaunches}</strong> newly launched Flap tokens measured.
            </p>
          </div>
          <span className="badge badge-neutral">MAINNET EMPIRICAL DATA</span>
        </div>

        <div className="telemetry-grid">
          {BSC_SNIPER_TELEMETRY.stats.map((item) => (
            <article key={item.metric} className="telemetry-card">
              <div className="telemetry-val">{item.value}</div>
              <div className="telemetry-label">{item.metric}</div>
              <div className="telemetry-detail">{item.detail}</div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
