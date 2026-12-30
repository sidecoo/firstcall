import {
  createPublicClient,
  createWalletClient,
  fallback,
  formatEther,
  http,
  isAddress,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

interface FaucetEnv {
  TESTNET_FAUCET_PRIVATE_KEY?: string;
  BSC_TESTNET_RPC?: string;
}

interface CfContext {
  request: Request;
  env: FaucetEnv;
}

const CHAIN_97_ID = 97;
const DRIP_WEI = 1_800_000_000_000_000n; // 0.0018 tBNB (~2x needed for mint+approve+wrap+setOperator+submitBuy at 0.1 gwei)
const MAX_RECIPIENT_BAL_WEI = 1_500_000_000_000_000n; // 0.0015 tBNB
const IP_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_DRIPS_PER_IP = 4;

const RPCS = [
  "https://bsc-testnet-rpc.publicnode.com",
  "https://bsc-testnet.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
];

// Soft per-isolate rate limiter (complemented by on-chain balance threshold & small faucet float)
const addressDrips = new Map<string, number>();
const ipDrips = new Map<string, number[]>();

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function getClients(env: FaucetEnv) {
  const rpcList = env.BSC_TESTNET_RPC ? [env.BSC_TESTNET_RPC, ...RPCS] : RPCS;
  const transport = fallback(rpcList.map((u) => http(u, { timeout: 12_000, retryCount: 1 })));
  const publicClient = createPublicClient({ chain: bscTestnet, transport });
  const rawKey = (env.TESTNET_FAUCET_PRIVATE_KEY ?? "").trim();
  if (!rawKey) {
    return { publicClient, walletClient: null, account: null };
  }
  const key = (rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex;
  const account = privateKeyToAccount(key);
  const walletClient = createWalletClient({ account, chain: bscTestnet, transport });
  return { publicClient, walletClient, account };
}

export async function onRequestGet(context: CfContext): Promise<Response> {
  try {
    const { publicClient, account } = getClients(context.env);
    if (!account) {
      return jsonResponse({
        ok: true,
        configured: false,
        chainId: CHAIN_97_ID,
        dripAmountEth: formatEther(DRIP_WEI),
        faucetAddress: null,
        faucetBalanceEth: "0",
        estimatedDripsRemaining: 0,
      });
    }
    const bal = await publicClient.getBalance({ address: account.address });
    const estimatedDripsRemaining = Number(bal / (DRIP_WEI + 20_000_000_000_000n));
    return jsonResponse({
      ok: true,
      configured: true,
      chainId: CHAIN_97_ID,
      dripAmountEth: formatEther(DRIP_WEI),
      faucetAddress: account.address,
      faucetBalanceEth: formatEther(bal),
      estimatedDripsRemaining,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to inspect testnet gas faucet.",
      },
      502
    );
  }
}

export async function onRequestPost(context: CfContext): Promise<Response> {
  try {
    const { publicClient, walletClient, account } = getClients(context.env);
    if (!walletClient || !account) {
      return jsonResponse(
        {
          ok: false,
          error: "Testnet gas faucet is not configured on this deployment. Connect a BSC Testnet wallet instead.",
        },
        503
      );
    }

    let payload: { address?: string } = {};
    try {
      payload = (await context.request.json()) as { address?: string };
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON body; expected { address }." }, 400);
    }

    const rawAddr = (payload.address ?? "").trim();
    if (!isAddress(rawAddr)) {
      return jsonResponse({ ok: false, error: "Invalid BSC Testnet address." }, 400);
    }
    const recipient = rawAddr as Address;
    const recipientKey = recipient.toLowerCase();
    const now = Date.now();

    const prevAddrTs = addressDrips.get(recipientKey);
    if (prevAddrTs && now - prevAddrTs < IP_WINDOW_MS) {
      return jsonResponse(
        { ok: false, error: "This ephemeral address already received testnet gas recently." },
        429
      );
    }

    const clientIp =
      context.request.headers.get("CF-Connecting-IP") ??
      context.request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
      "unknown";
    const recentIp = (ipDrips.get(clientIp) ?? []).filter((ts) => now - ts < IP_WINDOW_MS);
    if (recentIp.length >= MAX_DRIPS_PER_IP) {
      return jsonResponse(
        {
          ok: false,
          error: `Daily guest gas limit reached (${MAX_DRIPS_PER_IP} burner bids/24h per IP). Connect your own BSC Testnet wallet to continue.`,
        },
        429
      );
    }

    const [recipientBal, faucetBal] = await Promise.all([
      publicClient.getBalance({ address: recipient }),
      publicClient.getBalance({ address: account.address }),
    ]);

    if (recipientBal >= MAX_RECIPIENT_BAL_WEI) {
      return jsonResponse({
        ok: true,
        alreadyFunded: true,
        chainId: CHAIN_97_ID,
        address: recipient,
        amountEth: "0",
        currentBalanceEth: formatEther(recipientBal),
      });
    }

    if (faucetBal < DRIP_WEI + 50_000_000_000_000n) {
      return jsonResponse(
        {
          ok: false,
          error: "Testnet gas faucet float is temporarily depleted. Connect a BSC Testnet wallet with ~0.002 tBNB.",
        },
        503
      );
    }

    const gasPrice = await publicClient.getGasPrice().catch(() => 100_000_000n);
    const effectiveGasPrice = gasPrice < 120_000_000n ? 120_000_000n : gasPrice;

    const txHash = await walletClient.sendTransaction({
      account,
      chain: bscTestnet,
      to: recipient,
      value: DRIP_WEI,
      gas: 21_000n,
      gasPrice: effectiveGasPrice,
    });

    addressDrips.set(recipientKey, now);
    recentIp.push(now);
    ipDrips.set(clientIp, recentIp);

    // Wait briefly for fast BSC Testnet block confirmation (~1-3s); browser also polls if still pending
    let confirmedBlock: number | null = null;
    try {
      const rc = await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 12_000 });
      if (rc.status === "success") confirmedBlock = Number(rc.blockNumber);
    } catch {
      // Non-fatal: browser waits for balance/tx confirmation
    }

    return jsonResponse({
      ok: true,
      alreadyFunded: false,
      chainId: CHAIN_97_ID,
      address: recipient,
      amountEth: formatEther(DRIP_WEI),
      txHash,
      confirmedBlock,
      note: "BSC Testnet tBNB has zero real monetary value (gas-only for ephemeral guest FHE bidding).",
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to send testnet gas drip.",
      },
      500
    );
  }
}
