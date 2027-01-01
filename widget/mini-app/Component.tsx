"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Lock, RefreshCcw, ShieldCheck, Ticket, Wallet } from "lucide-react";
import { formatEther, type Hex } from "viem";
import { ZERO_ADDRESS, erc20Abi, useFlapSdk, useMiniAppRouter, type Address } from "@/src/sdk";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CopyButton,
  DetailTile,
  Input,
  Metric,
  StatusBadge,
  TxButton,
  type TxButtonState,
} from "@/src/ui";
import {
  firstcallCUsdAbi,
  firstcallFactoryAbi,
  firstcallLauncherAbi,
  firstcallTestUsdAbi,
  firstcallTokenAbi,
} from "./VaultABI";

const FACTORY_USD = "0xBE2A2bD902788b366250E962497a046158e6199d" as Address;
const FACTORY_BNB = "0x431c32855261689a68be7175218C11Ee9D226408" as Address;
const SETTLED_LAUNCHER = "0xc0Df8A16E33711C6443CD0557224C721eb821E9E" as Address;
const FCRL_LAUNCHER = "0xAcf7F0f77E9b5802021FB5A03CD83Bb31a86Ae46" as Address;
const OPEN_LAUNCHER = "0xA2Bb9bf629D193B272c3Df1e759278Da402A6749" as Address;
const SUBQUORUM_LAUNCHER = "0x0ccFB469A3C5A6A16074Cfa3602f8D0903B3937F" as Address;
const FCBN_LAUNCHER = "0x3d68428a2b6E66F1d7bC1d48F361788957509d98" as Address;
const FCLV_TOKEN = "0x8807C62935c2C4B854da9B77Eb1208488e177777" as Address;
const FCRL_TOKEN = "0xa9Bc73db3aF336d47E1Bd7b4f8284DadDc2F7777" as Address;
const TESTNET_USD = "0x190C989D5665a0e404B444b53CAE9AbCfb600157" as Address;
const CUSD_WRAPPER = "0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7" as Address;
const ZERO_BYTES32 = "0x0000000000000000000000000000000000000000000000000000000000000000";
const ORDER_FEE_WEI = 100_000_000_000_000n;
const MAX_BATCH_ID = 18_446_744_073_709_551_615n;

interface ReceiptTuple {
  owner: Address;
  batch: bigint;
  buy: boolean;
  claimed: boolean;
}

interface ClearingResultTuple {
  ok: boolean;
  k: number;
  volume: bigint;
  buyersRationed: boolean;
  priority: bigint;
  level: bigint;
}

interface OrderClaimRecord {
  id: number;
  hasOwner: boolean;
  claimed: boolean;
}

interface ParsedSealedTicket {
  v: 1;
  chainId: 97;
  launcher: Address;
  bidder: Address;
  ladderId: Hex;
  qHandle: Hex;
  lHandle: Hex;
  proof: Hex;
  requiredEscrowWei: bigint;
}

interface FirstcallAppState {
  liveRpc: boolean;
  usdFactoryCount: bigint;
  bnbFactoryCount: bigint;
  settledState: number;
  settledOrders: bigint;
  clearingPriceWei: bigint;
  raisedWei: bigint;
  clearingVolumeLots: bigint;
  computedOpeningSpreadWei: bigint | null;
  launchedToken: Address;
  launchedPool: Address | null;
  wrappedToken: Address | null;
  buyTaxBps: number;
  sellTaxBps: number;
  fcrlState: number;
  fcrlOrders: bigint;
  fcrlRaisedWei: bigint;
  fcrlRationed: boolean;
  fcrlToken: Address;
  openState: number;
  openOrders: bigint;
  openSaltLocked: boolean;
  subQuorumState: number;
  fcbnState: number;
  fcbnOrders: bigint;
  fcbnSaltLocked: boolean;
  settledOrderRecords: Record<string, OrderClaimRecord>;
}

const FALLBACK_STATE: FirstcallAppState = {
  liveRpc: false,
  usdFactoryCount: 4n,
  bnbFactoryCount: 1n,
  settledState: 9,
  settledOrders: 3n,
  clearingPriceWei: 1_159_273_000_000_000_000n,
  raisedWei: 3_477_819_000_000_000_000_000n,
  clearingVolumeLots: 3_000n,
  computedOpeningSpreadWei: null,
  launchedToken: FCLV_TOKEN,
  launchedPool: null,
  wrappedToken: null,
  buyTaxBps: 300,
  sellTaxBps: 500,
  fcrlState: 9,
  fcrlOrders: 6n,
  fcrlRaisedWei: 3_582_153_000_000_000_000_000n,
  fcrlRationed: true,
  fcrlToken: FCRL_TOKEN,
  openState: 1,
  openOrders: 4n,
  openSaltLocked: true,
  subQuorumState: 8,
  fcbnState: 8,
  fcbnOrders: 3n,
  fcbnSaltLocked: true,
  settledOrderRecords: {
    "0": { id: 0, hasOwner: true, claimed: true },
    "1": { id: 1, hasOwner: true, claimed: true },
    "2": { id: 2, hasOwner: true, claimed: true },
  },
};

function fmtUsd(wei: bigint): string {
  const num = Number(formatEther(wei));
  if (!Number.isFinite(num)) return `${wei.toString()} wei`;
  return `${num.toLocaleString("en-US", { maximumFractionDigits: 6 })} USD`;
}

function shortHex(hex: string): string {
  if (!hex || hex.length < 12) return hex;
  return `${hex.slice(0, 6)}...${hex.slice(-4)}`;
}

function parseLauncherQuery(search: string): Address | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const raw = (params.get("launcher") ?? "").trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(raw)) {
    return raw as Address;
  }
  return null;
}

function decodeTicketString(raw: string): ParsedSealedTicket | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    let jsonStr = trimmed;
    if (trimmed.startsWith("FC1:")) {
      const b64 = trimmed.slice(4).trim().replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
      jsonStr = atob(padded);
    }
    const obj = JSON.parse(jsonStr) as Record<string, unknown>;
    const addrRe = /^0x[0-9a-fA-F]{40}$/;
    const b32Re = /^0x[0-9a-fA-F]{64}$/;
    const hexRe = /^0x(?:[0-9a-fA-F]{2})+$/;
    if (
      obj.v !== 1 ||
      obj.chainId !== 97 ||
      typeof obj.launcher !== "string" ||
      !addrRe.test(obj.launcher) ||
      typeof obj.bidder !== "string" ||
      !addrRe.test(obj.bidder) ||
      typeof obj.ladderId !== "string" ||
      !b32Re.test(obj.ladderId) ||
      typeof obj.qHandle !== "string" ||
      !b32Re.test(obj.qHandle) ||
      typeof obj.lHandle !== "string" ||
      !b32Re.test(obj.lHandle) ||
      typeof obj.proof !== "string" ||
      !hexRe.test(obj.proof)
    ) {
      return null;
    }
    const escrowRaw =
      typeof obj.requiredEscrowWei === "string" && /^[0-9]+$/.test(obj.requiredEscrowWei)
        ? BigInt(obj.requiredEscrowWei)
        : 500_000_000_000_000_000_000n;
    return {
      v: 1,
      chainId: 97,
      launcher: obj.launcher as Address,
      bidder: obj.bidder as Address,
      ladderId: obj.ladderId as Hex,
      qHandle: obj.qHandle as Hex,
      lHandle: obj.lHandle as Hex,
      proof: obj.proof as Hex,
      requiredEscrowWei: escrowRaw > 0n ? escrowRaw : 500_000_000_000_000_000_000n,
    };
  } catch {
    return null;
  }
}

type FocusKind = "settled" | "fcrl" | "open" | "fcbn" | "subquorum" | "custom";

function classifyLauncherFocus(addr: Address | null): FocusKind {
  if (!addr) return "settled";
  const lower = addr.toLowerCase();
  if (lower === SETTLED_LAUNCHER.toLowerCase()) return "settled";
  if (lower === FCRL_LAUNCHER.toLowerCase()) return "fcrl";
  if (lower === OPEN_LAUNCHER.toLowerCase()) return "open";
  if (lower === FCBN_LAUNCHER.toLowerCase()) return "fcbn";
  if (lower === SUBQUORUM_LAUNCHER.toLowerCase()) return "subquorum";
  return "custom";
}

export default function FirstcallMiniApp() {
  const sdk = useFlapSdk({ chainId: 97 });
  const router = useMiniAppRouter();
  const { wallet, i18n } = sdk;
  const t = i18n.t;

  const [data, setData] = useState<FirstcallAppState>(FALLBACK_STATE);
  const [refreshing, setRefreshing] = useState(false);

  // Claim state
  const [orderIdInput, setOrderIdInput] = useState("0");
  const [claimState, setClaimState] = useState<TxButtonState>("idle");
  const [claimFeedback, setClaimFeedback] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  // In-Flap Sealed Bid Ticket state
  const [ticketInput, setTicketInput] = useState("");
  const [prepState, setPrepState] = useState<TxButtonState>("idle");
  const [bidState, setBidState] = useState<TxButtonState>("idle");
  const [ticketFeedback, setTicketFeedback] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);

  const requestedLauncher = useMemo(() => parseLauncherQuery(router.search), [router.search]);
  const focusKind = useMemo(() => classifyLauncherFocus(requestedLauncher), [requestedLauncher]);

  const parsedTicket = useMemo(() => decodeTicketString(ticketInput), [ticketInput]);
  const ticketLauncherMismatch =
    parsedTicket !== null && parsedTicket.launcher.toLowerCase() !== OPEN_LAUNCHER.toLowerCase();
  const ticketWalletMismatch =
    parsedTicket !== null &&
    wallet.isConnected &&
    wallet.address !== undefined &&
    parsedTicket.bidder.toLowerCase() !== wallet.address.toLowerCase();
  const ticketReadyToSubmit = parsedTicket !== null && !ticketLauncherMismatch && !ticketWalletMismatch;

  const hasHostZamaAdapter =
    typeof (sdk as unknown as Record<string, unknown>).encryptUint64 === "function" ||
    typeof (sdk as unknown as Record<string, unknown>).decryptPublicValues === "function";

  const stateLabel = useCallback(
    (code: number) => {
      switch (code) {
        case 1:
          return t("state1");
        case 2:
          return t("state2");
        case 3:
          return t("state3");
        case 4:
          return t("state4");
        case 5:
          return t("state5");
        case 6:
          return t("state6");
        case 7:
          return t("state7");
        case 8:
          return t("state8");
        case 9:
          return t("state9");
        default:
          return t("state0");
      }
    },
    [t]
  );

  const loadLiveState = useCallback(async () => {
    setRefreshing(true);
    try {
      const [
        usdCount,
        bnbCount,
        settledStateRaw,
        settledOrders,
        clearingPriceWei,
        raisedWei,
        clearingResult,
        launchedToken,
        launchedPool,
        wrappedToken,
        buyTaxRaw,
        sellTaxRaw,
        fcrlStateRaw,
        fcrlOrders,
        fcrlRaisedWei,
        fcrlRes,
        fcrlToken,
        openStateRaw,
        openOrders,
        openLockedSalt,
        subStateRaw,
        fcbnStateRaw,
        fcbnOrders,
        fcbnLockedSalt,
      ] = await Promise.all([
        sdk.readContract<bigint>({ address: FACTORY_USD, abi: firstcallFactoryAbi, functionName: "launcherCount" }),
        sdk.readContract<bigint>({ address: FACTORY_BNB, abi: firstcallFactoryAbi, functionName: "launcherCount" }),
        sdk.readContract<bigint>({ address: SETTLED_LAUNCHER, abi: firstcallLauncherAbi, functionName: "batchState" }),
        sdk.readContract<bigint>({ address: SETTLED_LAUNCHER, abi: firstcallLauncherAbi, functionName: "orderCount" }),
        sdk.readContract<bigint>({ address: SETTLED_LAUNCHER, abi: firstcallLauncherAbi, functionName: "clearingPriceWei" }),
        sdk.readContract<bigint>({ address: SETTLED_LAUNCHER, abi: firstcallLauncherAbi, functionName: "raisedWei" }),
        sdk.readContract<ClearingResultTuple>({
          address: SETTLED_LAUNCHER,
          abi: firstcallLauncherAbi,
          functionName: "result",
          args: [1n],
        }),
        sdk.readContract<Address>({ address: SETTLED_LAUNCHER, abi: firstcallLauncherAbi, functionName: "launchedToken" }),
        sdk.readContract<Address>({ address: SETTLED_LAUNCHER, abi: firstcallLauncherAbi, functionName: "launchedPool" }),
        sdk.readContract<Address>({ address: SETTLED_LAUNCHER, abi: firstcallLauncherAbi, functionName: "wrappedToken" }),
        sdk.readContract<number>({ address: FCLV_TOKEN, abi: firstcallTokenAbi, functionName: "buyTaxRate" }),
        sdk.readContract<number>({ address: FCLV_TOKEN, abi: firstcallTokenAbi, functionName: "sellTaxRate" }),
        sdk.readContract<bigint>({ address: FCRL_LAUNCHER, abi: firstcallLauncherAbi, functionName: "batchState" }),
        sdk.readContract<bigint>({ address: FCRL_LAUNCHER, abi: firstcallLauncherAbi, functionName: "orderCount" }),
        sdk.readContract<bigint>({ address: FCRL_LAUNCHER, abi: firstcallLauncherAbi, functionName: "raisedWei" }),
        sdk.readContract<ClearingResultTuple>({
          address: FCRL_LAUNCHER,
          abi: firstcallLauncherAbi,
          functionName: "result",
          args: [1n],
        }),
        sdk.readContract<Address>({ address: FCRL_LAUNCHER, abi: firstcallLauncherAbi, functionName: "launchedToken" }),
        sdk.readContract<bigint>({ address: OPEN_LAUNCHER, abi: firstcallLauncherAbi, functionName: "batchState" }),
        sdk.readContract<bigint>({ address: OPEN_LAUNCHER, abi: firstcallLauncherAbi, functionName: "orderCount" }),
        sdk.readContract<string>({ address: OPEN_LAUNCHER, abi: firstcallLauncherAbi, functionName: "lockedSalt" }),
        sdk.readContract<bigint>({ address: SUBQUORUM_LAUNCHER, abi: firstcallLauncherAbi, functionName: "batchState" }),
        sdk.readContract<bigint>({ address: FCBN_LAUNCHER, abi: firstcallLauncherAbi, functionName: "batchState" }),
        sdk.readContract<bigint>({ address: FCBN_LAUNCHER, abi: firstcallLauncherAbi, functionName: "orderCount" }),
        sdk.readContract<string>({ address: FCBN_LAUNCHER, abi: firstcallLauncherAbi, functionName: "lockedSalt" }),
      ]);

      const countNum = Math.min(Number(settledOrders), 16);
      const receipts = await Promise.all(
        Array.from({ length: countNum }, (_, idx) =>
          sdk
            .readContract<ReceiptTuple>({
              address: SETTLED_LAUNCHER,
              abi: firstcallLauncherAbi,
              functionName: "receipt",
              args: [BigInt(idx)],
            })
            .then((rec) => ({
              id: idx,
              hasOwner: rec.owner.toLowerCase() !== ZERO_ADDRESS.toLowerCase(),
              claimed: Boolean(rec.claimed),
            }))
        )
      );

      const settledOrderRecords: Record<string, OrderClaimRecord> = {};
      for (const item of receipts) {
        settledOrderRecords[String(item.id)] = item;
      }

      const clearingVolumeLots = BigInt(clearingResult.volume);
      let computedOpeningSpreadWei: bigint | null = null;
      if (clearingResult.ok && clearingVolumeLots > 0n) {
        const openingQuotePerLotWei = raisedWei / clearingVolumeLots;
        computedOpeningSpreadWei =
          openingQuotePerLotWei >= clearingPriceWei
            ? openingQuotePerLotWei - clearingPriceWei
            : clearingPriceWei - openingQuotePerLotWei;
      }

      setData({
        liveRpc: true,
        usdFactoryCount: usdCount,
        bnbFactoryCount: bnbCount,
        settledState: Number(settledStateRaw),
        settledOrders,
        clearingPriceWei,
        raisedWei,
        clearingVolumeLots,
        computedOpeningSpreadWei,
        launchedToken,
        launchedPool,
        wrappedToken,
        buyTaxBps: Number(buyTaxRaw),
        sellTaxBps: Number(sellTaxRaw),
        fcrlState: Number(fcrlStateRaw),
        fcrlOrders,
        fcrlRaisedWei,
        fcrlRationed: Boolean(fcrlRes.buyersRationed),
        fcrlToken,
        openState: Number(openStateRaw),
        openOrders,
        openSaltLocked: openLockedSalt !== ZERO_BYTES32,
        subQuorumState: Number(subStateRaw),
        fcbnState: Number(fcbnStateRaw),
        fcbnOrders,
        fcbnSaltLocked: fcbnLockedSalt !== ZERO_BYTES32,
        settledOrderRecords,
      });
    } catch {
      setData((prev) => ({
        ...prev,
        liveRpc: false,
        computedOpeningSpreadWei: null,
      }));
    } finally {
      setRefreshing(false);
    }
  }, [sdk]);

  useEffect(() => {
    void loadLiveState();
  }, [loadLiveState]);

  const parsedOrderId = useMemo(() => {
    const trimmed = orderIdInput.trim();
    if (!/^[0-9]{1,6}$/.test(trimmed)) return null;
    return Number(trimmed);
  }, [orderIdInput]);

  const isOrderInRange =
    parsedOrderId !== null && parsedOrderId >= 0 && BigInt(parsedOrderId) < data.settledOrders;
  const selectedOrderRecord =
    parsedOrderId !== null ? data.settledOrderRecords[String(parsedOrderId)] ?? null : null;
  const isSelectedOrderClaimed = Boolean(selectedOrderRecord?.claimed);
  const isSelectedOrderClaimable =
    isOrderInRange &&
    data.settledState === 9 &&
    selectedOrderRecord !== null &&
    selectedOrderRecord.hasOwner &&
    !selectedOrderRecord.claimed;

  const spreadDisplay =
    data.liveRpc && data.computedOpeningSpreadWei !== null
      ? `${data.computedOpeningSpreadWei.toString()} wei`
      : t("metricSpreadSnapshot");

  const handleSelectLauncher = (addr: Address) => {
    router.replace(`/?launcher=${addr}`);
  };

  const handlePrepareCUsd = async () => {
    if (!wallet.isConnected || wallet.isWrongNetwork || !wallet.address || !parsedTicket || !ticketReadyToSubmit) {
      return;
    }
    setTicketError(null);
    setTicketFeedback(null);
    setPrepState("simulating");
    try {
      const escrowWei = parsedTicket.requiredEscrowWei;
      const untilSec = Math.floor(Date.now() / 1000) + 30 * 86_400;

      const simMint = await sdk.simulateContract({
        address: TESTNET_USD,
        abi: firstcallTestUsdAbi,
        functionName: "mint",
        args: [wallet.address, escrowWei],
      });
      setPrepState("writing");
      const hMint = await sdk.writeContract(simMint.request);
      setPrepState("confirming");
      await sdk.waitForTx(hMint);

      const simApp = await sdk.simulateContract({
        address: TESTNET_USD,
        abi: erc20Abi,
        functionName: "approve",
        args: [CUSD_WRAPPER, escrowWei],
      });
      const hApp = await sdk.writeContract(simApp.request);
      await sdk.waitForTx(hApp);

      const simWrap = await sdk.simulateContract({
        address: CUSD_WRAPPER,
        abi: firstcallCUsdAbi,
        functionName: "wrap",
        args: [wallet.address, escrowWei],
      });
      const hWrap = await sdk.writeContract(simWrap.request);
      await sdk.waitForTx(hWrap);

      const simOp = await sdk.simulateContract({
        address: CUSD_WRAPPER,
        abi: firstcallCUsdAbi,
        functionName: "setOperator",
        args: [OPEN_LAUNCHER, untilSec],
      });
      const hOp = await sdk.writeContract(simOp.request);
      await sdk.waitForTx(hOp);

      setPrepState("success");
      setTicketFeedback(t("ticketPrepSuccess"));
    } catch {
      setPrepState("failed");
      setTicketError(t("ticketFailed"));
    }
  };

  const handleSubmitSealedTicket = async () => {
    if (!wallet.isConnected || wallet.isWrongNetwork || !parsedTicket || !ticketReadyToSubmit) {
      return;
    }
    setTicketError(null);
    setTicketFeedback(null);
    setBidState("simulating");
    try {
      const simulated = await sdk.simulateContract({
        address: OPEN_LAUNCHER,
        abi: firstcallLauncherAbi,
        functionName: "submitBuy",
        args: [
          parsedTicket.ladderId,
          MAX_BATCH_ID,
          parsedTicket.qHandle,
          parsedTicket.lHandle,
          parsedTicket.proof,
        ],
        value: ORDER_FEE_WEI,
      });
      setBidState("writing");
      const hash = await sdk.writeContract(simulated.request);
      setBidState("confirming");
      const receipt = await sdk.waitForTx(hash);
      if (receipt.status !== "success") {
        setBidState("failed");
        setTicketError(t("ticketFailed"));
        return;
      }
      setBidState("success");
      setTicketFeedback(`${t("ticketSuccess")} (${shortHex(hash)})`);
      await loadLiveState();
    } catch {
      setBidState("failed");
      setTicketError(t("ticketFailed"));
    }
  };

  const handleClaim = async () => {
    if (!wallet.isConnected || wallet.isWrongNetwork || !isSelectedOrderClaimable || parsedOrderId === null) {
      return;
    }
    setClaimError(null);
    setClaimFeedback(null);
    setClaimState("simulating");
    try {
      const orderId = BigInt(parsedOrderId);
      const simulated = await sdk.simulateContract({
        address: SETTLED_LAUNCHER,
        abi: firstcallLauncherAbi,
        functionName: "claim",
        args: [[orderId]],
      });
      setClaimState("writing");
      const hash = await sdk.writeContract(simulated.request);
      setClaimState("confirming");
      const receipt = await sdk.waitForTx(hash);
      if (receipt.status !== "success") {
        setClaimState("failed");
        setClaimError(t("claimReverted"));
        return;
      }
      setClaimState("success");
      setClaimFeedback(`${t("claimSuccess")} (${shortHex(hash)})`);
      await loadLiveState();
    } catch {
      setClaimState("failed");
      setClaimError(t("claimFailed"));
    }
  };

  const orderStatusList = useMemo(
    () => Object.values(data.settledOrderRecords).sort((a, b) => a.id - b.id),
    [data.settledOrderRecords]
  );

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 px-4 py-6 sm:px-6">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-sky-300">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>{t("eyebrow")}</span>
                </div>
                <CardTitle className="text-xl font-bold text-white sm:text-2xl">{t("title")}</CardTitle>
                <p className="text-sm text-slate-300">{t("subtitle")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={data.liveRpc ? "success" : "warning"}>
                  {data.liveRpc ? t("dataSourceLive") : t("dataSourceFallback")}
                </StatusBadge>
                <StatusBadge tone={wallet.isConnected ? "success" : "neutral"}>
                  {wallet.isConnected && wallet.address ? shortHex(wallet.address) : t("guestMode")}
                </StatusBadge>
                <Button variant="secondary" size="sm" onClick={() => void loadLiveState()} disabled={refreshing}>
                  <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />
                  {t("refresh")}
                </Button>
              </div>
            </div>

            {/* Launcher deep-link switcher (reads & updates ?launcher=<address>) */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                variant={focusKind === "settled" ? "primary" : "secondary"}
                size="sm"
                onClick={() => handleSelectLauncher(SETTLED_LAUNCHER)}
              >
                {t("focusTabSettled")}
              </Button>
              <Button
                variant={focusKind === "fcrl" ? "primary" : "secondary"}
                size="sm"
                onClick={() => handleSelectLauncher(FCRL_LAUNCHER)}
              >
                {t("focusTabFcrl")}
              </Button>
              <Button
                variant={focusKind === "open" ? "primary" : "secondary"}
                size="sm"
                onClick={() => handleSelectLauncher(OPEN_LAUNCHER)}
              >
                {t("focusTabOpen")}
              </Button>
              <Button
                variant={focusKind === "fcbn" ? "primary" : "secondary"}
                size="sm"
                onClick={() => handleSelectLauncher(FCBN_LAUNCHER)}
              >
                {t("focusTabFcbn")}
              </Button>
              <Button
                variant={focusKind === "subquorum" ? "primary" : "secondary"}
                size="sm"
                onClick={() => handleSelectLauncher(SUBQUORUM_LAUNCHER)}
              >
                {t("focusTabSubQuorum")}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {requestedLauncher && focusKind !== "settled" && (
              <Alert variant="info">
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2 font-semibold">
                    <span>{t("focusBannerTitle")}</span>
                    <span className="font-mono">{shortHex(requestedLauncher)}</span>
                    <CopyButton value={requestedLauncher} />
                  </div>
                  <div>
                    {focusKind === "open"
                      ? t("focusOpenNote")
                      : focusKind === "fcrl"
                        ? t("focusFcrlNote")
                        : focusKind === "fcbn"
                          ? t("focusFcbnNote")
                          : focusKind === "subquorum"
                            ? t("focusSubQuorumNote")
                            : t("focusCustomNote")}
                  </div>
                </div>
              </Alert>
            )}

            {/* Compact Metric Strip (All Wave C Live Proofs: 4 USD + 1 BNB Launchers, FCLV + FCRL 0 wei spread) */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label={t("metricClearingPrice")} value={`${fmtUsd(data.clearingPriceWei)} / lot`} />
              <Metric label={t("metricRaised")} value={fmtUsd(data.fcrlRaisedWei)} />
              <Metric label={t("metricSpread")} value={spreadDisplay} />
              <Metric
                label={t("metricFactoryCount")}
                value={`${data.usdFactoryCount.toString()} USD / ${data.bnbFactoryCount.toString()} BNB`}
              />
            </div>

            {/* Attack A: In-Flap Sealed Bid Ticket Execution Panel */}
            <div className="rounded-xl border border-amber-500/40 bg-slate-900/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Ticket className="h-4 w-4 text-amber-400" />
                  <span>{t("ticketTitle")}</span>
                </div>
                <StatusBadge tone={ticketReadyToSubmit ? "success" : "neutral"}>
                  {ticketReadyToSubmit ? t("ticketValidBadge") : t("ticketInvalidBadge")}
                </StatusBadge>
              </div>
              <p className="text-xs text-slate-300">{t("ticketDesc")}</p>

              <div className="space-y-1.5">
                <label htmlFor="firstcall-sealed-ticket" className="block text-xs text-slate-300">
                  {t("ticketInputLabel")}
                </label>
                <Input
                  id="firstcall-sealed-ticket"
                  value={ticketInput}
                  onChange={(e) => {
                    setTicketInput(e.target.value);
                    setTicketError(null);
                    setTicketFeedback(null);
                  }}
                  placeholder={t("ticketPlaceholder")}
                />
              </div>

              {ticketInput.trim().length > 0 && !parsedTicket && (
                <Alert variant="warning">{t("ticketParseError")}</Alert>
              )}
              {ticketLauncherMismatch && <Alert variant="danger">{t("ticketWrongLauncher")}</Alert>}
              {ticketWalletMismatch && <Alert variant="danger">{t("ticketWrongWallet")}</Alert>}

              <div className="flex flex-wrap items-center gap-2">
                {!wallet.isConnected ? (
                  <Button onClick={() => wallet.connect()}>{t("connectWallet")}</Button>
                ) : wallet.isWrongNetwork ? (
                  <Button onClick={() => void wallet.switchChain()}>{t("switchChain")}</Button>
                ) : (
                  <>
                    <TxButton
                      className="max-w-full whitespace-normal text-center"
                      state={prepState}
                      disabled={!ticketReadyToSubmit}
                      onClick={() => void handlePrepareCUsd()}
                    >
                      {t("ticketPrepBtn")}
                    </TxButton>
                    <TxButton
                      className="max-w-full whitespace-normal text-center"
                      state={bidState}
                      disabled={!ticketReadyToSubmit}
                      onClick={() => void handleSubmitSealedTicket()}
                    >
                      {t("ticketSubmitBtn")}
                    </TxButton>
                  </>
                )}
              </div>

              {ticketFeedback && <Alert variant="success">{ticketFeedback}</Alert>}
              {ticketError && <Alert variant="danger">{ticketError}</Alert>}
            </div>

            {/* Primary Action Panel: Permissionless Encrypted Allocation Claim */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Wallet className="h-4 w-4 text-amber-400" />
                  <span>{t("claimTitle")}</span>
                </div>
                <StatusBadge
                  tone={
                    isSelectedOrderClaimed
                      ? "success"
                      : isSelectedOrderClaimable
                        ? "warning"
                        : "neutral"
                  }
                >
                  {isSelectedOrderClaimed
                    ? t("orderClaimedBadge")
                    : isSelectedOrderClaimable
                      ? t("orderClaimableBadge")
                      : t("orderOutOfRangeBadge")}
                </StatusBadge>
              </div>
              <p className="text-xs text-slate-300">{t("claimDesc")}</p>

              {orderStatusList.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {orderStatusList.map((ord) => (
                    <Button
                      key={ord.id}
                      variant={parsedOrderId === ord.id ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => {
                        setOrderIdInput(String(ord.id));
                        setClaimError(null);
                        setClaimFeedback(null);
                      }}
                    >
                      {ord.claimed && <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-emerald-300" />}
                      #{ord.id} · {ord.claimed ? t("orderClaimedBadge") : t("orderClaimableBadge")}
                    </Button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-3">
                <div className="w-32">
                  <label htmlFor="firstcall-order-id" className="mb-1 block text-xs text-slate-300">
                    {t("orderIdLabel")}
                  </label>
                  <Input
                    id="firstcall-order-id"
                    value={orderIdInput}
                    onChange={(e) => {
                      setOrderIdInput(e.target.value);
                      setClaimError(null);
                      setClaimFeedback(null);
                    }}
                    inputMode="numeric"
                  />
                </div>
                {isSelectedOrderClaimed ? (
                  <Button variant="secondary" disabled>
                    <CheckCircle2 className="mr-1.5 h-4 w-4 text-emerald-400" />
                    {t("orderClaimedBadge")}
                  </Button>
                ) : !isSelectedOrderClaimable ? (
                  <Button variant="secondary" disabled>
                    {t("orderOutOfRangeBadge")}
                  </Button>
                ) : !wallet.isConnected ? (
                  <Button onClick={() => wallet.connect()}>{t("connectWallet")}</Button>
                ) : wallet.isWrongNetwork ? (
                  <Button onClick={() => void wallet.switchChain()}>{t("switchChain")}</Button>
                ) : (
                  <TxButton state={claimState} onClick={() => void handleClaim()}>
                    {t("claimButton")}
                  </TxButton>
                )}
              </div>

              {isSelectedOrderClaimed && <Alert variant="info">{t("orderAlreadyClaimedInfo")}</Alert>}
              {!isSelectedOrderClaimed && !isOrderInRange && (
                <Alert variant="warning">{t("orderOutOfRangeInfo")}</Alert>
              )}
              {wallet.isConnected && wallet.isWrongNetwork && isSelectedOrderClaimable && (
                <Alert variant="warning">{t("wrongNetwork")}</Alert>
              )}
              {claimFeedback && <Alert variant="success">{claimFeedback}</Alert>}
              {claimError && <Alert variant="danger">{claimError}</Alert>}
            </div>

            {/* Compact Runtime Facts — Complete Wave C Coverage */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DetailTile
                label={t("settledTitle")}
                value={`${stateLabel(data.settledState)} · ${t("labelTaxFlowVal")}`}
              />
              <DetailTile
                label={t("fcrlTitle")}
                value={`${stateLabel(data.fcrlState)} · ${t("fcrlVal")}`}
              />
              <DetailTile
                label={t("openDemoTitle")}
                value={`${stateLabel(data.openState)} · ${data.openOrders.toString()} orders · ${
                  data.openSaltLocked ? t("labelSaltLocked") : t("labelSaltUnlocked")
                }`}
              />
              <DetailTile
                label={t("fcbnTitle")}
                value={`${stateLabel(data.fcbnState)} · ${t("fcbnVal")}`}
              />
              <DetailTile
                label={t("subQuorumTitle")}
                value={`${stateLabel(data.subQuorumState)} · ${t("labelQuorumMaskVal")}`}
              />
              <DetailTile
                label={t("labelTax")}
                value={`${(data.buyTaxBps / 100).toFixed(1)}% / ${(data.sellTaxBps / 100).toFixed(1)}%`}
              />
            </div>

            {/* Verified Chain-97 Contract Addresses */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>{t("settledTitle")}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400">{t("labelToken")}</span>
                <span className="flex items-center gap-1.5 font-mono text-slate-100">
                  {shortHex(data.launchedToken)}
                  <CopyButton value={data.launchedToken} />
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400">{t("labelFcrlToken")}</span>
                <span className="flex items-center gap-1.5 font-mono text-slate-100">
                  {shortHex(data.fcrlToken)}
                  <CopyButton value={data.fcrlToken} />
                </span>
              </div>
              {data.launchedPool && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-400">{t("labelPool")}</span>
                  <span className="flex items-center gap-1.5 font-mono text-slate-100">
                    {shortHex(data.launchedPool)}
                    <CopyButton value={data.launchedPool} />
                  </span>
                </div>
              )}
              {data.wrappedToken && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-400">{t("labelWrapper")}</span>
                  <span className="flex items-center gap-1.5 font-mono text-slate-100">
                    {shortHex(data.wrappedToken)}
                    <CopyButton value={data.wrappedToken} />
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-400">{t("openDemoTitle")}</span>
                <span className="flex items-center gap-1.5 font-mono text-slate-100">
                  {shortHex(OPEN_LAUNCHER)}
                  <CopyButton value={OPEN_LAUNCHER} />
                </span>
              </div>
            </div>

            <Alert variant={hasHostZamaAdapter ? "success" : "info"}>
              <div className="space-y-1 text-xs">
                <div className="font-semibold">{t("zamaRuntimeTitle")}</div>
                <div>{hasHostZamaAdapter ? t("zamaRuntimeReady") : t("zamaRuntimePending")}</div>
              </div>
            </Alert>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
