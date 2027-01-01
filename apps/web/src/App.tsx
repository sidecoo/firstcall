import { useCallback, useEffect, useRef, useState } from "react";
import { LiveTestnetDesk } from "./components/LiveTestnetDesk";
import { SimulatorDesk } from "./components/SimulatorDesk";
import { WidgetWorkbench } from "./components/WidgetWorkbench";
import { VisibilityPanel } from "./components/VisibilityPanel";
import { EvidenceLedger } from "./components/EvidenceLedger";
import { SealTicketPage } from "./components/SealTicketPage";
import { EVIDENCE_DATA, VISIBILITY_DATA } from "./engine/data";
import {
  verifySettledLaunchLive,
  type LiveReceiptVerificationReport,
} from "./engine/verifyLaunch";

function isSealPathname(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.replace(/\/+$/, "") === "/seal";
}

type DeskTabId = "live" | "simulator" | "workbench" | "visibility" | "evidence";

interface DeskTabDef {
  id: DeskTabId;
  label: string;
  count: string;
}

const DESK_TABS: DeskTabDef[] = [
  { id: "live", label: "Fair Launch & Live Chain-97", count: "FHE" },
  { id: "simulator", label: "K=32 Simulator & Snipe Lab", count: "K=32" },
  { id: "workbench", label: "Flap Official UI Packages", count: "v3 PKGs" },
  { id: "visibility", label: "Selective Visibility", count: String(VISIBILITY_DATA.facts.length) },
  { id: "evidence", label: "Evidence & Security", count: String(EVIDENCE_DATA.length) },
];

const INITIAL_VERIFICATION: LiveReceiptVerificationReport = {
  status: "idle",
  verifiedAtIso: null,
  chainId: null,
  error: null,
  factoryBound: null,
  executeBlock: null,
  settleBlock: null,
  parity: null,
  lpMintedToDeadWei: null,
  lpMinLiquidityLockedWei: null,
  lpOtherRecipientWei: null,
  saltCheck: null,
  taxDispatch: null,
  subQuorum: null,
  marginalRationing: null,
  bnbFactory: null,
};

export function App() {
  const [routeMode, setRouteMode] = useState<"console" | "seal">(() =>
    isSealPathname() ? "seal" : "console"
  );
  const [activeTab, setActiveTab] = useState<DeskTabId>("live");
  const [verification, setVerification] =
    useState<LiveReceiptVerificationReport>(INITIAL_VERIFICATION);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const onPopState = () => setRouteMode(isSealPathname() ? "seal" : "console");
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigateRoute = useCallback((target: "console" | "seal") => {
    setRouteMode(target);
    if (typeof window !== "undefined" && window.history?.pushState) {
      const nextPath = target === "seal" ? "/seal" : "/";
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, "", nextPath);
      }
    }
  }, []);

  const handleVerifyLive = useCallback(async () => {
    setVerification((prev) => ({ ...prev, status: "verifying", error: null }));
    const report = await verifySettledLaunchLive();
    setVerification(report);
  }, []);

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
      <header className="desk-topbar">
        <div className="topbar-brand">
          <span className="brand-dot" aria-hidden="true" />
          <strong>Firstcall</strong>
          <span className="topbar-sep" aria-hidden="true">·</span>
          <span className="mono topbar-meta">Flap Pool Launch · Chain 97</span>
        </div>

        <nav className="topbar-links" aria-label="External project links">
          <span className="badge badge-emerald">REAL FLAP PORTAL V1.3.0</span>
          <a
            href={routeMode === "seal" ? "/" : "/seal"}
            className={`badge ${routeMode === "seal" ? "badge-amber" : "badge-neutral"}`}
            style={{ textDecoration: "none" }}
            onClick={(e) => {
              e.preventDefault();
              navigateRoute(routeMode === "seal" ? "console" : "seal");
            }}
            data-testid="topbar-seal-link"
          >
            {routeMode === "seal" ? "← Main Console" : "Seal Bid Ticket (/seal)"}
          </a>
          <a
            href="https://github.com/sidecoo/firstcall"
            target="_blank"
            rel="noopener noreferrer"
            className="badge badge-neutral"
            style={{ textDecoration: "none" }}
          >
            GitHub
          </a>
          <a
            href="https://youtu.be/k4CjIkIkKo0"
            target="_blank"
            rel="noopener noreferrer"
            className="badge badge-neutral"
            style={{ textDecoration: "none" }}
          >
            Demo Video ↗
          </a>
        </nav>
      </header>

      {routeMode === "seal" ? (
        <main>
          <SealTicketPage onBackHome={() => navigateRoute("console")} />
        </main>
      ) : (
        <>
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
              verification={verification}
              onVerifyLive={() => void handleVerifyLive()}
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
        </>
      )}

      <footer className="desk-footer">
        <div>
          <strong>Firstcall</strong> · Immutable 32-tier FHE Launcher for Flap Pool Launch (<code>lf-v1</code>,{" "}
          <code>launcher-config-preview/v1</code> &amp; Standalone Mini App v2/v3) ·{" "}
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
            href="https://youtu.be/k4CjIkIkKo0"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "inherit", textDecoration: "underline" }}
          >
            Demo Video ↗
          </a>
        </div>
        <div>
          BSC Testnet (Chain 97) Dual-Quote Factories · Official Flap Portal{" "}
          <code className="mono">0x00004210...0000</code> · Zero external CDNs.
        </div>
      </footer>
    </div>
  );
}
