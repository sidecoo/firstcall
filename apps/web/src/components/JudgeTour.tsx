import { useRef, useState } from "react";
import { formatEther } from "viem";
import { EXPLORER_BASE } from "../engine/chain97";
import { LIVE_DEPLOYMENT } from "../engine/data";
import type { LiveReceiptVerificationReport } from "../engine/verifyLaunch";

export type JudgeTargetTab = "simulator" | "workbench" | "visibility" | "evidence";

interface JudgeTourProps {
  verification: LiveReceiptVerificationReport;
  onVerifyLive: () => void;
  onNavigateTab: (tab: JudgeTargetTab) => void;
}

interface TourStepDef {
  id: "pool" | "tax" | "quorum";
  number: string;
  duration: string;
  title: string;
  shortLabel: string;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    id: "pool",
    number: "01",
    duration: "~20s",
    title: "Live Flap Pool & Receipt-Computed Clearing Parity",
    shortLabel: "1. Live Pool & Parity Proof",
  },
  {
    id: "tax",
    number: "02",
    duration: "~20s",
    title: "Post-Launch Swaps & TaxProcessor.dispatch()",
    shortLabel: "2. Swap & TaxProcessor Flow",
  },
  {
    id: "quorum",
    number: "03",
    duration: "~20s",
    title: "<3 Orders Privacy Gate & Flap Official UI Packages",
    shortLabel: "3. <3 Privacy Gate & UI Packages",
  },
];

function shortHex(hex: string | null | undefined, head = 6, tail = 4): string {
  if (!hex) return "—";
  if (hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

function fmtUsd(weiVal: bigint | string | undefined, maxDecimals = 6): string {
  if (weiVal === undefined) return "—";
  const bi = typeof weiVal === "string" ? BigInt(weiVal) : weiVal;
  const num = Number(formatEther(bi));
  if (!Number.isFinite(num)) return `${bi.toString()} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: maxDecimals })} USD`;
}

function fmtTokens(weiVal: bigint | string | undefined, symbol: string): string {
  if (weiVal === undefined) return "—";
  const bi = typeof weiVal === "string" ? BigInt(weiVal) : weiVal;
  const num = Number(formatEther(bi));
  if (!Number.isFinite(num)) return `${bi.toString()} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${symbol}`;
}

export function JudgeTour({ verification, onVerifyLive, onNavigateTab }: JudgeTourProps) {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const stepRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const taxProof = LIVE_DEPLOYMENT.postLaunchTaxProof;
  const quorumProof = LIVE_DEPLOYMENT.subQuorumFailProof;
  const activeStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0]!;

  const isLiveVerified = verification.status === "verified" && verification.parity !== null;
  const sourceBadgeClass = isLiveVerified
    ? "badge-emerald"
    : verification.status === "unreachable"
      ? "badge-crimson"
      : "badge-neutral";
  const sourceBadgeText =
    verification.status === "verifying"
      ? "VERIFYING CHAIN 97 RPC..."
      : isLiveVerified
        ? "LIVE ON-CHAIN VERIFIED"
        : verification.status === "unreachable"
          ? "RPC UNREACHABLE · RECORDED ON-CHAIN"
          : "RECORDED ON-CHAIN";

  const selectStep = (nextIndex: number, focus = false) => {
    const bounded = (nextIndex + TOUR_STEPS.length) % TOUR_STEPS.length;
    setStepIndex(bounded);
    if (focus) {
      const btn = stepRefs.current[bounded];
      btn?.focus();
      btn?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  const handleStepKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectStep(index + 1, true);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectStep(index - 1, true);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectStep(0, true);
    } else if (event.key === "End") {
      event.preventDefault();
      selectStep(TOUR_STEPS.length - 1, true);
    }
  };

  const settledFlapUrl = liveRun
    ? `https://abc.flap.sh/launcher/${liveRun.settledLauncher}?chain=bnb-testnet`
    : "https://abc.flap.sh";
  const openDemoFlapUrl = liveRun
    ? `https://abc.flap.sh/launcher/${liveRun.openDemoLauncher}?chain=bnb-testnet`
    : "https://abc.flap.sh";

  // Computed strictly from recorded manifest reserves OR live decoded execute() Sync logs — never hardcoded "0 wei"
  const computedRecordedSpreadWei = liveRun
    ? (() => {
        const quoteRes = BigInt(liveRun.poolQuoteReserveWei);
        const lots = BigInt(liveRun.clearingVolumeLots);
        const clearing = BigInt(liveRun.clearingPriceWei);
        const perLot = lots > 0n ? quoteRes / lots : 0n;
        const delta = perLot - clearing;
        return delta < 0n ? -delta : delta;
      })()
    : null;

  const displayedSpreadWei = isLiveVerified
    ? verification.parity!.spreadPerLotWei
    : computedRecordedSpreadWei;

  return (
    <section
      className="card tour-card"
      aria-labelledby="judge-tour-heading"
      data-testid="judge-tour"
    >
      <div className="tour-header">
        <div>
          <div className="tour-eyebrow">
            <span className="brand-dot" aria-hidden="true" />
            <span>ZERO-WALLET ON-CHAIN RECEIPT VERIFIER · BSC TESTNET CHAIN 97</span>
          </div>
          <h2 id="judge-tour-heading" className="card-title">
            Verify Settled Flap Launch, Tax Flow &amp; Privacy Gate in 3 Steps
          </h2>
          <p className="card-desc">
            Inspect every transaction executed on the official Flap Pool Launch Portal (
            <code className="mono">0x00004210...0000</code>) and Zama fhEVM KMS. Click{" "}
            <strong>Verify via Chain-97 RPC</strong> to recompute opening reserves, LP burn, tax payouts, and masked
            abort calldata directly in your browser.
          </p>
        </div>
        <div className="proof-pill-row">
          <span className="badge badge-emerald" data-testid="tour-step-counter">
            STEP {stepIndex + 1} / {TOUR_STEPS.length} · {activeStep.duration}
          </span>
          <span className={`badge ${sourceBadgeClass}`} data-testid="tour-verification-source">
            {sourceBadgeText}
          </span>
          <button
            type="button"
            className="btn btn-active"
            onClick={onVerifyLive}
            disabled={verification.status === "verifying"}
            data-testid="tour-verify-rpc-btn"
          >
            {verification.status === "verifying" ? "Checking RPC..." : "Verify via Chain-97 RPC"}
          </button>
        </div>
      </div>

      {verification.error && (
        <div className="callout callout-crimson" style={{ marginBottom: "12px" }}>
          <strong>Live RPC Note:</strong> {verification.error}
        </div>
      )}

      {/* Accessible Single-Row Stepper Tablist */}
      <div
        role="tablist"
        aria-label="On-chain verification steps"
        className="tour-step-tabs"
      >
        {TOUR_STEPS.map((step, index) => {
          const selected = index === stepIndex;
          return (
            <button
              key={step.id}
              ref={(el) => {
                stepRefs.current[index] = el;
              }}
              id={`tour-tab-${step.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              className="tour-step-tab"
              onClick={() => selectStep(index, false)}
              onKeyDown={(e) => handleStepKeyDown(e, index)}
            >
              <span className="tour-step-num">{step.number}</span>
              <span>{step.shortLabel}</span>
              <span className="tour-step-time">{step.duration}</span>
            </button>
          );
        })}
      </div>

      {/* Step 1: Live Flap Pool & Receipt-Computed Parity */}
      <div
        role="tabpanel"
        aria-labelledby="tour-tab-pool"
        hidden={activeStep.id !== "pool"}
      >
        {activeStep.id === "pool" && liveRun && (
          <div className="tour-step-body" data-testid="tour-panel-pool">
            <div className="tour-step-head">
              <h3>Step 1 — Official Flap Pool Launch &amp; Opening Reserve Parity</h3>
              <span className={`badge ${isLiveVerified ? "badge-emerald" : "badge-neutral"}`}>
                {isLiveVerified
                  ? `LIVE VERIFIED BLK #${verification.executeBlock}`
                  : "RECORDED ON-CHAIN · CLICK VERIFY FOR LIVE RPC"}
              </span>
            </div>
            <p className="tour-lead">
              3 funded Zama FHE bids settled at uniform clearing tier{" "}
              <code className="mono">k* = {liveRun.clearingTier}</code> (
              <code className="mono">
                p* = {fmtUsd(verification.parity?.clearingPriceWei ?? liveRun.clearingPriceWei)}/lot
              </code>
              ). <code className="mono">Portal.launchTaxTokenV2</code> deployed vanity token{" "}
              <a
                href={`${EXPLORER_BASE}/address/${liveRun.launchedToken}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link mono"
              >
                FCLV ({shortHex(liveRun.launchedToken)})
              </a>{" "}
              and seeded PancakeSwap V2 pool{" "}
              <a
                href={`${EXPLORER_BASE}/address/${liveRun.launchedPool}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link mono"
              >
                {shortHex(liveRun.launchedPool)}
              </a>{" "}
              with <code className="mono">creatorBuyQuote = 0</code> (unit-normalized clearing price matches opening
              pool reserves; AMM slippage and transfer taxes apply normally after open).
            </p>

            <div className="table-wrapper" tabIndex={0} role="region" aria-labelledby="tour-spread-caption">
              <table className="data-table stack-mobile" data-testid="tour-spread-table">
                <caption id="tour-spread-caption">
                  Chain-97 Clearing-to-Pool Parity Proof (Settled Launcher {shortHex(liveRun.settledLauncher)})
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Check</th>
                    <th scope="col">Source</th>
                    <th scope="col">Computed Value</th>
                    <th scope="col">Verification Anchor</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">FHE Clearing Price (p*)</th>
                    <td data-label="Source">
                      <span className={`badge ${isLiveVerified ? "badge-emerald" : "badge-neutral"}`}>
                        {isLiveVerified ? "Live RPC" : "Recorded"}
                      </span>
                    </td>
                    <td data-label="Value" className="mono">
                      {fmtUsd(verification.parity?.clearingPriceWei ?? liveRun.clearingPriceWei)} / lot (k* ={" "}
                      {liveRun.clearingTier},{" "}
                      {(verification.parity
                        ? Number(verification.parity.supplyLots)
                        : liveRun.clearingVolumeLots
                      ).toLocaleString("en-US")}{" "}
                      lots)
                    </td>
                    <td data-label="Anchor">
                      <a
                        href={`${EXPLORER_BASE}/tx/${liveRun.txs.settle}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tour-link mono"
                      >
                        KMS settle() {shortHex(liveRun.txs.settle, 10, 6)} ↗
                      </a>
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Opening V2 Pool Reserves (Initial Sync)</th>
                    <td data-label="Source">
                      <span className={`badge ${isLiveVerified ? "badge-emerald" : "badge-neutral"}`}>
                        {isLiveVerified ? "Live Receipt" : "Recorded"}
                      </span>
                    </td>
                    <td data-label="Value" className="mono">
                      {fmtTokens(
                        verification.parity?.openingTokenReserveWei ?? liveRun.poolTokenReserveWei,
                        "FCLV"
                      )}{" "}
                      /{" "}
                      {fmtUsd(
                        verification.parity?.openingQuoteReserveWei ?? liveRun.poolQuoteReserveWei
                      )}{" "}
                      (50% supply)
                    </td>
                    <td data-label="Anchor">
                      <a
                        href={`${EXPLORER_BASE}/tx/${liveRun.launchTxHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tour-link mono"
                      >
                        execute() {shortHex(liveRun.launchTxHash, 10, 6)} ↗
                      </a>
                    </td>
                  </tr>
                  <tr className="row-highlight">
                    <th scope="row">Nominal Opening Spread (|R/S - p*|)</th>
                    <td data-label="Source">
                      <span className={`badge ${isLiveVerified ? "badge-emerald" : "badge-neutral"}`}>
                        {isLiveVerified ? "Live Computed" : "Recorded"}
                      </span>
                    </td>
                    <td data-label="Value" className="mono" data-testid="tour-computed-spread">
                      <strong>
                        {displayedSpreadWei !== null ? `${displayedSpreadWei.toString()} wei` : "—"}
                      </strong>{" "}
                      {isLiveVerified && (
                        <span>
                          (cross-product residual:{" "}
                          {verification.parity!.crossProductResidual.toString()})
                        </span>
                      )}
                      {" · "}100% distributable LP burned to 0x...dEaD (
                      {verification.lpMinLiquidityLockedWei?.toString() ?? "1000"} wei V2 min lock at 0x0)
                    </td>
                    <td data-label="Anchor">
                      <a
                        href={settledFlapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tour-link"
                      >
                        Verify on Official Flap Page ↗
                      </a>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="tour-actions">
              <a
                href={settledFlapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-active"
                style={{ textDecoration: "none" }}
              >
                Open Live Pool on Flap ↗
              </a>
              <button
                type="button"
                className="btn"
                onClick={() => onNavigateTab("simulator")}
              >
                Run K=32 Clearing Simulator →
              </button>
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => selectStep(1, false)}
              >
                Next: Swap &amp; TaxProcessor Flow →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Live Swap & TaxProcessor.dispatch() */}
      <div
        role="tabpanel"
        aria-labelledby="tour-tab-tax"
        hidden={activeStep.id !== "tax"}
      >
        {activeStep.id === "tax" && taxProof && (
          <div className="tour-step-body" data-testid="tour-panel-tax">
            <div className="tour-step-head">
              <h3>Step 2 — Post-Launch V2 Swaps &amp; TaxProcessor.dispatch() Flow</h3>
              <span className={`badge ${verification.taxDispatch?.verified ? "badge-emerald" : "badge-neutral"}`}>
                {verification.taxDispatch?.verified
                  ? `LIVE RECEIPT VERIFIED BLK #${verification.taxDispatch.blockNumber}`
                  : "RECORDED ON-CHAIN · TESTNET USD"}
              </span>
            </div>
            <p className="tour-lead">
              With <code className="mono">creatorBuyQuote = 0</code> and distributable LP burned, creator economics
              come strictly from transparent post-launch tax splits routed through Flap&apos;s{" "}
              <a
                href={`${EXPLORER_BASE}/address/${taxProof.taxProcessor}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link mono"
              >
                TaxProcessor ({shortHex(taxProof.taxProcessor)})
              </a>
              . Team-controlled Testnet USD verification swaps on <code className="mono">FCLV</code> confirmed
              deflation burn, tax flush, and automated Flap keeper payout (non-monetary testnet assets).
            </p>

            <div className="outcome-grid" style={{ margin: "10px 0 12px" }}>
              <div className="metric-box">
                <div className="metric-box-label">Verification Buy Volume (Team Testnet)</div>
                <div className="metric-box-value">{fmtUsd(taxProof.buySwapCombinedUsdWei, 2)}</div>
                <div className="metric-box-sub">
                  <a
                    href={`${EXPLORER_BASE}/tx/${taxProof.txs.buySwapInitial}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link mono"
                  >
                    150 USD ↗
                  </a>{" "}
                  +{" "}
                  <a
                    href={`${EXPLORER_BASE}/tx/${taxProof.txs.buySwapThreshold}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link mono"
                  >
                    1,000 USD ↗
                  </a>
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-box-label">Deflation Burned</div>
                <div className="metric-box-value">{fmtTokens(taxProof.deflationDeadDeltaWei, "FCLV")}</div>
                <div className="metric-box-sub">
                  <a
                    href={`${EXPLORER_BASE}/tx/${taxProof.txs.sellSwapTaxFlush}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link mono"
                  >
                    Sell Tax Flush ↗
                  </a>{" "}
                  to 0x...dEaD
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-box-label">Creator MARKETING Paid</div>
                <div className="metric-box-value">
                  {fmtUsd(verification.taxDispatch?.creatorMarketingWei ?? taxProof.marketingUsdDeltaWei, 6)}
                </div>
                <div className="metric-box-sub">
                  Auto-dispatched to{" "}
                  <a
                    href={`${EXPLORER_BASE}/address/${taxProof.marketingRecipient}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link mono"
                  >
                    {shortHex(taxProof.marketingRecipient)}
                  </a>
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-box-label">Flap Protocol Fee</div>
                <div className="metric-box-value">
                  {fmtUsd(verification.taxDispatch?.flapProtocolFeeWei ?? taxProof.protocolFeeUsdDeltaWei, 6)}
                </div>
                <div className="metric-box-sub">
                  <a
                    href={`${EXPLORER_BASE}/tx/${taxProof.txs.taxProcessorDispatch}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link mono"
                  >
                    Keeper Dispatch ↗
                  </a>{" "}
                  ·{" "}
                  <a
                    href={`${EXPLORER_BASE}/tx/${taxProof.txs.taxProcessorDispatchFollowUp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link mono"
                  >
                    0 Pending ↗
                  </a>
                </div>
              </div>
            </div>

            <div className="tour-actions">
              <button
                type="button"
                className="btn"
                onClick={() => selectStep(0, false)}
              >
                ← Back: Live Pool
              </button>
              <a
                href={`${EXPLORER_BASE}/tx/${taxProof.txs.taxProcessorDispatch}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-active"
                style={{ textDecoration: "none" }}
              >
                Verify TaxProcessor Dispatch Tx ↗
              </a>
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => selectStep(2, false)}
              >
                Next: &lt;3 Privacy Gate &amp; UI Packages →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Step 3: <3 Orders Privacy Gate & Official Flap UI Packages */}
      <div
        role="tabpanel"
        aria-labelledby="tour-tab-quorum"
        hidden={activeStep.id !== "quorum"}
      >
        {activeStep.id === "quorum" && (
          <div className="tour-step-body" data-testid="tour-panel-quorum">
            <div className="tour-step-head">
              <h3>Step 3 — &lt;3 Orders Privacy Gate &amp; Official Flap UI Packages</h3>
              <span className={`badge ${verification.subQuorum?.verified ? "badge-emerald" : "badge-neutral"}`}>
                {verification.subQuorum?.verified
                  ? "LIVE 160B ALL-ZERO VERIFIED"
                  : "160B MASKED OUTPUT · OFFICIAL FLAP PACKAGES"}
              </span>
            </div>

            <div className="two-col-even" style={{ gap: "14px", marginTop: "8px" }}>
              {quorumProof && (
                <div className="tour-kv-card" data-testid="tour-quorum-receipt">
                  <div className="tour-kv-title">
                    <strong>Demand Reached 120% — Protocol Still Refused to Launch</strong>
                    <span className="badge badge-emerald">160B ALL-ZERO</span>
                  </div>
                  <p className="tour-kv-desc">
                    Launcher{" "}
                    <a
                      href={`${EXPLORER_BASE}/address/${quorumProof.launcher}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tour-link mono"
                    >
                      {shortHex(quorumProof.launcher)}
                    </a>{" "}
                    received <strong>{quorumProof.fundedBidCount}</strong> funded test orders (controlled test inputs
                    totaling {quorumProof.aggregateSubmittedLots.toLocaleString("en-US")} lots = 120% of{" "}
                    {quorumProof.supplyLots.toLocaleString("en-US")} supply) — below the minimum{" "}
                    <code className="mono">fundedCount &gt;= {quorumProof.quorumRequired}</code> threshold (not Sybil-proof
                    unique humans).
                  </p>
                  <ul className="checklist">
                    <li>
                      <span className="check-ok">0x00</span>
                      <span>
                        Zama KMS{" "}
                        <a
                          href={`${EXPLORER_BASE}/tx/${quorumProof.txs.settle}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tour-link mono"
                        >
                          settle() ↗
                        </a>{" "}
                        output <strong>160 bytes of all zeros</strong> (<code className="mono">ok=false, raisedWei=0</code>
                        ; addresses, timestamps, and order count remain public on-chain).
                      </span>
                    </li>
                    <li>
                      <span className="check-ok">100%</span>
                      <span>
                        Entered <code className="mono">{quorumProof.stateName}</code>; bidders reclaimed 100% of
                        escrowed <code className="mono">cUSD</code> principal via{" "}
                        <a
                          href={`${EXPLORER_BASE}/tx/${quorumProof.txs.claimRefund_0}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tour-link mono"
                        >
                          claimRefund(0) ↗
                        </a>{" "}
                        &amp;{" "}
                        <a
                          href={`${EXPLORER_BASE}/tx/${quorumProof.txs.claimRefund_1}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tour-link mono"
                        >
                          claimRefund(1) ↗
                        </a>{" "}
                        (gas and 0.0001 BNB keeper fee separate).
                      </span>
                    </li>
                  </ul>
                </div>
              )}

              <div className="tour-kv-card" data-testid="tour-format6-evidence">
                <div className="tour-kv-title">
                  <strong>Official Flap UI Packages (Launcher v1 + Mini App v2 &amp; v3)</strong>
                  <span className="badge badge-emerald">CHECK + E2E + VERIFY PASS</span>
                </div>
                <p className="tour-kv-desc">
                  Built directly with official <code className="mono">flap-sh/flap-vault-component-template</code>{" "}
                  scripts (Templates <code className="mono">v0.1.56</code> / <code className="mono">v0.1.57</code>).
                  Official Flap Workbench Creation Preview &amp; Detail Preview links are currently pending Flap
                  Workbench publication (not yet approved by Flap):
                </p>
                <ul className="checklist">
                  <li>
                    <span className="check-ok">PKG 1</span>
                    <span>
                      <strong>Launcher Config + Detail</strong> (<code className="mono">launcher-config-preview/v1</code>
                      ): packaged via official <code className="mono">yarn launcher:package</code> for Chain-97 USD
                      Factory <code className="mono">0xBE2A...199d</code>.
                    </span>
                  </li>
                  <li>
                    <span className="check-ok">PKG 2</span>
                    <span>
                      <strong>Standalone Mini App v2 &amp; v3</strong> (<code className="mono">flap.sh/apps/firstcall</code>):
                      packaged via official <code className="mono">yarn app:package</code> (Format-7, 6/6 PC/iPad/H5
                      guest &amp; connected E2E PASS; proposed multi-value <code className="mono">euint64+euint8</code>{" "}
                      &amp; mini-app support on Flap PR #87; ships Sealed Bid Ticket flow inside Flap Mini App v3 today).
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="tour-actions">
              <button
                type="button"
                className="btn"
                onClick={() => selectStep(1, false)}
              >
                ← Back: TaxProcessor Flow
              </button>
              <button
                type="button"
                className="btn btn-active"
                onClick={() => onNavigateTab("workbench")}
              >
                Inspect Flap Widget Workbench →
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onNavigateTab("evidence")}
              >
                Full Evidence Ledger →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Persistent Quick Verification Links */}
      <div className="tour-footer-bar">
        <span className="mono" style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
          Direct Verification Anchors:
        </span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
          <a
            href={settledFlapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tour-link"
          >
            Flap Official Settled Pool ↗
          </a>
          <a
            href={openDemoFlapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="tour-link"
          >
            Flap 40-Day Open Demo ↗
          </a>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onNavigateTab("visibility")}
          >
            Visibility Matrix
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onNavigateTab("evidence")}
          >
            10/10 Sourcify Contracts
          </button>
        </div>
      </div>
    </section>
  );
}
