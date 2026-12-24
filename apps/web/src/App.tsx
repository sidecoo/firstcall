import { useRef, useState } from "react";
import { LiveTestnetDesk } from "./components/LiveTestnetDesk";
import { SimulatorDesk } from "./components/SimulatorDesk";
import { WidgetWorkbench } from "./components/WidgetWorkbench";
import { VisibilityPanel } from "./components/VisibilityPanel";
import { EvidenceLedger } from "./components/EvidenceLedger";
import { EVIDENCE_DATA, LIVE_DEPLOYMENT, VAULT_PACKAGE_SUMMARY, VISIBILITY_DATA } from "./engine/data";

type DeskTabId = "live" | "simulator" | "workbench" | "visibility" | "evidence";

interface DeskTabDef {
  id: DeskTabId;
  label: string;
  count: string;
}

const DESK_TABS: DeskTabDef[] = [
  { id: "live", label: "Live Chain-97 Desk", count: "FHE" },
  { id: "simulator", label: "Auction & Parity Desk", count: "K=32" },
  { id: "workbench", label: "Flap Widget Workbench", count: "F6+v1" },
  { id: "visibility", label: "Selective Visibility", count: String(VISIBILITY_DATA.facts.length) },
  { id: "evidence", label: "Evidence & Security", count: String(EVIDENCE_DATA.length) },
];

export function App() {
  const [activeTab, setActiveTab] = useState<DeskTabId>("live");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const primaryFactory =
    LIVE_DEPLOYMENT.contracts.find((c) => c.name === "FirstcallLauncherFactory (USD)") ??
    LIVE_DEPLOYMENT.contracts[0];
  const liveProof = LIVE_DEPLOYMENT.liveUsdPortalProof;

  const selectTab = (index: number, focus = false) => {
    const next = DESK_TABS[index];
    if (!next) return;
    setActiveTab(next.id);
    if (focus) {
      const btn = tabRefs.current[index];
      btn?.focus();
      btn?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectTab((index + 1) % DESK_TABS.length, true);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectTab((index - 1 + DESK_TABS.length) % DESK_TABS.length, true);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectTab(0, true);
    } else if (event.key === "End") {
      event.preventDefault();
      selectTab(DESK_TABS.length - 1, true);
    }
  };

  return (
    <div className="desk-shell">
      <header className="desk-header">
        <div className="desk-header-top">
          <div className="brand-block">
            <div className="brand-eyebrow">
              <span className="brand-dot" aria-hidden="true" />
              <span>FIRSTCALL · FLAP POOL LAUNCH LF-V1 · ZAMA FHEVM</span>
            </div>
            <h1 className="desk-title">Firstcall Launch Auction Desk</h1>
            <p className="desk-subtitle">
              Immutable 32-tier FHE encrypted subscription Launcher for Flap Pool Launch (dual-quote BNB &amp; ERC-20
              USD). Uniform clearing price <code className="mono">p*</code> seeds 50% of supply into the Pancake V2 pool
              at exact opening parity (<code className="mono">0 wei</code> spread) with{" "}
              <code className="mono">creatorBuyQuote = 0</code> and burned LP.
            </p>
          </div>

          <div className="proof-pill-row">
            <span className="badge badge-emerald">CHAIN-97 LIVE · REAL FLAP PORTAL</span>
            <span className="badge badge-emerald">
              FORMAT-{VAULT_PACKAGE_SUMMARY.packageFormatVersion} ZIP VERIFIED ({VAULT_PACKAGE_SUMMARY.vaultE2e.checksPassed}/{VAULT_PACKAGE_SUMMARY.vaultE2e.checksTotal} E2E)
            </span>
            <span className="badge badge-emerald">BROWSER ZAMA FHE SDK</span>
            <span className="badge badge-neutral">ZERO EXTERNAL CDNS</span>
            <a
              href="https://github.com/sidecoo/firstcall"
              target="_blank"
              rel="noopener noreferrer"
              className="badge badge-neutral"
              style={{ textDecoration: "none" }}
            >
              GITHUB REPO
            </a>
            <a
              href="https://youtu.be/XtuVjiDemPM"
              target="_blank"
              rel="noopener noreferrer"
              className="badge badge-neutral"
              style={{ textDecoration: "none" }}
            >
              DEMO VIDEO ↗
            </a>
          </div>
        </div>

        <div className="kpi-strip" aria-label="Protocol verification highlights">
          <div className="kpi-tile">
            <span className="kpi-label">Live BSC Testnet USD Factory</span>
            <span className="kpi-value">
              <a
                href={`https://testnet.bscscan.com/address/${primaryFactory?.address ?? ""}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "inherit", textDecoration: "underline" }}
              >
                {primaryFactory ? `${primaryFactory.address.slice(0, 6)}...${primaryFactory.address.slice(-4)}` : "—"}
              </a>
            </span>
            <span className="kpi-foot">Chain 97 · Dual-Quote (BNB + USD) · 10/10 Sourcify</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">Live Official Portal Launch</span>
            <span className="kpi-value">
              {liveProof ? `${liveProof.launchedToken.slice(0, 6)}...${liveProof.launchedToken.slice(-4)}` : "Fork + Live"}
            </span>
            <span className="kpi-foot">0x7777 FCLV · 0 wei spread · TaxProcessor live</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">Flap Format-6 UI Package</span>
            <span className="kpi-value">
              {VAULT_PACKAGE_SUMMARY.vaultE2e.checksPassed}/{VAULT_PACKAGE_SUMMARY.vaultE2e.checksTotal} E2E · PASS
            </span>
            <span className="kpi-foot">
              vault:verify-package PASS · Preview link pending
            </span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">&lt;3 Quorum &amp; Suite Proof</span>
            <span className="kpi-value">0-Leakage · 22+3 Tests</span>
            <span className="kpi-foot">160B all-zero KMS abort · 256 fuzz · 9/9 mutants</span>
          </div>
        </div>
      </header>

      <div className="desk-tablist-wrap">
        <div
          role="tablist"
          aria-label="Firstcall console workspaces"
          className="desk-tablist"
        >
          {DESK_TABS.map((tab, index) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className="desk-tab"
                onClick={() => selectTab(index, false)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
              >
                {tab.label}
                <span className="tab-count">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <main>
        <div
          role="tabpanel"
          aria-labelledby="tab-live"
          hidden={activeTab !== "live"}
        >
          {activeTab === "live" && (
            <LiveTestnetDesk
              onNavigateTab={(tabId) => {
                const idx = DESK_TABS.findIndex((t) => t.id === tabId);
                if (idx >= 0) selectTab(idx, false);
              }}
            />
          )}
        </div>

        <div
          role="tabpanel"
          aria-labelledby="tab-simulator"
          hidden={activeTab !== "simulator"}
        >
          {activeTab === "simulator" && <SimulatorDesk />}
        </div>

        <div
          role="tabpanel"
          aria-labelledby="tab-workbench"
          hidden={activeTab !== "workbench"}
        >
          {activeTab === "workbench" && <WidgetWorkbench />}
        </div>

        <div
          role="tabpanel"
          aria-labelledby="tab-visibility"
          hidden={activeTab !== "visibility"}
        >
          {activeTab === "visibility" && <VisibilityPanel />}
        </div>

        <div
          role="tabpanel"
          aria-labelledby="tab-evidence"
          hidden={activeTab !== "evidence"}
        >
          {activeTab === "evidence" && <EvidenceLedger />}
        </div>
      </main>

      <footer className="desk-footer">
        <div>
          <strong>Firstcall</strong> · Immutable FHE 32-tier Launcher for Flap Pool Launch (<code>lf-v1</code> &amp;{" "}
          <code>launcher-detail/v1</code>) ·{" "}
          <a
            href="https://github.com/sidecoo/firstcall"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "inherit", textDecoration: "underline" }}
          >
            GitHub
          </a>
          {" · "}
          <a
            href="https://youtu.be/XtuVjiDemPM"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "inherit", textDecoration: "underline" }}
          >
            Demo Video ↗
          </a>
        </div>
        <div>
          Live BSC Testnet (Chain 97) Dual-Quote Factories · Official Flap Portal{" "}
          <code className="mono">0x00004210...0000</code> · Zero external CDNs.
        </div>
      </footer>
    </div>
  );
}
