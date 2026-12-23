"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, Lock, RefreshCcw, ShieldCheck, Timer, Wallet } from "lucide-react";
import type { ActionAvailabilityStage, Address, VaultComponentProps } from "@/src/sdk";
import { erc20Abi, formatTokenAmount, handleTxError, isActionAvailableForPhase, readTaxVaultHostContext, useFlapSdk } from "@/src/sdk";
import { AddressLink, Alert, Button, Card, CardContent, CardHeader, CardTitle, Countdown, DetailTile, Input, Metric, StatusBadge, TxButton, type TxButtonState } from "@/src/ui";
import { firstcallFactoryAbi, firstcallLauncherAbi, firstcallTaxTokenAbi } from "./VaultABI";

interface FirstcallSnapshot {
  launcherCount: bigint | null;
  batchState: number | null;
  orderCount: bigint | null;
  closeAtMs: number | null;
  clearingPriceWei: bigint | null;
  raisedWei: bigint | null;
  launchedPool: Address | null;
  wrappedToken: Address | null;
  buyTaxBps: bigint | null;
  sellTaxBps: bigint | null;
  userTokenBalance: bigint;
}

export default function FirstcallVault(_props: VaultComponentProps) {
  const sdk = useFlapSdk();
  const { context, i18n } = sdk;
  const t = i18n.t;

  const [snapshot, setSnapshot] = useState<FirstcallSnapshot | null>(null);
  const [orderIdInput, setOrderIdInput] = useState("0");
  const [claimTxState, setClaimTxState] = useState<TxButtonState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [usingPreviewData, setUsingPreviewData] = useState(false);

  const previewFixture = context.extraConfig?.previewFixture === true;
  const actionStage: ActionAvailabilityStage = "both";
  const host = readTaxVaultHostContext(context.host);
  const marketPhase = host.marketPhase;
  const actionsAvailable = isActionAvailableForPhase(actionStage, marketPhase);

  const marketPhaseLabel =
    marketPhase === "internal-market"
      ? t("states.marketPhaseInternal")
      : marketPhase === "dex-listed"
        ? t("states.marketPhaseDexListed")
        : t("states.marketPhaseUnknown");

  const riskLevel = host.vaultInfo?.riskLevel ?? host.taxInfo?.vaultInfo?.riskLevel ?? null;
  const riskLabel =
    riskLevel === 1
      ? t("states.riskLow")
      : riskLevel === 2
        ? t("states.riskLowMedium")
        : riskLevel === 3
          ? t("states.riskMedium")
          : riskLevel === 4
            ? t("states.riskHigh")
            : riskLevel === 0
              ? t("states.riskUnverified")
              : t("states.riskMissing");
  const riskTone = riskLevel === null || riskLevel === 0 || riskLevel >= 4 ? "danger" : riskLevel >= 3 ? "warning" : "success";

  const actionUnavailableReason = !context.userAddress
    ? t("states.connectWallet")
    : sdk.wallet.isWrongNetwork
      ? t("states.wrongNetwork", undefined, { chain: sdk.wallet.requiredChainLabel })
      : !actionsAvailable
        ? t("states.actionsUnavailable")
        : null;
  const writesDisabled = !actionsAvailable || !context.userAddress || sdk.wallet.isWrongNetwork;

  const txErrorMessages = useMemo(
    () => ({
      userRejected: t("errors.userRejected"),
      walletDisconnected: t("errors.walletDisconnected"),
      insufficientFunds: t("errors.insufficientFunds"),
      simulationFailed: t("errors.simulationFailed"),
      reverted: t("errors.txReverted"),
      unknown: t("errors.txFailed"),
    }),
    [t],
  );

  const stateLabel = useCallback(
    (code: number): string => {
      switch (code) {
        case 1:
          return t("states.state1");
        case 2:
          return t("states.state2");
        case 3:
          return t("states.state3");
        case 4:
          return t("states.state4");
        case 5:
          return t("states.state5");
        case 6:
          return t("states.state6");
        case 7:
          return t("states.state7");
        case 8:
          return t("states.state8");
        case 9:
          return t("states.state9");
        default:
          return t("states.state0");
      }
    },
    [t],
  );

  const applyPreviewData = useCallback(() => {
    setSnapshot({
      launcherCount: 3n,
      batchState: 9,
      orderCount: 3n,
      closeAtMs: Date.now() + 30 * 24 * 60 * 60 * 1000,
      clearingPriceWei: 1_159_273_000_000_000_000n,
      raisedWei: 3_477_819_000_000_000_000_000n,
      launchedPool: context.vaultAddress,
      wrappedToken: context.tokenAddress,
      buyTaxBps: 300n,
      sellTaxBps: 500n,
      userTokenBalance: 0n,
    });
    setUsingPreviewData(true);
  }, [context.tokenAddress, context.vaultAddress]);

  const loadData = useCallback(async () => {
    if (previewFixture) {
      applyPreviewData();
      setError(null);
      return;
    }

    const [
      launcherCount,
      batchStateRaw,
      orderCount,
      closeAtSec,
      clearingPriceWei,
      raisedWei,
      launchedPool,
      wrappedToken,
      buyTaxBps,
      sellTaxBps,
      userTokenBalance,
    ] = await Promise.all([
      sdk
        .readContract<bigint>({
          contract: "vault",
          address: context.factoryAddress,
          abi: firstcallFactoryAbi,
          functionName: "launcherCount",
        })
        .catch(() => null),
      sdk
        .readContract<bigint>({
          contract: "vault",
          address: context.vaultAddress,
          abi: firstcallLauncherAbi,
          functionName: "batchState",
        })
        .catch(() => null),
      sdk
        .readContract<bigint>({
          contract: "vault",
          address: context.vaultAddress,
          abi: firstcallLauncherAbi,
          functionName: "orderCount",
        })
        .catch(() => null),
      sdk
        .readContract<bigint>({
          contract: "vault",
          address: context.vaultAddress,
          abi: firstcallLauncherAbi,
          functionName: "closeAt",
        })
        .catch(() => null),
      sdk
        .readContract<bigint>({
          contract: "vault",
          address: context.vaultAddress,
          abi: firstcallLauncherAbi,
          functionName: "clearingPriceWei",
        })
        .catch(() => null),
      sdk
        .readContract<bigint>({
          contract: "vault",
          address: context.vaultAddress,
          abi: firstcallLauncherAbi,
          functionName: "raisedWei",
        })
        .catch(() => null),
      sdk
        .readContract<Address>({
          contract: "vault",
          address: context.vaultAddress,
          abi: firstcallLauncherAbi,
          functionName: "launchedPool",
        })
        .catch(() => null),
      sdk
        .readContract<Address>({
          contract: "vault",
          address: context.vaultAddress,
          abi: firstcallLauncherAbi,
          functionName: "wrappedToken",
        })
        .catch(() => null),
      sdk
        .readContract<bigint>({
          contract: "token",
          address: context.tokenAddress,
          abi: firstcallTaxTokenAbi,
          functionName: "buyTaxRate",
        })
        .catch(() => null),
      sdk
        .readContract<bigint>({
          contract: "token",
          address: context.tokenAddress,
          abi: firstcallTaxTokenAbi,
          functionName: "sellTaxRate",
        })
        .catch(() => null),
      context.userAddress
        ? sdk
            .readContract<bigint>({
              contract: "token",
              address: context.tokenAddress,
              abi: erc20Abi,
              functionName: "balanceOf",
              args: [context.userAddress],
            })
            .catch(() => 0n)
        : Promise.resolve(0n),
    ]);

    setSnapshot({
      launcherCount,
      batchState: batchStateRaw !== null ? Number(batchStateRaw) : null,
      orderCount,
      closeAtMs: closeAtSec !== null && closeAtSec > 0n ? Number(closeAtSec) * 1000 : null,
      clearingPriceWei,
      raisedWei,
      launchedPool,
      wrappedToken,
      buyTaxBps,
      sellTaxBps,
      userTokenBalance,
    });
    setUsingPreviewData(false);
    setError(null);
  }, [applyPreviewData, context.factoryAddress, context.tokenAddress, context.userAddress, context.vaultAddress, previewFixture, sdk]);

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => {
      void loadData();
    }, 20_000);
    return () => clearInterval(timer);
  }, [loadData, sdk.refetchNonce]);

  async function handleClaimOrder() {
    setError(null);
    const trimmed = orderIdInput.trim();
    if (!/^\d+$/.test(trimmed)) {
      setError(t("errors.invalidOrderId"));
      setClaimTxState("failed");
      return;
    }
    const orderId = BigInt(trimmed);
    try {
      setClaimTxState("simulating");
      const simulation = await sdk.simulateContract({
        contract: "vault",
        address: context.vaultAddress,
        abi: firstcallLauncherAbi,
        functionName: "claim",
        args: [[orderId]],
      });
      setClaimTxState("writing");
      const hash = await sdk.writeContract(simulation.request);
      setClaimTxState("confirming");
      await sdk.waitForTx(hash);
      sdk.notify.success(t("messages.claimSuccess"));
      await loadData();
      setClaimTxState("idle");
    } catch (nextError) {
      setError(handleTxError(nextError, txErrorMessages));
      setClaimTxState("failed");
    }
  }

  const taxDisplay =
    snapshot?.buyTaxBps !== null && snapshot?.buyTaxBps !== undefined && snapshot?.sellTaxBps !== null && snapshot?.sellTaxBps !== undefined
      ? `${Number(snapshot.buyTaxBps) / 100}% / ${Number(snapshot.sellTaxBps) / 100}%`
      : "-";

  return (
    <div className="w-full space-y-3 bg-[linear-gradient(rgba(255,255,255,0.018)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.018)_1px,transparent_1px)] bg-[length:34px_34px] sm:space-y-4">
      <Card className="overflow-hidden rounded-[18px] border-white/10 bg-gradient-to-b from-[#0e141d] to-[#070b11] shadow-[0_20px_70px_-38px_rgba(76,141,255,0.65)]">
        <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#4c8dff] shadow-[0_0_12px_rgba(76,141,255,0.85)]" />
                <CardTitle className="text-base sm:text-lg">{t("title")}</CardTitle>
              </div>
              <p className="max-w-2xl text-sm font-medium leading-6 text-[#7c8899]">{t("subtitle")}</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <StatusBadge tone={riskTone}>{riskLabel}</StatusBadge>
              <StatusBadge tone={actionsAvailable ? "success" : "warning"}>{marketPhaseLabel}</StatusBadge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 p-4 pt-0 sm:space-y-4 sm:p-5 sm:pt-0">
          <div className="grid min-w-0 gap-3 lg:grid-cols-[1.15fr_0.85fr] lg:gap-4">
            <div className="min-w-0 rounded-[14px] border border-white/10 bg-black/25 p-3 sm:rounded-[16px] sm:p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[#eaf1f8]">{t("sections.mechanism")}</span>
                <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-xs font-semibold text-[#7c8899]">
                  {t("badges.fheUniform")}
                </span>
              </div>
              <div className="mt-3 flex min-w-0 items-stretch gap-1.5 sm:mt-4 sm:gap-2">
                <FlowNode title={t("flow.seal")} detail={t("flow.sealDetail")} />
                <FlowArrow />
                <FlowNode title={t("flow.clear")} detail={t("flow.clearDetail")} />
                <FlowArrow />
                <FlowNode title={t("flow.launch")} detail={t("flow.launchDetail")} />
              </div>
              <p className="mt-3 text-xs font-semibold leading-5 text-[#7c8899] sm:mt-4 sm:text-sm sm:leading-6">{t("flow.description")}</p>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 lg:gap-3">
              <Metric
                label={t("labels.totalRaised")}
                value={snapshot === null ? t("states.loading") : snapshot.raisedWei !== null ? `${formatTokenAmount(snapshot.raisedWei, 18, 3)} USD` : "-"}
                hint={t("hints.parity")}
                tone="primary"
              />
              <Metric
                label={t("labels.clearingPrice")}
                value={snapshot?.clearingPriceWei !== null && snapshot?.clearingPriceWei !== undefined ? `${formatTokenAmount(snapshot.clearingPriceWei, 18, 6)} USD` : "-"}
                hint={snapshot?.orderCount !== null && snapshot?.orderCount !== undefined ? `${snapshot.orderCount.toString()} ${t("hints.orders")}` : "-"}
                tone="success"
              />
              <Metric
                label={t("labels.riskStatus")}
                value={riskLabel}
                hint={t("labels.hostRisk")}
                tone={riskTone === "success" ? "success" : "warning"}
              />
            </div>
          </div>

          {riskLevel === null ? <Alert tone="danger">{t("notices.riskMissing")}</Alert> : null}
          {usingPreviewData ? <Alert tone="info">{t("notices.previewData")}</Alert> : null}
          {actionUnavailableReason ? <Alert tone="warning">{actionUnavailableReason}</Alert> : null}

          <div className="grid min-w-0 grid-cols-1 overflow-hidden rounded-[14px] border border-white/10 sm:grid-cols-2 sm:rounded-[16px] lg:grid-cols-4">
            <div className="min-w-0 border-white/10 bg-[#0e141d] p-3 lg:border-r">
              <div className="flex items-center gap-1.5 truncate text-xs font-medium text-[#7c8899]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                {t("labels.settledState")}
              </div>
              <div className="mt-2 min-w-0 break-words text-sm font-semibold leading-tight text-[#eaf1f8]">
                {snapshot?.batchState !== null && snapshot?.batchState !== undefined ? stateLabel(snapshot.batchState) : "-"}
              </div>
              <div className="mt-1 truncate text-xs font-medium text-[#5a6678]">
                <AddressLink address={context.vaultAddress} explorerBaseUrl={context.explorerBaseUrl} />
              </div>
            </div>
            <div className="min-w-0 border-t border-white/10 bg-[#0e141d] p-3 sm:border-l sm:border-t-0 lg:border-r">
              <div className="flex items-center gap-1.5 truncate text-xs font-medium text-[#7c8899]">
                <Timer className="h-3.5 w-3.5 shrink-0" />
                {t("labels.openWindow")}
              </div>
              <div className="mt-2 min-w-0 break-words text-sm font-semibold leading-tight text-[#eaf1f8]">
                {snapshot?.closeAtMs ? <Countdown targetTimeMs={snapshot.closeAtMs} /> : snapshot?.batchState !== null && snapshot?.batchState !== undefined ? stateLabel(snapshot.batchState) : "-"}
              </div>
              <div className="mt-1 truncate text-xs font-medium text-[#5a6678]">
                {snapshot?.orderCount !== null && snapshot?.orderCount !== undefined ? `${snapshot.orderCount.toString()} ${t("labels.openOrders")}` : "-"}
              </div>
            </div>
            <div className="min-w-0 border-t border-white/10 bg-[#0e141d] p-3 lg:border-l-0 lg:border-t-0 lg:border-r">
              <div className="flex items-center gap-1.5 truncate text-xs font-medium text-[#7c8899]">
                <Activity className="h-3.5 w-3.5 shrink-0" />
                {t("labels.launcherCount")}
              </div>
              <div className="mt-2 min-w-0 break-words text-sm font-semibold leading-tight text-[#eaf1f8]">
                {snapshot?.launcherCount !== null && snapshot?.launcherCount !== undefined ? snapshot.launcherCount.toString() : "-"}
              </div>
              <div className="mt-1 truncate text-xs font-medium text-[#5a6678]">{t("hints.factoryBound")}</div>
            </div>
            <div className="min-w-0 border-t border-white/10 bg-[#0e141d] p-3 sm:border-l lg:border-t-0">
              <div className="flex items-center gap-1.5 truncate text-xs font-medium text-[#7c8899]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                {t("labels.taxRates")}
              </div>
              <div className="mt-2 min-w-0 break-words text-sm font-semibold leading-tight text-[#eaf1f8]">{taxDisplay}</div>
              <div className="mt-1 truncate text-xs font-medium text-[#5a6678]">{t("hints.taxFormat")}</div>
            </div>
          </div>

          <div className="min-w-0 rounded-[14px] border border-white/10 bg-black/30 p-3 sm:rounded-[16px] sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#eaf1f8]">{t("sections.primaryAction")}</div>
                <p className="mt-1 text-xs font-medium leading-5 text-[#7c8899]">{t("hints.claimDesc")}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void loadData()}>
                <RefreshCcw className="h-4 w-4" />
                {t("actions.refresh")}
              </Button>
            </div>

            <div className="mt-3 grid min-w-0 gap-3 lg:grid-cols-[0.9fr_1.1fr]">
              <div className="grid min-w-0 gap-2">
                <DetailTile
                  icon={<Wallet className="h-4 w-4" />}
                  label={t("labels.tokenBalance")}
                  value={formatTokenAmount(snapshot?.userTokenBalance ?? 0n, 18, 4)}
                  detail={context.tokenSymbol || "FCLV"}
                  tone="muted"
                />
                <DetailTile
                  icon={<ShieldCheck className="h-4 w-4" />}
                  label={t("labels.openState")}
                  value={snapshot?.batchState !== null && snapshot?.batchState !== undefined ? stateLabel(snapshot.batchState) : "-"}
                  detail={<AddressLink address={context.vaultAddress} explorerBaseUrl={context.explorerBaseUrl} />}
                  tone="primary"
                />
              </div>

              <div className="min-w-0 rounded-[12px] border border-white/10 bg-white/[0.03] p-3">
                <label className="block space-y-2">
                  <span className="text-sm font-semibold text-[#d8e2ef]">{t("labels.orderId")}</span>
                  <Input
                    value={orderIdInput}
                    inputMode="numeric"
                    onChange={(event) => setOrderIdInput(event.target.value)}
                  />
                </label>
                {error ? (
                  <div className="mt-3">
                    <Alert tone="danger">{error}</Alert>
                  </div>
                ) : null}
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {sdk.wallet.isWrongNetwork ? (
                    <Button
                      className="w-full sm:col-span-2"
                      variant="outline"
                      loading={sdk.wallet.isSwitchingChain}
                      onClick={() => void sdk.wallet.switchChain().catch((nextError) => setError(handleTxError(nextError, txErrorMessages)))}
                    >
                      {t("actions.switchNetwork")}
                    </Button>
                  ) : null}
                  <TxButton
                    className="w-full sm:col-span-2"
                    idleLabel={t("actions.claim")}
                    state={claimTxState}
                    onClick={() => void handleClaimOrder()}
                    disabled={writesDisabled}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <DetailTile
              label={t("labels.factory")}
              value={<AddressLink address={context.factoryAddress} explorerBaseUrl={context.explorerBaseUrl} />}
              tone="muted"
            />
            <DetailTile
              label={t("labels.token")}
              value={<AddressLink address={context.tokenAddress} explorerBaseUrl={context.explorerBaseUrl} label={context.tokenSymbol || "FCLV"} />}
              tone="muted"
            />
            <DetailTile
              label={t("labels.pool")}
              value={snapshot?.launchedPool ? <AddressLink address={snapshot.launchedPool} explorerBaseUrl={context.explorerBaseUrl} /> : "-"}
              tone="muted"
            />
            <DetailTile
              label={t("labels.wrapper")}
              value={snapshot?.wrappedToken ? <AddressLink address={snapshot.wrappedToken} explorerBaseUrl={context.explorerBaseUrl} /> : "-"}
              tone="muted"
            />
            <DetailTile label={t("labels.feeMode")} value={host.feeMode} />
            <DetailTile label={t("labels.renderSurface")} value={host.renderSurface} />
          </div>

          <Alert>{t("notices.safety")}</Alert>
        </CardContent>
      </Card>
    </div>
  );
}

function FlowNode({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="min-w-0 flex-1 rounded-[10px] border border-white/10 bg-white/[0.03] px-2 py-2 text-center sm:rounded-[11px] sm:py-3">
      <div className="truncate text-xs font-semibold text-[#eaf1f8] sm:text-sm">{title}</div>
      <div className="mt-0.5 truncate text-[10px] font-medium text-[#5a6678] sm:mt-1">{detail}</div>
    </div>
  );
}

function FlowArrow() {
  return (
    <div className="grid place-items-center font-mono text-sm font-semibold text-[#4c8dff]" aria-hidden="true">
      <ArrowRight className="h-4 w-4" />
    </div>
  );
}
