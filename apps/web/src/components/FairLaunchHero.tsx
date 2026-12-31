import { useMemo, useState } from "react";
import { formatEther } from "viem";
import { EXPLORER_BASE } from "../engine/chain97";
import { LIVE_DEPLOYMENT } from "../engine/data";
import {
  HERO_DEFAULT_BIDDERS,
  runFairLaunchComparison,
  type HeroBidder,
} from "../engine/sequentialMarket";
import type { LiveReceiptVerificationReport } from "../engine/verifyLaunch";

interface FairLaunchHeroProps {
  verification: LiveReceiptVerificationReport;
  openOrderCount: number | null;
  onVerifyLive: () => void;
  onStartGuestBid: () => void;
  onJumpToSimulator: () => void;
}

function shortHex(hex: string | null | undefined, head = 6, tail = 4): string {
  if (!hex) return "—";
  if (hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

function fmtUsd(wei: bigint | string | undefined, maxDecimals = 6): string {
  if (wei === undefined) return "—";
  const val = typeof wei === "string" ? BigInt(wei) : wei;
  const num = Number(formatEther(val));
  if (!Number.isFinite(num)) return `${val.toString()} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: maxDecimals })} USD`;
}

export function FairLaunchHero({
  verification,
  openOrderCount,
  onVerifyLive,
  onStartGuestBid,
  onJumpToSimulator,
}: FairLaunchHeroProps) {
  const [bidders, setBidders] = useState<HeroBidder[]>(() =>
    HERO_DEFAULT_BIDDERS.map((b) => ({ ...b }))
  );
  const [orderTag, setOrderTag] = useState<string>("Community-First Order");

  const comparison = useMemo(() => runFairLaunchComparison(bidders), [bidders]);
  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const taxProof = LIVE_DEPLOYMENT.postLaunchTaxProof;
  const quorumProof = LIVE_DEPLOYMENT.subQuorumFailProof;

  const isLiveVerified = verification.status === "verified" && verification.parity !== null;
  const spreadLabel = isLiveVerified
    ? `${verification.parity!.spreadPerLotWei.toString()} wei`
    : "0 wei (recorded)";

  const handleBotJumpFirst = () => {
    setBidders((prev) => {
      const bot = prev.find((b) => b.role === "sniper");
      const rest = prev.filter((b) => b.role !== "sniper");
      return bot ? [bot, ...rest] : prev;
    });
    setOrderTag("Fast Buyer Jumped to Block 0");
  };

  const handleShuffleOrder = () => {
    setBidders((prev) => {
      if (prev.length <= 1) return prev;
      return [...prev.slice(1), prev[0]!];
    });
    setOrderTag("Arrival Order Rotated");
  };

  const handleResetOrder = () => {
    setBidders(HERO_DEFAULT_BIDDERS.map((b) => ({ ...b })));
    setOrderTag("Community-First Order");
  };

  const bidCtaLabel =
    openOrderCount !== null && openOrderCount < 3
      ? `Place Bid #${openOrderCount + 1} — Live FHE (No Wallet)`
      : openOrderCount !== null
        ? `Place Live FHE Bid #${openOrderCount + 1} (No Wallet)`
        : "Place Live FHE Bid — No Wallet Needed";

  const settledFlapUrl = liveRun
    ? `https://abc.flap.sh/launcher/${liveRun.settledLauncher}?chain=bnb-testnet`
    : "https://abc.flap.sh";

  return (
    <div className="hero-stack" data-testid="fair-launch-hero">
      {/* 1. 15-Second Hero Banner */}
      <section className="hero-banner" aria-labelledby="hero-headline">
        <div className="hero-banner-main">
          <div className="brand-eyebrow">
            <span className="brand-dot" aria-hidden="true" />
            <span>FIRSTCALL · SEALED-BID FAIR LAUNCHES ON FLAP POOL LAUNCH</span>
          </div>
          <h1 id="hero-headline" className="hero-headline">
            Nobody sees your bid before the market opens.
          </h1>
          <p className="hero-sub">
            Subscribers submit Zama FHE-encrypted orders across 32 price tiers. After close, one uniform clearing price{" "}
            <code className="mono">p*</code> seeds the PancakeSwap V2 pool at{" "}
            <strong>exact opening parity</strong> with <code className="mono">creatorBuyQuote = 0</code> and burned LP.
          </p>

          <div className="hero-cta-row">
            <button
              type="button"
              className="btn btn-amber hero-cta-primary"
              onClick={onStartGuestBid}
              data-testid="hero-guest-bid-cta"
            >
              {bidCtaLabel}
            </button>
            <button
              type="button"
              className="btn btn-active"
              onClick={onVerifyLive}
              disabled={verification.status === "verifying"}
              data-testid="hero-verify-live-cta"
            >
              {verification.status === "verifying"
                ? "Verifying Chain-97 Receipts..."
                : isLiveVerified
                  ? "Re-Verify Chain-97 Launch"
                  : "Verify Real Launch on Chain 97"}
            </button>
            <a
              href={settledFlapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
              style={{ textDecoration: "none" }}
            >
              Open Live Pool on Flap ↗
            </a>
          </div>
        </div>

        {/* 3 Real Mainnet-to-Firstcall Anchor Metrics */}
        <div className="hero-stat-strip" aria-label="Empirical launch context">
          <div className="hero-stat">
            <span className="hero-stat-val">27,622</span>
            <span className="hero-stat-label">BSC Mainnet Flap Launches (72h)</span>
            <span className="hero-stat-foot">Empirical context: 9.3% external block-0 buys</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-val">87.7% → 0%</span>
            <span className="hero-stat-label">Creator Creation-Tx Self-Buy</span>
            <span className="hero-stat-foot">Firstcall sets creatorBuyQuote = 0 on-chain</span>
          </div>
          <div className="hero-stat hero-stat-accent">
            <span className="hero-stat-val">32-Tier FHE</span>
            <span className="hero-stat-label">Uniform Clearing · Exact Parity</span>
            <span className="hero-stat-foot">Live on Flap Portal v1.3.0 (Chain 97)</span>
          </div>
        </div>
      </section>

      {/* 2. Interactive 15-Second Side-by-Side Comparison + Screenshot-Ready Fair-Launch Receipt */}
      <div className="hero-split-grid">
        {/* Left: Interactive 15s Comparison */}
        <section className="card comparison-card" aria-labelledby="compare-heading" data-testid="hero-comparison">
          <div className="card-header" style={{ marginBottom: "10px" }}>
            <div>
              <h2 id="compare-heading" className="card-title">
                15-Second Comparison: Public Launch vs. Firstcall Sealed Launch
              </h2>
              <p className="card-desc">
                Move the fast buyer to block 0 or shuffle arrival order. On a public first-come curve, arrival order
                shifts every buyer&apos;s entry price. On Firstcall, sealed batch clearing gives every winning buyer the
                exact same uniform price <code className="mono">p*</code>.
              </p>
            </div>
            <span className="badge badge-amber">INTERACTIVE SIMULATION · {orderTag.toUpperCase()}</span>
          </div>

          <div className="preset-bar" role="group" aria-label="Test arrival-order manipulation">
            <button type="button" className="btn btn-amber" onClick={handleBotJumpFirst}>
              Let Fast Buyer Jump to Block 0
            </button>
            <button type="button" className="btn" onClick={handleShuffleOrder}>
              Shuffle Bid Order
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleResetOrder}>
              Reset
            </button>
            <button type="button" className="btn btn-ghost" onClick={onJumpToSimulator}>
              Full K=32 Simulator →
            </button>
          </div>

          <div className="compare-columns">
            {/* Sequential Public Launch */}
            <article className="compare-pane compare-pane-public" aria-label="Public first-come launch simulation">
              <div className="compare-pane-head">
                <strong>Public First-Come Curve</strong>
                <span className="badge badge-crimson">
                  LATE BUYERS +{comparison.sequential.lateBuyerPremiumPct.toFixed(1)}%
                </span>
              </div>
              <ul className="compare-rows">
                {comparison.sequential.rows.map((row) => (
                  <li key={row.id} className={row.role === "sniper" ? "compare-row compare-row-sniper" : "compare-row"}>
                    <div className="compare-who">
                      <span className="compare-order-num">#{row.position}</span>
                      <span className="compare-label">{row.label}</span>
                      {row.role === "sniper" && <span className="compare-tag">FAST</span>}
                    </div>
                    <div className="compare-outcome">
                      <span className="mono compare-price">${row.avgPriceUsdPerLot.toFixed(2)}/lot</span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="compare-foot">{comparison.sequential.curveNote}</p>
            </article>

            {/* Firstcall Sealed Batch */}
            <article className="compare-pane compare-pane-sealed" aria-label="Firstcall sealed batch simulation">
              <div className="compare-pane-head">
                <strong>Firstcall Sealed FHE Batch</strong>
                <span className="badge badge-emerald" data-testid="hero-compare-uniform-price">
                  UNIFORM p* = ${comparison.firstcall.clearingPriceUsdPerLot.toFixed(2)}/LOT
                </span>
              </div>
              <ul className="compare-rows">
                {comparison.firstcall.rows.map((row) => (
                  <li key={row.id} className="compare-row">
                    <div className="compare-who">
                      <div className="compare-who-line">
                        <span className="compare-order-num">FHE</span>
                        <span className="compare-label">{row.label}</span>
                      </div>
                      <span className="compare-tag compare-tag-emerald">{row.bucket}</span>
                    </div>
                    <div className="compare-outcome">
                      <span className="mono compare-price">
                        {row.fillLots > 0 ? `$${row.pricePaidUsdPerLot.toFixed(2)}/lot` : "0 lots"}
                      </span>
                      <span className="mono compare-subprice">
                        {row.fillLots > 0 ? `${row.fillLots.toLocaleString()} lots` : "100% refund"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="compare-foot">
                Identical clearing price <code className="mono">k* = {comparison.firstcall.clearingTier}</code> across
                every arrival permutation · Nominal opening pool spread:{" "}
                <strong className="mono">{comparison.firstcall.spreadWei.toString()} wei</strong>.
              </p>
            </article>
          </div>
        </section>

        {/* Right: Screenshot-Ready Fair-Launch Receipt Card */}
        {liveRun && (
          <article className="receipt-card" aria-labelledby="receipt-heading" data-testid="fair-launch-receipt">
            <div className="receipt-top">
              <div>
                <div className="receipt-kicker">FLAP POOL LAUNCH · BSC TESTNET (CHAIN 97)</div>
                <h2 id="receipt-heading" className="receipt-title">
                  Fair-Launch Receipt · FCLV
                </h2>
              </div>
              <span
                className={`badge ${
                  isLiveVerified
                    ? "badge-emerald"
                    : verification.status === "unreachable"
                      ? "badge-crimson"
                      : "badge-amber"
                }`}
                data-testid="receipt-verification-badge"
              >
                {verification.status === "verifying"
                  ? "CHECKING CHAIN 97..."
                  : isLiveVerified
                    ? "LIVE ON-CHAIN VERIFIED"
                    : verification.status === "unreachable"
                      ? "RPC UNREACHABLE · RECORDED"
                      : "RECORDED ON-CHAIN"}
              </span>
            </div>

            <div className="receipt-divider" aria-hidden="true" />

            <dl className="receipt-dl">
              <div className="receipt-row">
                <dt>Token (0x7777 Vanity)</dt>
                <dd className="mono">
                  <a
                    href={`${EXPLORER_BASE}/address/${liveRun.launchedToken}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link"
                  >
                    {shortHex(liveRun.launchedToken)} ↗
                  </a>
                </dd>
              </div>
              <div className="receipt-row">
                <dt>PancakeSwap V2 Pool</dt>
                <dd className="mono">
                  <a
                    href={`${EXPLORER_BASE}/address/${liveRun.launchedPool}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link"
                  >
                    {shortHex(liveRun.launchedPool)} ↗
                  </a>
                </dd>
              </div>
              <div className="receipt-row receipt-row-strong">
                <dt>Nominal Opening Spread</dt>
                <dd className="mono" data-testid="receipt-spread-value">
                  {spreadLabel}
                </dd>
              </div>
              <div className="receipt-row">
                <dt>Clearing Price (p* · k*={liveRun.clearingTier})</dt>
                <dd className="mono">{fmtUsd(liveRun.clearingPriceWei)} / lot</dd>
              </div>
              <div className="receipt-row">
                <dt>Creator Block-0 Buy</dt>
                <dd className="mono">0% (creatorBuyQuote = 0)</dd>
              </div>
              <div className="receipt-row">
                <dt>Distributable LP Burned</dt>
                <dd className="mono">
                  {isLiveVerified && verification.lpMintedToDeadWei !== null
                    ? `100% to 0x...dEaD (${verification.lpMinLiquidityLockedWei?.toString() ?? "1000"} wei V2 lock)`
                    : "100% to 0x...dEaD (1,000 wei V2 lock)"}
                </dd>
              </div>
              {taxProof && (
                <div className="receipt-row">
                  <dt>Verified Tax Dispatch (Testnet USD)</dt>
                  <dd className="mono">
                    {fmtUsd(
                      verification.taxDispatch?.creatorMarketingWei ?? taxProof.marketingUsdDeltaWei,
                      2
                    )}{" "}
                    Creator ·{" "}
                    {fmtUsd(
                      verification.taxDispatch?.flapProtocolFeeWei ?? taxProof.protocolFeeUsdDeltaWei,
                      2
                    )}{" "}
                    Flap
                  </dd>
                </div>
              )}
              {quorumProof && (
                <div className="receipt-row">
                  <dt>&lt;3 Orders Privacy Gate (120% Demand)</dt>
                  <dd className="mono">
                    {verification.subQuorum?.verified
                      ? "160B All-Zero Verified · Principal Refunded"
                      : "160B All-Zero Masked · Principal Refunded"}
                  </dd>
                </div>
              )}
            </dl>

            <div className="receipt-divider" aria-hidden="true" />

            <div className="receipt-foot">
              <span className="receipt-note">
                {isLiveVerified
                  ? `Browser verified execute() blk #${verification.executeBlock} opening Sync reserves directly against Chain-97 RPC.`
                  : verification.error
                    ? verification.error
                    : "Click Verify Real Launch on Chain 97 to recompute opening reserves and tax transfers live from Chain-97 receipts."}
              </span>
            </div>
          </article>
        )}
      </div>

      {/* 3. One-Page Commercial Case for Flap (3 Columns) */}
      <section className="card flap-case-card" aria-labelledby="flap-case-heading" data-testid="flap-commercial-case">
        <div className="card-header" style={{ marginBottom: "10px" }}>
          <div>
            <h2 id="flap-case-heading" className="card-title">
              Why Flap Benefits From Listing Firstcall on Pool Launch
            </h2>
            <p className="card-desc">
              Flap already captures massive launch demand. Firstcall adds an opt-in sealed-bid Pool Launch tier where
              creators keep transparent tax revenue, buyers share one opening price, and Flap collects protocol fees on
              every post-launch trade.
            </p>
          </div>
          <span className="badge badge-emerald">NATIVE FLAP PORTAL V1.3.0</span>
        </div>

        <div className="flap-case-grid">
          <article className="flap-case-col">
            <div className="flap-case-tag">FOR CREATORS</div>
            <h3>Zero Sniped-Launch Optics, Full Tax Economics</h3>
            <p>
              Launch directly through <code className="mono">Portal.launchTaxTokenV2</code> with{" "}
              <code className="mono">creatorBuyQuote = 0</code>, pre-locked <code className="mono">0x7777</code> vanity
              salt, and burned LP — while earning transparent post-launch tax revenue via Flap&apos;s{" "}
              <code className="mono">MARKETING</code> slot (<code className="mono">24.32 USD</code> verified live on
              Chain 97 in Testnet USD).
            </p>
          </article>

          <article className="flap-case-col">
            <div className="flap-case-tag">FOR COMMUNITY BUYERS</div>
            <h3>Sealed Demand, Uniform Entry &amp; Principal Safety</h3>
            <p>
              Bid size and max price stay FHE-encrypted across 32 tiers until close. Every winner clears at one uniform
              price <code className="mono">p*</code> matching opening V2 reserves. Below-quorum (&lt;3 funded orders) or
              below-floor batches mask all 5 public fields to zero and return 100% of escrowed principal.
            </p>
          </article>

          <article className="flap-case-col">
            <div className="flap-case-tag">FOR FLAP PROTOCOL</div>
            <h3>Zero New Custody Risk, Native Protocol Fee Flow</h3>
            <p>
              Uses unmodified Flap Portal, <code className="mono">TaxProcessor</code>, and PancakeSwap V2 pools — Flap&apos;s
              keeper auto-dispatched <code className="mono">2.56 USD</code> in protocol fees on our Chain-97 swap proof.
              Immutable launchers prevent admin key abuse, paired with official Flap Launcher + Mini App v2 UI packages.
            </p>
          </article>
        </div>
      </section>

      {/* 4. Objective 4-Pillar End-to-End Integration Summary */}
      <section
        className="card capability-card"
        aria-labelledby="capability-matrix-heading"
        data-testid="capability-matrix-card"
      >
        <div className="card-header" style={{ marginBottom: "10px" }}>
          <div>
            <h2 id="capability-matrix-heading" className="card-title">
              Four Integrated Pillars Verified Live on BSC Testnet (Chain 97)
            </h2>
            <p className="card-desc">
              Many prototypes isolate a single layer — fixed-price vaults without price discovery, standalone pages
              without Flap host UI packages, or fork-only contracts. Firstcall ships all four layers together on the
              same immutable v2 codebase.
            </p>
          </div>
          <span className="badge badge-emerald">10/10 SOURCIFY · ZERO MOCK PORTALS</span>
        </div>

        <div className="capability-grid">
          <article className="capability-tile">
            <div className="capability-kicker">01 · REAL FLAP PORTAL V1.3.0</div>
            <h3>Dual USD + BNB Factories Live</h3>
            <p>
              Both <code className="mono">FirstcallLauncherFactory (USD)</code> and{" "}
              <code className="mono">FirstcallLauncherFactory (BNB)</code> are live on Chain 97 with{" "}
              <code className="mono">Portal.launchTaxTokenV2</code> pools, <code className="mono">0x7777</code> salt
              locks, burned LP, and live <code className="mono">TaxProcessor</code> fee payouts.
            </p>
          </article>

          <article className="capability-tile">
            <div className="capability-kicker">02 · ZAMA FHE 32-TIER CLEARING</div>
            <h3>Uniform Price &amp; Marginal Rationing</h3>
            <p>
              6-step homomorphic clearing (<code className="mono">&lt;= 14.71M</code> HCU) proved live on Chain 97 for
              both full fills and 6-wallet 50% marginal pro-rata rationing with EIP-712 user-decrypted receipts and{" "}
              <code className="mono">0 wei</code> opening pool spread.
            </p>
          </article>

          <article className="capability-tile">
            <div className="capability-kicker">03 · ZERO-WALLET CHAIN-97 DESK</div>
            <h3>19.8s Live Bid &amp; RPC Verifier</h3>
            <p>
              In-browser <code className="mono">@zama-fhe/sdk@3.9.2</code> WASM encryption plus hardened{" "}
              <code className="mono">/api/faucet</code> and <code className="mono">/api/status</code> let any judge
              broadcast a real FHE bid in 19.8s and recompute opening V2 reserves live.
            </p>
          </article>

          <article className="capability-tile">
            <div className="capability-kicker">04 · DUAL OFFICIAL FLAP UI PACKAGES</div>
            <h3>Launcher Preview + Mini App v2</h3>
            <p>
              Packaged with official <code className="mono">flap-vault-component-template</code> v0.1.56:{" "}
              <code className="mono">launcher-config-preview/v1</code> (<code className="mono">check-source</code>{" "}
              PASS) and Format-7 Standalone Mini App v2 (<code className="mono">app:e2e 6/6</code> &amp;{" "}
              <code className="mono">verify-package</code> PASS, submitted in Flap Dev Group).
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
