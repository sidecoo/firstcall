import type { FailureMode, LaunchConfig, SimOrderInput } from "./clearing";

export interface ScenarioPreset {
  id: string;
  label: string;
  shortLabel: string;
  badgeKind: "fork-proof" | "simulator";
  badgeText: string;
  summary: string;
  forkRef?: {
    chain: string;
    block: number;
    portal: string;
    token: string;
    pool: string;
    wrapper: string;
    lpBurnAddr: string;
  };
  config: LaunchConfig;
  failureMode: FailureMode;
  orders: SimOrderInput[];
}

export const DEFAULT_CONFIG: LaunchConfig = {
  name: "Firstcall Fork",
  symbol: "FCFK",
  supplyLots: 50_000,
  tokensPerLot: 10_000,
  basePriceRaw: 50,
  stepBps: 500,
  buyTaxBps: 300,
  sellTaxBps: 500,
  marketingBps: 5000,
  wrapTaxBps: 0,
};

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: "fork-proof",
    label: "BSC Testnet 97 Fork Proof (k* = 5, 3.0 BNB)",
    shortLabel: "Chain-97 Fork Proof",
    badgeKind: "fork-proof",
    badgeText: "CHAIN-97 FORK PROOF",
    summary:
      "Exact 5-bidder execution verified on BSC Testnet block 149377163 against live Flap Portal v1.3.0, Pancake V2, and Zama FHEVM. Clears at k* = 5 (p* = 60 raw/lot, +20% above floor) with R = 3.0 BNB and 0-wei nominal deviation against V2 pool 0xa350...9556.",
    forkRef: {
      chain: "BSC Testnet (Chain 97) Fork",
      block: 149377163,
      portal: "0x000042108465206185A077Edc3F3fd2b49060000",
      token: "0x16f1Dd413FeF8Ea512A982a9A5900B594B8B7777",
      pool: "0xa3509131245d954D7A1A65aF466AFE2c6Bf79556",
      wrapper: "0xFb02F4fa07b34d7a3587051169EE9E18D237263C",
      lpBurnAddr: "0x000000000000000000000000000000000000dEaD",
    },
    config: { ...DEFAULT_CONFIG },
    failureMode: "none",
    orders: [
      { id: "fork-0", label: "Bidder #0 (Priority)", wallet: "0x0000...CAFE0000", quantity: 15_000, limitTier: 12, funded: true, preWrappedBnb: 8 },
      { id: "fork-1", label: "Bidder #1 (Priority)", wallet: "0x0000...CAFE0001", quantity: 20_000, limitTier: 8, funded: true, preWrappedBnb: 8 },
      { id: "fork-2", label: "Bidder #2 (Marginal)", wallet: "0x0000...CAFE0002", quantity: 20_000, limitTier: 5, funded: true, preWrappedBnb: 8 },
      { id: "fork-3", label: "Bidder #3 (Marginal)", wallet: "0x0000...CAFE0003", quantity: 10_000, limitTier: 5, funded: true, preWrappedBnb: 8 },
      { id: "fork-4", label: "Bidder #4 (Below p*)", wallet: "0x0000...CAFE0004", quantity: 15_000, limitTier: 1, funded: true, preWrappedBnb: 8 },
    ],
  },
  {
    id: "undersubscribed",
    label: "Undersubscribed (< S -> Full Refund)",
    shortLabel: "Undersubscribed (< S)",
    badgeKind: "simulator",
    badgeText: "LOCAL SIMULATOR",
    summary:
      "Total funded demand at floor price p_0 is 34,000 lots (< 50,000 lots). Clearing sets ok = false, masks every numeric decryption handle to 0, deploys no token or pool, and refunds 100% of cWBNB escrow.",
    config: { ...DEFAULT_CONFIG },
    failureMode: "none",
    orders: [
      { id: "under-0", label: "Early Subscriber A", wallet: "0x0000...BEEF0001", quantity: 14_000, limitTier: 6, funded: true, preWrappedBnb: 4 },
      { id: "under-1", label: "Early Subscriber B", wallet: "0x0000...BEEF0002", quantity: 12_000, limitTier: 3, funded: true, preWrappedBnb: 3 },
      { id: "under-2", label: "Early Subscriber C", wallet: "0x0000...BEEF0003", quantity: 8_000, limitTier: 0, funded: true, preWrappedBnb: 2 },
      { id: "under-3", label: "Unfunded Spam Bid", wallet: "0x0000...DEAD0004", quantity: 40_000, limitTier: 31, funded: false, preWrappedBnb: 0 },
    ],
  },
  {
    id: "rationed",
    label: "Rationed Clearing Tier (Pro-Rata Allocation)",
    shortLabel: "Rationed Pro-Rata",
    badgeKind: "simulator",
    badgeText: "LOCAL SIMULATOR",
    summary:
      "High-conviction demand pushes clearing to k* = 14 (p* = 90 raw/lot, R = 4.5 BNB). Three bidders share marginal tier L = 14 with non-divisible demand (29,000 lots competing for 19,000 remaining lots); exact prefix telescoping guarantees sum(fill) == 50,000 with 0 dust loss.",
    config: { ...DEFAULT_CONFIG },
    failureMode: "none",
    orders: [
      { id: "rat-0", label: "Desk Alpha (L=24)", wallet: "0x0000...AA010000", quantity: 18_000, limitTier: 24, funded: true, preWrappedBnb: 10 },
      { id: "rat-1", label: "Desk Beta (L=18)", wallet: "0x0000...AA020000", quantity: 13_000, limitTier: 18, funded: true, preWrappedBnb: 8 },
      { id: "rat-2", label: "Marginal #1 (L=14)", wallet: "0x0000...AA030000", quantity: 11_000, limitTier: 14, funded: true, preWrappedBnb: 6 },
      { id: "rat-3", label: "Marginal #2 (L=14)", wallet: "0x0000...AA040000", quantity: 10_000, limitTier: 14, funded: true, preWrappedBnb: 6 },
      { id: "rat-4", label: "Marginal #3 (L=14)", wallet: "0x0000...AA050000", quantity: 8_000, limitTier: 14, funded: true, preWrappedBnb: 5 },
      { id: "rat-5", label: "Bid Below p* (L=9)", wallet: "0x0000...AA060000", quantity: 15_000, limitTier: 9, funded: true, preWrappedBnb: 5 },
    ],
  },
  {
    id: "salt-frontrun",
    label: "Salt Frontrun + Timeout Rewrap Recovery",
    shortLabel: "Salt Frontrun Rewrap",
    badgeKind: "fork-proof",
    badgeText: "CHAIN-97 FORK PROOF",
    summary:
      "Mirrors test_fork_saltFrontrunAndTimeoutRewrapRefund on BSC Testnet block 149377163. Three bids clear at k* = 3 (p* = 56 raw/lot, R = 2.8 BNB), unwrap to native BNB, encounter a front-run 0x7777 salt lock on Portal, hold safely in UNWRAPPED, and rewrap 100% of escrowed cWBNB principal on post-deadline abort(1).",
    forkRef: {
      chain: "BSC Testnet (Chain 97) Fork",
      block: 149377163,
      portal: "0x000042108465206185A077Edc3F3fd2b49060000",
      token: "Not deployed (reverted atomically)",
      pool: "Not deployed (reverted atomically)",
      wrapper: "Not deployed (100% cWBNB rewrapped)",
      lpBurnAddr: "N/A",
    },
    config: { ...DEFAULT_CONFIG },
    failureMode: "salt-frontrun-timeout",
    orders: [
      { id: "salt-0", label: "Subscriber #20", wallet: "0x0000...CAFE0014", quantity: 20_000, limitTier: 3, funded: true, preWrappedBnb: 5 },
      { id: "salt-1", label: "Subscriber #21", wallet: "0x0000...CAFE0015", quantity: 20_000, limitTier: 3, funded: true, preWrappedBnb: 5 },
      { id: "salt-2", label: "Subscriber #22", wallet: "0x0000...CAFE0016", quantity: 20_000, limitTier: 3, funded: true, preWrappedBnb: 5 },
    ],
  },
];

export interface TelemetryStat {
  metric: string;
  value: string;
  detail: string;
}

export const BSC_SNIPER_TELEMETRY = {
  window: "2026-12-15 14:57 -> 2026-12-18 14:57 UTC+8 (72h)",
  blocks: "139,445,529 -> 140,021,132",
  chain: "BNB Smart Chain Mainnet",
  totalLaunches: "27,622",
  stats: [
    {
      metric: "Block-0 External Snipes",
      value: "9.3%",
      detail: "External non-creator buys inside the creation block (N = 0); climbs to 19.7% within 3 blocks and 22.5% within 20 blocks.",
    },
    {
      metric: "Creator Block-0 Self-Buy",
      value: "87.7%",
      detail: "Flap creators purchasing inside their own creation transaction before public buyers can interact.",
    },
    {
      metric: "Block-0 Realized Profit",
      value: "+60.1 BNB",
      detail: "+58.8 BNB net of gas across 979 first-block external wallets (944.4 BNB cost; curve sells only, lower bound).",
    },
    {
      metric: "Late Buyer Capital Inflow",
      value: "5,045 BNB",
      detail: "Capital deployed by later buyers into the exact same sniped cohort after block-0 wallets pushed price up 1.12x median (3.9x P99).",
    },
    {
      metric: "Coordinated / Creator-Funded",
      value: "10.9% / 214",
      detail: "10.9% of block-0 buyers shared a funding source (234 clusters); 214 tokens (8.3%) had creator-funded block-0 wallets.",
    },
  ] as TelemetryStat[],
};

export interface HcuRow {
  operation: string;
  hcu: number;
  depth: number;
  localGas: number;
  status: "PASS";
}

export const HCU_LIMIT = 15_000_000;
export const HCU_CHAIN_CEILING = 20_000_000;
export const DEPTH_LIMIT = 4_000_000;
export const DEPTH_CHAIN_CEILING = 5_000_000;

/**
 * Exact 25-row HCU, critical-path depth, and gas table from docs/HCU.md (v2).
 */
export const HCU_MEASUREMENTS: HcuRow[] = [
  { operation: "newLauncher (K=32, clone + FHE init)", hcu: 1_024, depth: 32, localGas: 2_496_773, status: "PASS" },
  { operation: "lockSaltEarly (v2 creator vanity salt pre-lock)", hcu: 0, depth: 0, localGas: 121_043, status: "PASS" },
  { operation: "submitBuy first (K=32, 5-bit mux + 32 totals)", hcu: 12_712_216, depth: 1_665_000, localGas: 6_352_478, status: "PASS" },
  { operation: "submitBuy subsequent (K=32)", hcu: 12_712_152, depth: 1_665_000, localGas: 6_436_018, status: "PASS" },
  { operation: "disclose (3rd viewer)", hcu: 0, depth: 0, localGas: 256_646, status: "PASS" },
  { operation: "clearStep phase 0 (32 flags + count tree)", hcu: 7_593_056, depth: 592_032, localGas: 3_868_651, status: "PASS" },
  { operation: "clearStep phase 1 (32 edges + a/b trees)", hcu: 14_339_096, depth: 890_002, localGas: 4_329_095, status: "PASS" },
  { operation: "clearStep phase 2 (choose k*, volume, ok)", hcu: 755_064, depth: 429_000, localGas: 586_271, status: "PASS" },
  { operation: "clearStep phase 3a (levels 0..15 select)", hcu: 14_065_032, depth: 758_000, localGas: 3_299_138, status: "PASS" },
  { operation: "clearStep phase 3b (levels 16..31 select)", hcu: 14_713_032, depth: 920_000, localGas: 3_316_617, status: "PASS" },
  { operation: "clearStep phase 4 (publish 5 handles)", hcu: 220_064, depth: 110_000, localGas: 602_924, status: "PASS" },
  { operation: "settle (KMS signature verification, 5 handles)", hcu: 0, depth: 0, localGas: 308_192, status: "PASS" },
  { operation: "requestUnwrap (cWBNB / cUSD burn + decrypt request)", hcu: 586_064, depth: 369_032, localGas: 533_389, status: "PASS" },
  { operation: "finalizeUnwrap (BNB: cWBNB -> WBNB -> BNB)", hcu: 0, depth: 0, localGas: 353_447, status: "PASS" },
  { operation: "finalizeUnwrap (v2 USD: cUSD -> Flap Testnet USD)", hcu: 0, depth: 0, localGas: 445_481, status: "PASS" },
  { operation: "execute (atomic lockSalt + launchTaxTokenV2 + wrap)", hcu: 217_128, depth: 217_032, localGas: 3_670_511, status: "PASS" },
  { operation: "claim rationed x1 (W % S == 0, 3 viewers)", hcu: 7_419_256, depth: 3_465_096, localGas: 2_302_607, status: "PASS" },
  { operation: "claim rationed x2 (W % S == 0, 3 viewers)", hcu: 14_838_512, depth: 3_682_064, localGas: 4_484_915, status: "PASS" },
  { operation: "claim full x1 (W % S == 0)", hcu: 2_495_128, depth: 1_003_000, localGas: 1_472_362, status: "PASS" },
  { operation: "claim full x6 (W % S == 0, max batch)", hcu: 14_970_768, depth: 2_088_000, localGas: 8_205_047, status: "PASS" },
  { operation: "prepareClaim (W % S != 0 scaled path)", hcu: 4_869_160, depth: 2_407_064, localGas: 527_406, status: "PASS" },
  { operation: "claim scaled x1 (W % S != 0 floor difference)", hcu: 6_189_224, depth: 2_452_064, localGas: 1_586_631, status: "PASS" },
  { operation: "claimShortfall (retry debt)", hcu: 1_496_064, depth: 369_000, localGas: 1_336_084, status: "PASS" },
  { operation: "abort + rewrap (UNWRAPPED -> cWBNB/cUSD -> REFUNDING)", hcu: 586_064, depth: 531_032, localGas: 529_973, status: "PASS" },
  { operation: "claimRefund x1", hcu: 748_064, depth: 369_000, localGas: 789_863, status: "PASS" },
];

export interface ContractSizeRow {
  contract: string;
  runtimeBytes: number;
  limitBytes: number;
  role: string;
}

export const CONTRACT_SIZES: ContractSizeRow[] = [
  { contract: "FirstcallLauncher.sol", runtimeBytes: 21_624, limitBytes: 24_576, role: "Immutable K=32 FHE clone (dual-quote BNB/ERC-20, lockSaltEarly F-04, IStrategy callback & 8 widget getters; 2,952 B margin)" },
  { contract: "FirstcallWrapperDeployer.sol", runtimeBytes: 12_192, limitBytes: 24_576, role: "Per-launch ERC-7984 wrapper factory keeping FirstcallLauncher well under EIP-170" },
  { contract: "ConfidentialWBNB.sol", runtimeBytes: 9_712, limitBytes: 24_576, role: "OZ ERC7984ERC20Wrapper over canonical WBNB (rate 1e12) with wrapNative()" },
  { contract: "FirstcallTokenWrapper.sol", runtimeBytes: 9_251, limitBytes: 24_576, role: "OZ ERC7984ERC20Wrapper measuring exact received balance W (used for cUSD quote & launched cTokens; ERC-1363 disabled)" },
  { contract: "FirstcallLauncherFactory.sol", runtimeBytes: 8_179, limitBytes: 24_576, role: "Flap LauncherFactoryBase (lf-v1), 12-field schema, per-quote immutable implementation binding, upgradeVaultImplementation reverts" },
];

export interface SlitherDispositionRow {
  severity: "High" | "Medium";
  detector: string;
  count: number;
  status: string;
  rationale: string;
}

export const SLITHER_SUMMARY = {
  version: "Slither 0.11.6",
  compiler: "Solidity 0.8.27 (Cancun, optimizer_runs=20, production via_ir=true)",
  contractsAnalyzed: 68,
  detectors: 102,
  totalFindings: 96,
  highCount: 2,
  mediumCount: 67,
  lowCount: 15,
  infoCount: 12,
  unaddressedHighMedium: 0,
  rows: [
    {
      severity: "High",
      detector: "arbitrary-send-eth",
      count: 2,
      status: "False positive / fixed destination",
      rationale: "Sends strictly to immutable Flap Portal (hub) and immutable canonical WBNB set once at clone initialization.",
    },
    {
      severity: "Medium",
      detector: "divide-before-multiply",
      count: 1,
      status: "Guarded by W % S == 0",
      rationale: "Executed strictly when wrappedBase % S == 0; non-divisible path uses 128-bit multiply-before-divide _floorScale.",
    },
    {
      severity: "Medium",
      detector: "incorrect-equality",
      count: 1,
      status: "Intentional zero-receipt guard",
      rationale: "Checks balance delta got == 0 in initializeDistribution to reject zero-token distribution callbacks.",
    },
    {
      severity: "Medium",
      detector: "reentrancy-no-eth",
      count: 4,
      status: "Protected by ReentrancyGuardTransient",
      rationale: "All mutating entry points hold transient reentrancy locks; initializeDistribution adds onlyHub + _executing + one-shot latch.",
    },
    {
      severity: "Medium",
      detector: "uninitialized-local",
      count: 11,
      status: "Verified zero-initialized structs/arrays/locals",
      rationale: "All local arrays, structs, and counters are fully written before reduction or intentionally zeroed (CreatorBuyParams = 0; _execute.lockFee = 0 when lockedSalt != 0).",
    },
    {
      severity: "Medium",
      detector: "unused-return",
      count: 50,
      status: "Intentional side-effect handles",
      rationale: "48 FHE ACL chaining calls plus 2 wrapper mint calls where balances credit address(this) directly.",
    },
  ] as SlitherDispositionRow[],
};
