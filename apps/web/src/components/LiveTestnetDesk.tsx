import { useCallback, useEffect, useRef, useState } from "react";
import {
  createWalletClient,
  fallback,
  formatEther,
  http,
  isAddress,
  parseEther,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import {
  CHAIN_97_RPCS,
  EXPLORER_BASE,
  FLAP_TESTNET_USD,
  ORDER_FEE_WEI,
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
import { verifySaltLockOnChain, type SaltVerificationResult } from "../engine/saltVerifier";
import type { LiveReceiptVerificationReport } from "../engine/verifyLaunch";
import { FairLaunchHero } from "./FairLaunchHero";
import { JudgeTour, type JudgeTargetTab } from "./JudgeTour";
import { LifecyclePlayback } from "./LifecyclePlayback";
import { BidderPerspectiveSwitcher } from "./BidderPerspectiveSwitcher";
import { MiniAuctionPanel } from "./MiniAuctionPanel";

function shortAddr(addr: string | null | undefined): string {
  if (!addr || addr.toLowerCase() === ZERO_ADDRESS) return "None";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function formatQuote(wei: bigint, symbol: string): string {
  const num = Number(formatEther(wei));
  if (!Number.isFinite(num)) return `${wei.toString()} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${symbol}`;
}

interface FaucetStatus {
  configured: boolean;
  dripAmountEth: string;
  faucetAddress: string | null;
  faucetBalanceEth: string;
  estimatedDripsRemaining: number;
}

interface GuestBidReceipt {
  burnerAddress: Address;
  lots: number;
  limitTier: number;
  maxEscrowUsd: string;
  encryptedQuantity: Hex;
  encryptedLimit: Hex;
  encryptMs: number;
  faucetTxHash: Hex | null;
  submitTxHash: Hex;
  confirmedBlock: number;
  newOrderCount: number | null;
}

interface LiveTestnetDeskProps {
  verification: LiveReceiptVerificationReport;
  onVerifyLive: () => void;
  onNavigateTab?: (tab: JudgeTargetTab) => void;
}

export function LiveTestnetDesk({
  verification,
  onVerifyLive,
  onNavigateTab,
}: LiveTestnetDeskProps) {
  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const discloseProof = LIVE_DEPLOYMENT.discloseAclProof;
  const defaultOpenLauncher = (liveRun?.openDemoLauncher ?? ZERO_ADDRESS) as Address;
  const settledLauncher = (liveRun?.settledLauncher ?? ZERO_ADDRESS) as Address;
  const cUsdAddress = (LIVE_DEPLOYMENT.contracts.find((c) => c.name.includes("cUSD"))?.address ??
    liveRun?.quoteWrapper ??
    ZERO_ADDRESS) as Address;

  const guestSectionRef = useRef<HTMLElement | null>(null);

  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [launcherInput, setLauncherInput] = useState<string>(defaultOpenLauncher);
  const [snapshot, setSnapshot] = useState<LiveLauncherSnapshot | null>(null);
  const [settledSnap, setSettledSnap] = useState<LiveLauncherSnapshot | null>(null);
  const [saltCheck, setSaltCheck] = useState<SaltVerificationResult | null>(null);
  const [balances, setBalances] = useState<WalletBalanceSnapshot | null>(null);
  const [fheSession, setFheSession] = useState<BrowserFheSession | null>(null);
  const [fhePreloading, setFhePreloading] = useState<boolean>(false);

  // Zero-wallet Guest Burner FHE Bid state
  const [faucetStatus, setFaucetStatus] = useState<FaucetStatus | null>(null);
  const [liveUsdFactoryCount, setLiveUsdFactoryCount] = useState<number | null>(null);
  const [liveBnbFactoryCount, setLiveBnbFactoryCount] = useState<number | null>(null);
  const [guestLots, setGuestLots] = useState<number>(250);
  const [guestTier, setGuestTier] = useState<number>(6);
  const [guestBusyStep, setGuestBusyStep] = useState<string | null>(null);
  const [guestError, setGuestError] = useState<string | null>(null);
  const [guestReceipt, setGuestReceipt] = useState<GuestBidReceipt | null>(null);

  // Connected wallet controls
  const [lots, setLots] = useState<number>(100);
  const [limitTier, setLimitTier] = useState<number>(5);
  const [wrapAmountUsd, setWrapAmountUsd] = useState<string>("500");

  // Post-claim confidential transfer demo
  const [claimOrderId, setClaimOrderId] = useState<string>("0");
  const [freshRecipientB, setFreshRecipientB] = useState<string>("");
  const [transferWholeTokens, setTransferWholeTokens] = useState<string>("10");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rpcDegraded, setRpcDegraded] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<Hex | null>(null);

  const crossOriginIsolated = typeof window !== "undefined" ? Boolean(window.crossOriginIsolated) : false;

  useEffect(() => {
    if (!busyAction && !guestBusyStep) {
      setElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - t0) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [busyAction, guestBusyStep]);

  const refreshLauncher = useCallback(async (addr: string) => {
    if (!isAddress(addr) || addr.toLowerCase() === ZERO_ADDRESS) return;
    try {
      const snap = await readLiveLauncherSnapshot(addr as Address);
      setSnapshot(snap);
      setRpcDegraded(null);
      const saltRes = await verifySaltLockOnChain({
        launcherAddress: snap.launcherAddress,
        lockedSalt: snap.lockedSalt,
        batchState: snap.stateCode,
      });
      setSaltCheck(saltRes);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "BSC Testnet (Chain 97) RPC did not respond.";
      setRpcDegraded(
        `Live Chain-97 RPC unreachable (${msg}). Showing recorded on-chain proof values; retry when RPC recovers.`
      );
      setErrorMessage(msg);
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
          // Recorded settled proof remains visible even if public RPC throttles
        });
    }
  }, [defaultOpenLauncher, settledLauncher, refreshLauncher]);

  // Probe same-origin Cloudflare Pages /api/faucet & /api/status availability (skips jsdom test env)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;
    fetch("/api/faucet")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: FaucetStatus | null) => {
        if (json && typeof json.configured === "boolean") {
          setFaucetStatus(json);
        }
      })
      .catch(() => {
        // Local dev without Pages Functions falls back gracefully
      });
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            ok?: boolean;
            factories?: { usd?: { launcherCount?: number }; bnb?: { launcherCount?: number } };
          } | null
        ) => {
          if (json?.ok && json.factories) {
            if (typeof json.factories.usd?.launcherCount === "number") {
              setLiveUsdFactoryCount(json.factories.usd.launcherCount);
            }
            if (typeof json.factories.bnb?.launcherCount === "number") {
              setLiveBnbFactoryCount(json.factories.bnb.launcherCount);
            }
          }
        }
      )
      .catch(() => {
        // Graceful fallback to recorded manifest counts
      });
  }, []);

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

  const scrollToGuestBid = () => {
    guestSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /**
   * Zero-Wallet One-Click Guest FHE Bid (Hardened P1-1):
   *   1. Generates ephemeral burner strictly in browser memory & encrypts (q, L) locally in WASM FIRST
   *      (zero tBNB faucet waste if user navigates away or WASM init fails).
   *   2. Requests gas-only 0.0018 tBNB drip from /api/faucet only AFTER encryption succeeds.
   *   3. Uses explicit monotonic local nonce tracking across mint -> approve -> wrap -> setOperator -> submitBuy
   *      so load-balanced RPC replicas can never trigger stale-nonce errors.
   *   4. Captures exact stage-level diagnostics on any failure for rapid debugging.
   */
  const handleGuestBurnerBid = async () => {
    setGuestError(null);
    setGuestReceipt(null);
    let currentStage = "init";
    let burnerAddrDiag: string | null = null;
    let faucetTxDiag: string | null = null;
    let lastTxDiag: string | null = null;
    const tStart = performance.now();

    try {
      currentStage = "stage-1-load-launcher";
      let targetSnap = snapshot;
      if (!targetSnap || targetSnap.stateName !== "OPEN") {
        setGuestBusyStep("Stage 1/5: Loading live Chain-97 OPEN Demo Launcher...");
        targetSnap = await readLiveLauncherSnapshot(defaultOpenLauncher);
        setSnapshot(targetSnap);
      }
      if (targetSnap.stateName !== "OPEN") {
        throw new Error(`Target launcher is ${targetSnap.stateName}, expected OPEN.`);
      }

      const selectedPriceRaw = targetSnap.pricesRaw[guestTier] ?? 1_000_000;
      const requiredWei = BigInt(guestLots) * BigInt(selectedPriceRaw) * QUOTE_RATE;
      if (requiredWei <= 0n) throw new Error("Escrow amount must be positive.");

      // Stage 1: Generate ephemeral burner account strictly in browser memory
      const burnerKey = generatePrivateKey();
      const burnerAccount = privateKeyToAccount(burnerKey);
      burnerAddrDiag = burnerAccount.address;

      // Stage 2: Encrypt (q, L) locally in browser WASM BEFORE touching the testnet gas faucet!
      currentStage = "stage-2-wasm-encrypt";
      let activeFhe = fheSession;
      if (!activeFhe) {
        setGuestBusyStep("Stage 2/5: Initializing @zama-fhe/sdk@3.9.2 WASM worker (encrypt-before-faucet)...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: null });
        setFheSession(activeFhe);
      }
      setGuestBusyStep(
        `Stage 2/5: Encrypting (q=${guestLots} lots, tier L=${guestTier}) locally in browser WASM...`
      );
      const enc = await activeFhe.encryptBid({
        launcherAddress: targetSnap.launcherAddress,
        bidderAddress: burnerAccount.address,
        lots: guestLots,
        limitTier: guestTier,
      });

      // Stage 3: Request gas-only testnet drip from same-origin /api/faucet (only after encryption succeeded)
      currentStage = "stage-3-faucet-drip";
      setGuestBusyStep(
        `Stage 3/5: Encrypted in ${(enc.encryptMs / 1000).toFixed(1)}s — funding burner ${shortAddr(burnerAccount.address)} via /api/faucet...`
      );
      const faucetRes = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address: burnerAccount.address }),
      });
      const faucetJson = (await faucetRes.json().catch(() => ({}))) as {
        ok?: boolean;
        txHash?: Hex;
        error?: string;
      };
      if (!faucetRes.ok || !faucetJson.ok) {
        throw new Error(
          faucetJson.error ??
            `Testnet gas faucet unavailable (HTTP ${faucetRes.status}). Connect a MetaMask/Rabby wallet on BSC Testnet below to submit.`
        );
      }
      faucetTxDiag = faucetJson.txHash ?? null;

      const transport = fallback(CHAIN_97_RPCS.map((u) => http(u, { timeout: 20_000, retryCount: 1 })));
      const pub = getPublicTestnetClient();
      const burnerWallet = createWalletClient({
        account: burnerAccount,
        chain: bscTestnet,
        transport,
      });

      // Wait until burner wallet sees tBNB balance on RPC
      currentStage = "stage-3b-wait-gas";
      const requiredGasWei = ORDER_FEE_WEI + 800_000_000_000_000n;
      let gasArrived = false;
      const deadlineMs = Date.now() + 30_000;
      while (Date.now() < deadlineMs) {
        const b = await pub.getBalance({ address: burnerAccount.address });
        if (b >= requiredGasWei) {
          gasArrived = true;
          break;
        }
        await new Promise((r) => window.setTimeout(r, 1500));
      }
      if (!gasArrived) {
        const faucetRef = faucetJson.txHash ? ` (faucet tx ${shortAddr(faucetJson.txHash)})` : "";
        throw new Error(
          `Testnet gas did not arrive within 30s${faucetRef}. RPC confirmation may be delayed — click Retry Guest FHE Bid below.`
        );
      }

      const gasPrice = await pub.getGasPrice().catch(() => 100_000_000n);
      const effectiveGasPrice = gasPrice < 110_000_000n ? 110_000_000n : gasPrice;
      let nextNonce = await pub.getTransactionCount({ address: burnerAccount.address, blockTag: "pending" });

      const sendBurnerTx = async (
        stepLabel: string,
        tx: { to: Address; data: Hex; value?: bigint; gas?: bigint }
      ) => {
        currentStage = stepLabel;
        const usedNonce = nextNonce++;
        const hash = await burnerWallet.sendTransaction({
          account: burnerAccount,
          chain: bscTestnet,
          to: tx.to,
          data: tx.data,
          value: tx.value ?? 0n,
          gasPrice: effectiveGasPrice,
          nonce: usedNonce,
          ...(tx.gas ? { gas: tx.gas } : {}),
        });
        lastTxDiag = hash;
        const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
        if (rc.status !== "success") throw new Error(`${stepLabel} reverted on-chain (${hash}).`);
        return { hash, blockNumber: Number(rc.blockNumber) };
      };

      // Stage 4: Mint, approve, wrap cUSD & authorize Launcher operator (explicit monotonic nonce)
      setGuestBusyStep(
        `Stage 4/5: Minting, wrapping ${formatQuote(requiredWei, "cUSD")} & authorizing Launcher...`
      );
      await sendBurnerTx("stage-4a-mint-usd", buildMintTestUsdTx(burnerAccount.address, requiredWei));
      await sendBurnerTx("stage-4b-approve-usd", buildApproveQuoteTx(FLAP_TESTNET_USD, targetSnap.quoteWrapper, requiredWei));
      await sendBurnerTx("stage-4c-wrap-cusd", buildWrapQuoteTx(targetSnap.quoteWrapper, burnerAccount.address, requiredWei));
      const untilSec = Math.floor(Date.now() / 1000) + 30 * 86_400;
      await sendBurnerTx("stage-4d-set-operator", buildSetOperatorTx(targetSnap.quoteWrapper, targetSnap.launcherAddress, untilSec));

      // Stage 5: Broadcast real FHE ciphertext submitBuy on BSC Testnet (Chain 97)
      setGuestBusyStep("Stage 5/5: Broadcasting real FHE submitBuy ciphertext on Chain 97...");
      const submitRes = await sendBurnerTx(
        "stage-5-submit-buy",
        buildSubmitBuyTx({
          launcherAddress: targetSnap.launcherAddress,
          ladderId: targetSnap.ladderId,
          encryptedQuantity: enc.encryptedQuantity,
          encryptedLimit: enc.encryptedLimit,
          inputProof: enc.inputProof,
        })
      );

      const refreshed = await readLiveLauncherSnapshot(targetSnap.launcherAddress).catch(() => null);
      if (refreshed) setSnapshot(refreshed);

      setGuestReceipt({
        burnerAddress: burnerAccount.address,
        lots: guestLots,
        limitTier: guestTier,
        maxEscrowUsd: formatQuote(requiredWei, "cUSD"),
        encryptedQuantity: enc.encryptedQuantity,
        encryptedLimit: enc.encryptedLimit,
        encryptMs: enc.encryptMs,
        faucetTxHash: faucetJson.txHash ?? null,
        submitTxHash: submitRes.hash,
        confirmedBlock: submitRes.blockNumber,
        newOrderCount: refreshed?.orderCount ?? null,
      });
    } catch (err) {
      const elapsedMs = Math.round(performance.now() - tStart);
      const baseMsg = err instanceof Error ? err.message : "Guest burner FHE bid failed.";
      const diagBits = [
        `stage=${currentStage}`,
        `elapsed=${(elapsedMs / 1000).toFixed(1)}s`,
        burnerAddrDiag ? `burner=${shortAddr(burnerAddrDiag)}` : null,
        faucetTxDiag ? `faucetTx=${shortAddr(faucetTxDiag)}` : null,
        lastTxDiag ? `lastTx=${shortAddr(lastTxDiag)}` : null,
      ]
        .filter(Boolean)
        .join(", ");
      setGuestError(`${baseMsg} [${diagBits}]`);
    } finally {
      setGuestBusyStep(null);
    }
  };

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
      setBusyAction(`Stage 2/3: Encrypting (q=${lots} lots, tier L=${limitTier}) with browser WASM ZK proof...`);
      const enc = await activeFhe.encryptBid({
        launcherAddress: snapshot.launcherAddress,
        bidderAddress: wallet.address,
        lots,
        limitTier,
      });
      setBusyAction(`Stage 3/3: Encrypted in ${(enc.encryptMs / 1000).toFixed(1)}s — confirm submitBuy in wallet...`);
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
      setStatusMessage(`Real FHE bid confirmed in block ${rc.blockNumber.toString()}!`);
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
      const wrapTargetWei = BigInt(lots) * BigInt(selectedPriceRaw) * QUOTE_RATE;
      if (wrapTargetWei <= 0n) throw new Error("Required escrow must be positive.");

      if (freshBal.quoteUnderlyingWei < wrapTargetWei) {
        const deficitWei = wrapTargetWei - freshBal.quoteUnderlyingWei;
        const mintWei = deficitWei > parseEther("5000") ? deficitWei : parseEther("5000");
        setBusyAction(`Guided Step 1/4: Minting ${formatQuote(mintWei, "USD")} free Flap Testnet USD...`);
        const mintHash = await sendPreparedTransaction(wallet.address, buildMintTestUsdTx(wallet.address, mintWei));
        setLastTxHash(mintHash);
        const mintRc = await pub.waitForTransactionReceipt({ hash: mintHash, timeout: 120_000 });
        if (mintRc.status !== "success") throw new Error(`Testnet USD mint reverted (${mintHash}).`);
      }

      if (freshBal.quoteAllowanceWei < wrapTargetWei) {
        setBusyAction("Guided Step 2/4: Approving Testnet USD for cUSD wrapper...");
        const appHash = await sendPreparedTransaction(
          wallet.address,
          buildApproveQuoteTx(FLAP_TESTNET_USD, snapshot.quoteWrapper, wrapTargetWei)
        );
        const appRc = await pub.waitForTransactionReceipt({ hash: appHash, timeout: 120_000 });
        if (appRc.status !== "success") throw new Error(`Testnet USD approve reverted (${appHash}).`);
      }
      setBusyAction(`Guided Step 2/4: Wrapping ${formatQuote(wrapTargetWei, "USD")} into confidential cUSD...`);
      const wrapHash = await sendPreparedTransaction(
        wallet.address,
        buildWrapQuoteTx(snapshot.quoteWrapper, wallet.address, wrapTargetWei)
      );
      setLastTxHash(wrapHash);
      const wrapRc = await pub.waitForTransactionReceipt({ hash: wrapHash, timeout: 120_000 });
      if (wrapRc.status !== "success") throw new Error(`cUSD wrap reverted (${wrapHash}).`);

      if (!freshBal.isOperator) {
        setBusyAction(`Guided Step 3/4: Authorizing Launcher as ${confQuoteSymbol} operator...`);
        const until = Math.floor(Date.now() / 1000) + 30 * 86_400;
        const opHash = await sendPreparedTransaction(
          wallet.address,
          buildSetOperatorTx(snapshot.quoteWrapper, snapshot.launcherAddress, until)
        );
        setLastTxHash(opHash);
        const opRc = await pub.waitForTransactionReceipt({ hash: opHash, timeout: 120_000 });
        if (opRc.status !== "success") throw new Error(`setOperator reverted (${opHash}).`);
      }

      let activeFhe = fheSession;
      if (!activeFhe) {
        setBusyAction("Guided Step 4/4: Initializing @zama-fhe/sdk worker...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: wallet.address });
        setFheSession(activeFhe);
      }
      setBusyAction(`Guided Step 4/4: Encrypting (q=${lots} lots, tier L=${limitTier}) & submitting funded bid...`);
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
        `Guided FHE Bid confirmed in block ${rc.blockNumber.toString()} (${formatQuote(wrapTargetWei, "cUSD")} wrapped, ${(enc.encryptMs / 1000).toFixed(1)}s local encryption)!`
      );
      await refreshLauncher(snapshot.launcherAddress);
      await refreshBalances(wallet.address, snapshot);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Guided bid failed.");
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
      const rawAmount = whole * 1_000_000n;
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
  const guestTierPriceRaw = snapshot?.pricesRaw[guestTier] ?? 1_194_052;
  const guestEscrowWei = BigInt(guestLots) * BigInt(guestTierPriceRaw) * QUOTE_RATE;

  return (
    <div className="panel-stack">
      {/* 0. 15-Second Hero + Side-by-Side Comparison + Fair-Launch Receipt + Case for Flap */}
      <FairLaunchHero
        verification={verification}
        openOrderCount={snapshot?.orderCount ?? null}
        onVerifyLive={onVerifyLive}
        onStartGuestBid={scrollToGuestBid}
        onJumpToSimulator={() => onNavigateTab?.("simulator")}
      />

      {/* 1. Killer Move: Zero-Wallet One-Click Guest Burner FHE Bid on Live Chain 97 */}
      <section
        ref={guestSectionRef}
        className="card guest-bid-card"
        aria-labelledby="guest-bid-heading"
        data-testid="guest-fhe-bid-card"
      >
        <div className="card-header">
          <div>
            <div className="tour-eyebrow">
              <span className="brand-dot" aria-hidden="true" />
              <span>ZERO-WALLET LIVE FHE EXPERIENCE · BSC TESTNET (CHAIN 97)</span>
            </div>
            <h2 id="guest-bid-heading" className="card-title">
              You Are the Next Sealed Bidder — Send a Real FHE Ciphertext Bid Without MetaMask
            </h2>
            <p className="card-desc">
              Live Open Launcher{" "}
              <a
                href={`${EXPLORER_BASE}/address/${defaultOpenLauncher}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link mono"
              >
                {shortAddr(defaultOpenLauncher)}
              </a>{" "}
              holds <strong>{snapshot ? snapshot.orderCount : 4} live encrypted bids</strong> (2 team-seeded Demo Seed
              Bids + verified zero-wallet guest bids) and a pre-locked <code className="mono">0x7777</code> vanity salt.
              Click once below to encrypt <code className="mono">(q, L)</code> in your browser FIRST, auto-drip gas-only{" "}
              <code className="mono">0.0018 tBNB</code>, wrap free Flap Testnet USD, and submit a real on-chain FHE bid.
            </p>
          </div>
          <div className="proof-pill-row">
            <span className="badge badge-emerald" data-testid="live-portal-proof-badge">
              {liveRun ? "LIVE PORTAL SETTLED" : "PENDING LIVE RUN"}
            </span>
            <span className={`badge ${fheSession ? "badge-emerald" : fhePreloading ? "badge-amber" : "badge-neutral"}`}>
              {fheSession
                ? `FHE WORKER READY (${(fheSession.initMs / 1000).toFixed(1)}s)`
                : fhePreloading
                  ? "PRELOADING FHE WORKER..."
                  : "FHE SDK READY ON CLICK"}
            </span>
            {faucetStatus && (
              <span className={`badge ${faucetStatus.configured && faucetStatus.estimatedDripsRemaining > 0 ? "badge-emerald" : "badge-amber"}`}>
                {faucetStatus.configured && faucetStatus.estimatedDripsRemaining > 0
                  ? `GAS FAUCET LIVE (${faucetStatus.estimatedDripsRemaining} DRIPS)`
                  : "CONNECT WALLET FALLBACK"}
              </span>
            )}
          </div>
        </div>

        {/* Honest Degradation Notice when BSC Testnet RPC fails on live launcher fetch */}
        {rpcDegraded && (
          <div
            className="callout callout-amber hero-rpc-banner"
            role="status"
            style={{ marginBottom: "14px" }}
            data-testid="guest-rpc-degraded-banner"
          >
            <span>
              <strong>BSC Testnet RPC Unavailable (Recorded Fallback):</strong> {rpcDegraded}
            </span>
            <button
              type="button"
              className="btn"
              onClick={() => void refreshLauncher(defaultOpenLauncher)}
            >
              Retry RPC Read
            </button>
          </div>
        )}

        {/* Live lockedSalt Validator Banner (Zero-Redeploy Salt-Veto Defense) */}
        <div
          className={`callout ${
            saltCheck?.creatorVetoClosed
              ? "callout-emerald"
              : saltCheck?.status === "INVALID_NON_7777" || saltCheck?.status === "OWNER_MISMATCH"
                ? "callout-crimson"
                : "callout-amber"
          }`}
          style={{ marginBottom: "14px" }}
          data-testid="salt-lock-validator"
        >
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <div>
              <strong>Launch Salt Validator (Anti-Creator-Veto Check):</strong>{" "}
              {saltCheck ? (
                <span>{saltCheck.summary}</span>
              ) : LIVE_DEPLOYMENT.openDemoSaltLock ? (
                <span>
                  Recorded <code className="mono">lockSaltEarly</code> tx{" "}
                  <a
                    href={`${EXPLORER_BASE}/tx/${LIVE_DEPLOYMENT.openDemoSaltLock.txHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tour-link mono"
                  >
                    {shortAddr(LIVE_DEPLOYMENT.openDemoSaltLock.txHash)} ↗
                  </a>{" "}
                  predicts <code className="mono">{LIVE_DEPLOYMENT.openDemoSaltLock.predictedToken}</code> (ends in{" "}
                  <code className="mono">7777</code>).
                </span>
              ) : (
                <span>Checking lockedSalt on Chain 97...</span>
              )}
            </div>
            <span
              className={`badge ${
                saltCheck?.creatorVetoClosed
                  ? "badge-emerald"
                  : saltCheck?.status === "INVALID_NON_7777"
                    ? "badge-crimson"
                    : "badge-amber"
              }`}
              data-testid="salt-lock-badge"
            >
              {saltCheck?.creatorVetoClosed
                ? `SALT LOCKED · ${shortAddr(saltCheck.predictedToken)}`
                : saltCheck
                  ? saltCheck.status
                  : LIVE_DEPLOYMENT.openDemoSaltLock?.endsWith7777
                    ? `RECORDED LOCKED · ${shortAddr(LIVE_DEPLOYMENT.openDemoSaltLock.predictedToken)}`
                    : "CHECKING..."}
            </span>
          </div>
        </div>

        {/* Live Guest Order Controls */}
        <div className="guest-bid-controls">
          <div className="guest-seed-pills">
            <span className="badge badge-neutral">Seed #0: Demo Seed Bid (Encrypted)</span>
            <span className="badge badge-neutral">Seed #1: Demo Seed Bid (Encrypted)</span>
            <span className={`badge ${snapshot ? "badge-emerald" : "badge-amber"}`}>
              {snapshot
                ? `Live On-Chain Orders: ${snapshot.orderCount} (State: ${snapshot.stateName})`
                : "Recorded Orders: 4 (State: OPEN · awaiting live RPC)"}
            </span>
          </div>

          <div className="guest-form-grid">
            <label className="field">
              <span>Your Secret Quantity (lots)</span>
              <input
                className="input"
                type="number"
                min={10}
                max={5000}
                value={guestLots}
                onChange={(e) => setGuestLots(Math.max(10, Math.min(5000, Number(e.target.value) || 10)))}
                disabled={Boolean(guestBusyStep)}
              />
            </label>
            <label className="field">
              <span>Your Secret Max Price Tier (0–31)</span>
              <input
                className="input"
                type="number"
                min={0}
                max={31}
                value={guestTier}
                onChange={(e) => setGuestTier(Math.max(0, Math.min(31, Number(e.target.value) || 0)))}
                disabled={Boolean(guestBusyStep)}
              />
            </label>
            <div className="field">
              <span>Escrowed Testnet cUSD (No Real Value)</span>
              <div className="guest-escrow-readout mono">
                {formatQuote(guestEscrowWei, "cUSD")} + 0.0001 tBNB keeper fee
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <button
                type="button"
                className="btn btn-amber"
                style={{ width: "100%", padding: "11px 16px", fontWeight: 700 }}
                onClick={() => void handleGuestBurnerBid()}
                disabled={Boolean(guestBusyStep) || Boolean(busyAction)}
                data-testid="guest-place-bid-btn"
              >
                {guestBusyStep
                  ? `Running (${elapsedSec}s)...`
                  : snapshot && snapshot.orderCount < 3
                    ? `Place Bid #${snapshot.orderCount + 1} (No Wallet Needed)`
                    : "Place Live FHE Bid (No Wallet Needed)"}
              </button>
            </div>
          </div>
          <p className="card-desc" style={{ marginTop: "6px", fontSize: "12px" }}>
            Ephemeral burner private key stays strictly in browser memory for testnet demonstration only — never send
            real mainnet funds to a burner address.
          </p>
        </div>

        {guestBusyStep && (
          <div className="callout callout-amber" style={{ marginTop: "12px" }}>
            <strong>Live Chain-97 Execution ({elapsedSec}s):</strong> {guestBusyStep}
          </div>
        )}

        {guestError && (
          <div
            className="callout callout-crimson"
            style={{ marginTop: "12px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "10px" }}
            data-testid="guest-bid-error"
          >
            <div>
              <strong>Guest Bid Notice:</strong> {guestError}
            </div>
            {!guestBusyStep && !busyAction && (
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => void handleGuestBurnerBid()}
                data-testid="guest-retry-bid-btn"
              >
                Retry Guest FHE Bid
              </button>
            )}
          </div>
        )}

        {guestReceipt && (
          <div className="guest-privacy-diff" data-testid="guest-privacy-diff">
            <div className="guest-diff-pane guest-diff-private">
              <div className="compare-pane-head">
                <strong>Only You Know (Local Browser Plaintext)</strong>
                <span className="badge badge-emerald">NEVER SENT IN CLEAR</span>
              </div>
              <dl className="receipt-dl" style={{ marginTop: "8px" }}>
                <div className="receipt-row">
                  <dt>Secret Quantity (q)</dt>
                  <dd className="mono">{guestReceipt.lots.toLocaleString("en-US")} lots</dd>
                </div>
                <div className="receipt-row">
                  <dt>Secret Max Price Tier (L)</dt>
                  <dd className="mono">Tier L = {guestReceipt.limitTier}</dd>
                </div>
                <div className="receipt-row">
                  <dt>Escrowed Testnet cUSD</dt>
                  <dd className="mono">{guestReceipt.maxEscrowUsd}</dd>
                </div>
                <div className="receipt-row">
                  <dt>Client WASM Encrypt Time</dt>
                  <dd className="mono">{(guestReceipt.encryptMs / 1000).toFixed(2)}s</dd>
                </div>
              </dl>
            </div>

            <div className="guest-diff-pane guest-diff-public">
              <div className="compare-pane-head">
                <strong>What BscScan &amp; Snipers See On-Chain</strong>
                <span className="badge badge-amber">CONFIRMED BLK #{guestReceipt.confirmedBlock}</span>
              </div>
              <dl className="receipt-dl" style={{ marginTop: "8px" }}>
                <div className="receipt-row">
                  <dt>Encrypted q Handle</dt>
                  <dd className="mono">{shortAddr(guestReceipt.encryptedQuantity)}</dd>
                </div>
                <div className="receipt-row">
                  <dt>Encrypted L Handle</dt>
                  <dd className="mono">{shortAddr(guestReceipt.encryptedLimit)}</dd>
                </div>
                <div className="receipt-row">
                  <dt>Live Order Count</dt>
                  <dd className="mono">{guestReceipt.newOrderCount ?? "Incremented"} orders</dd>
                </div>
                <div className="receipt-row">
                  <dt>Chain-97 submitBuy Tx</dt>
                  <dd className="mono">
                    <a
                      href={`${EXPLORER_BASE}/tx/${guestReceipt.submitTxHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tour-link"
                    >
                      {shortAddr(guestReceipt.submitTxHash)} ↗
                    </a>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}
      </section>

      {/* 2. Interactive 6-Bidder Perspective Switcher (Attack B) */}
      <BidderPerspectiveSwitcher />

      {/* 2b. 60-Second Live Mini-Auction & Browser EIP-712 Self-Decryption (Attack B) */}
      <MiniAuctionPanel
        wallet={wallet}
        fheSession={fheSession}
        onSessionReady={setFheSession}
        onConnectWallet={() => void handleConnect()}
      />

      {/* 3. Full End-to-End 3-Min Lifecycle Playback & Dual-Factory Live Verifier (Collapsible) */}
      <details className="fc-accordion card">
        <summary>
          <span>
            <strong>Full End-to-End Lifecycle Playback &amp; Dual-Factory Verifier</strong>{" "}
            <span className="accordion-sub">— FCRL 6-wallet 50% pro-rata · FCLV · FCBN BNB Factory (6 stages)</span>
          </span>
        </summary>
        <div className="fc-accordion-body">
          <LifecyclePlayback
            verification={verification}
            liveUsdFactoryCount={liveUsdFactoryCount}
            liveBnbFactoryCount={liveBnbFactoryCount}
            onVerifyLive={onVerifyLive}
            onStartGuestBid={scrollToGuestBid}
            onNavigateTab={onNavigateTab}
          />
        </div>
      </details>

      {/* 4. Zero-Wallet 3-Step On-Chain Receipt Verifier (Collapsible) */}
      <details className="fc-accordion card">
        <summary>
          <span>
            <strong>Zero-Wallet 3-Step On-Chain Receipt Verifier</strong>{" "}
            <span className="accordion-sub">— 0 wei spread · TaxProcessor dispatch · &lt;3 privacy gate &amp; Flap UI packages</span>
          </span>
        </summary>
        <div className="fc-accordion-body">
          <JudgeTour
            verification={verification}
            onVerifyLive={onVerifyLive}
            onNavigateTab={onNavigateTab ?? (() => {})}
          />
        </div>
      </details>

      {/* 5. Live disclose() Auditor ACL Proof + Full Lifecycle Hash Index (Collapsible for Compact Mobile Layout) */}
      {liveRun && (
        <details className="fc-accordion card" data-testid="live-proof-accordion">
          <summary>
            <span>
              <strong>Chain-97 Transaction Index &amp; Selective Auditor ACL Proof</strong>{" "}
              <span className="accordion-sub">— 11 verified lifecycle txs + live disclose(0, auditor) ACL check</span>
            </span>
          </summary>

          <div className="fc-accordion-body">

          {discloseProof && (
            <div className="callout callout-emerald" style={{ marginBottom: "12px" }} data-testid="live-disclose-acl-proof">
              <strong>Live Chain-97 <code>disclose(0, auditor)</code> ACL Proof:</strong>{" "}
              Order #0 owner (<code className="mono">{shortAddr(discloseProof.owner)}</code>) granted selective
              visibility to auditor <code className="mono">{shortAddr(discloseProof.auditor)}</code> in tx{" "}
              <a
                href={`${EXPLORER_BASE}/tx/${discloseProof.txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link mono"
              >
                {shortAddr(discloseProof.txHash)} ↗
              </a>
              . Zama ACL (<code className="mono">{shortAddr(discloseProof.aclContract)}</code>) verified{" "}
              <strong>auditor allowed = {String(discloseProof.auditorDeliveredAllowed)}</strong> vs. unauthorized probe{" "}
              <code className="mono">{shortAddr(discloseProof.unauthorizedProbe)}</code>{" "}
              <strong>allowed = {String(discloseProof.unauthorizedDeliveredAllowed)}</strong>.{" "}
              <em>
                Disclosure warning: <code>disclose()</code> grants permanent FHE ACL; only authorize trusted auditors.
              </em>
            </div>
          )}

          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Chain 97 lifecycle transactions">
            <table className="data-table stack-mobile">
              <thead>
                <tr>
                  <th scope="col">Lifecycle Milestone (Chain 97)</th>
                  <th scope="col">Transaction Hash</th>
                  <th scope="col">Recorded On-Chain Outcome</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Portal.newLauncher (USD Factory)", liveRun.txs.createSettledLauncher, "Official Portal registered clone 0xc0Df...1E9E"],
                  ["lockSaltEarly (Settled FCLV)", liveRun.txs.lockSaltEarly, "Vanity 0x7777 salt pre-locked before close"],
                  LIVE_DEPLOYMENT.openDemoSaltLock?.txHash
                    ? [
                        "lockSaltEarly (40-Day Open Demo)",
                        LIVE_DEPLOYMENT.openDemoSaltLock.txHash,
                        `Pre-locked ${shortAddr(LIVE_DEPLOYMENT.openDemoSaltLock.predictedToken)} (ends 7777) on 0xA2Bb...6749`,
                      ]
                    : null,
                  ["Real FHE Encrypted Bid #0", liveRun.txs.submitBuy_0, "Zama SDK euint64+euint8 ciphertext bid (5,804,970 gas)"],
                  ["Zama KMS settle()", liveRun.txs.settle, `Cleared k*=${liveRun.clearingTier}, 3,000 lots at 1.159273 USD/lot`],
                  ["Portal.launchTaxTokenV2 execute()", liveRun.txs.executeLaunchTaxTokenV2, "Deployed 0x7777 FCLV + V2 USD pool + burned distributable LP"],
                  ["Permissionless Claim + cToken Transfer", liveRun.txs.confidentialTransferToFreshB, `Confidential ERC-7984 transfer to Fresh Wallet B (${shortAddr(liveRun.freshRecipientB)})`],
                  discloseProof?.txHash
                    ? [
                        "Selective Auditor disclose(0, auditor)",
                        discloseProof.txHash,
                        "Zama ACL persistAllowed(auditor)=true, unauthorized=false",
                      ]
                    : null,
                  LIVE_DEPLOYMENT.postLaunchTaxProof?.txs.taxProcessorDispatch
                    ? [
                        "TaxProcessor.dispatch() Revenue Flow",
                        LIVE_DEPLOYMENT.postLaunchTaxProof.txs.taxProcessorDispatch,
                        "Flap keeper auto-dispatched 24.322697 USD creator + 2.560284 USD Flap fee (team Testnet USD swap)",
                      ]
                    : null,
                  LIVE_DEPLOYMENT.marginalRationingProof?.txs.executeLaunchTaxTokenV2
                    ? [
                        "6-Wallet Marginal Rationing Launch (FCRL)",
                        LIVE_DEPLOYMENT.marginalRationingProof.txs.executeLaunchTaxTokenV2,
                        `buyersRationed=true (k*=${LIVE_DEPLOYMENT.marginalRationingProof.clearingTier}, 50% pro-rata across 3 marginal wallets, 0 wei spread, EIP-712 verified)`,
                      ]
                    : null,
                  LIVE_DEPLOYMENT.liveBnbFactoryProof?.txs.createLauncher
                    ? [
                        "BNB Factory Live Launcher (FCBN · launcherCount=1)",
                        LIVE_DEPLOYMENT.liveBnbFactoryProof.txs.createLauncher,
                        "Native BNB Factory 0x431c...6408 cloned + 0x7777 salt locked + 3 cWBNB FHE bids + 100% EIP-712 refund verified",
                      ]
                    : null,
                ]
                  .filter((row): row is [string, string, string] => Boolean(row && row[1]))
                  .map(([label, txHash, note]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td data-label="Tx Hash" className="mono">
                        <a
                          href={`${EXPLORER_BASE}/tx/${txHash}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tour-link"
                        >
                          {txHash.slice(0, 14)}...{txHash.slice(-8)} ↗
                        </a>
                      </td>
                      <td data-label="Outcome">{note}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          </div>
        </details>
      )}

      {/* 6. Bring Your Own Browser Wallet (Collapsible for Compact Mobile Layout) */}
      <details className="fc-accordion card" data-testid="byow-accordion">
        <summary>
          <span>
            <strong>Connect Your Own Wallet — Full Chain-97 Bidding &amp; Confidential Transfer</strong>{" "}
            <span className="accordion-sub">
              — MetaMask / Rabby / Binance Wallet guided FHE bid, permissionless claim &amp; ERC-7984 transfer
            </span>
          </span>
        </summary>

        <div className="fc-accordion-body">
          <div className="proof-pill-row" style={{ marginBottom: "12px" }}>
            <span className={`badge ${crossOriginIsolated ? "badge-emerald" : "badge-amber"}`}>
              {crossOriginIsolated ? "WASM MULTI-THREAD READY" : "SINGLE-THREAD FALLBACK"}
            </span>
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

        {busyAction && (
          <div className="callout callout-amber" style={{ marginBottom: "12px" }}>
            <strong>In progress ({elapsedSec}s):</strong> {busyAction}
          </div>
        )}

        {statusMessage && (
          <div className="callout callout-emerald" style={{ marginBottom: "12px" }}>
            {statusMessage}{" "}
            {lastTxHash && (
              <a
                href={`${EXPLORER_BASE}/tx/${lastTxHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="tour-link"
              >
                View on BscScan ↗
              </a>
            )}
          </div>
        )}

        {errorMessage && (
          <div className="callout callout-crimson" style={{ marginBottom: "12px" }}>
            {errorMessage}
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", marginBottom: "14px" }}>
          <label htmlFor="live-launcher-input" className="mono" style={{ fontSize: "12px" }}>
            Target Launcher (Chain 97):
          </label>
          <input
            id="live-launcher-input"
            type="text"
            className="input"
            value={launcherInput}
            onChange={(e) => setLauncherInput(e.target.value)}
            style={{ flex: "1 1 320px", fontFamily: "var(--font-mono)", fontSize: "12px" }}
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
                  ? " (includes 2 Demo Seed Bids)"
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

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <div style={{ padding: "14px", borderRadius: "8px", background: "var(--bg-inset)", border: "1px solid var(--border-hairline)" }}>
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
                className="inline-num-input"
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

          <div style={{ padding: "14px", borderRadius: "8px", background: "var(--bg-inset)", border: "1px solid var(--border-hairline)" }}>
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
                  className="inline-num-input"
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
                  className="inline-num-input"
                  style={{ width: "68px" }}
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
                Start Guided Testnet Bid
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

        <div style={{ padding: "14px", borderRadius: "8px", background: "var(--bg-inset)", border: "1px solid var(--border-hairline)" }}>
          <h3 style={{ margin: "0 0 6px", fontSize: "14px" }}>
            Post-Settlement Delivery — Permissionless Claim + Confidential ERC-7984 Transfer to Fresh Wallet B
          </h3>
          <p style={{ margin: "0 0 10px", fontSize: "12px", color: "var(--ink-secondary)" }}>
            Anyone can trigger <code className="mono">claim([orderId])</code> so winning subscribers receive encrypted{" "}
            <code className="mono">cToken</code> balances without revealing fill size, then forward any encrypted amount
            to a fresh address via <code className="mono">confidentialTransfer</code> (amounts stay encrypted; sender
            and recipient addresses remain public on L1).
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <input
              type="number"
              min={0}
              value={claimOrderId}
              onChange={(e) => setClaimOrderId(e.target.value)}
              aria-label="Order ID to claim"
              className="inline-num-input"
              style={{ width: "74px" }}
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
              className="input"
              style={{ flex: "1 1 240px", fontFamily: "var(--font-mono)", fontSize: "12px" }}
            />
            <input
              type="number"
              min={1}
              value={transferWholeTokens}
              onChange={(e) => setTransferWholeTokens(e.target.value)}
              aria-label="Whole tokens to transfer confidentially"
              className="inline-num-input"
              style={{ width: "80px" }}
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
        </div>
      </details>
    </div>
  );
}
