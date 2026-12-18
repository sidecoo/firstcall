import { useRef, useState } from "react";
import { SimulatorDesk } from "./components/SimulatorDesk";
import { WidgetWorkbench } from "./components/WidgetWorkbench";
import { VisibilityPanel } from "./components/VisibilityPanel";
import { EvidenceLedger } from "./components/EvidenceLedger";
import { EVIDENCE_DATA, LIVE_DEPLOYMENT, VISIBILITY_DATA } from "./engine/data";

type DeskTabId = "simulator" | "workbench" | "visibility" | "evidence";

interface DeskTabDef {
  id: DeskTabId;
  label: string;
  count: string;
}

const DESK_TABS: DeskTabDef[] = [
  { id: "simulator", label: "Auction & Parity Desk", count: "K=32" },
  { id: "workbench", label: "Flap Widget Workbench", count: "v1" },
  { id: "visibility", label: "Selective Visibility", count: String(VISIBILITY_DATA.facts.length) },
  { id: "evidence", label: "Evidence & Security", count: String(EVIDENCE_DATA.length) },
];

export function App() {
  const [activeTab, setActiveTab] = useState<DeskTabId>("simulator");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
              Immutable 32-tier FHE encrypted subscription Launcher for Flap Pool Launch. Uniform clearing price{" "}
              <code className="mono">p*</code> seeds 50% of supply into the Pancake V2 pool at exact opening parity (
              <code className="mono">0 wei</code> spread) with <code className="mono">creatorBuyQuote = 0</code> and
              burned LP.
            </p>
          </div>

          <div className="proof-pill-row">
            <span className="badge badge-emerald">CHAIN-97 LIVE · 7/7 SOURCIFY</span>
            <span className="badge badge-amber">LOCAL SIMULATOR</span>
            <span className="badge badge-neutral">ZERO EXTERNAL CDNS</span>
            <a
              href="https://github.com/boowenchen/firstcall"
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
            <span className="kpi-label">Live BSC Testnet Factory</span>
            <span className="kpi-value">
              <a
                href={`https://testnet.bscscan.com/address/${LIVE_DEPLOYMENT.contracts[0]?.address ?? ""}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "inherit", textDecoration: "underline" }}
              >
                0x0b61...4fA9
              </a>
            </span>
            <span className="kpi-foot">Chain 97 · 7/7 Sourcify verified · lf-v1</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">Chain-97 Fork Clearing</span>
            <span className="kpi-value">k* = 5 · 3.0 BNB</span>
            <span className="kpi-foot">p* = 60 raw/lot · 0 wei pool spread</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">Verification Suite</span>
            <span className="kpi-value">19+2 Tests · 256 Fuzz</span>
            <span className="kpi-foot">6/6 mutants killed · 23/23 HCU &lt;= 15M</span>
          </div>
          <div className="kpi-tile">
            <span className="kpi-label">72h BSC Mainnet Context</span>
            <span className="kpi-value">27,622 Launches</span>
            <span className="kpi-foot">9.3% block-0 sniped · 87.7% creator self-buy</span>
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
            href="https://github.com/boowenchen/firstcall"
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
          Live BSC Testnet (Chain 97) Factory{" "}
          <code className="mono">{LIVE_DEPLOYMENT.contracts[0]?.address}</code> (7/7 Sourcify verified). Simulator runs
          locally in-browser.
        </div>
      </footer>
    </div>
  );
}
