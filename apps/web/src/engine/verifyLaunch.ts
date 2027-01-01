import {
  createPublicClient,
  decodeAbiParameters,
  decodeEventLog,
  decodeFunctionData,
  fallback,
  http,
  parseAbi,
  type Address,
  type Hex,
  type Log,
} from "viem";
import { bscTestnet } from "viem/chains";
import {
  CHAIN_97_ID,
  FIRSTCALL_LAUNCHER_ABI,
  FLAP_TESTNET_PORTAL,
  FLAP_TESTNET_USD,
} from "./chain97";
import { LIVE_DEPLOYMENT } from "./data";
import { verifySaltLockOnChain, type SaltVerificationResult } from "./saltVerifier";

/**
 * Archive-capable BSC Testnet RPCs that retain historical December 2026 receipts.
 * Standard HTTPS port 443 (`bsc-testnet.bnbchain.org`) is queried FIRST so corporate
 * firewalls, proxies, and ad-blockers that block `:8545` never trigger false failures.
 */
export const ARCHIVE_CHAIN_97_RPCS = [
  "https://bsc-testnet.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
] as const;

export const DEAD_ADDRESS: Address = "0x000000000000000000000000000000000000dEaD";
const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

const PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "event Sync(uint112 reserve0, uint112 reserve1)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

const SETTLE_ABI = parseAbi([
  "function settle(uint64 id, bytes cleartexts, bytes proof)",
]);

const FACTORY_CHECK_ABI = parseAbi([
  "function isLauncher(address) view returns (bool)",
  "function launcherCount() view returns (uint256)",
]);

export type VerificationStatus = "idle" | "verifying" | "verified" | "mismatch" | "unreachable";

export interface ParityMathResult {
  clearingPriceWei: bigint;
  supplyLots: bigint;
  tokensPerLotWei: bigint;
  openingTokenReserveWei: bigint;
  openingQuoteReserveWei: bigint;
  openingQuotePerLotWei: bigint;
  /** Exact integer spread |openingQuotePerLotWei - clearingPriceWei| in quote wei */
  spreadPerLotWei: bigint;
  /** Exact cross-multiplication residual: openingQuoteReserveWei * tokensPerLotWei - clearingPriceWei * openingTokenReserveWei */
  crossProductResidual: bigint;
  exactParity: boolean;
}

export interface LiveReceiptVerificationReport {
  status: VerificationStatus;
  verifiedAtIso: string | null;
  chainId: number | null;
  error: string | null;
  factoryBound: boolean | null;
  executeBlock: number | null;
  settleBlock: number | null;
  parity: ParityMathResult | null;
  lpMintedToDeadWei: bigint | null;
  lpMinLiquidityLockedWei: bigint | null;
  lpOtherRecipientWei: bigint | null;
  saltCheck: SaltVerificationResult | null;
  taxDispatch: {
    blockNumber: number;
    creatorMarketingWei: bigint;
    flapProtocolFeeWei: bigint;
    verified: boolean;
  } | null;
  subQuorum: {
    stateCode: number;
    clearingPriceWei: bigint;
    raisedWei: bigint;
    cleartextsBytes: number;
    allZeroCleartexts: boolean;
    txSucceeded: boolean;
    targetMatchesLauncher: boolean;
    verified: boolean;
  } | null;
  marginalRationing?: {
    launcher: Address;
    factoryBound: boolean;
    executeBlock: number;
    buyersRationed: boolean;
    clearingTier: number;
    priorityLots: number;
    levelLots: number;
    parity: ParityMathResult;
    lpToDeadWei: bigint;
    verified: boolean;
  } | null;
  bnbFactory?: {
    factory: Address;
    launcher: Address;
    launcherCount: number;
    factoryBound: boolean;
    saltEndsWith7777: boolean;
    stateCode: number;
    orderCount: number;
    verified: boolean;
  } | null;
}

/**
 * Normalizes both viem receipt status ("success" / "reverted") and raw JSON-RPC status ("0x1" / "0x0").
 */
export function isReceiptStatusSuccess(status: string | number | null | undefined): boolean {
  if (typeof status === "number") return status === 1;
  if (typeof status !== "string") return false;
  const norm = status.trim().toLowerCase();
  return norm === "success" || norm === "0x1" || norm === "1";
}

/**
 * Pure verifier for sub-quorum settle() transaction receipt, target launcher address, and 160-byte zero cleartexts.
 */
export function evaluateSubQuorumSettleProof(params: {
  expectedLauncher: Address;
  txTo: Address | null | undefined;
  receiptStatus: string | number | null | undefined;
  inputData: Hex;
  stateCode: number;
  clearingPriceWei: bigint;
  raisedWei: bigint;
}): NonNullable<LiveReceiptVerificationReport["subQuorum"]> {
  let cleartextsBytes = 0;
  let allZeroCleartexts = false;
  try {
    const decodedSettle = inspectSubQuorumSettleInput(params.inputData);
    cleartextsBytes = decodedSettle.cleartextsBytes;
    allZeroCleartexts = decodedSettle.allZeroCleartexts;
  } catch {
    cleartextsBytes = 0;
    allZeroCleartexts = false;
  }

  const txSucceeded = isReceiptStatusSuccess(params.receiptStatus);
  const targetMatchesLauncher =
    Boolean(params.txTo) && params.txTo!.toLowerCase() === params.expectedLauncher.toLowerCase();

  return {
    stateCode: params.stateCode,
    clearingPriceWei: params.clearingPriceWei,
    raisedWei: params.raisedWei,
    cleartextsBytes,
    allZeroCleartexts,
    txSucceeded,
    targetMatchesLauncher,
    verified:
      params.stateCode === 8 &&
      params.clearingPriceWei === 0n &&
      params.raisedWei === 0n &&
      txSucceeded &&
      targetMatchesLauncher &&
      allZeroCleartexts,
  };
}

/**
 * Pure aggregate invariant check used to decide VERIFIED vs MISMATCH.
 * Rejects OWNER_MISMATCH, unverified salt locks, reverted receipts, or wrong target contracts.
 */
export function evaluateLiveVerificationInvariants(params: {
  factoryBound: boolean;
  settledLauncher: Address;
  executeReceiptStatus: string | number | null | undefined;
  executeReceiptTo: Address | null | undefined;
  settleReceiptStatus: string | number | null | undefined;
  settleReceiptTo: Address | null | undefined;
  parity: ParityMathResult | null;
  lpToDeadWei: bigint | null;
  lpOtherWei: bigint | null;
  saltCheck: SaltVerificationResult;
  taxDispatchVerified: boolean;
  subQuorumVerified: boolean;
}): boolean {
  const launcherLower = params.settledLauncher.toLowerCase();
  const executeTargetOk =
    Boolean(params.executeReceiptTo) && params.executeReceiptTo!.toLowerCase() === launcherLower;
  const settleTargetOk =
    Boolean(params.settleReceiptTo) && params.settleReceiptTo!.toLowerCase() === launcherLower;
  const saltOk =
    params.saltCheck.endsWith7777 &&
    params.saltCheck.status !== "OWNER_MISMATCH" &&
    params.saltCheck.creatorVetoClosed;

  return Boolean(
    params.factoryBound &&
      isReceiptStatusSuccess(params.executeReceiptStatus) &&
      executeTargetOk &&
      isReceiptStatusSuccess(params.settleReceiptStatus) &&
      settleTargetOk &&
      params.parity?.exactParity &&
      params.lpToDeadWei !== null &&
      params.lpToDeadWei > 0n &&
      params.lpOtherWei === 0n &&
      saltOk &&
      params.taxDispatchVerified &&
      params.subQuorumVerified
  );
}

/**
 * Pure integer parity computation from decoded opening V2 Sync reserves and on-chain clearingPriceWei.
 * Handles token0/token1 orientation cleanly and never uses floating-point rounding.
 */
export function computeOpeningParityFromReserves(params: {
  tokenAddress: Address;
  token0: Address;
  reserve0: bigint;
  reserve1: bigint;
  clearingPriceWei: bigint;
  supplyLots: bigint;
  poolTokenWei: bigint;
}): ParityMathResult {
  const isToken0 = params.token0.toLowerCase() === params.tokenAddress.toLowerCase();
  const openingTokenReserveWei = isToken0 ? params.reserve0 : params.reserve1;
  const openingQuoteReserveWei = isToken0 ? params.reserve1 : params.reserve0;
  const tokensPerLotWei = params.supplyLots > 0n ? params.poolTokenWei / params.supplyLots : 0n;
  const openingQuotePerLotWei =
    params.supplyLots > 0n ? openingQuoteReserveWei / params.supplyLots : 0n;
  const diff = openingQuotePerLotWei - params.clearingPriceWei;
  const spreadPerLotWei = diff < 0n ? -diff : diff;
  const lhs = openingQuoteReserveWei * tokensPerLotWei;
  const rhs = params.clearingPriceWei * openingTokenReserveWei;
  const crossProductResidual = lhs >= rhs ? lhs - rhs : rhs - lhs;

  return {
    clearingPriceWei: params.clearingPriceWei,
    supplyLots: params.supplyLots,
    tokensPerLotWei,
    openingTokenReserveWei,
    openingQuoteReserveWei,
    openingQuotePerLotWei,
    spreadPerLotWei,
    crossProductResidual,
    exactParity:
      openingTokenReserveWei > 0n &&
      openingQuoteReserveWei > 0n &&
      spreadPerLotWei === 0n &&
      crossProductResidual === 0n,
  };
}

/**
 * Pure decoder for PancakeSwap V2 Sync + LP Transfer logs inside the `execute()` transaction receipt.
 */
export function extractOpeningPoolLogs(
  logs: readonly Pick<Log, "address" | "data" | "topics">[],
  poolAddress: Address
): {
  initialReserve0: bigint;
  initialReserve1: bigint;
  lpToDeadWei: bigint;
  lpMinLiquidityWei: bigint;
  lpOtherWei: bigint;
} | null {
  const poolLower = poolAddress.toLowerCase();
  let initialReserve0: bigint | null = null;
  let initialReserve1: bigint | null = null;
  let lpToDeadWei = 0n;
  let lpMinLiquidityWei = 0n;
  let lpOtherWei = 0n;

  for (const log of logs) {
    if (log.address.toLowerCase() !== poolLower) continue;
    try {
      const decoded = decodeEventLog({
        abi: PAIR_ABI,
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      });
      if (decoded.eventName === "Sync" && initialReserve0 === null) {
        initialReserve0 = BigInt(decoded.args.reserve0);
        initialReserve1 = BigInt(decoded.args.reserve1);
      } else if (decoded.eventName === "Transfer") {
        const from = decoded.args.from.toLowerCase();
        const to = decoded.args.to.toLowerCase();
        const value = BigInt(decoded.args.value);
        if (from === ZERO_ADDRESS) {
          if (to === DEAD_ADDRESS.toLowerCase()) {
            lpToDeadWei += value;
          } else if (to === ZERO_ADDRESS) {
            lpMinLiquidityWei += value;
          } else {
            lpOtherWei += value;
          }
        } else if (to === DEAD_ADDRESS.toLowerCase()) {
          // Portal mints distributable LP then forwards to 0x...dEaD
          lpToDeadWei += value;
          if (lpOtherWei >= value) lpOtherWei -= value;
        }
      }
    } catch {
      // Ignore non-matching Pair events (e.g. Mint)
    }
  }

  if (initialReserve0 === null || initialReserve1 === null) return null;
  return {
    initialReserve0,
    initialReserve1,
    lpToDeadWei,
    lpMinLiquidityWei,
    lpOtherWei,
  };
}

/**
 * Pure decoder for settle() calldata confirming 160-byte all-zero cleartexts on sub-quorum aborts.
 */
export function inspectSubQuorumSettleInput(inputData: Hex): {
  cleartextsBytes: number;
  allZeroCleartexts: boolean;
} {
  const decoded = decodeFunctionData({ abi: SETTLE_ABI, data: inputData });
  const cleartexts = decoded.args[1] as Hex;
  const hexBody = cleartexts.startsWith("0x") ? cleartexts.slice(2) : cleartexts;
  const cleartextsBytes = hexBody.length / 2;
  const allZeroCleartexts = cleartextsBytes === 160 && /^0+$/.test(hexBody);
  // Sanity-check ABI decode of the 5 uint/bool words
  if (allZeroCleartexts) {
    const words = decodeAbiParameters(
      [
        { type: "bool" },
        { type: "uint8" },
        { type: "uint64" },
        { type: "uint64" },
        { type: "uint64" },
      ],
      cleartexts
    );
    const okZero = words[0] === false && words[1] === 0 && words[2] === 0n && words[3] === 0n && words[4] === 0n;
    return { cleartextsBytes, allZeroCleartexts: okZero };
  }
  return { cleartextsBytes, allZeroCleartexts: false };
}

export function classifyVerificationStatus(params: {
  allVerified: boolean;
  saltStatus: SaltVerificationResult["status"] | null | undefined;
  bnbSaltStatus?: SaltVerificationResult["status"] | null | undefined;
}): { status: VerificationStatus; error: string | null } {
  if (params.saltStatus === "RPC_UNAVAILABLE" || params.bnbSaltStatus === "RPC_UNAVAILABLE") {
    return {
      status: "unreachable",
      error:
        "Live Chain-97 RPC could not reach Portal.getSaltLock() on all fallback endpoints. Showing recorded on-chain snapshot.",
    };
  }
  if (params.allVerified) {
    return { status: "verified", error: null };
  }
  return {
    status: "mismatch",
    error: "One or more on-chain checks did not match expected invariants.",
  };
}

function makeArchiveClient(rpcUrl?: string, rpcUrls?: readonly string[]) {
  const urls = rpcUrl ? [rpcUrl] : rpcUrls && rpcUrls.length > 0 ? rpcUrls : ARCHIVE_CHAIN_97_RPCS;
  const transport =
    urls.length === 1
      ? http(urls[0], { timeout: 15_000, retryCount: 2 })
      : fallback(urls.map((url) => http(url, { timeout: 15_000, retryCount: 1 })));
  return createPublicClient({
    chain: bscTestnet,
    transport,
  });
}

/**
 * Runs a full zero-wallet live Chain-97 RPC verification across:
 *   1. Chain ID == 97 & Factory registration (`isLauncher`)
 *   2. Settled `execute()` receipt historical V2 Pair opening `Sync` reserves -> exact integer clearing parity
 *   3. Opening LP mint & transfer flow to `0x...dEaD` (separating V2 MINIMUM_LIQUIDITY = 1,000 wei)
 *   4. `lockedSalt` CREATE2 `0x7777` + Portal lock verification
 *   5. `TaxProcessor.dispatch()` receipt ERC-20 `Transfer` logs (creator marketing + Flap protocol fee)
 *   6. Sub-quorum `<3` Launcher live state + `settle()` tx 160-byte all-zero cleartexts
 */
export async function verifySettledLaunchLive(
  rpcUrl?: string,
  rpcUrls?: readonly string[]
): Promise<LiveReceiptVerificationReport> {
  const liveRun = LIVE_DEPLOYMENT.liveUsdPortalProof;
  const taxProof = LIVE_DEPLOYMENT.postLaunchTaxProof;
  const quorumProof = LIVE_DEPLOYMENT.subQuorumFailProof;
  const marginalProof = LIVE_DEPLOYMENT.marginalRationingProof;
  const bnbProof = LIVE_DEPLOYMENT.liveBnbFactoryProof;
  const usdFactory = (LIVE_DEPLOYMENT.contracts.find((c) => c.name === "FirstcallLauncherFactory (USD)")?.address ??
    "0xBE2A2bD902788b366250E962497a046158e6199d") as Address;
  const bnbFactory = (LIVE_DEPLOYMENT.contracts.find((c) => c.name === "FirstcallLauncherFactory (BNB)")?.address ??
    "0x431c32855261689a68be7175218C11Ee9D226408") as Address;

  if (!liveRun) {
    return {
      status: "unreachable",
      verifiedAtIso: null,
      chainId: null,
      error: "Missing liveUsdPortalProof index in deployment manifest.",
      factoryBound: null,
      executeBlock: null,
      settleBlock: null,
      parity: null,
      lpMintedToDeadWei: null,
      lpMinLiquidityLockedWei: null,
      lpOtherRecipientWei: null,
      saltCheck: null,
      taxDispatch: null,
      subQuorum: null,
    };
  }

  const client = makeArchiveClient(rpcUrl, rpcUrls);
  try {
    const chainId = await client.getChainId();
    if (chainId !== CHAIN_97_ID) {
      return {
        status: "mismatch",
        verifiedAtIso: new Date().toISOString(),
        chainId,
        error: `Connected RPC returned chainId ${chainId}, expected BSC Testnet (97).`,
        factoryBound: null,
        executeBlock: null,
        settleBlock: null,
        parity: null,
        lpMintedToDeadWei: null,
        lpMinLiquidityLockedWei: null,
        lpOtherRecipientWei: null,
        saltCheck: null,
        taxDispatch: null,
        subQuorum: null,
      };
    }

    const settledLauncher = liveRun.settledLauncher as Address;
    const poolAddr = liveRun.launchedPool as Address;
    const tokenAddr = liveRun.launchedToken as Address;

    const [
      factoryBound,
      clearingPriceWei,
      poolTokenWei,
      lockedSalt,
      batchStateRaw,
      resTuple,
      token0,
      executeReceipt,
      settleReceipt,
      taxReceipt,
    ] = await Promise.all([
      client.readContract({
        address: usdFactory,
        abi: FACTORY_CHECK_ABI,
        functionName: "isLauncher",
        args: [settledLauncher],
      }),
      client.readContract({
        address: settledLauncher,
        abi: FIRSTCALL_LAUNCHER_ABI,
        functionName: "clearingPriceWei",
      }),
      client.readContract({
        address: settledLauncher,
        abi: FIRSTCALL_LAUNCHER_ABI,
        functionName: "poolTokenWei",
      }),
      client.readContract({
        address: settledLauncher,
        abi: FIRSTCALL_LAUNCHER_ABI,
        functionName: "lockedSalt",
      }),
      client.readContract({
        address: settledLauncher,
        abi: FIRSTCALL_LAUNCHER_ABI,
        functionName: "batchState",
      }),
      client.readContract({
        address: settledLauncher,
        abi: FIRSTCALL_LAUNCHER_ABI,
        functionName: "result",
        args: [1n],
      }),
      client.readContract({
        address: poolAddr,
        abi: PAIR_ABI,
        functionName: "token0",
      }),
      client.getTransactionReceipt({ hash: liveRun.launchTxHash as Hex }),
      client.getTransactionReceipt({ hash: liveRun.txs.settle as Hex }),
      taxProof?.txs.taxProcessorDispatch
        ? client.getTransactionReceipt({ hash: taxProof.txs.taxProcessorDispatch as Hex })
        : Promise.resolve(null),
    ]);

    const poolLogs = extractOpeningPoolLogs(executeReceipt.logs, poolAddr);
    const supplyLots = BigInt(resTuple[2]);
    const parity = poolLogs
      ? computeOpeningParityFromReserves({
          tokenAddress: tokenAddr,
          token0,
          reserve0: poolLogs.initialReserve0,
          reserve1: poolLogs.initialReserve1,
          clearingPriceWei,
          supplyLots,
          poolTokenWei,
        })
      : null;

    const saltCheck = await verifySaltLockOnChain({
      launcherAddress: settledLauncher,
      lockedSalt,
      batchState: Number(batchStateRaw),
      rpcUrl,
      rpcUrls: rpcUrl ? undefined : (rpcUrls ?? ARCHIVE_CHAIN_97_RPCS),
    });

    // Decode live TaxProcessor.dispatch() ERC-20 USD Transfer events
    let taxDispatch: LiveReceiptVerificationReport["taxDispatch"] = null;
    if (taxReceipt && taxProof) {
      let creatorMarketingWei = 0n;
      let flapProtocolFeeWei = 0n;
      const usdLower = FLAP_TESTNET_USD.toLowerCase();
      const marketingLower = taxProof.marketingRecipient.toLowerCase();
      const protoLower = (taxProof.protocolFeeRecipient ?? "").toLowerCase();

      for (const lg of taxReceipt.logs) {
        if (lg.address.toLowerCase() !== usdLower) continue;
        try {
          const ev = decodeEventLog({
            abi: PAIR_ABI,
            data: lg.data,
            topics: lg.topics as [Hex, ...Hex[]],
          });
          if (ev.eventName === "Transfer") {
            const to = ev.args.to.toLowerCase();
            if (to === marketingLower) creatorMarketingWei += BigInt(ev.args.value);
            if (protoLower && to === protoLower) flapProtocolFeeWei += BigInt(ev.args.value);
          }
        } catch {
          // Ignore non-Transfer logs
        }
      }
      taxDispatch = {
        blockNumber: Number(taxReceipt.blockNumber),
        creatorMarketingWei,
        flapProtocolFeeWei,
        verified: creatorMarketingWei > 0n && flapProtocolFeeWei > 0n,
      };
    }

    // Verify sub-quorum <3 Launcher state + settle() tx receipt status, target address & 160-byte zero cleartexts
    let subQuorum: LiveReceiptVerificationReport["subQuorum"] = null;
    if (quorumProof) {
      const subAddr = quorumProof.launcher as Address;
      const [sqState, sqPrice, sqRaised, sqTx, sqReceipt] = await Promise.all([
        client.readContract({ address: subAddr, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "batchState" }),
        client.readContract({ address: subAddr, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "clearingPriceWei" }),
        client.readContract({ address: subAddr, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "raisedWei" }),
        client.getTransaction({ hash: quorumProof.txs.settle as Hex }),
        client.getTransactionReceipt({ hash: quorumProof.txs.settle as Hex }),
      ]);
      subQuorum = evaluateSubQuorumSettleProof({
        expectedLauncher: subAddr,
        txTo: sqReceipt.to ?? sqTx.to,
        receiptStatus: sqReceipt.status,
        inputData: sqTx.input,
        stateCode: Number(sqState),
        clearingPriceWei: sqPrice,
        raisedWei: sqRaised,
      });
    }

    // Verify 6-Wallet Marginal Rationing settled launch (FCRL) live if recorded
    let marginalRationing: LiveReceiptVerificationReport["marginalRationing"] = null;
    if (marginalProof?.launcher && marginalProof.txs?.executeLaunchTaxTokenV2) {
      const mrLauncher = marginalProof.launcher as Address;
      const mrPool = marginalProof.launchedPool as Address;
      const mrToken = marginalProof.launchedToken as Address;
      const [mrBound, mrClearing, mrPoolTokWei, mrResTuple, mrToken0, mrExecRc] = await Promise.all([
        client.readContract({
          address: usdFactory,
          abi: FACTORY_CHECK_ABI,
          functionName: "isLauncher",
          args: [mrLauncher],
        }),
        client.readContract({
          address: mrLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "clearingPriceWei",
        }),
        client.readContract({
          address: mrLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "poolTokenWei",
        }),
        client.readContract({
          address: mrLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "result",
          args: [1n],
        }),
        client.readContract({
          address: mrPool,
          abi: PAIR_ABI,
          functionName: "token0",
        }),
        client.getTransactionReceipt({ hash: marginalProof.txs.executeLaunchTaxTokenV2 as Hex }),
      ]);
      const mrLogs = extractOpeningPoolLogs(mrExecRc.logs, mrPool);
      const mrParity = mrLogs
        ? computeOpeningParityFromReserves({
            tokenAddress: mrToken,
            token0: mrToken0,
            reserve0: mrLogs.initialReserve0,
            reserve1: mrLogs.initialReserve1,
            clearingPriceWei: mrClearing,
            supplyLots: BigInt(mrResTuple[2]),
            poolTokenWei: mrPoolTokWei,
          })
        : null;
      if (mrParity && mrLogs) {
        marginalRationing = {
          launcher: mrLauncher,
          factoryBound: mrBound,
          executeBlock: Number(mrExecRc.blockNumber),
          buyersRationed: Boolean(mrResTuple[3]),
          clearingTier: Number(mrResTuple[1]),
          priorityLots: Number(mrResTuple[4]),
          levelLots: Number(mrResTuple[5]),
          parity: mrParity,
          lpToDeadWei: mrLogs.lpToDeadWei,
          verified:
            mrBound &&
            isReceiptStatusSuccess(mrExecRc.status) &&
            Boolean(mrResTuple[3]) &&
            mrParity.exactParity &&
            mrLogs.lpToDeadWei > 0n &&
            mrLogs.lpOtherWei === 0n,
        };
      }
    }

    // Verify Live BNB Factory proof (launcherCount >= 1, 0x7777 salt lock, REFUNDING) if recorded
    let bnbFactoryReport: LiveReceiptVerificationReport["bnbFactory"] = null;
    let bnbSaltStatus: SaltVerificationResult["status"] | null = null;
    if (bnbProof?.launcher) {
      const bnbLauncher = bnbProof.launcher as Address;
      const [bnbCount, bnbBound, bnbState, bnbOrderCount, bnbLockedSalt] = await Promise.all([
        client.readContract({
          address: bnbFactory,
          abi: FACTORY_CHECK_ABI,
          functionName: "launcherCount",
        }),
        client.readContract({
          address: bnbFactory,
          abi: FACTORY_CHECK_ABI,
          functionName: "isLauncher",
          args: [bnbLauncher],
        }),
        client.readContract({
          address: bnbLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "batchState",
        }),
        client.readContract({
          address: bnbLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "orderCount",
        }),
        client.readContract({
          address: bnbLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "lockedSalt",
        }),
      ]);
      const bnbSaltCheck = await verifySaltLockOnChain({
        launcherAddress: bnbLauncher,
        lockedSalt: bnbLockedSalt,
        batchState: Number(bnbState),
        rpcUrl,
        rpcUrls: rpcUrl ? undefined : (rpcUrls ?? ARCHIVE_CHAIN_97_RPCS),
      });
      bnbSaltStatus = bnbSaltCheck.status;
      bnbFactoryReport = {
        factory: bnbFactory,
        launcher: bnbLauncher,
        launcherCount: Number(bnbCount),
        factoryBound: bnbBound,
        saltEndsWith7777: bnbSaltCheck.endsWith7777,
        stateCode: Number(bnbState),
        orderCount: Number(bnbOrderCount),
        verified:
          Number(bnbCount) >= 1 &&
          bnbBound &&
          bnbSaltCheck.endsWith7777 &&
          bnbSaltCheck.status !== "OWNER_MISMATCH" &&
          bnbSaltCheck.status !== "RPC_UNAVAILABLE" &&
          Number(bnbOrderCount) >= 3 &&
          Number(bnbState) === 8,
      };
    }

    const allVerified =
      evaluateLiveVerificationInvariants({
        factoryBound,
        settledLauncher,
        executeReceiptStatus: executeReceipt.status,
        executeReceiptTo: executeReceipt.to,
        settleReceiptStatus: settleReceipt.status,
        settleReceiptTo: settleReceipt.to,
        parity,
        lpToDeadWei: poolLogs?.lpToDeadWei ?? null,
        lpOtherWei: poolLogs?.lpOtherWei ?? null,
        saltCheck,
        taxDispatchVerified: taxDispatch ? taxDispatch.verified : true,
        subQuorumVerified: subQuorum ? subQuorum.verified : true,
      }) &&
      (marginalRationing ? marginalRationing.verified : true) &&
      (bnbFactoryReport ? bnbFactoryReport.verified : true);

    const classified = classifyVerificationStatus({
      allVerified,
      saltStatus: saltCheck.status,
      bnbSaltStatus,
    });

    return {
      status: classified.status,
      verifiedAtIso: classified.status === "unreachable" ? null : new Date().toISOString(),
      chainId,
      error: classified.error,
      factoryBound,
      executeBlock: Number(executeReceipt.blockNumber),
      settleBlock: Number(settleReceipt.blockNumber),
      parity,
      lpMintedToDeadWei: poolLogs?.lpToDeadWei ?? null,
      lpMinLiquidityLockedWei: poolLogs?.lpMinLiquidityWei ?? null,
      lpOtherRecipientWei: poolLogs?.lpOtherWei ?? null,
      saltCheck,
      taxDispatch,
      subQuorum,
      marginalRationing,
      bnbFactory: bnbFactoryReport,
    };
  } catch (err) {
    return {
      status: "unreachable",
      verifiedAtIso: null,
      chainId: null,
      error:
        err instanceof Error
          ? `Live Chain-97 RPC unreachable (${err.message}). Showing recorded on-chain snapshot.`
          : "Live Chain-97 RPC unreachable. Showing recorded on-chain snapshot.",
      factoryBound: null,
      executeBlock: null,
      settleBlock: null,
      parity: null,
      lpMintedToDeadWei: null,
      lpMinLiquidityLockedWei: null,
      lpOtherRecipientWei: null,
      saltCheck: null,
      taxDispatch: null,
      subQuorum: null,
    };
  }
}

export { FLAP_TESTNET_PORTAL };
