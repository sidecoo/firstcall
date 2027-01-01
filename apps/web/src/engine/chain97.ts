import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeFunctionData,
  fallback,
  http,
  isAddress,
  parseAbi,
  type Address,
  type Hex,
  type WalletClient,
} from "viem";
import { bscTestnet } from "viem/chains";

export const CHAIN_97_ID = 97;
export const ORDER_FEE_WEI = 100_000_000_000_000n; // 0.0001 BNB
export const QUOTE_RATE = 1_000_000_000_000n; // 1e12 wei per raw ERC-7984 unit
export const MAX_Q = 1n << 30n;
export const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";
export const ZERO_HANDLE: Hex =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

export const CHAIN_97_RPCS = [
  "https://bsc-testnet.bnbchain.org",
  "https://bsc-testnet-rpc.publicnode.com",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
] as const;

export const USD_FACTORY_97: Address = "0xBE2A2bD902788b366250E962497a046158e6199d";
export const BNB_FACTORY_97: Address = "0x431c32855261689a68be7175218C11Ee9D226408";
export const CUSD_97: Address = "0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7";

export const FLAP_TESTNET_USD: Address = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
export const FLAP_TESTNET_PORTAL: Address = "0x000042108465206185A077Edc3F3fd2b49060000";
export const EXPLORER_BASE = "https://testnet.bscscan.com";

export const BATCH_STATE_NAMES = [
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

export type BatchStateName = (typeof BATCH_STATE_NAMES)[number];

export const TESTNET_USD_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
]);

export const CONFIDENTIAL_WRAPPER_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function rate() view returns (uint256)",
  "function underlying() view returns (address)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function wrapNative(address to) payable returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
  "function unwrap(address from, address to, bytes32 encryptedAmount) returns (bytes32)",
]);

export const FIRSTCALL_LAUNCHER_ABI = parseAbi([
  "function quoteUnderlying() view returns (address)",
  "function quote() view returns (address)",
  "function base() view returns (address)",
  "function creator() view returns (address)",
  "function lockedSalt() view returns (bytes32)",
  "function batchState() view returns (uint256)",
  "function orderCount() view returns (uint256)",
  "function closeAt() view returns (uint256)",
  "function clearingPriceWei() view returns (uint256)",
  "function raisedWei() view returns (uint256)",
  "function launchedToken() view returns (address)",
  "function launchedPool() view returns (address)",
  "function wrappedToken() view returns (address)",
  "function poolTokenWei() view returns (uint256)",
  "function totalSupplyWei() view returns (uint256)",
  "function description() view returns (string)",
  "function info(uint64 id) view returns (uint8 state, uint64 closeAt, uint64 source, bytes32 ladderId, uint8 phase, uint8 cursor)",
  "function prices(uint64 id) view returns (uint64[])",
  "function result(uint64 id) view returns (bool ok, uint8 k, uint64 volume, bool buyersRationed, uint64 priority, uint64 level)",
  "function submitBuy(bytes32 ladderId, uint64 maxBatchId, bytes32 q, bytes32 limit, bytes proof) payable returns (uint256)",
  "function clearStep(uint64 id)",
  "function settle(uint64 id, bytes cleartexts, bytes proof)",
  "function handles(uint64 id) view returns (bytes32[])",
  "function requestUnwrap()",
  "function requestId() view returns (bytes32)",
  "function finalizeUnwrap(bytes proof)",
  "function execute(bytes32 salt) payable",
  "function receipt(uint256 id) view returns ((address owner, uint64 batch, bool buy, bool claimed, bytes32 limit, bytes32 requested, bytes32 q, bytes32 need, bytes32 escrow, bytes32 fill, bytes32 delivered, bytes32 payment, bytes32 refund, bytes32 baseDebt, bytes32 quoteDebt))",
  "function claim(uint256[] ids)",
  "function claimRefund(uint256 id)",
  "function lockSaltEarly(bytes32 salt) payable",
  "function withdraw(address to)",
]);

export const FLAP_PORTAL_MINI_ABI = parseAbi([
  "function newLauncher(address launcherFactory, bytes data) payable returns (address)",
  "function SALT_LOCK_FEE() view returns (uint256)",
]);

export const FIRSTCALL_FACTORY_MINI_ABI = parseAbi([
  "function quoteCreationFee() view returns (uint256)",
  "function launcherCount() view returns (uint256)",
  "function launchers(uint256) view returns (address)",
]);

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  removeListener?(event: string, listener: (...args: unknown[]) => void): void;
}

export interface DiscoveredWallet {
  uuid: string;
  name: string;
  rdns?: string;
  provider: Eip1193Provider;
}

export interface WalletSession {
  address: Address;
  chainId: number;
  isTestnet97: boolean;
  walletName: string;
}

export interface LiveLauncherSnapshot {
  launcherAddress: Address;
  quoteUnderlying: Address;
  quoteWrapper: Address;
  creator: Address;
  lockedSalt: Hex;
  stateCode: number;
  stateName: BatchStateName;
  orderCount: number;
  closeAt: number;
  ladderId: Hex;
  pricesRaw: number[];
  clearingPriceWei: bigint;
  raisedWei: bigint;
  launchedToken: Address;
  launchedPool: Address;
  wrappedToken: Address;
  poolTokenWei: bigint;
  totalSupplyWei: bigint;
  result: {
    ok: boolean;
    k: number;
    volume: number;
    priority: number;
    level: number;
  };
}

export interface WalletBalanceSnapshot {
  tbnbWei: bigint;
  quoteUnderlyingWei: bigint;
  quoteAllowanceWei: bigint;
  confQuoteHandle: Hex;
  isOperator: boolean;
  wrappedTokenHandle: Hex;
  launchedTokenWei: bigint;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

const announcedWallets = new Map<string, DiscoveredWallet>();
let selectedProvider: Eip1193Provider | null = null;
let eip6963Initialized = false;

export function initEip6963Discovery(): void {
  if (typeof window === "undefined" || eip6963Initialized) return;
  eip6963Initialized = true;
  window.addEventListener("eip6963:announceProvider", (ev: Event) => {
    const detail = (
      ev as CustomEvent<{
        info?: { uuid?: string; name?: string; rdns?: string };
        provider?: Eip1193Provider;
      }>
    ).detail;
    if (detail?.info?.uuid && detail?.info?.name && detail?.provider) {
      announcedWallets.set(detail.info.uuid, {
        uuid: detail.info.uuid,
        name: detail.info.name,
        rdns: detail.info.rdns,
        provider: detail.provider,
      });
    }
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

export function getDiscoveredWallets(): DiscoveredWallet[] {
  initEip6963Discovery();
  if (announcedWallets.size > 0) return [...announcedWallets.values()];
  if (typeof window !== "undefined" && window.ethereum) {
    return [{ uuid: "injected-default", name: "Browser Wallet", provider: window.ethereum }];
  }
  return [];
}

export function getActiveEip1193Provider(): Eip1193Provider | null {
  if (selectedProvider) return selectedProvider;
  if (typeof window !== "undefined" && window.ethereum) return window.ethereum;
  return getDiscoveredWallets()[0]?.provider ?? null;
}

function makePublicTestnetClient(rpcUrl?: string, rpcUrls?: readonly string[]) {
  const urls = rpcUrl ? [rpcUrl] : rpcUrls && rpcUrls.length > 0 ? rpcUrls : CHAIN_97_RPCS;
  const transport =
    urls.length === 1
      ? http(urls[0], { timeout: 15_000, retryCount: 2 })
      : fallback(urls.map((url) => http(url, { timeout: 15_000, retryCount: 1 })));
  return createPublicClient({
    chain: bscTestnet,
    transport,
    batch: { multicall: true },
  });
}

let cachedDefaultPublicClient: ReturnType<typeof makePublicTestnetClient> | null = null;

export function getPublicTestnetClient(rpcUrl?: string, rpcUrls?: readonly string[]) {
  if (!rpcUrl && (!rpcUrls || rpcUrls.length === 0)) {
    if (!cachedDefaultPublicClient) {
      cachedDefaultPublicClient = makePublicTestnetClient();
    }
    return cachedDefaultPublicClient;
  }
  return makePublicTestnetClient(rpcUrl, rpcUrls);
}

export function getActiveWalletClient(account: Address): WalletClient {
  const provider = getActiveEip1193Provider();
  if (!provider) {
    throw new Error("No EIP-1193 browser wallet detected.");
  }
  return createWalletClient({
    account,
    chain: bscTestnet,
    transport: custom(provider),
  });
}

export async function connectInjectedWallet(preferredUuid?: string): Promise<WalletSession> {
  initEip6963Discovery();
  const chosen = preferredUuid ? announcedWallets.get(preferredUuid) : undefined;
  const provider = chosen?.provider ?? getActiveEip1193Provider();
  if (!provider) {
    throw new Error(
      "No browser wallet detected. Install MetaMask, Rabby, or Binance Wallet, or inspect the settled Chain-97 proof below without a wallet."
    );
  }
  selectedProvider = provider;
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  const firstAccount = accounts?.[0];
  if (!firstAccount || !isAddress(firstAccount)) {
    throw new Error("Wallet returned no account.");
  }
  const chainHex = (await provider.request({ method: "eth_chainId" })) as string;
  const chainId = Number.parseInt(chainHex, 16);
  return {
    address: firstAccount,
    chainId,
    isTestnet97: chainId === CHAIN_97_ID,
    walletName: chosen?.name ?? "Browser Wallet",
  };
}

export async function switchToBscTestnet(): Promise<void> {
  const provider = getActiveEip1193Provider();
  if (!provider) throw new Error("No browser wallet detected.");
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x61" }],
    });
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: "0x61",
            chainName: "BNB Smart Chain Testnet",
            nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
            rpcUrls: [CHAIN_97_RPCS[0], CHAIN_97_RPCS[1]],
            blockExplorerUrls: [EXPLORER_BASE],
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

export async function sendPreparedTransaction(
  account: Address,
  tx: { to: Address; data: Hex; value?: bigint; gas?: bigint }
): Promise<Hex> {
  const provider = getActiveEip1193Provider();
  if (!provider) throw new Error("No EIP-1193 browser wallet available.");
  const chainHex = (await provider.request({ method: "eth_chainId" })) as string;
  const activeChainId = Number.parseInt(chainHex, 16);
  if (activeChainId !== CHAIN_97_ID) {
    throw new Error(`Refused transaction on chain ${activeChainId}. Switch wallet to BSC Testnet (chain 97) first.`);
  }
  const walletClient = createWalletClient({
    account,
    chain: bscTestnet,
    transport: custom(provider),
  });
  return walletClient.sendTransaction({
    account,
    to: tx.to,
    data: tx.data,
    value: tx.value ?? 0n,
    ...(tx.gas !== undefined ? { gas: tx.gas } : {}),
  });
}

export async function readLiveLauncherSnapshot(
  launcherAddress: Address,
  rpcUrl?: string
): Promise<LiveLauncherSnapshot> {
  const client = getPublicTestnetClient(rpcUrl);
  const [
    quoteUnderlying,
    quoteWrapper,
    creator,
    lockedSalt,
    batchStateRaw,
    orderCountRaw,
    closeAtRaw,
    clearingPriceWei,
    raisedWei,
    launchedToken,
    launchedPool,
    wrappedToken,
    poolTokenWei,
    totalSupplyWei,
    infoTuple,
    pricesArr,
    resTuple,
  ] = await Promise.all([
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "quoteUnderlying" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "quote" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "creator" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "lockedSalt" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "batchState" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "orderCount" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "closeAt" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "clearingPriceWei" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "raisedWei" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "launchedToken" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "launchedPool" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "wrappedToken" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "poolTokenWei" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "totalSupplyWei" }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "info", args: [1n] }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "prices", args: [1n] }),
    client.readContract({ address: launcherAddress, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "result", args: [1n] }),
  ]);

  const stateCode = Number(batchStateRaw);
  return {
    launcherAddress,
    quoteUnderlying,
    quoteWrapper,
    creator,
    lockedSalt,
    stateCode,
    stateName: BATCH_STATE_NAMES[stateCode] ?? "NONE",
    orderCount: Number(orderCountRaw),
    closeAt: Number(closeAtRaw),
    ladderId: infoTuple[3],
    pricesRaw: pricesArr.map((p) => Number(p)),
    clearingPriceWei,
    raisedWei,
    launchedToken,
    launchedPool,
    wrappedToken,
    poolTokenWei,
    totalSupplyWei,
    result: {
      ok: resTuple[0],
      k: Number(resTuple[1]),
      volume: Number(resTuple[2]),
      priority: Number(resTuple[4]),
      level: Number(resTuple[5]),
    },
  };
}

export async function readWalletBalances(params: {
  user: Address;
  launcherAddress: Address;
  quoteUnderlying: Address;
  quoteWrapper: Address;
  wrappedToken: Address;
  launchedToken: Address;
  rpcUrl?: string;
}): Promise<WalletBalanceSnapshot> {
  const client = getPublicTestnetClient(params.rpcUrl);
  const isNative = params.quoteUnderlying.toLowerCase() === ZERO_ADDRESS;
  const hasWrapped = params.wrappedToken.toLowerCase() !== ZERO_ADDRESS;
  const hasToken = params.launchedToken.toLowerCase() !== ZERO_ADDRESS;

  const [tbnbWei, quoteUnderlyingWei, quoteAllowanceWei, confQuoteHandle, isOperator, wrappedTokenHandle, launchedTokenWei] =
    await Promise.all([
      client.getBalance({ address: params.user }),
      isNative
        ? client.getBalance({ address: params.user })
        : client.readContract({
            address: params.quoteUnderlying,
            abi: TESTNET_USD_ABI,
            functionName: "balanceOf",
            args: [params.user],
          }),
      isNative
        ? Promise.resolve(0n)
        : client.readContract({
            address: params.quoteUnderlying,
            abi: TESTNET_USD_ABI,
            functionName: "allowance",
            args: [params.user, params.quoteWrapper],
          }),
      client.readContract({
        address: params.quoteWrapper,
        abi: CONFIDENTIAL_WRAPPER_ABI,
        functionName: "confidentialBalanceOf",
        args: [params.user],
      }),
      client.readContract({
        address: params.quoteWrapper,
        abi: CONFIDENTIAL_WRAPPER_ABI,
        functionName: "isOperator",
        args: [params.user, params.launcherAddress],
      }),
      hasWrapped
        ? client.readContract({
            address: params.wrappedToken,
            abi: CONFIDENTIAL_WRAPPER_ABI,
            functionName: "confidentialBalanceOf",
            args: [params.user],
          })
        : Promise.resolve(ZERO_HANDLE),
      hasToken
        ? client.readContract({
            address: params.launchedToken,
            abi: TESTNET_USD_ABI,
            functionName: "balanceOf",
            args: [params.user],
          })
        : Promise.resolve(0n),
    ]);

  return {
    tbnbWei,
    quoteUnderlyingWei,
    quoteAllowanceWei,
    confQuoteHandle,
    isOperator,
    wrappedTokenHandle,
    launchedTokenWei,
  };
}

export function buildMintTestUsdTx(recipient: Address, amountWei: bigint) {
  return {
    to: FLAP_TESTNET_USD,
    data: encodeFunctionData({
      abi: TESTNET_USD_ABI,
      functionName: "mint",
      args: [recipient, amountWei],
    }),
  };
}

export function buildApproveQuoteTx(quoteToken: Address, wrapper: Address, amountWei: bigint) {
  return {
    to: quoteToken,
    data: encodeFunctionData({
      abi: TESTNET_USD_ABI,
      functionName: "approve",
      args: [wrapper, amountWei],
    }),
  };
}

export function buildWrapQuoteTx(wrapper: Address, recipient: Address, amountWei: bigint) {
  return {
    to: wrapper,
    data: encodeFunctionData({
      abi: CONFIDENTIAL_WRAPPER_ABI,
      functionName: "wrap",
      args: [recipient, amountWei],
    }),
  };
}

export function buildSetOperatorTx(wrapper: Address, launcherAddress: Address, untilSec: number) {
  return {
    to: wrapper,
    data: encodeFunctionData({
      abi: CONFIDENTIAL_WRAPPER_ABI,
      functionName: "setOperator",
      args: [launcherAddress, untilSec],
    }),
  };
}

export function buildSubmitBuyTx(params: {
  launcherAddress: Address;
  ladderId: Hex;
  encryptedQuantity: Hex;
  encryptedLimit: Hex;
  inputProof: Hex;
}) {
  return {
    to: params.launcherAddress,
    value: ORDER_FEE_WEI,
    // Explicit gas headroom for K=32 Orders.take FHE delegatecall
    gas: 8_500_000n,
    data: encodeFunctionData({
      abi: FIRSTCALL_LAUNCHER_ABI,
      functionName: "submitBuy",
      args: [
        params.ladderId,
        18446744073709551615n, // type(uint64).max
        params.encryptedQuantity,
        params.encryptedLimit,
        params.inputProof,
      ],
    }),
  };
}

export function buildClaimOrdersTx(launcherAddress: Address, orderIds: bigint[]) {
  return {
    to: launcherAddress,
    data: encodeFunctionData({
      abi: FIRSTCALL_LAUNCHER_ABI,
      functionName: "claim",
      args: [orderIds],
    }),
  };
}

export function buildConfidentialTransferTx(params: {
  tokenWrapper: Address;
  recipient: Address;
  encryptedAmount: Hex;
  inputProof: Hex;
}) {
  return {
    to: params.tokenWrapper,
    data: encodeFunctionData({
      abi: CONFIDENTIAL_WRAPPER_ABI,
      functionName: "confidentialTransfer",
      args: [params.recipient, params.encryptedAmount, params.inputProof],
    }),
  };
}
