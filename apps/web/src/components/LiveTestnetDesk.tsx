import { useCallback, useEffect, useState } from "react";
import { formatEther, isAddress, parseEther, type Address, type Hex } from "viem";
import {
  EXPLORER_BASE,
  FLAP_TESTNET_USD,
  QUOTE_RATE,
  ZERO_ADDRESS,
  ZERO_HANDLE,
  buildApproveQuoteTx,
  buildClaimOrdersTx,
  buildConfidentialTransferTx,
  buildMintTestUsdTx,
  buildSetOperatorTx,
  buildSubmitBuyTx,
  buildWrapQuoteTx,
  connectInjectedWallet,
  getPublicTestnetClient,
  readLiveLauncherSnapshot,
  readWalletBalances,
  sendPreparedTransaction,
  switchToBscTestnet,
  type LiveLauncherSnapshot,
  type WalletBalanceSnapshot,
  type WalletSession,
} from "../engine/chain97";
import { getOrInitializeBrowserFheSession, type BrowserFheSession } from "../engine/fheBrowser";
import { LIVE_DEPLOYMENT } from "../engine/data";

function shortAddr(addr: string | null | undefined): string {
  if (!addr || addr.toLowerCase() === ZERO_ADDRESS) return "None";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatQuote(wei: bigint, symbol: string): string {
  const num = Number(formatEther(wei));
  if (!Number.isFinite(num)) return `${wei.toString()} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${symbol}`;
}

export function LiveTestnetDesk() {
  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const defaultOpenLauncher = (liveRun?.openDemoLauncher ?? ZERO_ADDRESS) as Address;
  const settledLauncher = (liveRun?.settledLauncher ?? ZERO_ADDRESS) as Address;
  const cUsdAddress = (LIVE_DEPLOYMENT.contracts.find((c) => c.name.includes("cUSD"))?.address ??
    liveRun?.quoteWrapper ??
    ZERO_ADDRESS) as Address;

  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [launcherInput, setLauncherInput] = useState<string>(defaultOpenLauncher);
  const [snapshot, setSnapshot] = useState<LiveLauncherSnapshot | null>(null);
  const [settledSnap, setSettledSnap] = useState<LiveLauncherSnapshot | null>(null);
  const [balances, setBalances] = useState<WalletBalanceSnapshot | null>(null);
  const [fheSession, setFheSession] = useState<BrowserFheSession | null>(null);

  const [lots, setLots] = useState<number>(100);
  const [limitTier, setLimitTier] = useState<number>(5);
  const [wrapAmountUsd, setWrapAmountUsd] = useState<string>("500");

  // Post-claim confidential transfer demo (WP-3 frontend flow)
  const [claimOrderId, setClaimOrderId] = useState<string>("0");
  const [freshRecipientB, setFreshRecipientB] = useState<string>("");
  const [transferWholeTokens, setTransferWholeTokens] = useState<string>("10");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<Hex | null>(null);

  const crossOriginIsolated = typeof window !== "undefined" ? Boolean(window.crossOriginIsolated) : false;

  useEffect(() => {
    if (!busyAction) {
      setElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - t0) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [busyAction]);

  const refreshLauncher = useCallback(async (addr: string) => {
    if (!isAddress(addr) || addr.toLowerCase() === ZERO_ADDRESS) return;
    try {
      const snap = await readLiveLauncherSnapshot(addr as Address);
      setSnapshot(snap);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to read live Chain-97 Launcher state.");
    }
  }, []);

  useEffect(() => {
    if (defaultOpenLauncher.toLowerCase() !== ZERO_ADDRESS) {
      void refreshLauncher(defaultOpenLauncher);
    }
    if (settledLauncher.toLowerCase() !== ZERO_ADDRESS) {
      readLiveLauncherSnapshot(settledLauncher)
        .then(setSettledSnap)
        .catch(() => {
          // Bundled settled proof remains visible even if public RPC throttles
        });
    }
  }, [defaultOpenLauncher, settledLauncher, refreshLauncher]);

  const refreshBalances = useCallback(
    async (user: Address, snap: LiveLauncherSnapshot | null) => {
      if (!snap) return;
      try {
        const b = await readWalletBalances({
          user,
          launcherAddress: snap.launcherAddress,
          quoteUnderlying: snap.quoteUnderlying,
          quoteWrapper: snap.quoteWrapper,
          wrappedToken: snap.wrappedToken,
          launchedToken: snap.launchedToken,
        });
        setBalances(b);
      } catch {
        // Non-fatal balance refresh error
      }
    },
    []
  );

  useEffect(() => {
    if (wallet?.address && snapshot) {
      void refreshBalances(wallet.address, snapshot);
    }
  }, [wallet?.address, snapshot, refreshBalances]);

  const quoteSymbol =
    snapshot && snapshot.quoteUnderlying.toLowerCase() === ZERO_ADDRESS ? "BNB" : "USD";
  const confQuoteSymbol = quoteSymbol === "BNB" ? "cWBNB" : "cUSD";

  const handleConnect = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const session = await connectInjectedWallet();
      setWallet(session);
      setStatusMessage(`Connected ${shortAddr(session.address)} (${session.walletName}) on chain ${session.chainId}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Wallet connection failed.");
    }
  };

  const handleSwitchChain = async () => {
    setErrorMessage(null);
    try {
      await switchToBscTestnet();
      const session = await connectInjectedWallet();
      setWallet(session);
      setStatusMessage("Switched wallet to BNB Smart Chain Testnet (Chain 97).");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to switch network.");
    }
  };

  const handleInitFhe = async () => {
    setErrorMessage(null);
    setBusyAction("Initializing @zama-fhe/sdk v3.9.2 & verifying FHE public key on BSC Testnet...");
    try {
      const s = await getOrInitializeBrowserFheSession({ walletAddress: wallet?.address ?? null });
      setFheSession(s);
      setStatusMessage(
        `Zama FHE SDK ready in ${(s.initMs / 1000).toFixed(1)}s (${s.usedCachedKey ? "IndexedDB key cache" : "fresh verified CRS"}, ${s.crossOriginIsolated ? "multi-thread worker" : "single-thread fallback"}).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Zama SDK initialization failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const runWalletTx = async (
    label: string,
    txBuilder: () => { to: Address; data: Hex; value?: bigint; gas?: bigint }
  ) => {
    if (!wallet) {
      setErrorMessage("Connect a browser wallet on BSC Testnet (Chain 97) first.");
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    setBusyAction(label);
    try {
      const hash = await sendPreparedTransaction(wallet.address, txBuilder());
      setLastTxHash(hash);
      setStatusMessage(`${label} submitted. Waiting for Chain-97 confirmation...`);
      const pub = getPublicTestnetClient();
      const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (rc.status !== "success") {
        throw new Error(`Transaction reverted on-chain (${hash}).`);
      }
      setStatusMessage(`${label} confirmed in block ${rc.blockNumber.toString()}.`);
      if (snapshot) {
        await refreshLauncher(snapshot.launcherAddress);
        await refreshBalances(wallet.address, snapshot);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : `${label} failed.`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleMintUsd = () => {
    if (!wallet) return;
    void runWalletTx("Mint 5,000 Flap Testnet USD", () =>
      buildMintTestUsdTx(wallet.address, parseEther("5000"))
    );
  };

  const handleApproveAndWrap = async () => {
    if (!wallet || !snapshot) return;
    const amountWei = parseEther(wrapAmountUsd || "500");
    if (amountWei <= 0n) {
      setErrorMessage("Enter a positive USD amount to wrap.");
      return;
    }
    setErrorMessage(null);
    setBusyAction("Approving & wrapping Testnet USD into confidential cUSD...");
    try {
      const pub = getPublicTestnetClient();
      if ((balances?.quoteAllowanceWei ?? 0n) < amountWei) {
        const approveHash = await sendPreparedTransaction(
          wallet.address,
          buildApproveQuoteTx(FLAP_TESTNET_USD, snapshot.quoteWrapper, amountWei)
        );
        setStatusMessage(`Approve tx sent (${shortAddr(approveHash)}). Confirming...`);
        await pub.waitForTransactionReceipt({ hash: approveHash, timeout: 120_000 });
      }
      const wrapHash = await sendPreparedTransaction(
        wallet.address,
        buildWrapQuoteTx(snapshot.quoteWrapper, wallet.address, amountWei)
      );
      setLastTxHash(wrapHash);
      setStatusMessage(`Wrap tx sent (${shortAddr(wrapHash)}). Confirming...`);
      const rc = await pub.waitForTransactionReceipt({ hash: wrapHash, timeout: 120_000 });
      if (rc.status !== "success") throw new Error("Wrap transaction reverted.");
      setStatusMessage(`Wrapped ${wrapAmountUsd} USD into confidential cUSD (block ${rc.blockNumber.toString()}).`);
      await refreshBalances(wallet.address, snapshot);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Wrap failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSetOperator = () => {
    if (!wallet || !snapshot) return;
    const until = Math.floor(Date.now() / 1000) + 30 * 86_400;
    void runWalletTx(`Authorize ${confQuoteSymbol} operator for Launcher`, () =>
      buildSetOperatorTx(snapshot.quoteWrapper, snapshot.launcherAddress, until)
    );
  };

  const handleEncryptAndSubmitBid = async () => {
    if (!wallet || !snapshot) {
      setErrorMessage("Connect a BSC Testnet wallet and load an OPEN Launcher first.");
      return;
    }
    if (snapshot.stateName !== "OPEN") {
      setErrorMessage(`Launcher state is ${snapshot.stateName}; submitBuy requires OPEN.`);
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      let activeFhe = fheSession;
      if (!activeFhe) {
        setBusyAction("Stage 1/3: Initializing @zama-fhe/sdk & verifying Chain-97 FHE key...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: wallet.address });
        setFheSession(activeFhe);
      }

      setBusyAction(
        `Stage 2/3: Encrypting (q=${lots} lots, tier L=${limitTier}) with browser WASM ZK proof...`
      );
      const enc = await activeFhe.encryptBid({
        launcherAddress: snapshot.launcherAddress,
        bidderAddress: wallet.address,
        lots,
        limitTier,
      });

      setBusyAction(
        `Stage 3/3: Encrypted in ${(enc.encryptMs / 1000).toFixed(1)}s — confirm submitBuy in wallet...`
      );
      const txHash = await sendPreparedTransaction(
        wallet.address,
        buildSubmitBuyTx({
          launcherAddress: snapshot.launcherAddress,
          ladderId: snapshot.ladderId,
          encryptedQuantity: enc.encryptedQuantity,
          encryptedLimit: enc.encryptedLimit,
          inputProof: enc.inputProof,
        })
      );
      setLastTxHash(txHash);
      setStatusMessage(
        `Encrypted bid broadcast (${shortAddr(txHash)}) after ${(enc.encryptMs / 1000).toFixed(1)}s client-side FHE proof. Confirming...`
      );
      const pub = getPublicTestnetClient();
      const rc = await pub.waitForTransactionReceipt({ hash: txHash, timeout: 120_000 });
      if (rc.status !== "success") throw new Error("submitBuy reverted on-chain.");
      setStatusMessage(
        `Real FHE bid confirmed in block ${rc.blockNumber.toString()}! Order count is now updating from Chain 97.`
      );
      await refreshLauncher(snapshot.launcherAddress);
      await refreshBalances(wallet.address, snapshot);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Encrypted bid submission failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handlePermissionlessClaim = () => {
    if (!wallet || !settledSnap) return;
    const idBig = BigInt(claimOrderId || "0");
    void runWalletTx(`Claim order #${idBig.toString()}`, () =>
      buildClaimOrdersTx(settledSnap.launcherAddress, [idBig])
    );
  };

  const handleConfidentialTransferToB = async () => {
    if (!wallet || !settledSnap) {
      setErrorMessage("Connect your wallet on Chain 97 first.");
      return;
    }
    if (!isAddress(freshRecipientB)) {
      setErrorMessage("Enter a valid Fresh Wallet B address (0x...).");
      return;
    }
    const whole = BigInt(transferWholeTokens || "0");
    if (whole <= 0n) {
      setErrorMessage("Enter a positive whole-token amount.");
      return;
    }
    setErrorMessage(null);
    try {
      let activeFhe = fheSession;
      if (!activeFhe) {
        setBusyAction("Initializing @zama-fhe/sdk for confidential ERC-7984 transfer...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: wallet.address });
        setFheSession(activeFhe);
      }
      const rawAmount = whole * 1_000_000n; // 18-dec token wrapped at 1e12 rate => 1e6 raw per whole token
      setBusyAction("Encrypting confidentialTransfer amount in browser WASM...");
      const enc = await activeFhe.encryptAmount64({
        contractAddress: settledSnap.wrappedToken,
        userAddress: wallet.address,
        rawAmount,
      });
      setBusyAction("Confirm ERC-7984 confidentialTransfer to Fresh Wallet B in wallet...");
      const hash = await sendPreparedTransaction(
        wallet.address,
        buildConfidentialTransferTx({
          tokenWrapper: settledSnap.wrappedToken,
          recipient: freshRecipientB as Address,
          encryptedAmount: enc.encryptedAmount,
          inputProof: enc.inputProof,
        })
      );
      setLastTxHash(hash);
      setStatusMessage(
        `Confidential ERC-7984 transfer sent to ${shortAddr(freshRecipientB)} (amount remains FHE-encrypted on-chain).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Confidential transfer failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const selectedTierPriceRaw = snapshot?.pricesRaw[limitTier] ?? 0;
  const maxEscrowWei = BigInt(lots) * BigInt(selectedTierPriceRaw) * QUOTE_RATE;

  return (
    <div className="panel-stack">
      {/* 1. Zero-Wallet Live Official Flap Portal Proof */}
      <section className="card" aria-labelledby="live-proof-heading">
        <div className="card-header">
          <div>
            <h2 id="live-proof-heading" className="card-title">
              Live BSC Testnet Proof — Real Official Flap Pool Launch Portal (Chain 97)
            </h2>
            <p className="card-desc">
              Executed end-to-end against Flap&apos;s official Portal{" "}
              <code className="mono">0x00004210...0000</code> (zero mock portals) using Flap&apos;s official mintable
              Testnet USD (<code className="mono">0x190C...0157</code>), real Zama fhEVM ciphertext bids, real KMS
              public decryption, <code className="mono">lockSaltEarly()</code>, real{" "}
              <code className="mono">0x...7777</code> vanity token, real PancakeSwap V2 pool at{" "}
              <strong>0 wei</strong> spread, and permanently burned LP. Readable without a wallet.
            </p>
          </div>
          <span className="badge badge-emerald" data-testid="live-portal-proof-badge">
            {liveRun ? "LIVE PORTAL SETTLED" : "PENDING LIVE RUN"}
          </span>
        </div>

        {liveRun ? (
          <>
            <div className="kpi-strip">
              <div className="kpi-tile">
                <span className="kpi-label">Live Settled Launcher</span>
                <span className="kpi-value">
                  <a
                    href={`${EXPLORER_BASE}/address/${liveRun.settledLauncher}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    {shortAddr(liveRun.settledLauncher)}
                  </a>
                </span>
                <span className="kpi-foot">
                  State: {settledSnap?.stateName ?? "SETTLED"} · k* = {liveRun.clearingTier}
                </span>
              </div>
              <div className="kpi-tile">
                <span className="kpi-label">Real 0x7777 Vanity Token</span>
                <span className="kpi-value">
                  <a
                    href={`${EXPLORER_BASE}/address/${liveRun.launchedToken}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    {shortAddr(liveRun.launchedToken)}
                  </a>
                </span>
                <span className="kpi-foot">FlapDirectTaxToken via Portal.launchTaxTokenV2</span>
              </div>
              <div className="kpi-tile">
                <span className="kpi-label">Real PancakeSwap V2 Pool</span>
                <span className="kpi-value">
                  <a
                    href={`${EXPLORER_BASE}/address/${liveRun.launchedPool}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    {shortAddr(liveRun.launchedPool)}
                  </a>
                </span>
                <span className="kpi-foot">
                  {formatQuote(BigInt(liveRun.raisedWei), "USD")} · LP burned to 0x...dEaD
                </span>
              </div>
              <div className="kpi-tile">
                <span className="kpi-label">Launch TX (Official Portal)</span>
                <span className="kpi-value">
                  <a
                    href={`${EXPLORER_BASE}/tx/${liveRun.launchTxHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    {shortAddr(liveRun.launchTxHash)}
                  </a>
                </span>
                <span className="kpi-foot">0 wei spread · Confidential wrapper deployed</span>
              </div>
            </div>

            <div
              className="callout callout-emerald"
              style={{
                marginTop: "12px",
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <div>
                <strong>Indexed on Official Flap Testnet Frontend (abc.flap.sh):</strong>{" "}
                Both our settled USD launch (<code className="mono">FCLV</code>) and 40-day open demo launcher are
                live-indexed directly by Flap&apos;s official testnet app.
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <a
                  href={`https://abc.flap.sh/launcher/${liveRun.settledLauncher}?chain=bnb-testnet`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-active"
                  style={{ textDecoration: "none" }}
                >
                  Open Settled Launch on Flap ↗
                </a>
                <a
                  href={`https://abc.flap.sh/launcher/${liveRun.openDemoLauncher}?chain=bnb-testnet`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                  style={{ textDecoration: "none" }}
                >
                  Open 40-Day Demo on Flap ↗
                </a>
              </div>
            </div>

            <div className="table-wrapper" style={{ marginTop: "12px" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Lifecycle Step (Live Chain 97)</th>
                    <th>Transaction Hash</th>
                    <th>Verified Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Portal.newLauncher (USD Factory)", liveRun.txs.createSettledLauncher, "Official Portal registered clone"],
                    ["lockSaltEarly (F-04 Pre-Lock)", liveRun.txs.lockSaltEarly, "Vanity 0x7777 salt locked before close"],
                    ["Real FHE Encrypted Bid #0", liveRun.txs.submitBuy_0, "Zama SDK euint64+euint8 ciphertext bid"],
                    ["Zama KMS Public Decrypt settle()", liveRun.txs.settle, `Cleared k*=${liveRun.clearingTier}, 3,000 lots`],
                    ["Portal.launchTaxTokenV2 execute()", liveRun.txs.executeLaunchTaxTokenV2, "Real 0x7777 token + V2 USD pool + LP burned"],
                    ["Permissionless Claim + cToken Transfer", liveRun.txs.confidentialTransferToFreshB, `Confidential ERC-7984 delivery to Fresh Wallet B (${shortAddr(liveRun.freshRecipientB)})`],
                  ]
                    .filter((row): row is [string, string, string] => Boolean(row[1]))
                    .map(([label, txHash, note]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        <td className="mono">
                          <a
                            href={`${EXPLORER_BASE}/tx/${txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "inherit", textDecoration: "underline" }}
                          >
                            {txHash.slice(0, 14)}...{txHash.slice(-8)}
                          </a>
                        </td>
                        <td>{note}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="card-desc">Live Chain-97 USD portal launch manifest not yet populated.</p>
        )}
      </section>

      {/* 2. Wallet Connection + Real Browser FHE Bidding Desk */}
      <section className="card" aria-labelledby="live-bid-heading">
        <div className="card-header">
          <div>
            <h2 id="live-bid-heading" className="card-title">
              Live Browser FHE Subscription Desk (Chain 97)
            </h2>
            <p className="card-desc">
              Connect MetaMask / Rabby / Binance Wallet on BSC Testnet, mint free Flap Testnet USD (only gas tBNB
              required), wrap into confidential <code className="mono">cUSD</code>, and encrypt your bid locally using{" "}
              <code className="mono">@zama-fhe/sdk@3.9.2</code> before broadcasting <code className="mono">submitBuy</code>.
            </p>
          </div>
          <div className="proof-pill-row">
            <span className={`badge ${crossOriginIsolated ? "badge-emerald" : "badge-amber"}`}>
              {crossOriginIsolated ? "WASM MULTI-THREAD READY" : "SINGLE-THREAD FALLBACK"}
            </span>
            <span className={`badge ${fheSession ? "badge-emerald" : "badge-neutral"}`}>
              {fheSession ? `FHE KEY READY (${(fheSession.initMs / 1000).toFixed(1)}s)` : "FHE SDK IDLE"}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", marginBottom: "14px" }}>
          <button type="button" className="btn btn-active" onClick={handleConnect} disabled={Boolean(busyAction)}>
            {wallet ? `Connected: ${shortAddr(wallet.address)}` : "Connect Browser Wallet"}
          </button>
          {wallet && !wallet.isTestnet97 && (
            <button type="button" className="btn" onClick={handleSwitchChain} disabled={Boolean(busyAction)}>
              Switch to BSC Testnet (Chain 97)
            </button>
          )}
          <button type="button" className="btn" onClick={handleInitFhe} disabled={Boolean(busyAction)}>
            {fheSession ? "Zama FHE Key Verified" : "Pre-load Zama FHE Key"}
          </button>
          <span className="mono" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
            cUSD Wrapper: {shortAddr(cUsdAddress)}
          </span>
        </div>

        {!crossOriginIsolated && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "8px",
              background: "var(--amber-wash)",
              color: "var(--amber-ink)",
              fontSize: "12px",
              marginBottom: "12px",
            }}
          >
            Browser reported <code>crossOriginIsolated = false</code> (common on Safari without COEP credentialless).
            WASM FHE encryption falls back to single-threaded mode and may take 45–90 seconds.
          </div>
        )}

        {busyAction && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "8px",
              background: "var(--amber-wash)",
              color: "var(--amber-ink)",
              fontSize: "13px",
              marginBottom: "12px",
            }}
          >
            <strong>In progress ({elapsedSec}s):</strong> {busyAction}
          </div>
        )}

        {statusMessage && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "8px",
              background: "var(--emerald-wash)",
              color: "var(--emerald-ink)",
              fontSize: "13px",
              marginBottom: "12px",
            }}
          >
            {statusMessage}{" "}
            {lastTxHash && (
              <a
                href={`${EXPLORER_BASE}/tx/${lastTxHash}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "inherit", textDecoration: "underline" }}
              >
                View on BscScan ↗
              </a>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "8px",
              background: "var(--crimson-wash)",
              color: "var(--crimson-solid)",
              fontSize: "13px",
              marginBottom: "12px",
            }}
          >
            {errorMessage}
          </div>
        )}

        {/* Active Open Demo Launcher selector */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "14px" }}>
          <label htmlFor="live-launcher-input" className="mono" style={{ fontSize: "12px" }}>
            Target Launcher (Chain 97):
          </label>
          <input
            id="live-launcher-input"
            type="text"
            value={launcherInput}
            onChange={(e) => setLauncherInput(e.target.value)}
            style={{
              flex: "1 1 320px",
              padding: "8px 10px",
              borderRadius: "6px",
              border: "1px solid var(--border-strong)",
              fontFamily: "var(--font-mono)",
              fontSize: "12px",
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => void refreshLauncher(launcherInput)}
            disabled={Boolean(busyAction)}
          >
            Refresh On-Chain
          </button>
        </div>

        {snapshot && (
          <div className="kpi-strip" style={{ marginBottom: "14px" }}>
            <div className="kpi-tile">
              <span className="kpi-label">Launcher State</span>
              <span className="kpi-value">{snapshot.stateName}</span>
              <span className="kpi-foot">
                Quote: {quoteSymbol} · Orders: {snapshot.orderCount}
                {snapshot.launcherAddress.toLowerCase() === defaultOpenLauncher.toLowerCase()
                  ? " (includes team-seeded testnet bids)"
                  : ""}
              </span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-label">Window Close (UTC)</span>
              <span className="kpi-value">
                {snapshot.closeAt > 0 ? new Date(snapshot.closeAt * 1000).toISOString().slice(0, 16) : "—"}
              </span>
              <span className="kpi-foot">32-tier ladder loaded ({snapshot.pricesRaw.length} tiers)</span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-label">Wallet Balances</span>
              <span className="kpi-value">
                {balances ? formatQuote(balances.quoteUnderlyingWei, quoteSymbol) : "Connect wallet"}
              </span>
              <span className="kpi-foot">
                {balances
                  ? `tBNB: ${Number(formatEther(balances.tbnbWei)).toFixed(4)} · Operator: ${balances.isOperator ? "YES" : "NO"}`
                  : "Gas-only tBNB needed (Testnet USD is free)"}
              </span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-label">Confidential {confQuoteSymbol} Handle</span>
              <span className="kpi-value">
                {balances && balances.confQuoteHandle !== ZERO_HANDLE
                  ? `${balances.confQuoteHandle.slice(0, 10)}...`
                  : "Not wrapped"}
              </span>
              <span className="kpi-foot">Encrypted ERC-7984 balance on Chain 97</span>
            </div>
          </div>
        )}

        {/* Step 1: Mint + Wrap + Operator */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <div
            style={{
              padding: "14px",
              borderRadius: "8px",
              background: "var(--bg-inset)",
              border: "1px solid var(--border-hairline)",
            }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: "14px" }}>Step 1 — Prepare Confidential {confQuoteSymbol}</h3>
            <p style={{ margin: "0 0 10px", fontSize: "12px", color: "var(--ink-secondary)" }}>
              Mint free official Flap Testnet USD, wrap into encrypted <code className="mono">cUSD</code>, and authorize
              the Launcher as ERC-7984 operator.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              <button
                type="button"
                className="btn"
                onClick={handleMintUsd}
                disabled={!wallet || !wallet.isTestnet97 || Boolean(busyAction)}
              >
                1. Mint 5,000 Testnet USD
              </button>
              <input
                type="number"
                min={1}
                value={wrapAmountUsd}
                onChange={(e) => setWrapAmountUsd(e.target.value)}
                aria-label="USD amount to wrap"
                style={{
                  width: "92px",
                  padding: "6px 8px",
                  borderRadius: "6px",
                  border: "1px solid var(--border-strong)",
                  fontFamily: "var(--font-mono)",
                  fontSize: "12px",
                }}
              />
              <button
                type="button"
                className="btn"
                onClick={() => void handleApproveAndWrap()}
                disabled={!wallet || !wallet.isTestnet97 || !snapshot || Boolean(busyAction)}
              >
                2. Wrap to cUSD
              </button>
              <button
                type="button"
                className="btn"
                onClick={handleSetOperator}
                disabled={!wallet || !wallet.isTestnet97 || !snapshot || Boolean(busyAction)}
              >
                3. Set Operator
              </button>
            </div>
          </div>

          {/* Step 2: Encrypt & Submit Bid */}
          <div
            style={{
              padding: "14px",
              borderRadius: "8px",
              background: "var(--bg-inset)",
              border: "1px solid var(--border-hairline)",
            }}
          >
            <h3 style={{ margin: "0 0 8px", fontSize: "14px" }}>Step 2 — Encrypt &amp; Submit FHE Bid</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", marginBottom: "10px" }}>
              <label style={{ fontSize: "12px" }}>
                Lots (q):{" "}
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={lots}
                  onChange={(e) => setLots(Math.max(1, Number(e.target.value) || 1))}
                  style={{
                    width: "84px",
                    padding: "6px 8px",
                    borderRadius: "6px",
                    border: "1px solid var(--border-strong)",
                    fontFamily: "var(--font-mono)",
                  }}
                />
              </label>
              <label style={{ fontSize: "12px" }}>
                Limit Tier (0–31):{" "}
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={limitTier}
                  onChange={(e) => setLimitTier(Math.min(31, Math.max(0, Number(e.target.value) || 0)))}
                  style={{
                    width: "64px",
                    padding: "6px 8px",
                    borderRadius: "6px",
                    border: "1px solid var(--border-strong)",
                    fontFamily: "var(--font-mono)",
                  }}
                />
              </label>
            </div>
            <p className="mono" style={{ margin: "0 0 10px", fontSize: "11px", color: "var(--ink-secondary)" }}>
              Tier L={limitTier} price: {formatQuote(BigInt(selectedTierPriceRaw) * QUOTE_RATE, quoteSymbol)}/lot ·
              Max escrow: {formatQuote(maxEscrowWei, confQuoteSymbol)} + 0.0001 tBNB keeper fee
            </p>
            <button
              type="button"
              className="btn btn-active"
              onClick={() => void handleEncryptAndSubmitBid()}
              disabled={!wallet || !wallet.isTestnet97 || !snapshot || snapshot.stateName !== "OPEN" || Boolean(busyAction)}
            >
              Encrypt in Browser &amp; Submit Bid
            </button>
          </div>
        </div>

        {/* Step 3: Post-Claim Confidential Transfer to Fresh Wallet B */}
        <div
          style={{
            padding: "14px",
            borderRadius: "8px",
            background: "var(--bg-inset)",
            border: "1px solid var(--border-hairline)",
          }}
        >
          <h3 style={{ margin: "0 0 6px", fontSize: "14px" }}>
            Post-Settlement Delivery — Permissionless Claim + Confidential ERC-7984 Transfer to Fresh Wallet B
          </h3>
          <p style={{ margin: "0 0 10px", fontSize: "12px", color: "var(--ink-secondary)" }}>
            Anyone can trigger <code className="mono">claim([orderId])</code> so winning subscribers receive encrypted{" "}
            <code className="mono">cToken</code> balances without revealing fill size, then forward any encrypted amount
            to a fresh holding address via <code className="mono">confidentialTransfer</code> (amount stays FHE-encrypted;
            sender/recipient addresses remain public on L1).
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <input
              type="number"
              min={0}
              value={claimOrderId}
              onChange={(e) => setClaimOrderId(e.target.value)}
              aria-label="Order ID to claim"
              style={{ width: "74px", padding: "6px 8px", borderRadius: "6px", border: "1px solid var(--border-strong)" }}
            />
            <button
              type="button"
              className="btn"
              onClick={handlePermissionlessClaim}
              disabled={!wallet || !wallet.isTestnet97 || !settledSnap || Boolean(busyAction)}
            >
              Claim Order
            </button>
            <input
              type="text"
              placeholder="Fresh Wallet B address (0x...)"
              value={freshRecipientB}
              onChange={(e) => setFreshRecipientB(e.target.value)}
              style={{
                flex: "1 1 240px",
                padding: "6px 8px",
                borderRadius: "6px",
                border: "1px solid var(--border-strong)",
                fontFamily: "var(--font-mono)",
                fontSize: "12px",
              }}
            />
            <input
              type="number"
              min={1}
              value={transferWholeTokens}
              onChange={(e) => setTransferWholeTokens(e.target.value)}
              aria-label="Whole tokens to transfer confidentially"
              style={{ width: "80px", padding: "6px 8px", borderRadius: "6px", border: "1px solid var(--border-strong)" }}
            />
            <button
              type="button"
              className="btn"
              onClick={() => void handleConfidentialTransferToB()}
              disabled={!wallet || !wallet.isTestnet97 || !settledSnap || Boolean(busyAction)}
            >
              Send Confidential cToken
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
