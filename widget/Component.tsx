import { useState } from "react";

interface FirstcallSnapshot {
  batchState?: string | null;
  orderCount?: string | null;
  closeAt?: string | null;
  clearingPriceWei?: string | null;
  raisedWei?: string | null;
  launchedToken?: string | null;
  launchedPool?: string | null;
  wrappedToken?: string | null;
}

interface LauncherContext {
  launcherAddress?: string | null;
  locale?: string;
  quoteSymbol?: string;
  identity?: {
    chainId?: number;
    factoryAddress?: string;
  };
  snapshot?: FirstcallSnapshot | null;
}

interface LauncherHost {
  available?: boolean;
  redirect?: (path: string) => boolean;
}

interface LauncherProps {
  context?: LauncherContext | null;
  messages?: Record<string, string> | null;
  host?: LauncherHost | null;
}

function formatQuoteAmount(weiStr: string | null | undefined, symbol: string, fallback: string): string {
  if (!weiStr || weiStr === "0") return fallback;
  try {
    const val = BigInt(weiStr);
    const whole = val / 1000000000000000000n;
    const frac = (val % 1000000000000000000n).toString().padStart(18, "0").slice(0, 6).replace(/0+$/, "");
    return frac ? `${whole.toString()}.${frac} ${symbol}` : `${whole.toString()} ${symbol}`;
  } catch {
    return fallback;
  }
}

function formatUtc(secStr: string | null | undefined, locale: string, fallback: string): string {
  if (!secStr || secStr === "0") return fallback;
  const sec = Number(secStr);
  if (!Number.isFinite(sec) || sec <= 0 || sec > 8_640_000_000_000) return fallback;
  try {
    return Intl.DateTimeFormat(locale || "en", {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(sec * 1000);
  } catch {
    return fallback;
  }
}

function shortAddr(addr: string | null | undefined, fallback: string): string {
  if (!addr || /^0x0{40}$/i.test(addr)) return fallback;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function Launcher({ context, messages, host }: LauncherProps) {
  const [redirectFailed, setRedirectFailed] = useState(false);
  const t = (key: string): string => (messages && messages[key]) || key;
  const launcherAddr = context?.launcherAddress ?? null;
  const snap = context?.snapshot ?? null;
  const locale = context?.locale || "en";
  const quoteSymbol = context?.quoteSymbol || "USD";

  const stateCode = snap?.batchState ?? "0";
  const stateText = t(`state${stateCode}`);

  const handleOpenApp = () => {
    const validAddr = launcherAddr && /^0x(?!0{40}$)[0-9a-fA-F]{40}$/.test(launcherAddr);
    const target = validAddr ? `/apps/firstcall?launcher=${launcherAddr.toLowerCase()}` : "/apps/firstcall";
    const accepted = host?.redirect ? host.redirect(target) : false;
    if (!accepted) setRedirectFailed(true);
  };

  return (
    <div
      style={{
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        background: "linear-gradient(145deg, #0b1020 0%, #121a30 100%)",
        color: "#eef2ff",
        border: "1px solid rgba(148, 163, 184, 0.22)",
        borderRadius: "16px",
        padding: "20px",
        maxWidth: "680px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "12px" }}>
        <div>
          <span
            style={{
              display: "inline-block",
              fontSize: "12px",
              fontWeight: 600,
              letterSpacing: "0.04em",
              padding: "4px 10px",
              borderRadius: "999px",
              background: "rgba(56, 189, 248, 0.16)",
              color: "#7dd3fc",
              marginBottom: "8px",
            }}
          >
            {t("badge")}
          </span>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 700 }}>{t("title")}</h2>
          <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#94a3b8" }}>{t("subtitle")}</p>
        </div>
      </div>

      {!launcherAddr || !snap ? (
        <div
          style={{
            padding: "16px",
            borderRadius: "12px",
            background: "rgba(15, 23, 42, 0.65)",
            color: "#cbd5e1",
            fontSize: "13px",
          }}
        >
          {t("noInstance")}
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px", marginTop: "14px" }}>
          {[
            [t("stateLabel"), stateText],
            [t("ordersLabel"), snap.orderCount ?? "0"],
            [t("closeAtLabel"), formatUtc(snap.closeAt, locale, t("pending"))],
            [t("clearingPriceLabel"), formatQuoteAmount(snap.clearingPriceWei, quoteSymbol, t("pending"))],
            [t("raisedLabel"), formatQuoteAmount(snap.raisedWei, quoteSymbol, t("pending"))],
            [t("tokenLabel"), shortAddr(snap.launchedToken, t("none"))],
            [t("poolLabel"), shortAddr(snap.launchedPool, t("none"))],
            [t("wrapperLabel"), shortAddr(snap.wrappedToken, t("none"))],
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                padding: "12px",
                borderRadius: "10px",
                background: "rgba(15, 23, 42, 0.65)",
                border: "1px solid rgba(148, 163, 184, 0.14)",
              }}
            >
              <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>{label}</div>
              <div style={{ fontSize: "14px", fontWeight: 600, color: "#f8fafc", wordBreak: "break-all" }}>{value}</div>
            </div>
          ))}
        </div>
      )}

      <div
        style={{
          marginTop: "14px",
          padding: "12px",
          borderRadius: "10px",
          background: "rgba(30, 41, 59, 0.55)",
          fontSize: "12px",
          color: "#cbd5e1",
          lineHeight: 1.5,
        }}
      >
        {t("privacyNote")}
      </div>

      <div style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
        <button
          type="button"
          onClick={handleOpenApp}
          style={{
            cursor: "pointer",
            border: "none",
            borderRadius: "10px",
            padding: "12px 16px",
            fontSize: "14px",
            fontWeight: 600,
            background: "linear-gradient(90deg, #0ea5e9 0%, #6366f1 100%)",
            color: "#ffffff",
          }}
        >
          {t("openApp")}
        </button>
        {redirectFailed && (
          <div style={{ fontSize: "12px", color: "#fbbf24" }}>{t("redirectUnavailable")}</div>
        )}
      </div>
    </div>
  );
}
