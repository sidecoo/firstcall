import { useRef, useState, type CSSProperties, type ReactNode } from "react";

type Messages = Record<string, string>;
type Identity = Readonly<{ chainId: number; factoryAddress: string }>;
type AbiParameter = { name: string; type: string; components?: readonly AbiParameter[] };
type Wallet = Readonly<{
  account: string | null;
  chainId: number | null;
  pendingHash?: string | null;
  connect(): void;
  switchChain(): Promise<void>;
}>;
type Submission = {
  status: "success" | "pending" | "reverted" | "unverified";
  hash: string;
  launcherAddress?: string;
};
type Host = Readonly<{
  available?: boolean;
  wallet?: Wallet;
  quote?(): Promise<string | null>;
  encode?(parameters: readonly AbiParameter[], values: readonly unknown[]): string;
  submit?(input: { kind: "create"; configuration: string; valueWei: string }): Promise<Submission>;
  checkReceipt?(hash: string): Promise<Submission>;
  refresh?(): void;
  redirect?(path: string): boolean;
  openLauncher?(address: string): void;
}>;

interface FirstcallSnapshot {
  batchState?: string | null;
  orderCount?: string | null;
  closeAt?: string | null;
  clearingPriceWei?: string | null;
  raisedWei?: string | null;
  launchedToken?: string | null;
  launchedPool?: string | null;
  wrappedToken?: string | null;
  creator?: string | null;
  poolTokenWei?: string | null;
  totalSupplyWei?: string | null;
  quoteUnderlying?: string | null;
}

interface ConfigProps {
  context?: Readonly<{ identity?: Identity; locale?: string; previewOnly?: boolean }> | null;
  messages?: Messages | null;
  host?: Host | null;
}

interface DetailProps {
  context?: Readonly<{
    identity?: Identity;
    locale?: string;
    quoteSymbol?: string;
    launcherAddress?: string | null;
    snapshot?: FirstcallSnapshot | null;
  }> | null;
  messages?: Messages | null;
  host?: Host | null;
}

const USD_FACTORY_97 = "0xbe2a2bd902788b366250e962497a046158e6199d";
const ZERO_ADDR_RE = /^0x0{40}$/i;
const ADDR_RE = /^0x(?!0{40}$)[0-9a-fA-F]{40}$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const UNSIGNED_RE = /^(0|[1-9][0-9]{0,77})$/;
const QUOTE_RATE = 1_000_000_000_000n;
const ONE_ETH = 1_000_000_000_000_000_000n;

const FIRSTCALL_CONFIG_ABI: readonly AbiParameter[] = [
  {
    name: "config",
    type: "tuple",
    components: [
      { name: "name", type: "string" },
      { name: "symbol", type: "string" },
      { name: "meta", type: "string" },
      { name: "supplyLots", type: "uint64" },
      { name: "tokensPerLot", type: "uint64" },
      { name: "basePriceRaw", type: "uint64" },
      { name: "stepBps", type: "uint16" },
      { name: "bidWindow", type: "uint64" },
      { name: "deadline", type: "uint64" },
      { name: "buyTaxRate", type: "uint16" },
      { name: "sellTaxRate", type: "uint16" },
      { name: "marketingBps", type: "uint16" },
    ],
  },
];

const shellStyle: CSSProperties = {
  fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
  background: "linear-gradient(145deg, #0b1020 0%, #131c33 100%)",
  color: "#eef2ff",
  border: "1px solid rgba(148, 163, 184, 0.24)",
  borderRadius: "16px",
  overflow: "hidden",
  maxWidth: "820px",
  lineHeight: 1.5,
};

const headerStyle: CSSProperties = {
  padding: "20px",
  borderBottom: "1px solid rgba(148, 163, 184, 0.16)",
  background: "rgba(15, 23, 42, 0.72)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: "12px",
};

const bodyStyle: CSSProperties = {
  padding: "20px",
  display: "grid",
  gap: "16px",
};

const inputStyle: CSSProperties = {
  boxSizing: "border-box",
  width: "100%",
  minHeight: "40px",
  padding: "8px 10px",
  borderRadius: "8px",
  border: "1px solid rgba(148, 163, 184, 0.34)",
  background: "rgba(15, 23, 42, 0.85)",
  color: "#f8fafc",
  fontSize: "14px",
  fontFamily: "inherit",
};

const monoStyle: CSSProperties = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  fontVariantNumeric: "tabular-nums",
  wordBreak: "break-all",
};

function btnStyle(primary: boolean, disabled = false): CSSProperties {
  return {
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.5 : 1,
    minHeight: "42px",
    borderRadius: "10px",
    padding: "10px 16px",
    fontSize: "14px",
    fontWeight: 600,
    border: primary ? "none" : "1px solid rgba(148, 163, 184, 0.36)",
    background: primary ? "linear-gradient(90deg, #0ea5e9 0%, #6366f1 100%)" : "transparent",
    color: "#ffffff",
  };
}

function asBigInt(val: string | null | undefined): bigint | null {
  return typeof val === "string" && UNSIGNED_RE.test(val) ? BigInt(val) : null;
}

function formatUnits18(weiStr: string | null | undefined, symbol: string, fallback: string): string {
  const val = asBigInt(weiStr);
  if (val === null || val === 0n) return fallback;
  const whole = val / ONE_ETH;
  const frac = (val % ONE_ETH).toString().padStart(18, "0").slice(0, 6).replace(/0+$/, "");
  return frac ? `${whole.toString()}.${frac} ${symbol}` : `${whole.toString()} ${symbol}`;
}

function formatUtc(secStr: string | null | undefined, locale: string, fallback: string): string {
  const sec = asBigInt(secStr);
  if (sec === null || sec <= 0n || sec > 8_640_000_000_000n) return fallback;
  try {
    return (
      Intl.DateTimeFormat(locale || "en", {
        timeZone: "UTC",
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(Number(sec) * 1000) + " UTC"
    );
  } catch {
    return fallback;
  }
}

function shortAddr(addr: string | null | undefined, fallback: string): string {
  if (!addr || ZERO_ADDR_RE.test(addr)) return fallback;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function parsePercentToBps(text: string, maxPct: number): number | null {
  if (!/^(?:\d{1,3}(?:\.\d{1,2})?)$/.test(text.trim())) return null;
  const parts = text.trim().split(".");
  const whole = Number(parts[0]);
  const frac = Number((parts[1] ?? "").padEnd(2, "0"));
  const bps = whole * 100 + frac;
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > maxPct * 100) return null;
  return bps;
}

function parsePositiveInt(text: string, min: number, max: number): number | null {
  if (!/^[0-9]{1,12}$/.test(text.trim())) return null;
  const num = Number(text.trim());
  if (!Number.isSafeInteger(num) || num < min || num > max) return null;
  return num;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: "grid", gap: "5px", minWidth: 0 }}>
      <span style={{ fontSize: "12px", fontWeight: 600, color: "#cbd5e1" }}>{label}</span>
      {children}
    </label>
  );
}

interface LaunchFormState {
  name: string;
  symbol: string;
  meta: string;
  supplyLots: string;
  tokensPerLot: string;
  basePriceRaw: string;
  stepBps: string;
  windowSec: string;
  deadlineSec: string;
  buyTaxPct: string;
  sellTaxPct: string;
  marketingPct: string;
}

const DEFAULT_FORM: LaunchFormState = {
  name: "Firstcall Launch",
  symbol: "FCLV",
  meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
  supplyLots: "3000",
  tokensPerLot: "100000",
  basePriceRaw: "1000000",
  stepBps: "300",
  windowSec: "3600",
  deadlineSec: "1800",
  buyTaxPct: "3",
  sellTaxPct: "5",
  marketingPct: "50",
};

function validateForm(form: LaunchFormState) {
  const name = form.name.trim();
  const symbol = form.symbol.trim();
  const meta = form.meta.trim();
  const supplyLots = parsePositiveInt(form.supplyLots, 1, 100_000_000);
  const tokensPerLot = parsePositiveInt(form.tokensPerLot, 1, 100_000_000);
  const basePriceRaw = parsePositiveInt(form.basePriceRaw, 1, 8_388_607);
  const stepBps = parsePositiveInt(form.stepBps, 100, 2000);
  const windowSec = parsePositiveInt(form.windowSec, 60, 3_888_000);
  const deadlineSec = parsePositiveInt(form.deadlineSec, 300, 604_800);
  const buyTaxRate = parsePercentToBps(form.buyTaxPct, 10);
  const sellTaxRate = parsePercentToBps(form.sellTaxPct, 10);
  const marketingBps = parsePercentToBps(form.marketingPct, 100);

  if (
    !name || name.length > 64 || !symbol || symbol.length > 16 || meta.length > 256 ||
    supplyLots === null || tokensPerLot === null || supplyLots * tokensPerLot < 2 ||
    basePriceRaw === null || stepBps === null || windowSec === null || deadlineSec === null ||
    buyTaxRate === null || sellTaxRate === null || marketingBps === null
  ) {
    return null;
  }

  return {
    name,
    symbol,
    meta,
    supplyLots: BigInt(supplyLots),
    tokensPerLot: BigInt(tokensPerLot),
    basePriceRaw: BigInt(basePriceRaw),
    stepBps,
    bidWindow: BigInt(windowSec),
    deadline: BigInt(deadlineSec),
    buyTaxRate,
    sellTaxRate,
    marketingBps,
  };
}

function mapHostError(cause: unknown, t: (k: string) => string, fallback: string): string {
  if (!(cause instanceof Error)) return fallback;
  if (cause.message === "walletUnavailable") return t("walletUnavailable");
  if (cause.message === "connectWallet") return t("connectWallet");
  if (cause.message === "wrongChain") return t("switchChain");
  if (cause.message === "walletRejected") return t("walletRejected");
  if (cause.message === "walletBusy") return t("walletBusy");
  if (cause.message === "simulationFailed") return t("simulationFailed");
  if (cause.message === "creationFeeChanged") return t("feeChanged");
  if (cause.message === "factoryUnavailable") return t("factoryUnavailable");
  if (cause.message === "receiptUnavailable") return t("receiptError");
  return fallback;
}

export function LauncherConfig({ context, messages, host }: ConfigProps) {
  const t = (key: string): string => (messages && messages[key]) || key;
  const [form, setForm] = useState<LaunchFormState>(DEFAULT_FORM);
  const [review, setReview] = useState<{ cfg: NonNullable<ReturnType<typeof validateForm>>; fee: string | null } | null>(null);
  const [prepared, setPrepared] = useState<{ configuration: string; valueWei: string; account: string } | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [redirectFailed, setRedirectFailed] = useState(false);
  const lockRef = useRef(false);

  const identity = context?.identity;
  const factoryAddr = identity?.factoryAddress || USD_FACTORY_97;
  const chainId = identity?.chainId ?? 97;
  const draft = validateForm(form);

  const hostWallet = host?.wallet;
  const hostQuote = host?.quote;
  const hostEncode = host?.encode;
  const hostSubmit = host?.submit;
  const hostCheckReceipt = host?.checkReceipt;
  const hostOpenLauncher = host?.openLauncher;
  const hostRedirect = host?.redirect;

  const account = hostWallet?.account ?? null;
  const wrongChain = Boolean(hostWallet && hostWallet.chainId !== chainId);
  const canTransact = Boolean(
    chainId === 97 &&
      factoryAddr.toLowerCase() === USD_FACTORY_97 &&
      hostWallet &&
      hostQuote &&
      hostEncode &&
      hostSubmit
  );
  const sameWallet = Boolean(account && prepared && prepared.account === account.toLowerCase());
  const createdAddr =
    submission?.status === "success" && submission.launcherAddress && ADDR_RE.test(submission.launcherAddress)
      ? submission.launcherAddress
      : null;

  const updateField = (key: keyof LaunchFormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setReview(null);
    setPrepared(null);
    setError(null);
  };

  const totalSupplyTokens = draft ? (draft.supplyLots * draft.tokensPerLot * 2n).toString() : null;
  const floorRaiseWei = draft ? (draft.supplyLots * draft.basePriceRaw * QUOTE_RATE).toString() : null;

  async function handleReview() {
    const cfg = validateForm(form);
    if (!cfg || lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const fee = canTransact && hostQuote ? await hostQuote() : null;
      if (canTransact && (fee === null || !UNSIGNED_RE.test(fee))) {
        setError(t("feeUnavailable"));
      }
      setReview({ cfg, fee: fee !== null && UNSIGNED_RE.test(fee) ? fee : null });
    } catch {
      setError(t("feeUnavailable"));
      setReview({ cfg, fee: null });
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  async function handlePrepare() {
    if (!canTransact || !review || lockRef.current || !hostWallet || !hostQuote || !hostEncode) return;
    if (!account) {
      hostWallet.connect();
      return;
    }
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (wrongChain) {
        await hostWallet.switchChain();
        return;
      }
      const fee = await hostQuote();
      if (fee === null || !UNSIGNED_RE.test(fee)) {
        setError(t("feeUnavailable"));
        return;
      }
      if (review.fee !== null && fee !== review.fee) {
        setReview({ ...review, fee });
        setError(t("feeChanged"));
        return;
      }
      const configuration = hostEncode(FIRSTCALL_CONFIG_ABI, [review.cfg]);
      if (!configuration) {
        setError(t("prepareError"));
        return;
      }
      setPrepared({ configuration, valueWei: fee, account: account.toLowerCase() });
    } catch (cause) {
      setError(mapHostError(cause, t, t("prepareError")));
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (!canTransact || !prepared || !sameWallet || wrongChain || lockRef.current || !hostSubmit) return;
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await hostSubmit({
        kind: "create",
        configuration: prepared.configuration,
        valueWei: prepared.valueWei,
      });
      setSubmission(res);
      setPrepared(null);
    } catch (cause) {
      setPrepared(null);
      setError(mapHostError(cause, t, t("submitError")));
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  async function handleRecheck() {
    if (!submission || !HASH_RE.test(submission.hash) || !hostCheckReceipt || lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await hostCheckReceipt(submission.hash);
      setSubmission(res);
    } catch (cause) {
      setError(mapHostError(cause, t, t("receiptError")));
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  function handleOpenMiniApp() {
    const accepted = hostRedirect ? hostRedirect("/apps/firstcall") : false;
    if (!accepted) setRedirectFailed(true);
  }

  return (
    <section style={shellStyle} aria-label={t("createTitle")}>
      <header style={headerStyle}>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <span
            style={{
              display: "inline-block",
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.05em",
              padding: "3px 10px",
              borderRadius: "999px",
              background: "rgba(56, 189, 248, 0.16)",
              color: "#7dd3fc",
              marginBottom: "8px",
            }}
          >
            {t("badge")}
          </span>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 700 }}>{t("createTitle")}</h2>
          <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#94a3b8" }}>{t("createIntro")}</p>
        </div>
        <span
          style={{
            padding: "4px 10px",
            borderRadius: "999px",
            border: "1px solid rgba(148, 163, 184, 0.35)",
            fontSize: "12px",
            color: "#cbd5e1",
          }}
        >
          {t("network")}
        </span>
      </header>

      <div
        style={{
          ...bodyStyle,
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
          alignItems: "start",
        }}
      >
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "12px" }}>
          <div style={{ fontSize: "13px", fontWeight: 700, color: "#e2e8f0" }}>{t("tokenSection")}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>
            <Field label={t("name")}>
              <input value={form.name} maxLength={64} style={inputStyle} onChange={(e) => updateField("name", e.target.value)} />
            </Field>
            <Field label={t("symbol")}>
              <input value={form.symbol} maxLength={16} style={inputStyle} onChange={(e) => updateField("symbol", e.target.value)} />
            </Field>
          </div>
          <Field label={t("meta")}>
            <input value={form.meta} maxLength={256} style={inputStyle} onChange={(e) => updateField("meta", e.target.value)} />
          </Field>

          <div style={{ fontSize: "13px", fontWeight: 700, color: "#e2e8f0", marginTop: "4px" }}>{t("auctionSection")}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>
            <Field label={t("supplyLots")}>
              <input value={form.supplyLots} inputMode="numeric" style={inputStyle} onChange={(e) => updateField("supplyLots", e.target.value)} />
            </Field>
            <Field label={t("tokensPerLot")}>
              <input value={form.tokensPerLot} inputMode="numeric" style={inputStyle} onChange={(e) => updateField("tokensPerLot", e.target.value)} />
            </Field>
            <Field label={t("basePriceRaw")}>
              <input value={form.basePriceRaw} inputMode="numeric" style={inputStyle} onChange={(e) => updateField("basePriceRaw", e.target.value)} />
            </Field>
            <Field label={t("stepBps")}>
              <select value={form.stepBps} style={inputStyle} onChange={(e) => updateField("stepBps", e.target.value)}>
                <option value="100">100 bps (1%)</option>
                <option value="200">200 bps (2%)</option>
                <option value="300">300 bps (3%)</option>
                <option value="500">500 bps (5%)</option>
              </select>
            </Field>
            <Field label={t("windowSec")}>
              <input value={form.windowSec} inputMode="numeric" style={inputStyle} onChange={(e) => updateField("windowSec", e.target.value)} />
            </Field>
            <Field label={t("deadlineSec")}>
              <input value={form.deadlineSec} inputMode="numeric" style={inputStyle} onChange={(e) => updateField("deadlineSec", e.target.value)} />
            </Field>
          </div>

          <div style={{ fontSize: "13px", fontWeight: 700, color: "#e2e8f0", marginTop: "4px" }}>{t("taxSection")}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "10px" }}>
            <Field label={t("buyTax")}>
              <input value={form.buyTaxPct} inputMode="decimal" style={inputStyle} onChange={(e) => updateField("buyTaxPct", e.target.value)} />
            </Field>
            <Field label={t("sellTax")}>
              <input value={form.sellTaxPct} inputMode="decimal" style={inputStyle} onChange={(e) => updateField("sellTaxPct", e.target.value)} />
            </Field>
            <Field label={t("marketingShare")}>
              <input value={form.marketingPct} inputMode="decimal" style={inputStyle} onChange={(e) => updateField("marketingPct", e.target.value)} />
            </Field>
          </div>
        </fieldset>

        <aside
          style={{
            padding: "16px",
            borderRadius: "12px",
            background: "rgba(15, 23, 42, 0.72)",
            border: "1px solid rgba(148, 163, 184, 0.18)",
            display: "grid",
            gap: "12px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>{review ? t("reviewCreation") : t("summary")}</h3>
          <dl style={{ margin: 0, display: "grid", gap: "10px", fontSize: "13px" }}>
            <div>
              <dt style={{ color: "#94a3b8", fontSize: "11px" }}>{t("name")}</dt>
              <dd style={{ margin: "2px 0 0", fontWeight: 600 }}>
                {form.name.trim() || t("unknown")} ({form.symbol.trim() || "?"})
              </dd>
            </div>
            <div>
              <dt style={{ color: "#94a3b8", fontSize: "11px" }}>{t("totalSupply")}</dt>
              <dd style={{ ...monoStyle, margin: "2px 0 0" }}>{totalSupplyTokens ?? t("unknown")}</dd>
            </div>
            <div>
              <dt style={{ color: "#94a3b8", fontSize: "11px" }}>{t("minFloorRaise")}</dt>
              <dd style={{ ...monoStyle, margin: "2px 0 0" }}>
                {formatUnits18(floorRaiseWei, "USD", t("unknown"))}
              </dd>
            </div>
            <div>
              <dt style={{ color: "#94a3b8", fontSize: "11px" }}>{t("creatorBuy")}</dt>
              <dd style={{ margin: "2px 0 0", color: "#5eead4", fontWeight: 600 }}>{t("creatorBuyZero")}</dd>
            </div>
            <div>
              <dt style={{ color: "#94a3b8", fontSize: "11px" }}>{t("factory")}</dt>
              <dd style={{ ...monoStyle, margin: "2px 0 0", fontSize: "12px" }}>{shortAddr(factoryAddr, t("none"))}</dd>
            </div>
            {review?.fee && (
              <div>
                <dt style={{ color: "#94a3b8", fontSize: "11px" }}>{t("creationFee")}</dt>
                <dd style={{ ...monoStyle, margin: "2px 0 0" }}>{formatUnits18(review.fee, "tBNB", t("unknown"))}</dd>
              </div>
            )}
            {sameWallet && account && (
              <div>
                <dt style={{ color: "#94a3b8", fontSize: "11px" }}>{t("walletAccount")}</dt>
                <dd style={{ ...monoStyle, margin: "2px 0 0", fontSize: "12px" }}>{shortAddr(account, t("none"))}</dd>
              </div>
            )}
          </dl>

          <p role="status" style={{ margin: 0, fontSize: "12px", color: "#cbd5e1" }}>
            {review
              ? canTransact
                ? sameWallet
                  ? t("confirmReady")
                  : t("prepareHelp")
                : t("reviewOnly")
              : draft
                ? t("draftReady")
                : t("draftIncomplete")}
          </p>

          {error && (
            <p role="alert" style={{ margin: 0, fontSize: "12px", color: "#fca5a5" }}>
              {error}
            </p>
          )}

          {submission && (
            <div role="status" style={{ fontSize: "12px", color: "#cbd5e1", display: "grid", gap: "4px" }}>
              <span>
                {submission.status === "success"
                  ? t("success")
                  : submission.status === "pending"
                    ? t("pendingTx")
                    : submission.status === "reverted"
                      ? t("reverted")
                      : t("unverified")}
              </span>
              {HASH_RE.test(submission.hash) && <span style={monoStyle}>{submission.hash}</span>}
            </div>
          )}

          {createdAddr && hostOpenLauncher && (
            <button type="button" style={btnStyle(true)} onClick={() => hostOpenLauncher(createdAddr)}>
              {t("openLauncher")}
            </button>
          )}

          {(submission?.status === "pending" || submission?.status === "unverified") && hostCheckReceipt && (
            <button type="button" disabled={busy} style={btnStyle(false, busy)} onClick={() => void handleRecheck()}>
              {t("checkReceipt")}
            </button>
          )}

          <div style={{ display: "grid", gap: "8px" }}>
            {review && canTransact && (
              <button
                type="button"
                disabled={busy || !draft}
                style={btnStyle(true, busy || !draft)}
                onClick={sameWallet && !wrongChain ? () => void handleConfirm() : () => void handlePrepare()}
              >
                {busy
                  ? t("working")
                  : !account
                    ? t("connectWallet")
                    : wrongChain
                      ? t("switchChain")
                      : sameWallet
                        ? t("confirmCreation")
                        : t("prepareCreation")}
              </button>
            )}

            <button
              type="button"
              disabled={busy || (!draft && !review)}
              style={btnStyle(!review, busy || (!draft && !review))}
              onClick={
                review
                  ? () => {
                      setReview(null);
                      setPrepared(null);
                      setError(null);
                    }
                  : () => void handleReview()
              }
            >
              {review ? t("editConfiguration") : busy ? t("working") : t("reviewCreation")}
            </button>

            <button type="button" style={btnStyle(false)} onClick={handleOpenMiniApp}>
              {t("openApp")}
            </button>
            {redirectFailed && <span style={{ fontSize: "12px", color: "#fbbf24" }}>{t("redirectUnavailable")}</span>}
          </div>
        </aside>
      </div>
    </section>
  );
}

export function Launcher({ context, messages, host }: DetailProps) {
  const [redirectFailed, setRedirectFailed] = useState(false);
  const t = (key: string): string => (messages && messages[key]) || key;
  const launcherAddr = context?.launcherAddress ?? null;
  const snap = context?.snapshot ?? null;
  const locale = context?.locale || "en";
  const quoteSymbol =
    context?.quoteSymbol ||
    (snap?.quoteUnderlying && ZERO_ADDR_RE.test(snap.quoteUnderlying) ? "BNB" : "USD");

  const stateCode = snap?.batchState ?? "0";
  const stateText = t(`state${stateCode}`);
  const launchedToken = snap?.launchedToken ?? null;
  const hasLaunchedToken = Boolean(launchedToken && ADDR_RE.test(launchedToken));

  const handleOpenApp = () => {
    const validAddr = launcherAddr && ADDR_RE.test(launcherAddr);
    const target = validAddr ? `/apps/firstcall?launcher=${launcherAddr.toLowerCase()}` : "/apps/firstcall";
    const accepted = host?.redirect ? host.redirect(target) : false;
    if (!accepted) setRedirectFailed(true);
  };

  const handleOpenToken = () => {
    if (!hasLaunchedToken || !launchedToken) return;
    const accepted = host?.redirect ? host.redirect(`/bnb-testnet/${launchedToken.toLowerCase()}`) : false;
    if (!accepted) setRedirectFailed(true);
  };

  return (
    <section style={shellStyle} aria-label={t("title")}>
      <header style={headerStyle}>
        <div style={{ flex: "1 1 240px", minWidth: 0 }}>
          <span
            style={{
              display: "inline-block",
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.05em",
              padding: "3px 10px",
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
        <span
          style={{
            padding: "4px 10px",
            borderRadius: "999px",
            border: "1px solid rgba(148, 163, 184, 0.35)",
            fontSize: "12px",
            color: "#cbd5e1",
          }}
        >
          {t("network")}
        </span>
      </header>

      <div style={bodyStyle}>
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
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
              gap: "10px",
            }}
          >
            {[
              [t("stateLabel"), stateText],
              [t("ordersLabel"), snap.orderCount ?? "0"],
              [t("closeAtLabel"), formatUtc(snap.closeAt, locale, t("pending"))],
              [t("clearingPriceLabel"), formatUnits18(snap.clearingPriceWei, quoteSymbol, t("pending"))],
              [t("raisedLabel"), formatUnits18(snap.raisedWei, quoteSymbol, t("pending"))],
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
                <div style={{ ...monoStyle, fontSize: "13.5px", fontWeight: 600, color: "#f8fafc" }}>{value}</div>
              </div>
            ))}
          </div>
        )}

        <div
          style={{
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

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
          <button type="button" onClick={handleOpenApp} style={btnStyle(true)}>
            {t("openApp")}
          </button>
          {hasLaunchedToken && (
            <button type="button" onClick={handleOpenToken} style={btnStyle(false)}>
              {t("openToken")}
            </button>
          )}
        </div>
        {redirectFailed && <div style={{ fontSize: "12px", color: "#fbbf24" }}>{t("redirectUnavailable")}</div>}

        <details style={{ borderTop: "1px solid rgba(148, 163, 184, 0.16)", paddingTop: "10px", fontSize: "12px" }}>
          <summary style={{ cursor: "pointer", fontWeight: 600, color: "#cbd5e1" }}>{t("contracts")}</summary>
          <dl style={{ margin: "10px 0 0", display: "grid", gap: "6px" }}>
            <div>
              <dt style={{ color: "#94a3b8" }}>{t("factory")}</dt>
              <dd style={{ ...monoStyle, margin: "2px 0 0" }}>
                {context?.identity?.factoryAddress || USD_FACTORY_97}
              </dd>
            </div>
            {launcherAddr && (
              <div>
                <dt style={{ color: "#94a3b8" }}>{t("launcher")}</dt>
                <dd style={{ ...monoStyle, margin: "2px 0 0" }}>{launcherAddr}</dd>
              </div>
            )}
            {snap?.creator && !ZERO_ADDR_RE.test(snap.creator) && (
              <div>
                <dt style={{ color: "#94a3b8" }}>{t("creator")}</dt>
                <dd style={{ ...monoStyle, margin: "2px 0 0" }}>{snap.creator}</dd>
              </div>
            )}
          </dl>
        </details>
      </div>
    </section>
  );
}
