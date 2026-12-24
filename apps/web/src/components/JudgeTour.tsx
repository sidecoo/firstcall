import { useRef, useState } from "react";
import { formatEther } from "viem";
import { EXPLORER_BASE } from "../engine/chain97";
import { LIVE_DEPLOYMENT, VAULT_PACKAGE_SUMMARY } from "../engine/data";

export type JudgeTargetTab = "simulator" | "workbench" | "visibility" | "evidence";

interface JudgeTourProps {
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
    title: "Live Flap Pool & 0 wei Encrypted Clearing Proof",
    shortLabel: "1. Live Pool & 0 wei Proof",
  },
  {
    id: "tax",
    number: "02",
    duration: "~20s",
    title: "Live Post-Launch Swaps & TaxProcessor.dispatch()",
    shortLabel: "2. Swap & TaxProcessor Flow",
  },
  {
    id: "quorum",
    number: "03",
    duration: "~20s",
    title: "<3 Quorum Zero-Leakage Refund & Format-6 Package",
    shortLabel: "3. <3 Refund & Format-6 ZIP",
  },
];

function shortHex(hex: string | null | undefined, head = 6, tail = 4): string {
  if (!hex) return "—";
  if (hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

function fmtUsd(weiStr: string | undefined, maxDecimals = 6): string {
  if (!weiStr) return "—";
  const num = Number(formatEther(BigInt(weiStr)));
  if (!Number.isFinite(num)) return `${weiStr} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: maxDecimals })} USD`;
}

function fmtTokens(weiStr: string | undefined, symbol: string): string {
  if (!weiStr) return "—";
  const num = Number(formatEther(BigInt(weiStr)));
  if (!Number.isFinite(num)) return `${weiStr} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${symbol}`;
}

export function JudgeTour({ onNavigateTab }: JudgeTourProps) {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const stepRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const taxProof = LIVE_DEPLOYMENT.postLaunchTaxProof;
  const quorumProof = LIVE_DEPLOYMENT.subQuorumFailProof;
  const pkg = VAULT_PACKAGE_SUMMARY;
  const activeStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0]!;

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
            <span>ZERO-WALLET 60-SECOND JUDGE TOUR · BSC TESTNET CHAIN 97</span>
          </div>
          <h2 id="judge-tour-heading" className="card-title">
            Verify Live Flap Pool Launch, Tax Flow &amp; Zero-Leakage Refund in 3 Steps
          </h2>
          <p className="card-desc">
            Every contract address, transaction hash, and clearing figure below was executed on the real official Flap
            Portal (<code className="mono">0x00004210...0000</code>) and Zama fhEVM KMS — inspectable without connecting
            a wallet.
          </p>
        </div>
        <div className="proof-pill-row">
          <span className="badge badge-emerald" data-testid="tour-step-counter">
            STEP {stepIndex + 1} / {TOUR_STEPS.length} · {activeStep.duration}
          </span>
          <span className="badge badge-amber">
            FORMAT-6 ZIP VERIFIED · PREVIEW LINK PENDING
          </span>
        </div>
      </div>

      {/* Accessible Single-Row Stepper Tablist */}
      <div
        role="tablist"
        aria-label="60-second judge verification steps"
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

      {/* Step 1: Live Flap Pool & 0 wei Encrypted Clearing Proof */}
      <div
        role="tabpanel"
        aria-labelledby="tour-tab-pool"
        hidden={activeStep.id !== "pool"}
      >
        {activeStep.id === "pool" && liveRun && (
          <div className="tour-step-body" data-testid="tour-panel-pool">
            <div className="tour-step-head">
              <h3>Step 1 — Live Official Flap Pool &amp; 0 wei Encrypted Clearing Proof</h3>
              <span className="badge badge-emerald">0 WEI SPREAD · LP BURNED TO 0x...dEaD</span>
            </div>
            <p className="tour-lead">
              3 real Zama FHE bids settled at uniform clearing tier <code className="mono">k* = {liveRun.clearingTier}</code>{" "}
              (<code className="mono">p* = {fmtUsd(liveRun.clearingPriceWei)}/lot</code>).{" "}
              <code className="mono">Portal.launchTaxTokenV2</code> deployed vanity token{" "}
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
              with <code className="mono">creatorBuyQuote = 0</code> and exact opening parity.
            </p>

            <div className="table-wrapper">
              <table className="data-table stack-mobile" data-testid="tour-spread-table">
                <caption>
                  Live Chain-97 Clearing-to-Pool Parity Proof (Settled Launcher {shortHex(liveRun.settledLauncher)})
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Check</th>
                    <th scope="col">Live On-Chain Value</th>
                    <th scope="col">Verification Anchor</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">FHE Clearing Price (p*)</th>
                    <td data-label="Live Value" className="mono">
                      {fmtUsd(liveRun.clearingPriceWei)} / lot (k* = {liveRun.clearingTier}, {liveRun.clearingVolumeLots.toLocaleString("en-US")} lots)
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
                    <th scope="row">Opening V2 Pool Reserves</th>
                    <td data-label="Live Value" className="mono">
                      {fmtTokens(liveRun.poolTokenReserveWei, "FCLV")} / {fmtUsd(liveRun.poolQuoteReserveWei)} (50% supply)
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
                    <th scope="row">Opening Spread (|poolPrice - p*|)</th>
                    <td data-label="Live Value" className="mono">
                      <strong>0 wei</strong> · 100% LP burned ({shortHex(liveRun.lpBurnedToDead, 8, 4)} LP to 0x...dEaD)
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
              <h3>Step 2 — Live Post-Launch V2 Swaps &amp; TaxProcessor.dispatch() Flow</h3>
              <span className="badge badge-emerald">CREATOR REVENUE PAID ON-CHAIN</span>
            </div>
            <p className="tour-lead">
              With <code className="mono">creatorBuyQuote = 0</code> and 100% LP burned, creator economics come strictly
              from transparent post-launch tax splits routed through Flap&apos;s{" "}
              <a
                href={`${EXPLORER_BASE}/address/${taxProof.taxProcessor}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link mono"
              >
                TaxProcessor ({shortHex(taxProof.taxProcessor)})
              </a>
              . Live V2 swaps on <code className="mono">FCLV</code> verified deflation burn, tax flush, and automated
              Flap keeper payout.
            </p>

            <div className="outcome-grid" style={{ margin: "10px 0 12px" }}>
              <div className="metric-box">
                <div className="metric-box-label">Live V2 Buy Volume</div>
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
                <div className="metric-box-value">{fmtUsd(taxProof.marketingUsdDeltaWei, 6)}</div>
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
                <div className="metric-box-label">Protocol Fee &amp; Pending</div>
                <div className="metric-box-value">{fmtUsd(taxProof.protocolFeeUsdDeltaWei, 6)}</div>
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
                Next: &lt;3 Quorum Refund &amp; Format-6 ZIP →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Step 3: <3 Quorum Zero-Leakage Refund & Format-6 Package Evidence */}
      <div
        role="tabpanel"
        aria-labelledby="tour-tab-quorum"
        hidden={activeStep.id !== "quorum"}
      >
        {activeStep.id === "quorum" && (
          <div className="tour-step-body" data-testid="tour-panel-quorum">
            <div className="tour-step-head">
              <h3>Step 3 — &lt;3 Quorum Zero-Leakage Refund Receipt &amp; Format-Version 6 Package</h3>
              <span className="badge badge-emerald">KMS 160B ALL-ZERO · 12/12 E2E PASS</span>
            </div>

            <div className="two-col-even" style={{ gap: "14px", marginTop: "8px" }}>
              {quorumProof && (
                <div className="tour-kv-card" data-testid="tour-quorum-receipt">
                  <div className="tour-kv-title">
                    <strong>Live &lt;3 Quorum Counterfactual Abort Receipt</strong>
                    <span className="badge badge-emerald">0-LEAKAGE</span>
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
                    accepted <strong>{quorumProof.fundedBidCount}</strong> oversubscribed FHE bids (
                    {quorumProof.aggregateSubmittedLots.toLocaleString("en-US")} lots &gt;={" "}
                    {quorumProof.supplyLots.toLocaleString("en-US")} supply) — deliberately below the{" "}
                    {quorumProof.quorumRequired}-bidder privacy quorum.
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
                        decrypted <strong>160 bytes of all zeros</strong> (<code className="mono">ok=false, raisedWei=0</code> — real total demand never leaked).
                      </span>
                    </li>
                    <li>
                      <span className="check-ok">100%</span>
                      <span>
                        Entered <code className="mono">{quorumProof.stateName}</code>; bidders reclaimed 100%{" "}
                        <code className="mono">cUSD</code> via{" "}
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
                        </a>
                        .
                      </span>
                    </li>
                  </ul>
                </div>
              )}

              <div className="tour-kv-card" data-testid="tour-format6-evidence">
                <div className="tour-kv-title">
                  <strong>Flap Format-Version {pkg.packageFormatVersion} Verified Package</strong>
                  <span className="badge badge-amber">SUBMITTED · PENDING PREVIEW LINK</span>
                </div>
                <p className="tour-kv-desc">
                  Built with <code className="mono">{pkg.runtimePackageName}@{pkg.runtimePackageVersion}</code>,
                  bound to Chain-{pkg.binding.chainId} USD Factory{" "}
                  <code className="mono">{shortHex(pkg.binding.factoryAddress)}</code> &amp; token{" "}
                  <code className="mono">{shortHex(pkg.binding.tokenAddress)}</code>. Packaged &amp; verified locally
                  for Flap Dev Group review (not yet approved by Flap).
                </p>
                <ul className="checklist">
                  <li>
                    <span className="check-ok">PASS</span>
                    <span>
                      <code className="mono">{pkg.packageFile}</code> ({pkg.bytes.toLocaleString("en-US")} B) · SHA-256{" "}
                      <code className="mono">{shortHex(pkg.sha256, 12, 10)}</code>
                    </span>
                  </li>
                  <li>
                    <span className="check-ok">12/12</span>
                    <span>
                      <code className="mono">vault:check</code> ({pkg.vaultCheck.blocking} blocking /{" "}
                      {pkg.vaultCheck.warning} warning) · <code className="mono">vault:e2e --chain 97</code> (
                      {pkg.vaultE2e.checksPassed}/{pkg.vaultE2e.checksTotal} PC/iPad/H5 PASS) ·{" "}
                      <code className="mono">vault:verify-package</code> PASS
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
