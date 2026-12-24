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
import {
  getOrInitializeBrowserFheSession,
  preloadBrowserFheSession,
  type BrowserFheSession,
} from "../engine/fheBrowser";
import { LIVE_DEPLOYMENT } from "../engine/data";
import { JudgeTour, type JudgeTargetTab } from "./JudgeTour";

function shortAddr(addr: string | null | undefined): string {
  if (!addr || addr.toLowerCase() === ZERO_ADDRESS) return "None";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatQuote(wei: bigint, symbol: string): string {
  const num = Number(formatEther(wei));
  if (!Number.isFinite(num)) return `${wei.toString()} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${symbol}`;
}

interface LiveTestnetDeskProps {
  onNavigateTab?: (tab: JudgeTargetTab) => void;
}

export function LiveTestnetDesk({ onNavigateTab }: LiveTestnetDeskProps = {}) {
  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const taxProof = LIVE_DEPLOYMENT.postLaunchTaxProof;
  const quorumProof = LIVE_DEPLOYMENT.subQuorumFailProof;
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
  const [fhePreloading, setFhePreloading] = useState<boolean>(false);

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

  // Background preload Zama FHE Worker & CRS key during browser idle time (skips jsdom test env)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;
    let cancelled = false;
    const startPreload = () => {
      if (cancelled) return;
      setFhePreloading(true);
      void preloadBrowserFheSession()
        .then((session) => {
          if (!cancelled) setFheSession((prev) => prev ?? session);
        })
        .catch(() => {
          // Non-fatal; explicit click retries initialization with clear error UI
        })
        .finally(() => {
          if (!cancelled) setFhePreloading(false);
        });
    };
    const winWithIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof winWithIdle.requestIdleCallback === "function") {
      const idleId = winWithIdle.requestIdleCallback(startPreload, { timeout: 1500 });
      return () => {
        cancelled = true;
        winWithIdle.cancelIdleCallback?.(idleId);
      };
    }
    const timerId = window.setTimeout(startPreload, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, []);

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

  const handleOneClickGuidedBid = async () => {
    if (!wallet || !snapshot) {
      setErrorMessage("Connect a BSC Testnet wallet and load an OPEN Launcher first.");
      return;
    }
    if (!wallet.isTestnet97) {
      setErrorMessage("Switch wallet to BSC Testnet (Chain 97) first.");
      return;
    }
    if (snapshot.stateName !== "OPEN") {
      setErrorMessage(`Launcher state is ${snapshot.stateName}; guided bid requires an OPEN Launcher.`);
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const pub = getPublicTestnetClient();
      const freshBal = await readWalletBalances({
        user: wallet.address,
        launcherAddress: snapshot.launcherAddress,
        quoteUnderlying: snapshot.quoteUnderlying,
        quoteWrapper: snapshot.quoteWrapper,
        wrappedToken: snapshot.wrappedToken,
        launchedToken: snapshot.launchedToken,
      });
      setBalances(freshBal);

      const selectedPriceRaw = snapshot.pricesRaw[limitTier] ?? 1_000_000;
      const requiredWei = BigInt(lots) * BigInt(selectedPriceRaw) * QUOTE_RATE;
      if (requiredWei <= 0n) {
        throw new Error("Required escrow must be positive.");
      }

      // Always wrap the exact required escrow fresh so encrypted cUSD balance is guaranteed >= requiredWei
      // (ERC-7984 balances are encrypted on-chain; checking only non-zero handle could submit an unfunded r.q = 0 bid).
      const wrapTargetWei = requiredWei;

      // Step 1/4: Mint free official Flap Testnet USD if plaintext balance < wrapTargetWei
      if (freshBal.quoteUnderlyingWei < wrapTargetWei) {
        const deficitWei = wrapTargetWei - freshBal.quoteUnderlyingWei;
        const mintWei = deficitWei > parseEther("5000") ? deficitWei : parseEther("5000");
        setBusyAction(`1-Click Step 1/4: Minting ${formatQuote(mintWei, "USD")} free Flap Testnet USD...`);
        const mintHash = await sendPreparedTransaction(
          wallet.address,
          buildMintTestUsdTx(wallet.address, mintWei)
        );
        setLastTxHash(mintHash);
        const mintRc = await pub.waitForTransactionReceipt({ hash: mintHash, timeout: 120_000 });
        if (mintRc.status !== "success") throw new Error(`Testnet USD mint reverted (${mintHash}).`);
      }

      // Step 2/4: Approve & wrap exact required escrow into confidential cUSD
      if (freshBal.quoteAllowanceWei < wrapTargetWei) {
        setBusyAction("1-Click Step 2/4: Approving Testnet USD for cUSD wrapper...");
        const appHash = await sendPreparedTransaction(
          wallet.address,
          buildApproveQuoteTx(FLAP_TESTNET_USD, snapshot.quoteWrapper, wrapTargetWei)
        );
        const appRc = await pub.waitForTransactionReceipt({ hash: appHash, timeout: 120_000 });
        if (appRc.status !== "success") throw new Error(`Testnet USD approve reverted (${appHash}).`);
      }
      setBusyAction(`1-Click Step 2/4: Wrapping ${formatQuote(wrapTargetWei, "USD")} into confidential cUSD...`);
      const wrapHash = await sendPreparedTransaction(
        wallet.address,
        buildWrapQuoteTx(snapshot.quoteWrapper, wallet.address, wrapTargetWei)
      );
      setLastTxHash(wrapHash);
      const wrapRc = await pub.waitForTransactionReceipt({ hash: wrapHash, timeout: 120_000 });
      if (wrapRc.status !== "success") throw new Error(`cUSD wrap reverted (${wrapHash}).`);

      // Step 3/4: Authorize Launcher as ERC-7984 operator if not yet authorized
      if (!freshBal.isOperator) {
        setBusyAction(`1-Click Step 3/4: Authorizing Launcher as ${confQuoteSymbol} operator...`);
        const until = Math.floor(Date.now() / 1000) + 30 * 86_400;
        const opHash = await sendPreparedTransaction(
          wallet.address,
          buildSetOperatorTx(snapshot.quoteWrapper, snapshot.launcherAddress, until)
        );
        setLastTxHash(opHash);
        const opRc = await pub.waitForTransactionReceipt({ hash: opHash, timeout: 120_000 });
        if (opRc.status !== "success") throw new Error(`setOperator reverted (${opHash}).`);
      }

      // Step 4/4: Encrypt bid with preloaded FHE worker & submit
      let activeFhe = fheSession;
      if (!activeFhe) {
        setBusyAction("1-Click Step 4/4: Initializing @zama-fhe/sdk worker...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: wallet.address });
        setFheSession(activeFhe);
      }
      setBusyAction(`1-Click Step 4/4: Encrypting (q=${lots} lots, tier L=${limitTier}) & submitting funded bid...`);
      const enc = await activeFhe.encryptBid({
        launcherAddress: snapshot.launcherAddress,
        bidderAddress: wallet.address,
        lots,
        limitTier,
      });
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
      const rc = await pub.waitForTransactionReceipt({ hash: txHash, timeout: 120_000 });
      if (rc.status !== "success") throw new Error("Guided submitBuy reverted on-chain.");
      setStatusMessage(
        `1-Click Guided FHE Bid confirmed in block ${rc.blockNumber.toString()} (${formatQuote(wrapTargetWei, "cUSD")} freshly wrapped, ${(enc.encryptMs / 1000).toFixed(1)}s local encryption)!`
      );
      await refreshLauncher(snapshot.launcherAddress);
      await refreshBalances(wallet.address, snapshot);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "1-Click guided bid failed.");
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
      {/* 0. Above-the-Fold 60-Second Zero-Wallet Judge Tour */}
      <JudgeTour onNavigateTab={onNavigateTab ?? (() => {})} />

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
                    taxProof?.txs.sellSwapTaxFlush
                      ? [
                          "Post-Launch V2 Swaps + Tax Flush (FCLV)",
                          taxProof.txs.sellSwapTaxFlush,
                          `Combined ${formatQuote(BigInt(taxProof.buySwapCombinedUsdWei), "USD")} buys + sells flushed ${formatQuote(BigInt(taxProof.deflationDeadDeltaWei), "FCLV")} to 0x...dEaD + ${formatQuote(BigInt(taxProof.taxProcessorUsdInflowWei), "USD")} to TaxProcessor`,
                        ]
                      : null,
                    taxProof?.txs.taxProcessorDispatch
                      ? [
                          "TaxProcessor.dispatch() Creator Revenue",
                          taxProof.txs.taxProcessorDispatch,
                          `Flap keeper auto-dispatched ${formatQuote(BigInt(taxProof.marketingUsdDeltaWei), "USD")} to creator MARKETING wallet (${shortAddr(taxProof.marketingRecipient)})`,
                        ]
                      : null,
                  ]
                    .filter((row): row is [string, string, string] => Boolean(row && row[1]))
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

            {quorumProof && (
              <div
                className="callout callout-amber"
                style={{ marginTop: "12px" }}
                data-testid="sub-quorum-zero-leakage-proof"
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px", marginBottom: "6px" }}>
                  <strong>
                    Live Chain-97 Counterfactual Proof — Sub-Quorum (&lt;3 Bids) 0-Leakage Abort &amp; 100% Refund
                  </strong>
                  <span className="badge badge-emerald">KMS OUTPUT: ALL ZEROS (0-LEAKAGE)</span>
                </div>
                <p style={{ margin: "0 0 8px", fontSize: "13px" }}>
                  Launcher{" "}
                  <a
                    href={`${EXPLORER_BASE}/address/${quorumProof.launcher}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mono"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    {shortAddr(quorumProof.launcher)}
                  </a>{" "}
                  received <strong>{quorumProof.fundedBidCount}</strong> funded FHE bids totaling{" "}
                  <strong>{quorumProof.aggregateSubmittedLots.toLocaleString()} lots</strong> (&gt;= {quorumProof.supplyLots.toLocaleString()} supply),
                  deliberately below the k-anonymity quorum ({quorumProof.quorumRequired}). Zama KMS{" "}
                  <a
                    href={`${EXPLORER_BASE}/tx/${quorumProof.txs.settle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mono"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    settle()
                  </a>{" "}
                  decrypted <strong>160 bytes of all zeros</strong> (<code className="mono">ok=false, k*=0, S=0, raisedWei=0</code> — real total raised
                  never leaked), entered <code className="mono">{quorumProof.stateName}</code>, and returned 100% of{" "}
                  <code className="mono">cUSD</code> via{" "}
                  <a
                    href={`${EXPLORER_BASE}/tx/${quorumProof.txs.claimRefund_0}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mono"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    claimRefund(0)
                  </a>{" "}
                  &amp;{" "}
                  <a
                    href={`${EXPLORER_BASE}/tx/${quorumProof.txs.claimRefund_1}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mono"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    claimRefund(1)
                  </a>
                  .
                </p>
              </div>
            )}
          </>
        ) : (
          <p className="card-desc">Live Chain-97 USD portal launch manifest not yet populated.</p>
        )}
      </section>

      {/* 1b. Why Firstcall Solves Uniform-Price Clearing on Flap (Coupling Breakthrough + Academic Benchmarks) */}
      <section className="card" aria-labelledby="comparison-heading">
        <div className="card-header">
          <div>
            <h2 id="comparison-heading" className="card-title">
              Why Firstcall Beats Fixed-Raise, Commit-Reveal, Fixed-ZK, and Plaintext CCA
            </h2>
            <p className="card-desc">
              Flap Pool Launch enforces <code className="mono">poolToken + distribution.amount == totalSupply</code>.
              Most FHE launchers fall back to fixed-price crowdfunding because variable clearing prices appear coupled to
              pool reserves. Firstcall breaks the coupling with fixed supply <code className="mono">U = 2S</code> (50% V2
              pool + 50% <code className="mono">FirstcallTokenWrapper</code>) and <code className="mono">poolQuote = S * p*</code>,
              achieving 32-tier encrypted price discovery with exact <code className="mono">0 wei</code> opening spread.
            </p>
          </div>
          <span className="badge badge-emerald">SOLVED: 0-WEI UNIFORM CLEARING</span>
        </div>

        <div className="table-wrapper">
          <table className="data-table stack-mobile">
            <thead>
              <tr>
                <th>Launch Architecture</th>
                <th>Sealed Demand Privacy</th>
                <th>Opening Price Discovery</th>
                <th>V2 Pool Parity &amp; Failure Privacy</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Fixed-Raise FHE Crowdfunding</strong></td>
                <td>Encrypted contributions; zero-leakage fail possible</td>
                <td>None (fixed raise; avoids Flap supply-pool coupling)</td>
                <td>No price discovery; requires static valuation guess</td>
              </tr>
              <tr>
                <td><strong>Commit-Reveal Launchers</strong></td>
                <td>Leaks all bids during reveal phase; last-revealer abort risk</td>
                <td>Plaintext reveal-stage clearing only</td>
                <td>Two-stage UX friction; no FHE/ZK post-claim confidentiality</td>
              </tr>
              <tr>
                <td><strong>Fixed-Denomination ZK Pools</strong></td>
                <td>Anonymous notes (requires trusted setup); public deposit sizing</td>
                <td>None (direct curve / fixed pool seed)</td>
                <td>No encrypted orderbook clearing</td>
              </tr>
              <tr>
                <td><strong>Plaintext CCA (Uniswap × Aztec)</strong></td>
                <td>Public mid-auction demand curve visible to bots</td>
                <td>Uniform clearing into AMM pool</td>
                <td>Validates uniform clearing, but lacks sealed FHE demand</td>
              </tr>
              <tr className="row-highlight">
                <td><strong>Firstcall (32-Tier FHE + Flap Pool Launch)</strong></td>
                <td>Single-phase Zama FHE (q, L, escrow, fills, refunds); no reveal abort</td>
                <td><strong>32-tier uniform p*</strong> solved in 6 bounded FHE steps (&lt;= 14.71M HCU)</td>
                <td><strong>0 wei V2 spread</strong> + all-zero &lt;3 quorum abort + Flap Format-6 verified UI</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="callout" style={{ marginTop: "10px", fontSize: "12px" }}>
          <strong>Empirical &amp; Literature Grounding:</strong> Cross-chain launchpad manipulation is documented at
          scale in <em>Szwajcok et al. (ACM CCS, arXiv:2609.10246 — 15M coins analyzed across five manipulation
          categories plus Manipulation-as-a-Service tooling)</em>,{" "}
          <em>Gafarov (arXiv:2610.39458 preprint — 200,443 mints associating fast-wallet teams with early bonding-curve
          concentration and negative follower returns)</em>, and the{" "}
          <em>Uniswap Labs × Aztec Continuous Clearing Auction (CCA)</em> specification, aligning with our 72h BSC
          Mainnet measurement of 27,622 Flap launches (9.3% block-0 external sniping, 87.7% creator self-buy).
        </div>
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
            <span className={`badge ${fheSession ? "badge-emerald" : fhePreloading ? "badge-amber" : "badge-neutral"}`}>
              {fheSession
                ? `FHE WORKER READY (${(fheSession.initMs / 1000).toFixed(1)}s)`
                : fhePreloading
                  ? "PRELOADING FHE WORKER..."
                  : "FHE SDK IDLE"}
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
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <button
                type="button"
                className="btn btn-active"
                onClick={() => void handleOneClickGuidedBid()}
                disabled={!wallet || !wallet.isTestnet97 || !snapshot || snapshot.stateName !== "OPEN" || Boolean(busyAction)}
              >
                1-Click Guided Testnet Bid
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void handleEncryptAndSubmitBid()}
                disabled={!wallet || !wallet.isTestnet97 || !snapshot || snapshot.stateName !== "OPEN" || Boolean(busyAction)}
              >
                Encrypt in Browser &amp; Submit Bid
              </button>
            </div>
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
