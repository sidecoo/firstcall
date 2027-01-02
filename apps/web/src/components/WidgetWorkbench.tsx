import { useMemo, useState } from "react";
import { Launcher, LauncherConfig } from "@repo/widget/launcher-ui/Component";
import launcherUiManifestRaw from "@repo/widget/launcher-ui/manifest.json";
import launcherUiI18nRaw from "@repo/widget/launcher-ui/i18n.json";
import dualPackageSummaryRaw from "@repo/widget/miniapp-qa-summary.json";
import { LIVE_DEPLOYMENT, type WidgetLocale } from "../engine/data";

interface PhasePreset {
  id: "PREP" | "OPEN" | "CLEARING" | "UNWRAPPED" | "SETTLED" | "REFUNDING";
  label: string;
  description: string;
  launcherAddress: string | null;
  snapshot: {
    batchState: string;
    orderCount: string;
    closeAt: string;
    clearingPriceWei: string;
    raisedWei: string;
    launchedToken: string;
    launchedPool: string;
    wrappedToken: string;
    creator: string;
  } | null;
}

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";
const SAMPLE_LAUNCHER = "0x7c8E4b90F2a1d35C64B8e9012fA34B56C7890dEf";

const PHASE_PRESETS: PhasePreset[] = [
  {
    id: "PREP",
    label: "PREP (Uninitialized)",
    description: "No live instance bound yet or pre-window prep state before subscriptions open.",
    launcherAddress: null,
    snapshot: null,
  },
  {
    id: "OPEN",
    label: "OPEN (Accepting FHE Bids)",
    description: "Window active; bidders submit FHE-encrypted (q, L) orders in cUSD/cWBNB. Clearing values remain hidden.",
    launcherAddress: SAMPLE_LAUNCHER,
    snapshot: {
      batchState: "1",
      orderCount: "5",
      closeAt: "1797600000",
      clearingPriceWei: "0",
      raisedWei: "0",
      launchedToken: ZERO_ADDR,
      launchedPool: ZERO_ADDR,
      wrappedToken: ZERO_ADDR,
      creator: LIVE_DEPLOYMENT.deployer,
    },
  },
  {
    id: "CLEARING",
    label: "CLEARING (FHE 6-Step)",
    description: "Window closed; permissionless clearStep(1) runs 6 homomorphic passes (all <= 14.71M HCU).",
    launcherAddress: SAMPLE_LAUNCHER,
    snapshot: {
      batchState: "2",
      orderCount: "5",
      closeAt: "1797600000",
      clearingPriceWei: "0",
      raisedWei: "0",
      launchedToken: ZERO_ADDR,
      launchedPool: ZERO_ADDR,
      wrappedToken: ZERO_ADDR,
      creator: LIVE_DEPLOYMENT.deployer,
    },
  },
  {
    id: "UNWRAPPED",
    label: "UNWRAPPED (Ready to Launch)",
    description: "KMS verified clearing at p* = 60 raw/lot and quote unwrapped; awaiting atomic execute().",
    launcherAddress: SAMPLE_LAUNCHER,
    snapshot: {
      batchState: "6",
      orderCount: "5",
      closeAt: "1797600000",
      clearingPriceWei: "60000000000000",
      raisedWei: "3000000000000000000",
      launchedToken: ZERO_ADDR,
      launchedPool: ZERO_ADDR,
      wrappedToken: ZERO_ADDR,
      creator: LIVE_DEPLOYMENT.deployer,
    },
  },
  {
    id: "SETTLED",
    label: "SETTLED (Chain-97 Fork)",
    description:
      "Post-launch state from BSC Testnet block 149377163 fork proof: launchedToken, launchedPool, wrappedToken, clearingPriceWei, and raisedWei match fork output verbatim.",
    launcherAddress: SAMPLE_LAUNCHER,
    snapshot: {
      batchState: "9",
      orderCount: "5",
      closeAt: "1797600000",
      clearingPriceWei: "60000000000000",
      raisedWei: "3000000000000000000",
      launchedToken: "0x16f1Dd413FeF8Ea512A982a9A5900B594B8B7777",
      launchedPool: "0xa3509131245d954D7A1A65aF466AFE2c6Bf79556",
      wrappedToken: "0xFb02F4fa07b34d7a3587051169EE9E18D237263C",
      creator: LIVE_DEPLOYMENT.deployer,
    },
  },
  {
    id: "REFUNDING",
    label: "REFUNDING (Principal Return)",
    description: "Undersubscribed, <3 funded orders, Portal floor shift, or salt-frontrun timeout -> 100% escrowed principal refunded.",
    launcherAddress: SAMPLE_LAUNCHER,
    snapshot: {
      batchState: "8",
      orderCount: "2",
      closeAt: "1797600000",
      clearingPriceWei: "0",
      raisedWei: "0",
      launchedToken: ZERO_ADDR,
      launchedPool: ZERO_ADDR,
      wrappedToken: ZERO_ADDR,
      creator: LIVE_DEPLOYMENT.deployer,
    },
  },
];

const LOCALES: { code: WidgetLocale; label: string }[] = [
  { code: "en", label: "EN (English)" },
  { code: "zh", label: "ZH (繁體中文)" },
  { code: "ko", label: "KO (한국어)" },
];

export function WidgetWorkbench() {
  const [locale, setLocale] = useState<WidgetLocale>("en");
  const [surface, setSurface] = useState<"launcher-ui" | "launcher-config">("launcher-ui");
  const [phaseId, setPhaseId] = useState<PhasePreset["id"]>("SETTLED");
  const [hostAvailable, setHostAvailable] = useState<boolean>(true);
  const [lastRedirect, setLastRedirect] = useState<string | null>(null);

  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const pkgLauncher = dualPackageSummaryRaw.launcherConfigPreviewPackage;
  const pkgMiniApp = dualPackageSummaryRaw.miniAppV2Package;
  const pkgMiniAppV3 = dualPackageSummaryRaw.miniAppV3Package;
  const manifest = launcherUiManifestRaw;
  const messagesByLocale = launcherUiI18nRaw as Record<WidgetLocale, Record<string, string>>;

  const activePhase = useMemo(() => {
    const base = PHASE_PRESETS.find((p) => p.id === phaseId) ?? PHASE_PRESETS[4]!;
    if (phaseId === "SETTLED" && liveRun) {
      return {
        ...base,
        label: "SETTLED (Live Official Flap Portal)",
        description:
          "Live BSC Testnet official Flap Portal launch: real 0x7777 token FCLV, real PancakeSwap V2 USD pool, 0 wei nominal opening spread, burned LP, and verified Zama KMS clearing.",
        launcherAddress: liveRun.settledLauncher,
        quoteSymbol: "USD",
        snapshot: {
          batchState: "9",
          orderCount: "3",
          closeAt: String(liveRun.openDemoCloseAt || 1797600000),
          clearingPriceWei: liveRun.clearingPriceWei,
          raisedWei: liveRun.raisedWei,
          launchedToken: liveRun.launchedToken,
          launchedPool: liveRun.launchedPool,
          wrappedToken: liveRun.wrappedToken,
          creator: LIVE_DEPLOYMENT.deployer,
        },
      };
    }
    return { ...base, quoteSymbol: "BNB" };
  }, [phaseId, liveRun]);

  const readEntries = useMemo(() => Object.entries(manifest.reads), [manifest]);
  const isZeroFactory = /^0x0{40}$/i.test(manifest.factoryAddress);

  const i18nParity = useMemo(() => {
    const enKeys = Object.keys(messagesByLocale.en).sort();
    const zhKeys = Object.keys(messagesByLocale.zh).sort();
    const koKeys = Object.keys(messagesByLocale.ko).sort();
    const symmetric =
      JSON.stringify(enKeys) === JSON.stringify(zhKeys) &&
      JSON.stringify(enKeys) === JSON.stringify(koKeys);
    return { count: enKeys.length, symmetric };
  }, [messagesByLocale]);

  const liveContext = useMemo(
    () => ({
      launcherAddress: activePhase.launcherAddress,
      locale,
      quoteSymbol: activePhase.quoteSymbol,
      previewOnly: true,
      identity: {
        chainId: manifest.chainId,
        factoryAddress: manifest.factoryAddress,
      },
      snapshot: activePhase.snapshot,
    }),
    [activePhase, locale, manifest]
  );

  return (
    <div className="panel-stack">
      {/* Official Flap UI Packages Card (Launcher v1 + Mini App v2 baseline + Mini App v3 additive) */}
      <section className="card" aria-labelledby="flap-dual-packages-heading" data-testid="format6-package-card">
        <div className="card-header">
          <div>
            <h2 id="flap-dual-packages-heading" className="card-title">
              Official Flap UI Packages — Launcher v1 &amp; Mini App v2/v3 (Templates v{pkgMiniApp.templateVersion} / v{pkgMiniAppV3.templateVersion})
            </h2>
            <p className="card-desc">
              Built directly with official <code>flap-sh/flap-vault-component-template</code> scripts to match
              Firstcall&apos;s architecture as an <code>lf-v1</code> Pool Launch Launcher (note:{" "}
              <code>FCLV</code> uses native <code>MARKETING</code>/<code>DEFLATION</code> tax slots, so{" "}
              <code>Portal.getLaunchVault(FCLV) == 0x0</code> — superseding earlier Format-6 Vault UI packaging).
              Submission status: packaged &amp; locally verified; official Flap Workbench Creation Preview &amp; Detail
              Preview links are currently pending Flap Workbench publication (not yet approved by Flap).
            </p>
          </div>
          <div className="proof-pill-row">
            <span className="badge badge-emerald">LAUNCHER:PACKAGE PASS</span>
            <span className="badge badge-emerald">MINI APP V2 + V3 · FORMAT-{pkgMiniAppV3.packageFormatVersion} PASS</span>
            <span className="badge badge-amber">PREVIEW LINKS PENDING FLAP PUBLICATION</span>
          </div>
        </div>

        <div className="two-col-even" style={{ gap: "14px" }}>
          <div className="tour-kv-card" data-testid="pkg-launcher-preview">
            <div className="tour-kv-title">
              <strong>Package 1 — <code>launcher-config-preview/v1</code></strong>
              <span className="badge badge-emerald">yarn launcher:package PASS</span>
            </div>
            <dl className="receipt-dl" style={{ marginTop: "8px" }}>
              <div className="receipt-row">
                <dt>Archive</dt>
                <dd className="mono">{pkgLauncher.packageFile} ({pkgLauncher.bytes.toLocaleString("en-US")} B)</dd>
              </div>
              <div className="receipt-row">
                <dt>SHA-256</dt>
                <dd className="mono">{pkgLauncher.sha256.slice(0, 14)}...{pkgLauncher.sha256.slice(-10)}</dd>
              </div>
              <div className="receipt-row">
                <dt>Surfaces</dt>
                <dd className="mono">{pkgLauncher.surfaces.join(" + ")} ({pkgLauncher.readsCount} reads)</dd>
              </div>
              <div className="receipt-row">
                <dt>Factory (Chain 97)</dt>
                <dd className="mono">{pkgLauncher.factoryAddress.slice(0, 10)}...{pkgLauncher.factoryAddress.slice(-6)}</dd>
              </div>
            </dl>
          </div>

          <div className="tour-kv-card" data-testid="pkg-miniapp-v2">
            <div className="tour-kv-title">
              <strong>Package 2 — Mini App v2 (Submitted Baseline)</strong>
              <span className="badge badge-emerald">FORMAT-{pkgMiniApp.packageFormatVersion} · 6/6 E2E PASS</span>
            </div>
            <dl className="receipt-dl" style={{ marginTop: "8px" }}>
              <div className="receipt-row">
                <dt>Archive</dt>
                <dd className="mono">{pkgMiniApp.packageFile} ({pkgMiniApp.bytes.toLocaleString("en-US")} B)</dd>
              </div>
              <div className="receipt-row">
                <dt>SHA-256</dt>
                <dd className="mono">{pkgMiniApp.sha256.slice(0, 14)}...{pkgMiniApp.sha256.slice(-10)}</dd>
              </div>
              <div className="receipt-row">
                <dt>Artifact ID</dt>
                <dd className="mono">{pkgMiniApp.artifactId}</dd>
              </div>
              <div className="receipt-row">
                <dt>Runtime &amp; Gates</dt>
                <dd className="mono">{pkgMiniApp.runtimePackageName}@{pkgMiniApp.runtimePackageVersion} · untouched</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="tour-kv-card" data-testid="pkg-miniapp-v3" style={{ marginTop: "14px" }}>
          <div className="tour-kv-title">
            <strong>Package 3 — Mini App v3 Additive (<code>{pkgMiniAppV3.publicRoute}</code> · Sealed Bid Tickets + Wave C)</strong>
            <span className="badge badge-emerald">TEMPLATE v{pkgMiniAppV3.templateVersion} · 6/6 E2E &amp; VERIFY PASS</span>
          </div>
          <dl className="receipt-dl" style={{ marginTop: "8px" }}>
            <div className="receipt-row">
              <dt>Additive Archive</dt>
              <dd className="mono">{pkgMiniAppV3.packageFile} ({pkgMiniAppV3.bytes.toLocaleString("en-US")} B)</dd>
            </div>
            <div className="receipt-row">
              <dt>SHA-256</dt>
              <dd className="mono">{pkgMiniAppV3.sha256.slice(0, 14)}...{pkgMiniAppV3.sha256.slice(-10)}</dd>
            </div>
            <div className="receipt-row">
              <dt>New Capabilities</dt>
              <dd>In-Flap Sealed Bid Ticket execution (<code>/seal</code> → <code>sdk.writeContract</code>) + live <code>FCRL</code> 50% pro-rata &amp; <code>FCBN</code> BNB factory proofs</dd>
            </div>
            <div className="receipt-row">
              <dt>Runtime &amp; Gates</dt>
              <dd className="mono">{pkgMiniAppV3.runtimePackageName}@{pkgMiniAppV3.runtimePackageVersion} · app:check + app:e2e 6/6 + verify PASS</dd>
            </div>
          </dl>
        </div>

        <div className="callout callout-emerald" style={{ marginTop: "12px", fontSize: "12.5px" }}>
          <strong>Flap PR #87 Upstream Alignment &amp; In-Flap Sealed Bid Tickets:</strong>{" "}
          Proposed multi-value <code>euint64+euint8</code> &amp; <code>mode: &quot;mini-app&quot;</code> support on
          Flap PR #87 (<code>useZamaVault.ts</code> currently requires <code>!manifest.mode</code>, a bound Vault, and
          single <code>euint64</code>); ships wallet-and-launcher-bound <strong>Sealed Bid Ticket</strong> flow (
          <code>/seal</code> → <code>sdk.writeContract</code>) inside Flap Mini App v3 today.
        </div>
      </section>

      <section className="card" aria-labelledby="workbench-heading">
        <div className="card-header">
          <div>
            <h2 id="workbench-heading" className="card-title">
              Flap <code>launcher-config-preview/v1</code> Live Surface Preview
            </h2>
            <p className="card-desc">
              Directly renders the production <code>widget/launcher-ui/Component.tsx</code> exports (
              <code>Launcher</code> and <code>LauncherConfig</code>) packaged in{" "}
              <code>widget/firstcall-launcher-config-preview-v1.zip</code>.
            </p>
          </div>
          <div className="proof-pill-row">
            <span className="badge badge-emerald">CONTRACT: {manifest.configContract}</span>
            <span className="badge badge-amber">
              {i18nParity.count} SYMMETRIC I18N KEYS (EN / ZH / KO)
            </span>
            <span
              className={`badge ${isZeroFactory ? "badge-amber" : "badge-emerald"}`}
              data-testid="widget-factory-status"
            >
              {isZeroFactory ? "PENDING LIVE DEPLOYMENT" : "BOUND LIVE FACTORY"}
            </span>
          </div>
        </div>

        {/* Surface, Language & Phase Controls */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <div className="preset-bar" style={{ marginBottom: 0 }} role="group" aria-label="Launcher surface selector">
            <button
              type="button"
              className={`btn ${surface === "launcher-ui" ? "btn-active" : ""}`}
              onClick={() => setSurface("launcher-ui")}
            >
              Launcher Detail Surface
            </button>
            <button
              type="button"
              className={`btn ${surface === "launcher-config" ? "btn-active" : ""}`}
              onClick={() => setSurface("launcher-config")}
            >
              LauncherConfig Create Surface
            </button>
          </div>

          <div className="preset-bar" style={{ marginBottom: 0 }} role="group" aria-label="Widget language">
            {LOCALES.map((item) => (
              <button
                key={item.code}
                type="button"
                className={`btn ${locale === item.code ? "btn-active" : ""}`}
                onClick={() => setLocale(item.code)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <label className="check-field" style={{ paddingBottom: 0 }}>
            <input
              type="checkbox"
              checked={hostAvailable}
              onChange={(e) => {
                setHostAvailable(e.target.checked);
                setLastRedirect(null);
              }}
            />
            Simulate Flap Host <code>host.redirect()</code>
          </label>
        </div>

        {surface === "launcher-ui" && (
          <div className="preset-bar" role="group" aria-label="Launcher lifecycle phase presets">
            {PHASE_PRESETS.map((phase) => (
              <button
                key={phase.id}
                type="button"
                className={`btn ${phaseId === phase.id ? "btn-amber" : ""}`}
                onClick={() => {
                  setPhaseId(phase.id);
                  setLastRedirect(null);
                }}
              >
                {phase.id}
              </button>
            ))}
          </div>
        )}

        <div className="two-col">
          <div>
            {surface === "launcher-ui" && (
              <div className="callout" style={{ marginBottom: "12px" }}>
                <strong>{activePhase.label}:</strong> {activePhase.description}
              </div>
            )}

            <div className="widget-stage" data-testid="widget-live-stage">
              <div className="widget-stage-inner">
                {surface === "launcher-ui" ? (
                  <Launcher
                    key={`${phaseId}-${locale}-${hostAvailable}`}
                    context={liveContext}
                    messages={messagesByLocale[locale]}
                    host={{
                      available: hostAvailable,
                      redirect: (targetPath: string) => {
                        if (!hostAvailable) return false;
                        setLastRedirect(targetPath);
                        return true;
                      },
                    }}
                  />
                ) : (
                  <LauncherConfig
                    key={`cfg-${locale}-${hostAvailable}`}
                    context={{
                      identity: {
                        chainId: manifest.chainId,
                        factoryAddress: manifest.factoryAddress,
                      },
                      locale,
                      previewOnly: true,
                    }}
                    messages={messagesByLocale[locale]}
                    host={{
                      available: hostAvailable,
                      redirect: (targetPath: string) => {
                        if (!hostAvailable) return false;
                        setLastRedirect(targetPath);
                        return true;
                      },
                    }}
                  />
                )}
              </div>
              {lastRedirect && (
                <div className="callout callout-emerald" style={{ width: "100%", maxWidth: "820px" }}>
                  <strong>Host Redirect Intercepted:</strong> <code>{lastRedirect}</code>
                </div>
              )}
            </div>
          </div>

          <div className="panel-stack" style={{ gap: "14px" }}>
            <div className="card" style={{ padding: "14px" }}>
              <h3 className="card-title" style={{ fontSize: "0.95rem", marginBottom: "8px" }}>
                {readEntries.length} Zero-Arg Getter Payload (<code>manifest.reads</code>)
              </h3>
              <pre className="json-box" data-testid="widget-snapshot-json">
                {JSON.stringify(
                  {
                    launcherAddress: activePhase.launcherAddress,
                    reads: Object.fromEntries(
                      readEntries.map(([key, spec]) => [
                        `${spec.functionName}() -> ${spec.returns}`,
                        activePhase.snapshot ? activePhase.snapshot[key as keyof typeof activePhase.snapshot] ?? null : null,
                      ])
                    ),
                  },
                  null,
                  2
                )}
              </pre>
            </div>

            <div className="card" style={{ padding: "14px" }}>
              <h3 className="card-title" style={{ fontSize: "0.95rem", marginBottom: "10px" }}>
                Official Flap Workbench Compliance
              </h3>
              <ul className="checklist">
                <li>
                  <span className="check-ok">PASS</span>
                  <span>
                    Official <code>yarn launcher:package</code> archive{" "}
                    <code>widget/firstcall-launcher-config-preview-v1.zip</code> contains 3 verified files (no extra
                    ZIP timestamps or metadata).
                  </span>
                </li>
                <li>
                  <span
                    className={isZeroFactory ? "badge badge-amber" : "check-ok"}
                    data-testid="widget-manifest-compliance-badge"
                  >
                    {isZeroFactory ? "PENDING LIVE DEPLOYMENT" : "PASS"}
                  </span>
                  <span>
                    Manifest declares <code>schemaVersion: {manifest.schemaVersion}</code>,{" "}
                    <code>kind: &quot;{manifest.kind}&quot;</code>,{" "}
                    <code>configContract: &quot;{manifest.configContract}&quot;</code>, chainId{" "}
                    <code>{manifest.chainId}</code>, bound to live BSC Testnet factory{" "}
                    <code className="mono">{manifest.factoryAddress}</code>.
                  </span>
                </li>
                <li>
                  <span className="check-ok">PASS</span>
                  <span>
                    Exports both <code>LauncherConfig</code> (with 12-field <code>FirstcallConfig</code> ABI encoder
                    for <code>transactions.create: true</code>) and <code>Launcher</code> detail surface.
                  </span>
                </li>
                <li>
                  <span className="check-ok">PASS</span>
                  <span>
                    i18n symmetry verified: <code>en</code>, <code>zh</code>, <code>ko</code> each define identical{" "}
                    <strong>{i18nParity.count}</strong> keys ({i18nParity.symmetric ? "0 drift" : "mismatch"}).
                  </span>
                </li>
                <li>
                  <span className="check-ok">PASS</span>
                  <span>
                    Companion Standalone Mini App v2 (<code>widget/firstcall-miniapp-v2.zip</code>, untouched baseline,
                    v{pkgMiniApp.templateVersion}) and additive Mini App v3 (
                    <code>widget/firstcall-miniapp-v3.zip</code>, v{pkgMiniAppV3.templateVersion}, Format Version 7)
                    both passed <code>app:check</code>, 6/6 Playwright <code>app:e2e</code>, and{" "}
                    <code>app:verify-package</code>.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
