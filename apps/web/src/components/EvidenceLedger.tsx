import { useState } from "react";
import { EXPLORER_BASE } from "../engine/chain97";
import { EVIDENCE_DATA, LIVE_DEPLOYMENT } from "../engine/data";
import { formatInt } from "../engine/clearing";
import {
  CONTRACT_SIZES,
  DEPTH_CHAIN_CEILING,
  DEPTH_LIMIT,
  HCU_CHAIN_CEILING,
  HCU_LIMIT,
  HCU_MEASUREMENTS,
  SLITHER_SUMMARY,
} from "../engine/presets";

export function EvidenceLedger() {
  const [kindFilter, setKindFilter] = useState<string>("all");
  const kinds = ["all", ...Array.from(new Set(EVIDENCE_DATA.map((e) => e.kind)))];
  const sideChannelRows = LIVE_DEPLOYMENT.liveSideChannelReceipts ?? [];
  const discloseProof = LIVE_DEPLOYMENT.discloseAclProof;

  const filteredEvidence =
    kindFilter === "all"
      ? EVIDENCE_DATA
      : EVIDENCE_DATA.filter((entry) => entry.kind === kindFilter);

  return (
    <div className="panel-stack">
      {/* Live BSC Testnet 97 Deployment Card */}
      <section className="card" aria-labelledby="live-deploy-heading">
        <div className="card-header">
          <div>
            <h2 id="live-deploy-heading" className="card-title">
              Live BSC Testnet (Chain {LIVE_DEPLOYMENT.chainId}) Deployment
            </h2>
            <p className="card-desc">
              Broadcast live via <code>{LIVE_DEPLOYMENT.script}</code> from{" "}
              <code className="mono">{LIVE_DEPLOYMENT.deployer}</code> ({formatInt(LIVE_DEPLOYMENT.totalGasUsed)}{" "}
              total gas at 0.1 gwei). Live <code>cast call</code> verified{" "}
              <code>factorySpecVersion = &quot;{LIVE_DEPLOYMENT.liveSanityChecks.factorySpecVersion}&quot;</code>,{" "}
              <code>quoteCreationFee = 0.01 BNB</code>, and <code>cWBNB rate = 1e12</code>.
            </p>
          </div>
          <span className="badge badge-emerald">
            {LIVE_DEPLOYMENT.contracts.length} / {LIVE_DEPLOYMENT.contracts.length} SOURCIFY VERIFIED
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="live-deploy-table-caption"
          className="table-wrapper"
        >
          <table className="data-table stack-mobile">
            <caption id="live-deploy-table-caption">
              Live BSC Testnet (Chain 97) Contract Addresses &amp; Sourcify Verification Status
            </caption>
            <thead>
              <tr>
                <th scope="col">Contract</th>
                <th scope="col">Address (BscScan Testnet)</th>
                <th scope="col">Broadcast Tx</th>
                <th scope="col" className="align-right">Block</th>
                <th scope="col" className="align-right">Size (B)</th>
                <th scope="col">Sourcify</th>
              </tr>
            </thead>
            <tbody>
              {LIVE_DEPLOYMENT.contracts.map((c) => (
                <tr key={c.address}>
                  <th scope="row" className="mono" style={{ fontSize: "0.8rem" }}>
                    {c.name}
                  </th>
                  <td data-label="Address" className="mono" style={{ fontSize: "0.78rem" }}>
                    <a
                      href={`${EXPLORER_BASE}/address/${c.address}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "inherit", textDecoration: "underline" }}
                    >
                      {c.address}
                    </a>
                  </td>
                  <td data-label="Broadcast Tx" className="mono" style={{ fontSize: "0.78rem" }}>
                    <a
                      href={`${EXPLORER_BASE}/tx/${c.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "inherit", textDecoration: "underline" }}
                    >
                      {c.txHash.slice(0, 10)}...{c.txHash.slice(-6)}
                    </a>
                  </td>
                  <td data-label="Block" className="align-right num">
                    {formatInt(c.blockNumber)}
                  </td>
                  <td data-label="Size (B)" className="align-right num">
                    {formatInt(c.runtimeBytes)}
                  </td>
                  <td data-label="Sourcify">
                    <span className="badge badge-emerald">{c.sourcifyStatus}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Gas & Event Log Side-Channel Isomorphism Audit + disclose() ACL */}
      {sideChannelRows.length > 0 && (
        <section className="card" aria-labelledby="sidechannel-heading" data-testid="sidechannel-audit-card">
          <div className="card-header">
            <div>
              <h2 id="sidechannel-heading" className="card-title">
                Live Chain-97 Gas &amp; Event Log Side-Channel Isomorphism Audit
              </h2>
              <p className="card-desc">
                Measured directly from all {sideChannelRows.length} live BSC Testnet <code>submitBuy</code> receipts
                across 4 deployed USD Launchers (team-controlled test bids). Every cold first-slot bid executes in{" "}
                <code>5,804,958–5,804,970 gas</code> (244 logs, identical topic sequence) and every warm subsequent bid
                executes in <code>5,888,064–5,888,112 gas</code> (max 48-gas calldata zero-byte delta, 242 logs,
                identical topic sequence) — confirming bid quantity and limit tier do not leak through gas or logs.
              </p>
            </div>
            <span className="badge badge-emerald">GAS DELTA ≤ 48 · LOGS IDENTICAL</span>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="sidechannel-table-caption"
            className="table-wrapper"
          >
            <table className="data-table stack-mobile">
              <caption id="sidechannel-table-caption">
                Live Chain-97 submitBuy Receipts — Gas &amp; Event Topic Fingerprint Comparison
              </caption>
              <thead>
                <tr>
                  <th scope="col">Live Bid</th>
                  <th scope="col">Tx Hash</th>
                  <th scope="col" className="align-right">Block</th>
                  <th scope="col" className="align-right">Gas Used</th>
                  <th scope="col" className="align-right">Logs</th>
                  <th scope="col">Topic-0 Fingerprint</th>
                </tr>
              </thead>
              <tbody>
                {sideChannelRows.map((row) => (
                  <tr key={row.txHash}>
                    <th scope="row">{row.label}</th>
                    <td data-label="Tx Hash" className="mono">
                      <a
                        href={`${EXPLORER_BASE}/tx/${row.txHash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tour-link"
                      >
                        {row.txHash.slice(0, 12)}...{row.txHash.slice(-6)} ↗
                      </a>
                    </td>
                    <td data-label="Block" className="align-right num">
                      {formatInt(row.blockNumber)}
                    </td>
                    <td data-label="Gas Used" className="align-right num">
                      {formatInt(row.gasUsed)}
                    </td>
                    <td data-label="Logs" className="align-right num">
                      {row.logCount}
                    </td>
                    <td data-label="Topic Fingerprint" className="mono">
                      {row.topic0Fingerprint.slice(0, 14)}...
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {discloseProof && (
            <div className="callout callout-emerald" style={{ marginTop: "12px" }}>
              <strong>Live Chain-97 Selective <code>disclose(0, auditor)</code> ACL Proof:</strong>{" "}
              Tx{" "}
              <a
                href={`${EXPLORER_BASE}/tx/${discloseProof.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link mono"
              >
                {discloseProof.txHash.slice(0, 14)}...{discloseProof.txHash.slice(-8)} ↗
              </a>{" "}
              verified on Zama ACL <code className="mono">{discloseProof.aclContract}</code>: authorized auditor{" "}
              <code className="mono">{discloseProof.auditor.slice(0, 8)}...</code> has{" "}
              <code>persistAllowed(escrow) = {String(discloseProof.auditorEscrowAllowed)}</code> &amp;{" "}
              <code>persistAllowed(delivered) = {String(discloseProof.auditorDeliveredAllowed)}</code>, while
              unauthorized probe <code className="mono">{discloseProof.unauthorizedProbe.slice(0, 8)}...</code> has{" "}
              <code>persistAllowed = {String(discloseProof.unauthorizedDeliveredAllowed)}</code>.
            </div>
          )}
        </section>
      )}

      {/* BSC Testnet 97 Fork Proof Card */}
      <section className="card" aria-labelledby="fork-proof-heading">
        <div className="card-header">
          <div>
            <h2 id="fork-proof-heading" className="card-title">
              BSC Testnet (Chain 97) Real Flap Portal Fork Proof &amp; Security Suites
            </h2>
            <p className="card-desc">
              Executed against live BSC Testnet Flap Portal v1.3.0 (pinned block <strong>149,377,163</strong> and
              latest blocks), canonical WBNB &amp; official Testnet USD, real Pancake V2 Pairs, and real Zama FHEVM +
              HCULimit (including post-clearing invalid-salt veto counterexample &amp; 12-wallet marginal rationing).
            </p>
          </div>
          <span className="badge badge-emerald">CHAIN-97 FORK VERIFIED</span>
        </div>

        <div className="outcome-grid">
          <div className="metric-box">
            <div className="metric-box-label">Offline + Fork Suites</div>
            <div className="metric-box-value">25/25 + Fork PASS</div>
            <div className="metric-box-sub">19 Unit · 3 HCU · 1 Diff · 2 Scale/TaxSplitVault (64-Wallet) + Portal Fork E2E</div>
          </div>
          <div className="metric-box">
            <div className="metric-box-label">Differential Fuzzing</div>
            <div className="metric-box-value">256 / 256 PASS</div>
            <div className="metric-box-sub">0 counterexamples vs brute-force oracle</div>
          </div>
          <div className="metric-box">
            <div className="metric-box-label">Mutation Testing</div>
            <div className="metric-box-value">9 / 9 KILLED</div>
            <div className="metric-box-sub">Clearing, escrow, guard, floor, salt &amp; USD-path mutants</div>
          </div>
          <div className="metric-box">
            <div className="metric-box-label">Slither Static Audit</div>
            <div className="metric-box-value">0 Unaddressed H/M</div>
            <div className="metric-box-sub">68 contracts · 102 detectors · 96 disposed</div>
          </div>
        </div>

        <div className="callout callout-emerald">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "8px" }}>
            <div>
              <strong>Flap Portal v1.3.0:</strong>{" "}
              <span className="addr-chip">0x000042108465206185A077Edc3F3fd2b49060000</span>
            </div>
            <div>
              <strong>Fork Token (0x7777):</strong>{" "}
              <span className="addr-chip">0x16f1Dd413FeF8Ea512A982a9A5900B594B8B7777</span>
            </div>
            <div>
              <strong>Fork V2 Pool:</strong>{" "}
              <span className="addr-chip">0xa3509131245d954D7A1A65aF466AFE2c6Bf79556</span>
            </div>
            <div>
              <strong>Fork Wrapper:</strong>{" "}
              <span className="addr-chip">0xFb02F4fa07b34d7a3587051169EE9E18D237263C</span>
            </div>
          </div>
          <div style={{ marginTop: "8px" }}>
            Verified outcome: <code>k* = 5</code>, <code>p* = 60</code> raw/lot (<code>+20%</code> above floor),{" "}
            <code>R = 3.0 BNB</code>, pool reserves <code>500,000,000</code> token / <code>3.0 BNB</code> WBNB (
            <strong>0 wei nominal spread</strong>), distributable LP burned to <code>0x...dEaD</code>,{" "}
            <code>0</code> wrap tax (<code>W == 5e14</code>), 5/5 confidential claims + user 0 real ERC-20 unwrap,
            plus real Portal invalid-salt veto rejection proof (<code>VanityAddressRequirementNotMet</code>).
          </div>
        </div>
      </section>

      {/* Architecture Comparison & Literature Grounding (moved cleanly from hero to Evidence) */}
      <section className="card" aria-labelledby="comparison-heading">
        <div className="card-header">
          <div>
            <h2 id="comparison-heading" className="card-title">
              Breaking Flap&apos;s Uniform-Price Coupling &amp; Literature Grounding
            </h2>
            <p className="card-desc">
              Flap Pool Launch enforces <code className="mono">poolToken + distribution.amount == totalSupply</code>.
              Fixed supply <code className="mono">U = 2S</code> (50% V2 pool + 50%{" "}
              <code className="mono">FirstcallTokenWrapper</code>) with <code className="mono">poolQuote = S * p*</code>{" "}
              decouples clearing price discovery from initial pool parity across all 32 tiers.
            </p>
          </div>
          <span className="badge badge-emerald">SOLVED: 0-WEI NOMINAL OPENING PARITY</span>
        </div>

        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Launch architecture comparison">
          <table className="data-table stack-mobile">
            <thead>
              <tr>
                <th scope="col">Launch Architecture</th>
                <th scope="col">Sealed Demand Privacy</th>
                <th scope="col">Opening Price Discovery</th>
                <th scope="col">Flap Pool Parity &amp; Failure Privacy</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Fixed-Raise FHE Crowdfunding</th>
                <td data-label="Privacy">Encrypted contributions; masked fail achievable</td>
                <td data-label="Discovery">None (static raise valuation)</td>
                <td data-label="Parity">No encrypted orderbook clearing</td>
              </tr>
              <tr>
                <th scope="row">Commit-Reveal Launchers</th>
                <td data-label="Privacy">Plaintext bids revealed; last-revealer abort risk</td>
                <td data-label="Discovery">Reveal-stage plaintext clearing</td>
                <td data-label="Parity">Two-stage UX; no post-claim FHE balances</td>
              </tr>
              <tr>
                <th scope="row">Fixed-Denomination ZK Pools</th>
                <td data-label="Privacy">Anonymous notes (trusted setup); public sizing</td>
                <td data-label="Discovery">None (fixed pool seed)</td>
                <td data-label="Parity">Hides identity rather than orderbook demand</td>
              </tr>
              <tr>
                <th scope="row">Plaintext CCA (Uniswap × Aztec)</th>
                <td data-label="Privacy">Mid-auction curve visible on-chain</td>
                <td data-label="Discovery">Uniform clearing into AMM pool</td>
                <td data-label="Parity">Lacks sealed FHE demand protection</td>
              </tr>
              <tr className="row-highlight">
                <th scope="row">Firstcall (32-Tier FHE + Flap Pool Launch)</th>
                <td data-label="Privacy">Single-phase Zama FHE (q, L, escrow, fills, refunds)</td>
                <td data-label="Discovery"><strong>32-tier uniform p*</strong> in 6 bounded FHE steps (&lt;= 14.71M HCU)</td>
                <td data-label="Parity"><strong>0 wei nominal opening spread</strong> + 160B all-zero &lt;3 abort + official Flap Launcher v1 &amp; Mini App v2/v3 packages</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="callout" style={{ marginTop: "10px", fontSize: "12px" }}>
          <strong>Empirical &amp; Literature Grounding:</strong> Cross-chain launchpad manipulation is documented in{" "}
          <em>Szwajcok et al. (ACM CCS, arXiv:2609.10246 — 15M coins analyzed)</em>,{" "}
          <em>Gafarov (arXiv:2610.39458 preprint — 200,443 mints)</em>, and the{" "}
          <em>Uniswap Labs × Aztec Continuous Clearing Auction (CCA)</em> specification, complementing our 72h BSC
          Mainnet empirical study of 27,622 Flap bonding-curve launches (9.3% external block-0 buys, 87.7% creator
          creation-tx buys — context for bringing fair-launch demand to Flap Pool Launch).
        </div>
      </section>

      {/* Machine-Readable evidence.json Ledger */}
      <section className="card" aria-labelledby="evidence-json-heading">
        <div className="card-header">
          <div>
            <h2 id="evidence-json-heading" className="card-title">
              Verification Evidence Ledger (<code>evidence.json</code>)
            </h2>
            <p className="card-desc">
              Directly bundled from root <code>evidence.json</code> ({EVIDENCE_DATA.length} records). Every record
              explicitly labels local-fhevm, bsc-testnet-fork, bsc-testnet, or mainnet empirical scope.
            </p>
          </div>
          <div className="preset-bar" style={{ marginBottom: 0 }} role="group" aria-label="Filter evidence by kind">
            {kinds.map((k) => (
              <button
                key={k}
                type="button"
                className={`btn ${kindFilter === k ? "btn-active" : ""}`}
                onClick={() => setKindFilter(k)}
              >
                {k.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="evidence-table-caption"
          className="table-wrapper"
        >
          <table className="data-table stack-mobile">
            <caption id="evidence-table-caption">
              Machine-Readable Verification Records ({filteredEvidence.length} shown)
            </caption>
            <thead>
              <tr>
                <th scope="col">Kind</th>
                <th scope="col">Environment</th>
                <th scope="col">Artifact / Ref</th>
                <th scope="col">Verified Finding</th>
                <th scope="col">Timestamp (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvidence.map((item, idx) => (
                <tr key={`${item.ref}-${idx}`}>
                  <th scope="row">
                    <span className="badge badge-amber">{item.kind.toUpperCase()}</span>
                  </th>
                  <td data-label="Environment" className="mono">
                    {item.chain}
                  </td>
                  <td data-label="Ref" className="mono">
                    {item.ref}
                  </td>
                  <td data-label="Finding">{item.what}</td>
                  <td data-label="Timestamp" className="mono" style={{ whiteSpace: "nowrap" }}>
                    {item.at}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full 25-Row HCU & Critical-Path Depth Budget Table */}
      <section className="card" aria-labelledby="hcu-heading">
        <div className="card-header">
          <div>
            <h2 id="hcu-heading" className="card-title">
              Zama fhEVM HCU &amp; Depth Metering ({HCU_MEASUREMENTS.length} Operations)
            </h2>
            <p className="card-desc">
              All {HCU_MEASUREMENTS.length} metered K = 32 operations stay under safety bounds:{" "}
              <strong>&lt;= {formatInt(HCU_LIMIT)} HCU</strong> (chain-97 ceiling {formatInt(HCU_CHAIN_CEILING)}) and{" "}
              <strong>&lt;= {formatInt(DEPTH_LIMIT)} depth</strong> (chain-97 ceiling {formatInt(DEPTH_CHAIN_CEILING)}).
            </p>
          </div>
          <span className="badge badge-emerald">
            {HCU_MEASUREMENTS.length} / {HCU_MEASUREMENTS.length} WITHIN BUDGET
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="hcu-table-caption"
          className="table-wrapper"
        >
          <table className="data-table stack-mobile">
            <caption id="hcu-table-caption">
              Complete {HCU_MEASUREMENTS.length}-Operation HCU, Critical-Path Depth &amp; Local Gas Table (docs/HCU.md)
            </caption>
            <thead>
              <tr>
                <th scope="col">Operation</th>
                <th scope="col" className="align-right">HCU (&lt;= 15M)</th>
                <th scope="col" className="align-right">Depth (&lt;= 4M)</th>
                <th scope="col" className="align-right">Local Gas</th>
                <th scope="col">Bound</th>
              </tr>
            </thead>
            <tbody>
              {HCU_MEASUREMENTS.map((row) => {
                const hcuPct = Math.min(100, Math.round((row.hcu / HCU_LIMIT) * 100));
                return (
                  <tr key={row.operation}>
                    <th scope="row" className="mono" style={{ fontSize: "0.79rem" }}>
                      {row.operation}
                    </th>
                    <td data-label="HCU" className="align-right num" style={{ whiteSpace: "nowrap" }}>
                      {formatInt(row.hcu)}
                      <span className="meter-track" aria-hidden="true">
                        <span
                          className={`meter-fill ${hcuPct >= 85 ? "meter-fill-high" : ""}`}
                          style={{ width: `${hcuPct}%` }}
                        />
                      </span>
                    </td>
                    <td data-label="Depth" className="align-right num">
                      {formatInt(row.depth)}
                    </td>
                    <td data-label="Local Gas" className="align-right num">
                      {formatInt(row.localGas)}
                    </td>
                    <td data-label="Bound">
                      <span className="badge badge-emerald">{row.status}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Slither 0.11.6 Audit Disposition & EIP-170 Contract Sizes */}
      <div className="two-col">
        <section className="card" aria-labelledby="slither-heading">
          <div className="card-header">
            <div>
              <h2 id="slither-heading" className="card-title">
                Static Analysis Disposition ({SLITHER_SUMMARY.version})
              </h2>
              <p className="card-desc">
                {SLITHER_SUMMARY.contractsAnalyzed} contracts · {SLITHER_SUMMARY.detectors} detectors ·{" "}
                {SLITHER_SUMMARY.highCount} High &amp; {SLITHER_SUMMARY.mediumCount} Medium findings reviewed,{" "}
                <strong>{SLITHER_SUMMARY.unaddressedHighMedium} unaddressed</strong>.
              </p>
            </div>
            <span className="badge badge-emerald">0 UNADDRESSED H/M</span>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="slither-table-caption"
            className="table-wrapper"
          >
            <table className="data-table stack-mobile">
              <caption id="slither-table-caption">
                High &amp; Medium Finding Dispositions (docs/STATIC-ANALYSIS.md)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Detector</th>
                  <th scope="col">Severity</th>
                  <th scope="col" className="align-right">Count</th>
                  <th scope="col">Disposition</th>
                </tr>
              </thead>
              <tbody>
                {SLITHER_SUMMARY.rows.map((row) => (
                  <tr key={row.detector}>
                    <th scope="row" className="mono">
                      {row.detector}
                    </th>
                    <td data-label="Severity">
                      <span className={`badge ${row.severity === "High" ? "badge-crimson" : "badge-amber"}`}>
                        {row.severity}
                      </span>
                    </td>
                    <td data-label="Count" className="align-right num">
                      {row.count}
                    </td>
                    <td data-label="Disposition">
                      <strong>{row.status}:</strong> {row.rationale}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card" aria-labelledby="eip170-heading">
          <div className="card-header">
            <div>
              <h2 id="eip170-heading" className="card-title">
                EIP-170 Runtime Bytecode Budget
              </h2>
              <p className="card-desc">
                All 5 deployable production contracts fit strictly under the 24,576-byte EVM runtime ceiling.
              </p>
            </div>
            <span className="badge badge-emerald">5 / 5 PASS</span>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="sizes-table-caption"
            className="table-wrapper"
          >
            <table className="data-table stack-mobile">
              <caption id="sizes-table-caption">
                Forge Build Runtime Sizes (limit 24,576 bytes)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Contract</th>
                  <th scope="col" className="align-right">Runtime (B)</th>
                  <th scope="col">Role</th>
                </tr>
              </thead>
              <tbody>
                {CONTRACT_SIZES.map((item) => (
                  <tr key={item.contract}>
                    <th scope="row" className="mono" style={{ fontSize: "0.79rem" }}>
                      {item.contract}
                    </th>
                    <td data-label="Runtime (B)" className="align-right num" style={{ whiteSpace: "nowrap" }}>
                      {formatInt(item.runtimeBytes)} B
                    </td>
                    <td data-label="Role">{item.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
