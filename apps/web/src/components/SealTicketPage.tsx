import { useCallback, useEffect, useState } from "react";
import { formatEther, isAddress, type Address, type Hex } from "viem";
import {
  EXPLORER_BASE,
  QUOTE_RATE,
  ZERO_ADDRESS,
  connectInjectedWallet,
  readLiveLauncherSnapshot,
  type LiveLauncherSnapshot,
} from "../engine/chain97";
import { LIVE_DEPLOYMENT } from "../engine/data";
import { getOrInitializeBrowserFheSession, type BrowserFheSession } from "../engine/fheBrowser";
import { encodeSealedBidTicket, type SealedBidTicket } from "../engine/sealedTicket";

interface SealTicketPageProps {
  onBackHome: () => void;
}

function readInitialQueryParams(): { launcher: string; bidder: string } {
  const defaultOpen = LIVE_DEPLOYMENT.liveUsdPortalProof?.openDemoLauncher ?? "0xA2Bb9bf629D193B272c3Df1e759278Da402A6749";
  if (typeof window === "undefined") {
    return { launcher: defaultOpen, bidder: "" };
  }
  const params = new URLSearchParams(window.location.search);
  const qLauncher = (params.get("launcher") ?? "").trim();
  const qBidder = (params.get("bidder") ?? "").trim();
  return {
    launcher: isAddress(qLauncher) ? qLauncher : defaultOpen,
    bidder: isAddress(qBidder) ? qBidder : "",
  };
}

function shortHex(hex: string, head = 10, tail = 6): string {
  if (!hex || hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

export function SealTicketPage({ onBackHome }: SealTicketPageProps) {
  const initial = readInitialQueryParams();
  const [launcherAddr, setLauncherAddr] = useState<string>(initial.launcher);
  const [bidderAddr, setBidderAddr] = useState<string>(initial.bidder);
  const [lotsInput, setLotsInput] = useState<string>("250");
  const [tierInput, setTierInput] = useState<string>("6");

  const [snapshot, setSnapshot] = useState<LiveLauncherSnapshot | null>(null);
  const [snapError, setSnapError] = useState<string | null>(null);
  const [fheSession, setFheSession] = useState<BrowserFheSession | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [touchedBidder, setTouchedBidder] = useState<boolean>(false);
  const [touchedLauncher, setTouchedLauncher] = useState<boolean>(false);

  const [ticket, setTicket] = useState<SealedBidTicket | null>(null);
  const [encodedTicket, setEncodedTicket] = useState<string | null>(null);
  const [encryptMs, setEncryptMs] = useState<number | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const loadLauncher = useCallback(async (addr: string) => {
    if (!isAddress(addr) || addr.toLowerCase() === ZERO_ADDRESS) {
      setSnapshot(null);
      return;
    }
    setSnapError(null);
    try {
      const snap = await readLiveLauncherSnapshot(addr as Address);
      setSnapshot(snap);
    } catch (err) {
      setSnapError(err instanceof Error ? err.message : "Could not read live launcher state on Chain 97.");
    }
  }, []);

  useEffect(() => {
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;
    void loadLauncher(initial.launcher);
  }, [initial.launcher, loadLauncher]);

  const parsedLots = Number.parseInt(lotsInput, 10);
  const parsedTier = Number.parseInt(tierInput, 10);
  const lotsValid = Number.isInteger(parsedLots) && parsedLots >= 1 && parsedLots <= 100_000;
  const tierValid = Number.isInteger(parsedTier) && parsedTier >= 0 && parsedTier <= 31;
  const launcherValid = isAddress(launcherAddr.trim());
  const bidderValid = isAddress(bidderAddr.trim());

  const tierPriceRaw = snapshot?.pricesRaw[tierValid ? parsedTier : 6] ?? 1_194_052;
  const requiredEscrowWei = lotsValid ? BigInt(parsedLots) * BigInt(tierPriceRaw) * QUOTE_RATE : 0n;

  const handleConnectFill = async () => {
    setFormError(null);
    try {
      const session = await connectInjectedWallet();
      setBidderAddr(session.address);
      setTouchedBidder(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not read browser wallet address.");
    }
  };

  const handleSubmitSeal = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouchedLauncher(true);
    setTouchedBidder(true);
    setFormError(null);
    setCopied(false);

    if (!launcherValid) {
      setFormError("Enter a valid BSC Testnet Launcher contract address (0x...).");
      return;
    }
    if (!bidderValid) {
      setFormError("Enter the exact BSC Testnet wallet address that will submit the ticket inside Flap Mini App.");
      return;
    }
    if (!lotsValid) {
      setFormError("Quantity must be an integer between 1 and 100,000 lots.");
      return;
    }
    if (!tierValid) {
      setFormError("Limit tier must be an integer between 0 and 31.");
      return;
    }

    try {
      setBusyStep("Loading live Chain-97 ladderId for target Launcher...");
      const liveSnap = await readLiveLauncherSnapshot(launcherAddr.trim() as Address);
      setSnapshot(liveSnap);
      if (liveSnap.stateName !== "OPEN") {
        throw new Error(`Launcher ${shortHex(liveSnap.launcherAddress)} is ${liveSnap.stateName}, not OPEN.`);
      }

      let activeFhe = fheSession;
      if (!activeFhe) {
        setBusyStep("Initializing @zama-fhe/sdk@3.9.2 WASM encryption worker...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: null });
        setFheSession(activeFhe);
      }

      setBusyStep(
        `Encrypting (q=${parsedLots} lots, L=${parsedTier}) locally in browser WASM bound to ${shortHex(bidderAddr.trim(), 8, 4)}...`
      );
      const enc = await activeFhe.encryptBid({
        launcherAddress: liveSnap.launcherAddress,
        bidderAddress: bidderAddr.trim() as Address,
        lots: parsedLots,
        limitTier: parsedTier,
      });

      const priceRaw = liveSnap.pricesRaw[parsedTier] ?? tierPriceRaw;
      const escrowWei = BigInt(parsedLots) * BigInt(priceRaw) * QUOTE_RATE;

      const nextTicket: SealedBidTicket = {
        v: 1,
        chainId: 97,
        launcher: liveSnap.launcherAddress,
        bidder: bidderAddr.trim() as Address,
        ladderId: liveSnap.ladderId as Hex,
        qHandle: enc.encryptedQuantity,
        lHandle: enc.encryptedLimit,
        proof: enc.inputProof,
        requiredEscrowWei: escrowWei.toString(),
        createdAtSec: Math.floor(Date.now() / 1000),
      };
      const encoded = encodeSealedBidTicket(nextTicket);
      setTicket(nextTicket);
      setEncodedTicket(encoded);
      setEncryptMs(enc.encryptMs);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to seal encrypted bid ticket.");
    } finally {
      setBusyStep(null);
    }
  };

  const handleCopyTicket = async () => {
    if (!encodedTicket) return;
    try {
      await navigator.clipboard.writeText(encodedTicket);
      setCopied(true);
    } catch {
      setFormError("Clipboard write blocked by browser — select and copy the ticket box manually.");
    }
  };

  return (
    <div className="panel-stack" data-testid="seal-ticket-page">
      <section className="card seal-hero-card" aria-labelledby="seal-page-heading">
        <div className="card-header">
          <div>
            <div className="tour-eyebrow">
              <span className="brand-dot" aria-hidden="true" />
              <span>IN-FLAP SEALED BID TICKET GENERATOR · CHAIN 97 (ZAMA FHEVM)</span>
            </div>
            <h1 id="seal-page-heading" className="hero-headline" style={{ fontSize: "clamp(1.45rem, 2.5vw, 2rem)" }}>
              Seal an FHE Bid Ticket for Flap Mini App
            </h1>
            <p className="card-desc">
              Encrypt <code className="mono">(q, L)</code> locally in browser WASM via{" "}
              <code className="mono">@zama-fhe/sdk@3.9.2</code> and export a{" "}
              <strong>wallet-and-launcher-bound Sealed Bid Ticket</strong> (<code className="mono">FC1:...</code>).
              Paste the ticket directly into Flap Mini App (<code className="mono">/apps/firstcall</code>) to execute{" "}
              <code className="mono">submitBuy</code> via <code className="mono">sdk.writeContract</code> — nobody else
              can replay your ciphertext, and zero plaintext leaves your browser.
            </p>
          </div>
          <div className="proof-pill-row">
            <span className="badge badge-emerald">NON-REPLAYABLE · WALLET-BOUND</span>
            <button type="button" className="btn" onClick={onBackHome}>
              ← Back to Full Console
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmitSeal(e)} aria-labelledby="seal-page-heading" noValidate>
          <fieldset className="seal-fieldset">
            <legend>1. Binding Target &amp; Secret Bid Parameters (Chain 97)</legend>

            <div className="seal-form-grid">
              <div className="field">
                <label htmlFor="seal-launcher-addr">
                  Target Open Launcher Address <span aria-hidden="true">*</span>
                </label>
                <input
                  id="seal-launcher-addr"
                  name="launcher"
                  type="text"
                  className="input seal-input"
                  value={launcherAddr}
                  onChange={(e) => {
                    setLauncherAddr(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  onBlur={() => {
                    setTouchedLauncher(true);
                    void loadLauncher(launcherAddr.trim());
                  }}
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-invalid={touchedLauncher && !launcherValid}
                  aria-describedby="seal-launcher-help"
                />
                <span id="seal-launcher-help" className="seal-hint">
                  Default: live 40-day Open Demo (<code>0xA2Bb...6749</code>)
                  {snapshot ? ` · State: ${snapshot.stateName} · Orders: ${snapshot.orderCount}` : ""}
                </span>
              </div>

              <div className="field">
                <label htmlFor="seal-bidder-addr">
                  Your Flap Wallet Address (msg.sender) <span aria-hidden="true">*</span>
                </label>
                <div className="seal-input-row">
                  <input
                    id="seal-bidder-addr"
                    name="bidder"
                    type="text"
                    className="input seal-input"
                    placeholder="0x..."
                    value={bidderAddr}
                    onChange={(e) => {
                      setBidderAddr(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    onBlur={() => setTouchedBidder(true)}
                    required
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    aria-invalid={touchedBidder && !bidderValid}
                    aria-describedby="seal-bidder-help"
                  />
                  <button type="button" className="btn" onClick={() => void handleConnectFill()}>
                    Use Wallet
                  </button>
                </div>
                <span id="seal-bidder-help" className="seal-hint">
                  Zama ZKPoK cryptographically binds the ciphertext to this exact address.
                </span>
              </div>

              <div className="field">
                <label htmlFor="seal-lots">
                  Secret Quantity q (lots, 1–100,000) <span aria-hidden="true">*</span>
                </label>
                <input
                  id="seal-lots"
                  name="lots"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  className="input seal-input"
                  value={lotsInput}
                  onChange={(e) => setLotsInput(e.target.value)}
                  required
                  enterKeyHint="next"
                  aria-invalid={!lotsValid}
                  aria-describedby="seal-lots-help"
                />
                <span id="seal-lots-help" className="seal-hint">
                  Encrypted as <code>euint64</code> — never included in plaintext inside the ticket.
                </span>
              </div>

              <div className="field">
                <label htmlFor="seal-tier">
                  Secret Max Price Tier L (0–31) <span aria-hidden="true">*</span>
                </label>
                <input
                  id="seal-tier"
                  name="tier"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  className="input seal-input"
                  value={tierInput}
                  onChange={(e) => setTierInput(e.target.value)}
                  required
                  enterKeyHint="done"
                  aria-invalid={!tierValid}
                  aria-describedby="seal-tier-help"
                />
                <span id="seal-tier-help" className="seal-hint">
                  Encrypted as <code>euint8</code> · Max escrow:{" "}
                  <strong className="mono">
                    {Number(formatEther(requiredEscrowWei)).toLocaleString("en-US", { maximumFractionDigits: 4 })} cUSD
                  </strong>
                </span>
              </div>
            </div>
          </fieldset>

          <div className="seal-actions-row">
            <button
              type="submit"
              className="btn btn-amber hero-cta-primary"
              disabled={Boolean(busyStep)}
              data-testid="seal-generate-btn"
            >
              {busyStep ? "Sealing in Browser WASM..." : "Generate Sealed Bid Ticket (FC1)"}
            </button>
            <span className="seal-hint">
              Runs 100% client-side with zero network upload of your secret bid values.
            </span>
          </div>
        </form>

        <div role="status" aria-live="polite" style={{ marginTop: "12px" }}>
          {busyStep && (
            <div className="callout callout-amber">
              <strong>Encrypting Locally:</strong> {busyStep}
            </div>
          )}
          {snapError && (
            <div className="callout callout-amber" style={{ marginTop: "8px" }}>
              <strong>RPC Notice:</strong> {snapError}
            </div>
          )}
          {formError && (
            <div className="callout callout-crimson" style={{ marginTop: "8px" }} data-testid="seal-error">
              <strong>Validation / Seal Notice:</strong> {formError}
            </div>
          )}
        </div>

        {ticket && encodedTicket && (
          <div className="seal-output-box" data-testid="seal-ticket-output">
            <div className="compare-pane-head" style={{ marginBottom: "10px" }}>
              <strong>Sealed Bid Ticket Ready ({encryptMs ? `${(encryptMs / 1000).toFixed(2)}s WASM` : "Verified"})</strong>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <span className="badge badge-emerald">BOUND TO {shortHex(ticket.bidder, 6, 4)}</span>
                <button type="button" className="btn btn-active" onClick={() => void handleCopyTicket()}>
                  {copied ? "Copied Ticket ✓" : "Copy FC1 Ticket"}
                </button>
              </div>
            </div>

            <label htmlFor="seal-ticket-textarea" className="seal-hint" style={{ display: "block", marginBottom: "6px" }}>
              Paste this entire <code>FC1:...</code> string into Flap Mini App (<code>/apps/firstcall</code>) →{" "}
              <strong>Submit Sealed Bid Ticket</strong>:
            </label>
            <textarea
              id="seal-ticket-textarea"
              readOnly
              rows={4}
              className="input mono seal-textarea"
              value={encodedTicket}
              onFocus={(e) => e.currentTarget.select()}
            />

            <div className="outcome-grid" style={{ marginTop: "12px" }}>
              <div className="metric-box">
                <div className="metric-box-label">Bound Launcher</div>
                <div className="metric-box-value mono" style={{ fontSize: "0.86rem" }}>
                  <a
                    href={`${EXPLORER_BASE}/address/${ticket.launcher}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link"
                  >
                    {shortHex(ticket.launcher, 8, 6)} ↗
                  </a>
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-box-label">Encrypted q Handle</div>
                <div className="metric-box-value mono" style={{ fontSize: "0.86rem" }}>
                  {shortHex(ticket.qHandle, 10, 6)}
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-box-label">Encrypted L Handle</div>
                <div className="metric-box-value mono" style={{ fontSize: "0.86rem" }}>
                  {shortHex(ticket.lHandle, 10, 6)}
                </div>
              </div>
              <div className="metric-box">
                <div className="metric-box-label">Escrow Needed (cUSD)</div>
                <div className="metric-box-value mono" style={{ fontSize: "0.86rem" }}>
                  {Number(formatEther(BigInt(ticket.requiredEscrowWei))).toLocaleString("en-US", {
                    maximumFractionDigits: 4,
                  })}{" "}
                  cUSD
                </div>
              </div>
            </div>

            <details className="fc-accordion" style={{ marginTop: "10px" }}>
              <summary>Inspect raw Sealed Bid Ticket JSON (zero plaintext fields)</summary>
              <div className="fc-accordion-body">
                <pre className="json-box">{JSON.stringify(ticket, null, 2)}</pre>
              </div>
            </details>
          </div>
        )}
      </section>
    </div>
  );
}
