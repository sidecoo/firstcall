import {
  createPublicClient,
  fallback,
  formatEther,
  http,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import liveDeployment from "../../../../deployments/bsc-testnet-97.json";

export interface StatusEnv {
  TESTNET_FAUCET_PRIVATE_KEY?: string;
  BSC_TESTNET_RPC?: string;
}

export interface StatusContext {
  request: Request;
  env: StatusEnv;
}

export interface StatusPublicClient {
  getChainId(): Promise<number>;
  getBalance(args: { address: Address }): Promise<bigint>;
  readContract(args: {
    address: Address;
    abi: readonly unknown[];
    functionName: string;
    args?: readonly unknown[];
  }): Promise<unknown>;
}

const CHAIN_97_ID = 97;
const DRIP_WEI = 1_800_000_000_000_000n;
const SAFE_STATUS_ERROR = "Unable to fetch live Chain-97 launcher status right now.";

const RPCS = [
  "https://bsc-testnet-rpc.publicnode.com",
  "https://bsc-testnet.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
];

const FACTORY_ABI = parseAbi(["function launcherCount() view returns (uint256)"]);

const LAUNCHER_ABI = parseAbi([
  "function batchState() view returns (uint256)",
  "function orderCount() view returns (uint256)",
  "function closeAt() view returns (uint256)",
  "function clearingPriceWei() view returns (uint256)",
  "function raisedWei() view returns (uint256)",
  "function lockedSalt() view returns (bytes32)",
  "function launchedToken() view returns (address)",
  "function launchedPool() view returns (address)",
  "function result(uint64 id) view returns (bool,uint8,uint64,bool,uint64,uint64)",
]);

const STATE_NAMES = [
  "NONE",
  "OPEN",
  "CLEARING",
  "DECRYPTING",
  "PRICED",
  "UNWRAP_REQUESTED",
  "UNWRAPPED",
  "ABORTING",
  "REFUNDING",
  "SETTLED",
] as const;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=15, stale-while-revalidate=30",
    },
  });
}

function defaultClient(env: StatusEnv): StatusPublicClient {
  const rpcList = env.BSC_TESTNET_RPC ? [env.BSC_TESTNET_RPC, ...RPCS] : RPCS;
  const transport = fallback(rpcList.map((u) => http(u, { timeout: 10_000, retryCount: 1 })));
  return createPublicClient({ chain: bscTestnet, transport }) as unknown as StatusPublicClient;
}

function resolveFaucetAddress(env: StatusEnv): Address | null {
  const rawKey = (env.TESTNET_FAUCET_PRIVATE_KEY ?? "").trim();
  if (!rawKey) return null;
  const key = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex;
  return privateKeyToAccount(key).address;
}

export function createStatusHandlers(deps?: {
  getClient?: (env: StatusEnv) => StatusPublicClient;
  getFaucetAddress?: (env: StatusEnv) => Address | null;
}) {
  const getClient = deps?.getClient ?? defaultClient;
  const getFaucetAddress = deps?.getFaucetAddress ?? resolveFaucetAddress;

  const usdFactory = (liveDeployment.contracts.find((c) => c.name === "FirstcallLauncherFactory (USD)")?.address ??
    "0xBE2A2bD902788b366250E962497a046158e6199d") as Address;
  const bnbFactory = (liveDeployment.contracts.find((c) => c.name === "FirstcallLauncherFactory (BNB)")?.address ??
    "0x431c32855261689a68be7175218C11Ee9D226408") as Address;
  const openDemoLauncher = liveDeployment.liveUsdPortalProof.openDemoLauncher as Address;
  const settledFclv = liveDeployment.liveUsdPortalProof.settledLauncher as Address;
  const marginalProof = (liveDeployment as Record<string, unknown>).marginalRationingProof as
    | { launcher?: string; poolQuoteReserveWei?: string; clearingVolumeLots?: number }
    | undefined;
  const bnbProof = (liveDeployment as Record<string, unknown>).liveBnbFactoryProof as
    | { launcher?: string }
    | undefined;

  async function onRequestGet(context: StatusContext): Promise<Response> {
    try {
      const client = getClient(context.env);
      const faucetAddr = getFaucetAddress(context.env);

      const [
        chainId,
        usdFactoryCount,
        bnbFactoryCount,
        openState,
        openOrders,
        openCloseAt,
        openLockedSalt,
        fclvState,
        fclvClearingPrice,
        fclvRaised,
        faucetBal,
      ] = await Promise.all([
        client.getChainId(),
        client.readContract({ address: usdFactory, abi: FACTORY_ABI, functionName: "launcherCount" }),
        client.readContract({ address: bnbFactory, abi: FACTORY_ABI, functionName: "launcherCount" }),
        client.readContract({ address: openDemoLauncher, abi: LAUNCHER_ABI, functionName: "batchState" }),
        client.readContract({ address: openDemoLauncher, abi: LAUNCHER_ABI, functionName: "orderCount" }),
        client.readContract({ address: openDemoLauncher, abi: LAUNCHER_ABI, functionName: "closeAt" }),
        client.readContract({ address: openDemoLauncher, abi: LAUNCHER_ABI, functionName: "lockedSalt" }),
        client.readContract({ address: settledFclv, abi: LAUNCHER_ABI, functionName: "batchState" }),
        client.readContract({ address: settledFclv, abi: LAUNCHER_ABI, functionName: "clearingPriceWei" }),
        client.readContract({ address: settledFclv, abi: LAUNCHER_ABI, functionName: "raisedWei" }),
        faucetAddr ? client.getBalance({ address: faucetAddr }) : Promise.resolve(0n),
      ]);

      const fclvLots = BigInt(liveDeployment.liveUsdPortalProof.clearingVolumeLots);
      const fclvRecordedQuote = BigInt(liveDeployment.liveUsdPortalProof.poolQuoteReserveWei);
      const fclvClearing = BigInt(fclvClearingPrice as bigint);
      const fclvSpread =
        fclvLots > 0n
          ? (() => {
              const d = fclvRecordedQuote / fclvLots - fclvClearing;
              return d < 0n ? -d : d;
            })()
          : 0n;

      let marginalRationing: Record<string, unknown> | null = null;
      if (marginalProof?.launcher) {
        const mrAddr = marginalProof.launcher as Address;
        const [mrState, mrOrders, mrClearing, mrRaised, mrToken, mrPool, mrRes] = await Promise.all([
          client.readContract({ address: mrAddr, abi: LAUNCHER_ABI, functionName: "batchState" }),
          client.readContract({ address: mrAddr, abi: LAUNCHER_ABI, functionName: "orderCount" }),
          client.readContract({ address: mrAddr, abi: LAUNCHER_ABI, functionName: "clearingPriceWei" }),
          client.readContract({ address: mrAddr, abi: LAUNCHER_ABI, functionName: "raisedWei" }),
          client.readContract({ address: mrAddr, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
          client.readContract({ address: mrAddr, abi: LAUNCHER_ABI, functionName: "launchedPool" }),
          client.readContract({ address: mrAddr, abi: LAUNCHER_ABI, functionName: "result", args: [1n] }),
        ]);
        const resTuple = mrRes as readonly [boolean, number, bigint, boolean, bigint, bigint];
        const mrLots = BigInt(resTuple[2]);
        const mrClearingBi = BigInt(mrClearing as bigint);
        const mrSpread =
          mrLots > 0n && marginalProof.poolQuoteReserveWei
            ? (() => {
                const d = BigInt(marginalProof.poolQuoteReserveWei) / mrLots - mrClearingBi;
                return d < 0n ? -d : d;
              })()
            : 0n;
        marginalRationing = {
          launcher: mrAddr,
          stateName: STATE_NAMES[Number(mrState)] ?? "NONE",
          orderCount: Number(mrOrders),
          clearingTier: Number(resTuple[1]),
          clearingVolumeLots: Number(resTuple[2]),
          buyersRationed: Boolean(resTuple[3]),
          priorityLots: Number(resTuple[4]),
          levelLots: Number(resTuple[5]),
          clearingPriceWei: mrClearingBi.toString(),
          raisedWei: BigInt(mrRaised as bigint).toString(),
          openingSpreadPerLotWei: mrSpread.toString(),
          launchedToken: mrToken,
          launchedPool: mrPool,
        };
      }

      let bnbFactoryProof: Record<string, unknown> | null = null;
      if (bnbProof?.launcher) {
        const bnbAddr = bnbProof.launcher as Address;
        const [bnbState, bnbOrders, bnbSalt] = await Promise.all([
          client.readContract({ address: bnbAddr, abi: LAUNCHER_ABI, functionName: "batchState" }),
          client.readContract({ address: bnbAddr, abi: LAUNCHER_ABI, functionName: "orderCount" }),
          client.readContract({ address: bnbAddr, abi: LAUNCHER_ABI, functionName: "lockedSalt" }),
        ]);
        bnbFactoryProof = {
          launcher: bnbAddr,
          stateName: STATE_NAMES[Number(bnbState)] ?? "NONE",
          orderCount: Number(bnbOrders),
          saltLocked: Boolean(bnbSalt && bnbSalt !== ("0x" + "00".repeat(32))),
        };
      }

      return jsonResponse({
        ok: true,
        chainId,
        expectedChainId: CHAIN_97_ID,
        checkedAtIso: new Date().toISOString(),
        factories: {
          usd: {
            address: usdFactory,
            launcherCount: Number(usdFactoryCount),
          },
          bnb: {
            address: bnbFactory,
            launcherCount: Number(bnbFactoryCount),
          },
        },
        openDemo: {
          launcher: openDemoLauncher,
          stateName: STATE_NAMES[Number(openState)] ?? "NONE",
          orderCount: Number(openOrders),
          closeAt: Number(openCloseAt),
          saltLocked: Boolean(openLockedSalt && openLockedSalt !== ("0x" + "00".repeat(32))),
        },
        settledFclv: {
          launcher: settledFclv,
          stateName: STATE_NAMES[Number(fclvState)] ?? "NONE",
          clearingPriceWei: fclvClearing.toString(),
          raisedWei: BigInt(fclvRaised as bigint).toString(),
          openingSpreadPerLotWei: fclvSpread.toString(),
        },
        marginalRationing,
        bnbFactoryProof,
        faucet: {
          configured: Boolean(faucetAddr),
          balanceEth: faucetAddr ? formatEther(faucetBal) : "0",
          estimatedDripsRemaining: faucetAddr
            ? Number(faucetBal / (DRIP_WEI + 20_000_000_000_000n))
            : 0,
        },
      });
    } catch {
      return jsonResponse({ ok: false, error: SAFE_STATUS_ERROR }, 502);
    }
  }

  return { onRequestGet };
}

const defaultHandlers = createStatusHandlers();

export const onRequestGet = defaultHandlers.onRequestGet;
