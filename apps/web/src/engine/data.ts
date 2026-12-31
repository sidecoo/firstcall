import visibilityRaw from "@repo/visibility.json";
import evidenceRaw from "@repo/evidence.json";
import widgetManifestRaw from "@repo/widget/manifest.json";
import widgetI18nRaw from "@repo/widget/i18n.json";
import vaultPackageSummaryRaw from "@repo/widget/qa-report-summary.json";
import liveDeploymentRaw from "@repo/deployments/bsc-testnet-97.json";

export interface VisibilityFact {
  fact: string;
  visible_to: string[];
  granted_to: string[];
  how: string;
}

export interface VisibilityMatrix {
  actors: string[];
  facts: VisibilityFact[];
}

export interface EvidenceEntry {
  kind: string;
  chain: string;
  ref: string;
  what: string;
  at: string;
}

export interface WidgetReadDescriptor {
  functionName: string;
  returns: string;
}

export interface WidgetManifest {
  schemaVersion: number;
  kind: string;
  entry: string;
  configContract: string;
  surfaces: string[];
  identity: {
    chainId: number;
    factoryAddress: string;
  };
  reads: Record<string, WidgetReadDescriptor>;
}

export interface DeployedContractRecord {
  name: string;
  source: string;
  address: string;
  txHash: string;
  blockNumber: number;
  gasUsed: number;
  runtimeBytes: number;
  compilerNote?: string;
  sourcifyStatus: string;
  sourcifyJobId: string;
}

export interface LiveUsdPortalProof {
  settledLauncher: string;
  openDemoLauncher: string;
  openDemoCloseAt: number;
  quoteToken: string;
  quoteWrapper: string;
  lockedSalt: string;
  launchedToken: string;
  launchedPool: string;
  wrappedToken: string;
  launchTxHash: string;
  clearingTier: number;
  clearingVolumeLots: number;
  clearingPriceWei: string;
  raisedWei: string;
  poolTokenReserveWei: string;
  poolQuoteReserveWei: string;
  lpTotalSupply: string;
  lpBurnedToDead: string;
  freshRecipientB: string;
  txs: Record<string, string>;
}

export interface PostLaunchTaxProof {
  token: string;
  pool: string;
  taxProcessor: string;
  router: string;
  trader: string;
  marketingRecipient: string;
  protocolFeeRecipient?: string;
  buySwapCombinedUsdWei: string;
  taxProcessorUsdInflowWei: string;
  marketingUsdDeltaWei: string;
  protocolFeeUsdDeltaWei?: string;
  deflationDeadDeltaWei: string;
  dispatchNote?: string;
  txs: Record<string, string>;
}

export interface SubQuorumFailProof {
  launcher: string;
  factory: string;
  quoteWrapper: string;
  fundedBidCount: number;
  quorumRequired: number;
  aggregateSubmittedLots: number;
  supplyLots: number;
  batchState: number;
  stateName: string;
  publicResult: {
    ok: boolean;
    k: number;
    volume: number;
    buyersRationed: boolean;
    priority: number;
    level: number;
  };
  clearingPriceWei: string;
  raisedWei: string;
  kmsAbiEncodedClearValues: string;
  txs: Record<string, string>;
}

export interface OpenDemoSaltLockProof {
  launcher: string;
  salt: string;
  predictedToken: string;
  endsWith7777: boolean;
  portalLockOwner: string;
  portalLockType: number;
  portalLockUsed: boolean;
  txHash: string;
}

export interface DiscloseAclProof {
  launcher: string;
  orderId: number;
  owner: string;
  auditor: string;
  unauthorizedProbe: string;
  aclContract: string;
  escrowHandle: string;
  deliveredHandle: string;
  txHash: string;
  auditorEscrowAllowed: boolean;
  auditorDeliveredAllowed: boolean;
  unauthorizedEscrowAllowed: boolean;
  unauthorizedDeliveredAllowed: boolean;
}

export interface SideChannelReceiptRow {
  label: string;
  txHash: string;
  blockNumber: number;
  gasUsed: number;
  logCount: number;
  topic0Fingerprint: string;
}

export interface Eip712DecryptedOrderRow {
  orderId: number;
  bidder: string;
  role: string;
  submittedLots: number;
  submittedTier: number;
  submitTxHash: string;
  submitBlock: number;
  decryptedFillLots: number;
  decryptedDeliveredTokens: string;
  decryptedPaymentWei: string;
  decryptedRefundWei: string;
  decryptedFinalCUsdWei: string;
  fillHandle: string;
  deliveredHandle: string;
  refundHandle: string;
}

export interface MarginalRationingProof {
  launcher: string;
  factory: string;
  quoteToken: string;
  quoteWrapper: string;
  lockedSalt: string;
  launchedToken: string;
  launchedPool: string;
  wrappedToken: string;
  clearingTier: number;
  clearingVolumeLots: number;
  buyersRationed: boolean;
  priorityLots: number;
  levelLots: number;
  marginalQuotaLots: number;
  marginalDemandLots: number;
  clearingPriceWei: string;
  raisedWei: string;
  poolTokenReserveWei: string;
  poolQuoteReserveWei: string;
  openingSpreadPerLotWei: string;
  lpTotalSupply: string;
  lpBurnedToDead: string;
  executeBlock: number;
  settleBlock: number;
  eip712UserDecryptedOrders: Eip712DecryptedOrderRow[];
  sideChannelReceipts?: SideChannelReceiptRow[];
  txs: Record<string, string>;
}

export interface BnbRecoveredBidderRow {
  orderId: number;
  bidder: string;
  wrappedWei: string;
  submitTxHash: string;
  submitBlock: number;
  claimRefundTxHash: string;
  decryptedRecoveredCWbnbWei: string;
}

export interface LiveBnbFactoryProof {
  factory: string;
  factoryLauncherCount: number;
  launcher: string;
  quoteToken: string;
  quoteWrapper: string;
  portalMinFloorWei: string;
  lockedSalt: string;
  predictedToken: string;
  endsWith7777: boolean;
  portalLockOwner: string;
  portalLockType: number;
  portalLockUsed: boolean;
  fundedBidCount: number;
  batchState: number;
  stateName: string;
  kmsAbiEncodedClearValues: string | null;
  clearingPriceWei: string;
  raisedWei: string;
  settleBlock: number;
  scopeNote: string;
  eip712RecoveredBidders: BnbRecoveredBidderRow[];
  txs: Record<string, string>;
}

export interface LiveDeploymentManifest {
  network: string;
  chainId: number;
  deployedAt: string;
  deployer: string;
  script: string;
  gasPriceWei: string;
  totalGasUsed: number;
  externalDependencies: {
    hub: string;
    guardian: string;
    wbnb: string;
    flapTestnetUsd?: string;
  };
  contracts: DeployedContractRecord[];
  liveSanityChecks: {
    factorySpecVersion: string;
    quoteCreationFeeWei: string;
    ladderLevels: number;
    executionBondWei: string;
    launcherCount: number;
    cWbnbName: string;
    cWbnbSymbol: string;
    cWbnbRate: string;
    usdFactoryLauncherCount?: number;
    cUsdSymbol?: string;
  };
  liveUsdPortalProof?: LiveUsdPortalProof;
  postLaunchTaxProof?: PostLaunchTaxProof;
  subQuorumFailProof?: SubQuorumFailProof;
  openDemoSaltLock?: OpenDemoSaltLockProof;
  discloseAclProof?: DiscloseAclProof;
  marginalRationingProof?: MarginalRationingProof;
  liveBnbFactoryProof?: LiveBnbFactoryProof;
  liveSideChannelReceipts?: SideChannelReceiptRow[];
}

export interface VaultPackageSummary {
  packageFile: string;
  sha256: string;
  bytes: number;
  packageKind: string;
  packageFormatVersion: number;
  packageMarkerFile: string;
  templateName: string;
  templateVersion: string;
  runtimePackageName: string;
  runtimePackageVersion: string;
  runtimePackageGitHead: string;
  runtimeContractVersion: number;
  artifactId: string;
  folderName: string;
  binding: {
    chainId: number;
    factoryAddress: string;
    tokenAddress: string;
    tokenPolicy: string;
  };
  vaultCheck: {
    ok: boolean;
    blocking: number;
    warning: number;
    info: number;
  };
  vaultE2e: {
    passed: boolean;
    generatedAt: string;
    viewports: string[];
    phases: string[];
    includesWrongNetworkCheckPerViewport: boolean;
    checksPassed: number;
    checksTotal: number;
    blocking: number;
    warning: number;
  };
  verifyPackage: {
    command: string;
    passed: boolean;
  };
}

export type WidgetLocale = "en" | "zh" | "ko";
export type WidgetMessagesByLocale = Record<WidgetLocale, Record<string, string>>;

export const VISIBILITY_DATA: VisibilityMatrix = visibilityRaw as VisibilityMatrix;
export const EVIDENCE_DATA: EvidenceEntry[] = evidenceRaw as EvidenceEntry[];
export const WIDGET_MANIFEST: WidgetManifest = widgetManifestRaw as WidgetManifest;
export const WIDGET_I18N: WidgetMessagesByLocale = widgetI18nRaw as WidgetMessagesByLocale;
export const VAULT_PACKAGE_SUMMARY: VaultPackageSummary =
  vaultPackageSummaryRaw as VaultPackageSummary;
export const LIVE_DEPLOYMENT: LiveDeploymentManifest = liveDeploymentRaw as LiveDeploymentManifest;
