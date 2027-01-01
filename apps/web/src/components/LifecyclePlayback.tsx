import { useEffect, useRef, useState } from "react";
import { formatEther } from "viem";
import { EXPLORER_BASE } from "../engine/chain97";
import { LIVE_DEPLOYMENT } from "../engine/data";
import type { LiveReceiptVerificationReport } from "../engine/verifyLaunch";
import type { JudgeTargetTab } from "./JudgeTour";

interface LifecyclePlaybackProps {
  verification: LiveReceiptVerificationReport;
  liveUsdFactoryCount: number | null;
  liveBnbFactoryCount: number | null;
  onVerifyLive: () => void;
  onStartGuestBid: () => void;
  onNavigateTab?: (tab: JudgeTargetTab) => void;
}

type PlaybackRunId = "fcrl" | "fclv" | "fcbn";

interface StageStep {
  code: string;
  title: string;
  durationHint: string;
  detail: string;
  txHash?: string;
  anchorLabel?: string;
  anchorUrl?: string;
}

function shortHex(hex: string | null | undefined, head = 6, tail = 4): string {
  if (!hex) return "—";
  if (hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

function fmtUsd(wei: bigint | string | undefined, maxDecimals = 6): string {
  if (wei === undefined) return "—";
  const bi = typeof wei === "string" ? BigInt(wei) : wei;
  const n = Number(formatEther(bi));
  if (!Number.isFinite(n)) return `${bi.toString()} wei`;
  return `${n.toLocaleString("en-US", { maximumFractionDigits: maxDecimals })} USD`;
}

export function LifecyclePlayback({
  verification,
  liveUsdFactoryCount,
  liveBnbFactoryCount,
  onVerifyLive,
  onStartGuestBid,
  onNavigateTab,
}: LifecyclePlaybackProps) {
  const mr = LIVE_DEPLOYMENT.marginalRationingProof;
  const fclv = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const bnb = LIVE_DEPLOYMENT.liveBnbFactoryProof;

  const availableRuns: Array<{ id: PlaybackRunId; label: string; tag: string }> = [
    ...(mr
      ? [{ id: "fcrl" as const, label: "FCRL · 6-Wallet Marginal Rationing (USD)", tag: "EIP-712 + 0 WEI" }]
      : []),
    ...(fclv
      ? [{ id: "fclv" as const, label: "FCLV · Settled Pool + Tax Flow (USD)", tag: "0 WEI + TAX" }]
      : []),
    ...(bnb
      ? [{ id: "fcbn" as const, label: "FCBN · Native BNB Factory (cWBNB)", tag: "BNB COUNT >= 1" }]
      : []),
  ];

  const [selectedRun, setSelectedRun] = useState<PlaybackRunId>(mr ? "fcrl" : "fclv");
  const [activeStage, setActiveStage] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const runTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const stages: StageStep[] = (() => {
    if (selectedRun === "fcrl" && mr) {
      return [
        {
          code: "01",
          title: "Portal.newLauncher + Early 0x7777 Salt Lock",
          durationHint: "T+0:00",
          detail: `USD Factory cloned ${shortHex(mr.launcher)} via official Flap Portal v1.3.0 and pre-locked vanity 0x7777 token ${shortHex(mr.launchedToken)} before bids opened.`,
          txHash: mr.txs.lockSaltEarly,
          anchorLabel: "Open on Flap ↗",
          anchorUrl: `https://abc.flap.sh/launcher/${mr.launcher}?chain=bnb-testnet`,
        },
        {
          code: "02",
          title: "6 Independent Zama FHE Bids (4 Price Tiers)",
          durationHint: "T+0:20–2:10",
          detail:
            "6 wallets submitted encrypted (q, L) orders across tiers L=12, 9, 6, 2 (priority 1,600 lots + marginal tier L=6 demand 2,800 lots competing for 1,400 remaining lots + 1 outbid order). Gas delta stayed uniform across tiers.",
          txHash: mr.txs.submitBuy_2,
        },
        {
          code: "03",
          title: "6x Homomorphic clearStep + Zama KMS settle()",
          durationHint: "T+2:15–2:45",
          detail: `6 bounded FHE passes (<= 14.71M HCU) solved uniform clearing tier k*=${mr.clearingTier} (${fmtUsd(mr.clearingPriceWei)}/lot), buyersRationed=true (50% marginal fill), raising ${fmtUsd(mr.raisedWei, 3)}.`,
          txHash: mr.txs.settle,
        },
        {
          code: "04",
          title: "KMS Unwrap -> Portal.launchTaxTokenV2 (0 wei Spread)",
          durationHint: "T+2:50",
          detail: `Unwrapped exact raised quote and launched vanity token ${shortHex(mr.launchedToken)} + PancakeSwap V2 pool ${shortHex(mr.launchedPool)} with 300M FCRL / ${fmtUsd(mr.poolQuoteReserveWei, 3)} (${verification.marginalRationing?.parity.spreadPerLotWei.toString() ?? mr.openingSpreadPerLotWei} wei spread) and 100% distributable LP burned to 0x...dEaD.`,
          txHash: mr.txs.executeLaunchTaxTokenV2,
        },
        {
          code: "05",
          title: "Permissionless Rationed Claims (3x Batch-2 Txs)",
          durationHint: "T+3:00",
          detail:
            "Claimed all 6 encrypted receipts in 3 rationed-safe batches ([0,1], [2,3], [4,5], each <= 14.84M HCU), distributing 300M confidential cFCRL tokens and exact cUSD refunds.",
          txHash: mr.txs.claim_2_3,
        },
        {
          code: "06",
          title: "Real Zama KMS EIP-712 User Decryption Proof",
          durationHint: "Verified",
          detail:
            "All 6 bidders signed EIP-712 user-decryption requests against Zama KMS: #0/#1 verified 900/700 full fills, #2/#3/#4 verified exact 50% marginal fills (600/500/300 lots) + partial refunds, and #5 verified 0 tokens + 100% cUSD refund.",
          txHash: mr.txs.withdrawCredits,
        },
      ];
    }

    if (selectedRun === "fcbn" && bnb) {
      return [
        {
          code: "01",
          title: "BNB Factory Clone (launcherCount: 0 -> 1)",
          durationHint: "T+0:00",
          detail: `Native BNB Factory (${shortHex(bnb.factory)}) deployed Launcher ${shortHex(bnb.launcher)} on official Flap Portal v1.3.0 with 2.5 tBNB ($1,500) Portal floor.`,
          txHash: bnb.txs.createLauncher,
          anchorLabel: "Open on Flap ↗",
          anchorUrl: `https://abc.flap.sh/launcher/${bnb.launcher}?chain=bnb-testnet`,
        },
        {
          code: "02",
          title: "Pre-Lock 0x7777 Vanity Salt on BNB Launcher",
          durationHint: "T+0:10",
          detail: `Creator called lockSaltEarly() predicting ${shortHex(bnb.predictedToken)} (ends in 7777) and verified Portal.getSaltLock() ownership.`,
          txHash: bnb.txs.lockSaltEarly,
        },
        {
          code: "03",
          title: "ConfidentialWBNB.wrapNative + 3 Live FHE Bids",
          durationHint: "T+0:20–1:30",
          detail:
            "3 wallets wrapped real native tBNB into cWBNB (rate 1e12), authorized the BNB Launcher as ERC-7984 operator, and broadcast 3 real Zama FHE ciphertext submitBuy orders.",
          txHash: bnb.txs.submitBuy_0,
        },
        {
          code: "04",
          title: "6x clearStep + Zama KMS Sub-Floor Mask (160B Zeros)",
          durationHint: "T+2:10",
          detail:
            "With 3 funded bids intentionally below Flap Portal's 2.5 tBNB create floor, KMS settle() emitted 160 bytes of all zeros (ok=false, raisedWei=0) and entered REFUNDING — zero demand leaked.",
          txHash: bnb.txs.settle,
        },
        {
          code: "05",
          title: "100% Lossless cWBNB claimRefund (0, 1, 2)",
          durationHint: "T+2:30",
          detail:
            "Permissionless claimRefund restored 100% of escrowed cWBNB principal to all 3 bidders while deployer reclaimed execution bond + keeper fees via withdraw().",
          txHash: bnb.txs.claimRefund_0,
        },
        {
          code: "06",
          title: "EIP-712 User Decryption Verified 100% cWBNB Recovery",
          durationHint: "Verified",
          detail:
            "All 3 bidders decrypted their cWBNB balances via Zama KMS EIP-712 confirming exact 0.001 tBNB (1,000 raw) recovery. Full 3.0 BNB V2 pool opening (0x16f1...7777) is verified in FirstcallFork.t.sol.",
          txHash: bnb.txs.withdrawCredits,
        },
      ];
    }

    return fclv
      ? [
          {
            code: "01",
            title: "Portal.newLauncher + Early 0x7777 Salt Lock",
            durationHint: "T+0:00",
            detail: `USD Factory cloned ${shortHex(fclv.settledLauncher)} and pre-locked vanity token ${shortHex(fclv.launchedToken)} before subscriptions opened.`,
            txHash: fclv.txs.lockSaltEarly,
            anchorLabel: "Open on Flap ↗",
            anchorUrl: `https://abc.flap.sh/launcher/${fclv.settledLauncher}?chain=bnb-testnet`,
          },
          {
            code: "02",
            title: "3 Real Zama FHE Bids (Uniform Gas Topology)",
            durationHint: "T+0:30–1:40",
            detail:
              "3 funded wallets encrypted (q, L) with @zama-fhe/sdk and submitted ciphertext bids with <= 24 gas warm variance and identical 242-log fingerprints.",
            txHash: fclv.txs.submitBuy_0,
          },
          {
            code: "03",
            title: "6x clearStep + Zama KMS settle() (k*=5)",
            durationHint: "T+2:10",
            detail: `Cleared 3,000 lots at uniform price ${fmtUsd(fclv.clearingPriceWei)}/lot, raising ${fmtUsd(fclv.raisedWei, 3)}.`,
            txHash: fclv.txs.settle,
          },
          {
            code: "04",
            title: "Portal.launchTaxTokenV2 + 0 wei Pool Parity",
            durationHint: "T+2:40",
            detail: `Launched FCLV (${shortHex(fclv.launchedToken)}) + PancakeSwap V2 pool (${shortHex(fclv.launchedPool)}) at ${verification.parity?.spreadPerLotWei.toString() ?? "0"} wei opening spread and burned 100% distributable LP.`,
            txHash: fclv.launchTxHash,
          },
          {
            code: "05",
            title: "Permissionless Claims + Confidential Transfer + disclose()",
            durationHint: "T+2:55",
            detail: `Delivered encrypted cFCLV balances, executed confidentialTransfer to Fresh Wallet B (${shortHex(fclv.freshRecipientB)}), and proved selective auditor ACL via disclose().`,
            txHash: fclv.txs.confidentialTransferToFreshB,
          },
          {
            code: "06",
            title: "Post-Launch V2 Swaps + Flap TaxProcessor Auto-Dispatch",
            durationHint: "Verified",
            detail:
              "Live Testnet USD swaps flushed 1,233,721.66 FCLV burn + 24.322697 USD creator MARKETING + 2.560284 USD Flap protocol fee via Flap's permissionless keeper.",
            txHash: LIVE_DEPLOYMENT.postLaunchTaxProof?.txs.taxProcessorDispatch,
          },
        ]
      : [];
  })();

  useEffect(() => {
    setActiveStage(0);
    setIsPlaying(false);
  }, [selectedRun]);

  useEffect(() => {
    if (!isPlaying || stages.length === 0) return;
    const id = window.setInterval(() => {
      setActiveStage((prev) => {
        if (prev >= stages.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 2200);
    return () => window.clearInterval(id);
  }, [isPlaying, stages.length]);

  const currentStage = stages[activeStage] ?? stages[0];
  const usdCountDisplay = liveUsdFactoryCount ?? LIVE_DEPLOYMENT.liveSanityChecks.usdFactoryLauncherCount ?? 3;
  const bnbCountDisplay = liveBnbFactoryCount ?? LIVE_DEPLOYMENT.liveSanityChecks.launcherCount ?? 0;

  const selectRunByIndex = (idx: number, focus = false) => {
    const next = availableRuns[(idx + availableRuns.length) % availableRuns.length];
    if (!next) return;
    setSelectedRun(next.id);
    if (focus) {
      const btn = runTabRefs.current[(idx + availableRuns.length) % availableRuns.length];
      btn?.focus();
      btn?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  return (
    <section
      className="card playback-card"
      aria-labelledby="lifecycle-playback-heading"
      data-testid="lifecycle-playback"
    >
      <div className="card-header">
        <div>
          <div className="tour-eyebrow">
            <span className="brand-dot" aria-hidden="true" />
            <span>FULL END-TO-END LIFECYCLE PLAYBACK &amp; LIVE CHAIN-97 VERIFIER</span>
          </div>
          <h2 id="lifecycle-playback-heading" className="card-title">
            3-Minute Fast-Round Lifecycle Proof — Bid, Clear, Unwrap, Launch &amp; Decrypt on Chain 97
          </h2>
          <p className="card-desc">
            Why our live demo splits into two complementary surfaces: judges place a{" "}
            <strong>real 19.8s zero-wallet FHE bid</strong> immediately into the 40-day Open Launcher (
            <code className="mono">0xA2Bb...6749</code>) without waiting for a countdown, and can step through or
            RPC-verify complete <strong>3-minute settled rounds</strong> (including 6-wallet marginal pro-rata
            rationing with real EIP-712 KMS decryption and both USD + BNB factories) right below.
          </p>
        </div>

        <div className="proof-pill-row" data-testid="dual-factory-counts">
          <span className="badge badge-emerald">USD FACTORY: {usdCountDisplay} LAUNCHERS</span>
          <span className="badge badge-emerald">
            BNB FACTORY: {bnbCountDisplay} LAUNCHER{bnbCountDisplay === 1 ? "" : "S"}
          </span>
          <button
            type="button"
            className="btn btn-active"
            onClick={onVerifyLive}
            disabled={verification.status === "verifying"}
            data-testid="playback-verify-rpc-btn"
          >
            {verification.status === "verifying"
              ? "Recomputing Spread..."
              : verification.status === "verified"
                ? "Verified 0 wei Spread (Live RPC)"
                : "Verify All Chain-97 Pools Live"}
          </button>
        </div>
      </div>

      {/* 15-Second Judge 3-Pillar Fast Strip */}
      <div className="fast-strip-grid" aria-label="15-second judge verification overview">
        <div className="fast-strip-item">
          <span className="fast-strip-num">01</span>
          <div>
            <strong>19.8s Zero-Wallet FHE Bid</strong>
            <p>
              Ephemeral burner + gas faucet + browser WASM proof → real <code className="mono">submitBuy</code> on
              Chain 97 (verified <code className="mono">0x74ab...97bf</code>).
            </p>
          </div>
          <button type="button" className="btn btn-amber" onClick={onStartGuestBid}>
            Try Bid ↑
          </button>
        </div>

        <div className="fast-strip-item">
          <span className="fast-strip-num">02</span>
          <div>
            <strong>Live 0 wei Opening Spread Proof</strong>
            <p>
              {mr
                ? "2 settled Flap V2 pools (FCLV + 6-wallet rationed FCRL) + live BNB Factory proof verified directly via Chain-97 RPC."
                : "Settled Flap V2 pool FCLV verified directly via Chain-97 opening Sync reserves (0 wei nominal spread)."}
            </p>
          </div>
          <button type="button" className="btn" onClick={onVerifyLive} disabled={verification.status === "verifying"}>
            Recompute
          </button>
        </div>

        <div className="fast-strip-item">
          <span className="fast-strip-num">03</span>
          <div>
            <strong>Dual Official Flap UI Packages</strong>
            <p>
              <code className="mono">launcher-config-preview/v1</code> + Format-7 Mini App v2 (
              <code className="mono">app:e2e 6/6</code> PASS, submitted in Flap Dev Group).
            </p>
          </div>
          <button type="button" className="btn" onClick={() => onNavigateTab?.("workbench")}>
            Inspect UI →
          </button>
        </div>
      </div>

      {/* Single-Row Accessible Run Selector Tablist */}
      <div className="playback-tabs-bar">
        <div role="tablist" aria-label="Live Chain-97 execution runs" className="tour-step-tabs" style={{ marginBottom: 0 }}>
          {availableRuns.map((run, index) => {
            const selected = run.id === selectedRun;
            return (
              <button
                key={run.id}
                ref={(el) => {
                  runTabRefs.current[index] = el;
                }}
                id={`playback-tab-${run.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className="tour-step-tab"
                onClick={() => selectRunByIndex(index, false)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") {
                    e.preventDefault();
                    selectRunByIndex(index + 1, true);
                  } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    selectRunByIndex(index - 1, true);
                  }
                }}
              >
                <span>{run.label}</span>
                <span className="tour-step-time">{run.tag}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-amber"
            onClick={() => {
              if (isPlaying) {
                setIsPlaying(false);
              } else {
                if (activeStage >= stages.length - 1) setActiveStage(0);
                setIsPlaying(true);
              }
            }}
            data-testid="playback-toggle-btn"
          >
            {isPlaying ? "Pause Playback" : "Play 6-Stage Proof ▶"}
          </button>
        </div>
      </div>

      {/* Interactive 6-Stage Timeline Stepper */}
      <ol className="playback-stepper" aria-label="Lifecycle stages">
        {stages.map((st, idx) => {
          const isCurrent = idx === activeStage;
          const isDone = idx < activeStage;
          return (
            <li key={st.code} className={`playback-step ${isCurrent ? "is-current" : ""} ${isDone ? "is-done" : ""}`}>
              <button
                type="button"
                className="playback-step-btn"
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => {
                  setIsPlaying(false);
                  setActiveStage(idx);
                }}
              >
                <span className="playback-step-code">{st.code}</span>
                <span className="playback-step-title">{st.title}</span>
                <span className="playback-step-time">{st.durationHint}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {currentStage && (
        <div className="callout callout-emerald playback-detail-box" data-testid="playback-stage-detail">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <strong>
              Stage {currentStage.code} / {String(stages.length).padStart(2, "0")} — {currentStage.title}
            </strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
              {currentStage.txHash && (
                <a
                  href={`${EXPLORER_BASE}/tx/${currentStage.txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tour-link mono"
                >
                  Chain-97 Tx {shortHex(currentStage.txHash, 10, 6)} ↗
                </a>
              )}
              {currentStage.anchorUrl && currentStage.anchorLabel && (
                <a
                  href={currentStage.anchorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tour-link"
                >
                  {currentStage.anchorLabel}
                </a>
              )}
            </div>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: "0.84rem" }}>{currentStage.detail}</p>
        </div>
      )}

      {/* Run-Specific Proof Table: 6-Wallet Marginal Rationing EIP-712 Decrypted Receipts */}
      {selectedRun === "fcrl" && mr && (
        <div style={{ marginTop: "14px" }} data-testid="marginal-rationing-table-section">
          <div className="outcome-grid" style={{ marginBottom: "12px" }}>
            <div className="metric-box">
              <div className="metric-box-label">Clearing Tier &amp; Price</div>
              <div className="metric-box-value">k* = {mr.clearingTier} · {fmtUsd(mr.clearingPriceWei)}</div>
              <div className="metric-box-sub">buyersRationed = true ({mr.marginalQuotaLots} / {mr.marginalDemandLots} = 50% marginal fill)</div>
            </div>
            <div className="metric-box">
              <div className="metric-box-label">Launched 0x7777 Token (FCRL)</div>
              <div className="metric-box-value">
                <a
                  href={`${EXPLORER_BASE}/address/${mr.launchedToken}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tour-link mono"
                >
                  {shortHex(mr.launchedToken)} ↗
                </a>
              </div>
              <div className="metric-box-sub">
                V2 Pool{" "}
                <a
                  href={`${EXPLORER_BASE}/address/${mr.launchedPool}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tour-link mono"
                >
                  {shortHex(mr.launchedPool)} ↗
                </a>{" "}
                · Raised {fmtUsd(mr.raisedWei, 3)}
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-box-label">Opening Pool Spread</div>
              <div className="metric-box-value">
                {verification.marginalRationing
                  ? `${verification.marginalRationing.parity.spreadPerLotWei.toString()} wei (Live RPC)`
                  : `${mr.openingSpreadPerLotWei} wei (Recorded)`}
              </div>
              <div className="metric-box-sub">
                100% distributable LP burned to 0x...dEaD (blk #{mr.executeBlock})
              </div>
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="mr-eip712-caption"
            className="table-wrapper"
          >
            <table className="data-table stack-mobile">
              <caption id="mr-eip712-caption">
                Live Chain-97 6-Wallet Marginal Rationing — Zama KMS EIP-712 User-Decrypted Receipts (Launcher{" "}
                {shortHex(mr.launcher)})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Role</th>
                  <th scope="col" className="align-right">Submitted</th>
                  <th scope="col" className="align-right">EIP-712 Fill</th>
                  <th scope="col" className="align-right">cFCRL Delivered</th>
                  <th scope="col" className="align-right">cUSD Refund</th>
                  <th scope="col">submitBuy Tx</th>
                </tr>
              </thead>
              <tbody>
                {mr.eip712UserDecryptedOrders.map((row) => (
                  <tr key={row.orderId} className={row.role.includes("Marginal") ? "row-highlight" : undefined}>
                    <th scope="row" className="mono">
                      #{row.orderId} ({shortHex(row.bidder)})
                    </th>
                    <td data-label="Role">{row.role}</td>
                    <td data-label="Submitted" className="align-right num">
                      {row.submittedLots.toLocaleString("en-US")} @ L={row.submittedTier}
                    </td>
                    <td data-label="EIP-712 Fill" className="align-right num">
                      <strong>{row.decryptedFillLots.toLocaleString("en-US")} lots</strong>
                    </td>
                    <td data-label="cFCRL Delivered" className="align-right num">
                      {Number(row.decryptedDeliveredTokens).toLocaleString("en-US")} FCRL
                    </td>
                    <td data-label="cUSD Refund" className="align-right num">
                      {fmtUsd(row.decryptedRefundWei, 3)}
                    </td>
                    <td data-label="submitBuy Tx" className="mono">
                      <a
                        href={`${EXPLORER_BASE}/tx/${row.submitTxHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tour-link"
                      >
                        {shortHex(row.submitTxHash, 8, 6)} ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Run-Specific Proof Table: Native BNB Factory Live Proof */}
      {selectedRun === "fcbn" && bnb && (
        <div style={{ marginTop: "14px" }} data-testid="bnb-factory-proof-section">
          <div className="callout" style={{ marginBottom: "12px", fontSize: "0.82rem" }}>
            <strong>Dual-Factory Honesty &amp; Scope:</strong> {bnb.scopeNote}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="bnb-eip712-caption"
            className="table-wrapper"
          >
            <table className="data-table stack-mobile">
              <caption id="bnb-eip712-caption">
                Live Chain-97 BNB Factory Proof (Factory {shortHex(bnb.factory)}, launcherCount ={" "}
                {bnb.factoryLauncherCount}, Launcher {shortHex(bnb.launcher)})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Wrapped cWBNB</th>
                  <th scope="col">submitBuy Tx (Chain 97)</th>
                  <th scope="col">claimRefund Tx</th>
                  <th scope="col" className="align-right">EIP-712 Recovered cWBNB</th>
                </tr>
              </thead>
              <tbody>
                {bnb.eip712RecoveredBidders.map((row) => (
                  <tr key={row.orderId}>
                    <th scope="row" className="mono">
                      #{row.orderId} ({shortHex(row.bidder)})
                    </th>
                    <td data-label="Wrapped" className="num">
                      {formatEther(BigInt(row.wrappedWei))} tBNB
                    </td>
                    <td data-label="submitBuy Tx" className="mono">
                      <a
                        href={`${EXPLORER_BASE}/tx/${row.submitTxHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tour-link"
                      >
                        {shortHex(row.submitTxHash, 8, 6)} (blk #{row.submitBlock}) ↗
                      </a>
                    </td>
                    <td data-label="claimRefund Tx" className="mono">
                      <a
                        href={`${EXPLORER_BASE}/tx/${row.claimRefundTxHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tour-link"
                      >
                        {shortHex(row.claimRefundTxHash, 8, 6)} ↗
                      </a>
                    </td>
                    <td data-label="Recovered cWBNB" className="align-right num">
                      <strong>{formatEther(BigInt(row.decryptedRecoveredCWbnbWei))} cWBNB (100%)</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
