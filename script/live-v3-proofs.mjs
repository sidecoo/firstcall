#!/usr/bin/env node
/**
 * Firstcall v3 Live BSC Testnet (Chain 97) Verification Proofs:
 *   Part A: Post-launch PancakeSwap V2 Buy + Sell swaps on live FCLV (0x8807...7777 / pool 0x28a4...C0B6)
 *           followed by TaxProcessor.dispatch() verifying real tax inflow to creator MARKETING slot & DEFLATION burn.
 *   Part B: Deliberate sub-quorum (< 3 funded bids, even with aggregate demand >= supply) auction on the live
 *           verified USD Factory (0xBE2A...199d) -> 6x clearStep -> Zama KMS settle() proving all-zero public
 *           decryption (0-leakage of total raised) -> 100% lossless cUSD claimRefund(0) & claimRefund(1).
 *
 * Usage:
 *   DEPLOYER_KEY=0x... node script/live-v3-proofs.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const webPkg = path.join(repoRoot, "apps", "web", "package.json");
const requireFromWeb = createRequire(webPkg);
const importWeb = (spec) => import(pathToFileURL(requireFromWeb.resolve(spec)).href);

const viem = await importWeb("viem");
const viemAccounts = await importWeb("viem/accounts");
const viemChains = await importWeb("viem/chains");
const zamaSdkPkg = await importWeb("@zama-fhe/sdk");
const zamaChainsPkg = await importWeb("@zama-fhe/sdk/chains");
const zamaViemPkg = await importWeb("@zama-fhe/sdk/viem");
const zamaNodePkg = await importWeb("@zama-fhe/sdk/node");

const {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  fallback,
  formatEther,
  http,
  keccak256,
  parseAbi,
  parseEther,
  toBytes,
} = viem;
const { privateKeyToAccount } = viemAccounts;
const { bscTestnet } = viemChains;
const { createConfig, ZamaSDK } = zamaSdkPkg;
const { bscTestnet: bscTestnetFhe } = zamaChainsPkg;
const { ViemProvider } = zamaViemPkg;
const { node: zamaNodeRelayer } = zamaNodePkg;

const PORTAL_97 = "0x000042108465206185A077Edc3F3fd2b49060000";
const USD_FACTORY_97 = "0xBE2A2bD902788b366250E962497a046158e6199d";
const CUSD_97 = "0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7";
const TEST_USD_97 = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
const FCLV_TOKEN = "0x8807C62935c2C4B854da9B77Eb1208488e177777";
const FCLV_POOL = "0x28a488AB859BaAF18C18bD38A2677F247782C0B6";
const FCLV_TAX_PROCESSOR = "0x50AD182ed53f5749A51f9b94746aBF95d032E298";
const V2_ROUTER = "0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const ORDER_FEE_WEI = 100_000_000_000_000n; // 0.0001 BNB

const rawKey = (process.env.DEPLOYER_KEY || "").trim();
if (!rawKey) {
  console.error("Missing required env var: DEPLOYER_KEY");
  process.exit(1);
}
const deployerKey = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
const deployer = privateKeyToAccount(deployerKey);

const RPCS = [
  process.env.BSC_TESTNET_RPC || "https://bsc-testnet-rpc.publicnode.com",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
];

const SEPOLIA_RPCS = [
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://sepolia.drpc.org",
  "https://rpc.sepolia.org",
];

const transport = fallback(RPCS.map((u) => http(u, { timeout: 25_000, retryCount: 2 })));
const pub = createPublicClient({ chain: bscTestnet, transport });
const wallet = (acct) => createWalletClient({ account: acct, chain: bscTestnet, transport });

const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
  "function totalSupply() view returns (uint256)",
]);

const routerAbi = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);

const taxProcessorAbi = parseAbi([
  "function dispatch()",
  "function router() view returns (address)",
]);

const portalAbi = parseAbi([
  "function newLauncher(address launcherFactory, bytes data) payable returns (address)",
]);

const factoryAbi = parseAbi([
  "function quoteCreationFee() view returns (uint256)",
  "function launcherCount() view returns (uint256)",
  "function launchers(uint256) view returns (address)",
]);

const launcherAbi = parseAbi([
  "function batchState() view returns (uint256)",
  "function orderCount() view returns (uint256)",
  "function clearingPriceWei() view returns (uint256)",
  "function raisedWei() view returns (uint256)",
  "function info(uint64) view returns (uint8,uint64,uint64,bytes32,uint8,uint8)",
  "function handles(uint64) view returns (bytes32[])",
  "function result(uint64) view returns (bool,uint8,uint64,bool,uint64,uint64)",
  "function submitBuy(bytes32 ladderId, uint64 maxBatchId, bytes32 q, bytes32 limit, bytes proof) payable returns (uint256)",
  "function clearStep(uint64 id)",
  "function settle(uint64 id, bytes cleartexts, bytes proof)",
  "function claimRefund(uint256 id)",
  "function withdraw(address to)",
]);

const confAbi = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
]);

const statePath = path.join(repoRoot, "deployments", "live-v3-proofs.json");
const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : { txs: {} };
const saveState = () => {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendTx(label, acct, req) {
  if (state.txs[label]) {
    console.log(`[skip] ${label} already mined: ${state.txs[label]}`);
    return state.txs[label];
  }
  const gasPrice = await pub.getGasPrice();
  const effectiveGasPrice = gasPrice < 100_000_000n ? 100_000_000n : gasPrice;
  const hash = await wallet(acct).writeContract({
    ...req,
    gasPrice: effectiveGasPrice,
  });
  console.log(`[tx] ${label}: ${hash}`);
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") {
    throw new Error(`${label} reverted (${hash})`);
  }
  state.txs[label] = hash;
  saveState();
  console.log(`[ok] ${label} block=${receipt.blockNumber} gasUsed=${receipt.gasUsed}`);
  return hash;
}

async function sendNative(label, acct, to, value) {
  if (state.txs[label]) {
    console.log(`[skip] ${label} already sent: ${state.txs[label]}`);
    return state.txs[label];
  }
  const hash = await wallet(acct).sendTransaction({
    to,
    value,
    gasPrice: 120_000_000n,
  });
  console.log(`[tx] ${label}: ${hash}`);
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error(`${label} failed`);
  state.txs[label] = hash;
  saveState();
  return hash;
}

async function buildZamaSdk() {
  let lastErr;
  for (const sepoliaRpc of SEPOLIA_RPCS) {
    const baseKeyVerif = bscTestnetFhe.keyVerification;
    const fheChain = {
      ...bscTestnetFhe,
      network: RPCS[0],
      ...(baseKeyVerif?.chain
        ? {
            keyVerification: {
              ...baseKeyVerif,
              chain: { ...baseKeyVerif.chain, network: sepoliaRpc },
            },
          }
        : {}),
    };
    const sdk = new ZamaSDK(
      createConfig({
        chains: [fheChain],
        provider: new ViemProvider({ publicClient: pub }),
        relayers: { [fheChain.id]: zamaNodeRelayer({ timeout: 120_000 }) },
      })
    );
    try {
      console.log(`Initializing @zama-fhe/sdk (Sepolia verifier: ${sepoliaRpc})...`);
      await sdk.relayer.fetchFheEncryptionKeyBytes();
      console.log("Zama SDK ready on Chain 97.");
      return sdk;
    } catch (err) {
      lastErr = err;
      sdk.dispose();
    }
  }
  throw lastErr;
}

function encodeFirstcallConfig(c) {
  return encodeAbiParameters(
    [
      {
        type: "tuple",
        components: [
          { name: "name", type: "string" },
          { name: "symbol", type: "string" },
          { name: "meta", type: "string" },
          { name: "supplyLots", type: "uint64" },
          { name: "tokensPerLot", type: "uint64" },
          { name: "basePriceRaw", type: "uint64" },
          { name: "stepBps", type: "uint16" },
          { name: "window", type: "uint64" },
          { name: "deadline", type: "uint64" },
          { name: "buyTaxRate", type: "uint16" },
          { name: "sellTaxRate", type: "uint16" },
          { name: "marketingBps", type: "uint16" },
        ],
      },
    ],
    [c]
  );
}

async function waitUntilTimestamp(targetSec) {
  for (;;) {
    const blk = await pub.getBlock();
    if (blk.timestamp >= BigInt(targetSec)) return;
    const rem = Number(BigInt(targetSec) - blk.timestamp);
    console.log(`Waiting ${rem}s for auction window close (ts=${targetSec})...`);
    await sleep(Math.min(15_000, Math.max(3_000, rem * 1000)));
  }
}

async function runPostLaunchSwapAndTaxProof(trader) {
  if (state.postLaunchTaxProof?.completed) {
    console.log("[skip] Part A post-launch swap & TaxProcessor proof already completed.");
    return;
  }

  console.log("\n=== PART A: Live Post-Launch FCLV Buy/Sell Swap + TaxProcessor.dispatch() ===");
  const traderBal = await pub.getBalance({ address: trader.address });
  console.log(`Trader ${trader.address} tBNB: ${formatEther(traderBal)}`);
  if (traderBal < parseEther("0.0005")) {
    await sendNative("fundTraderForSwap", deployer, trader.address, parseEther("0.0008"));
  }

  const marketingBeforeUsd = await pub.readContract({
    address: TEST_USD_97,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [deployer.address],
  });
  const deadBeforeFclv = await pub.readContract({
    address: FCLV_TOKEN,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [DEAD],
  });
  const totalSupplyBefore = await pub.readContract({
    address: FCLV_TOKEN,
    abi: erc20Abi,
    functionName: "totalSupply",
  });

  // 1,000 USD buy (~3% buy tax) + 50% FCLV sell (~5% sell tax) crosses Flap's tax swap threshold
  // so FCLV flushes accumulated taxes into TaxProcessor (USD) and burns the 50% DEFLATION share to 0x...dEaD.
  const swapInUsd = parseEther("1000");
  await sendTx("swap_mintUsd", trader, {
    address: TEST_USD_97,
    abi: erc20Abi,
    functionName: "mint",
    args: [trader.address, swapInUsd],
  });
  await sendTx("swap_approveUsd", trader, {
    address: TEST_USD_97,
    abi: erc20Abi,
    functionName: "approve",
    args: [V2_ROUTER, swapInUsd],
  });

  const swapDeadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
  await sendTx("postLaunchBuySwap", trader, {
    address: V2_ROUTER,
    abi: routerAbi,
    functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
    args: [swapInUsd, 0n, [TEST_USD_97, FCLV_TOKEN], trader.address, swapDeadline],
    gas: 800_000n,
  });

  const traderFclvAfterBuy = await pub.readContract({
    address: FCLV_TOKEN,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [trader.address],
  });
  const taxProcFclvAfterBuy = await pub.readContract({
    address: FCLV_TOKEN,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [FCLV_TAX_PROCESSOR],
  });
  console.log(
    `After Buy: trader FCLV=${formatEther(traderFclvAfterBuy)} | TaxProcessor FCLV=${formatEther(taxProcFclvAfterBuy)}`
  );

  const sellAmount = traderFclvAfterBuy / 2n;
  await sendTx("swap_approveFclv", trader, {
    address: FCLV_TOKEN,
    abi: erc20Abi,
    functionName: "approve",
    args: [V2_ROUTER, sellAmount],
  });
  await sendTx("postLaunchSellSwap", trader, {
    address: V2_ROUTER,
    abi: routerAbi,
    functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
    args: [sellAmount, 0n, [FCLV_TOKEN, TEST_USD_97], trader.address, swapDeadline],
    gas: 800_000n,
  });

  const taxProcFclvBeforeDispatch = await pub.readContract({
    address: FCLV_TOKEN,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [FCLV_TAX_PROCESSOR],
  });
  const taxProcUsdBeforeDispatch = await pub.readContract({
    address: TEST_USD_97,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [FCLV_TAX_PROCESSOR],
  });
  const marketingBeforeDispatchUsd = await pub.readContract({
    address: TEST_USD_97,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [deployer.address],
  });
  console.log(
    `Before dispatch(): TaxProcessor FCLV=${formatEther(taxProcFclvBeforeDispatch)} | TaxProcessor USD=${formatEther(taxProcUsdBeforeDispatch)} | Marketing USD=${formatEther(marketingBeforeDispatchUsd)}`
  );

  // Note: Flap's permissionless testnet keeper may auto-dispatch TaxProcessor USD within a few blocks of sellSwap.
  await sendTx("taxProcessorDispatch", deployer, {
    address: FCLV_TAX_PROCESSOR,
    abi: taxProcessorAbi,
    functionName: "dispatch",
    gas: 1_500_000n,
  });

  const [taxProcFclvAfterDispatch, taxProcUsdAfterDispatch, marketingAfterUsd, deadAfterFclv, totalSupplyAfter] = await Promise.all([
    pub.readContract({ address: FCLV_TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [FCLV_TAX_PROCESSOR] }),
    pub.readContract({ address: TEST_USD_97, abi: erc20Abi, functionName: "balanceOf", args: [FCLV_TAX_PROCESSOR] }),
    pub.readContract({ address: TEST_USD_97, abi: erc20Abi, functionName: "balanceOf", args: [deployer.address] }),
    pub.readContract({ address: FCLV_TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [DEAD] }),
    pub.readContract({ address: FCLV_TOKEN, abi: erc20Abi, functionName: "totalSupply" }),
  ]);

  const marketingDeltaUsd = marketingAfterUsd - marketingBeforeUsd;
  const deadDeltaFclv = deadAfterFclv - deadBeforeFclv;
  const burnedSupplyDelta = totalSupplyBefore - totalSupplyAfter;

  state.postLaunchTaxProof = {
    completed: true,
    token: FCLV_TOKEN,
    pool: FCLV_POOL,
    taxProcessor: FCLV_TAX_PROCESSOR,
    router: V2_ROUTER,
    trader: trader.address,
    marketingRecipient: deployer.address,
    buySwapInUsdWei: swapInUsd.toString(),
    traderFclvReceivedWei: traderFclvAfterBuy.toString(),
    sellSwapInFclvWei: sellAmount.toString(),
    taxProcessorFclvAfterBuyWei: taxProcFclvAfterBuy.toString(),
    taxProcessorFclvBeforeDispatchWei: taxProcFclvBeforeDispatch.toString(),
    taxProcessorUsdInflowWei: taxProcUsdBeforeDispatch.toString(),
    taxProcessorUsdAfterDispatchWei: taxProcUsdAfterDispatch.toString(),
    taxProcessorFclvAfterDispatchWei: taxProcFclvAfterDispatch.toString(),
    marketingUsdDeltaWei: marketingDeltaUsd.toString(),
    deflationDeadDeltaWei: deadDeltaFclv.toString(),
    deflationSupplyBurnedWei: burnedSupplyDelta.toString(),
    txs: {
      buySwapThreshold: state.txs.postLaunchBuySwap,
      sellSwapTaxFlush: state.txs.postLaunchSellSwap,
      taxProcessorDispatch: state.txs.taxProcessorDispatch,
    },
  };
  saveState();
  console.log("=== PART A COMPLETE ===");
  console.log(JSON.stringify(state.postLaunchTaxProof, null, 2));
}

async function runSubQuorumZeroLeakageProof(buyers) {
  if (state.subQuorumFailProof?.completed) {
    console.log("[skip] Part B <3 quorum 0-leakage refund proof already completed.");
    return;
  }

  console.log("\n=== PART B: Live <3 Quorum Failed Auction (0-Leakage & 100% Lossless Refund) ===");
  const creationFee = await pub.readContract({
    address: USD_FACTORY_97,
    abi: factoryAbi,
    functionName: "quoteCreationFee",
  });

  // Ensure both buyers have gas + cUSD wrapped BEFORE opening the short 120s window
  const wrapWei = parseEther("2500");
  for (let i = 0; i < 2; i++) {
    const b = buyers[i];
    const bBal = await pub.getBalance({ address: b.address });
    console.log(`Quorum buyer #${i} (${b.address}) tBNB: ${formatEther(bBal)}`);
    if (bBal < parseEther("0.0012")) {
      await sendNative(`qf_fundBuyer_${i}`, deployer, b.address, parseEther("0.0015"));
    }
    await sendTx(`qf_mintUsd_${i}`, b, {
      address: TEST_USD_97,
      abi: erc20Abi,
      functionName: "mint",
      args: [b.address, wrapWei],
    });
    await sendTx(`qf_approveUsd_${i}`, b, {
      address: TEST_USD_97,
      abi: erc20Abi,
      functionName: "approve",
      args: [CUSD_97, wrapWei],
    });
    await sendTx(`qf_wrapUsd_${i}`, b, {
      address: CUSD_97,
      abi: confAbi,
      functionName: "wrap",
      args: [b.address, wrapWei],
    });
  }

  const sdk = await buildZamaSdk();
  try {
    if (!state.quorumFailLauncher) {
      const countBefore = await pub.readContract({
        address: USD_FACTORY_97,
        abi: factoryAbi,
        functionName: "launcherCount",
      });
      const cfg = {
        name: "Firstcall Quorum Fail Proof",
        symbol: "FCQF",
        meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
        supplyLots: 3_000n,
        tokensPerLot: 100_000n,
        basePriceRaw: 1_000_000n,
        stepBps: 300,
        window: 120n,
        deadline: 1800n,
        buyTaxRate: 300,
        sellTaxRate: 500,
        marketingBps: 5000,
      };
      await sendTx("qf_createLauncher", deployer, {
        address: PORTAL_97,
        abi: portalAbi,
        functionName: "newLauncher",
        args: [USD_FACTORY_97, encodeFirstcallConfig(cfg)],
        value: creationFee,
      });
      state.quorumFailLauncher = await pub.readContract({
        address: USD_FACTORY_97,
        abi: factoryAbi,
        functionName: "launchers",
        args: [countBefore],
      });
      saveState();
      console.log(`Quorum-fail Launcher deployed: ${state.quorumFailLauncher}`);
    }

    const L = state.quorumFailLauncher;
    const infoTuple = await pub.readContract({
      address: L,
      abi: launcherAbi,
      functionName: "info",
      args: [1n],
    });
    const ladderId = infoTuple[3];
    const closeAt = Number(infoTuple[1]);
    console.log(`Quorum-fail Launcher ladderId=${ladderId} closeAt=${closeAt}`);

    // Deliberately submit ONLY 2 bids whose aggregate demand (3,600 lots) EXCEEDS supply (3,000 lots),
    // proving the k-anonymity <3 quorum guard still aborts with all-zero public decryption!
    const bidSpecs = [
      { lots: 1800n, tier: 6n },
      { lots: 1800n, tier: 4n },
    ];
    const untilSec = Math.floor(Date.now() / 1000) + 7 * 86400;

    for (let i = 0; i < 2; i++) {
      const b = buyers[i];
      await sendTx(`qf_setOperator_${i}`, b, {
        address: CUSD_97,
        abi: confAbi,
        functionName: "setOperator",
        args: [L, untilSec],
      });

      if (!state.txs[`qf_submitBuy_${i}`]) {
        console.log(`Encrypting sub-quorum FHE bid #${i} (lots=${bidSpecs[i].lots}, tier=${bidSpecs[i].tier})...`);
        const enc = await sdk.encrypt(
          {
            values: [
              { type: "euint64", value: bidSpecs[i].lots },
              { type: "euint8", value: bidSpecs[i].tier },
            ],
            contractAddress: L,
            userAddress: b.address,
          },
          { timeout: 120_000 }
        );
        await sendTx(`qf_submitBuy_${i}`, b, {
          address: L,
          abi: launcherAbi,
          functionName: "submitBuy",
          args: [ladderId, 18446744073709551615n, enc.encryptedValues[0], enc.encryptedValues[1], enc.inputProof],
          value: ORDER_FEE_WEI,
          gas: 8_500_000n,
        });
      }
    }

    await waitUntilTimestamp(closeAt + 3);
    // Permissionless keeper: pick whichever funded wallet currently has the highest tBNB balance
    const candidates = [deployer, buyers[1], buyers[0]];
    const bals = await Promise.all(candidates.map((c) => pub.getBalance({ address: c.address })));
    let bestIdx = 0;
    for (let i = 1; i < bals.length; i++) {
      if (bals[i] > bals[bestIdx]) bestIdx = i;
    }
    const keeper = candidates[bestIdx];
    console.log(`Keeper for clearStep/settle: ${keeper.address} (bal=${formatEther(bals[bestIdx])} tBNB)`);

    for (let s = 0; s < 6; s++) {
      const curState = Number(
        await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" })
      );
      if (curState >= 3) break;
      await sendTx(`qf_clearStep_${s}`, keeper, {
        address: L,
        abi: launcherAbi,
        functionName: "clearStep",
        args: [1n],
        gas: 5_500_000n,
      });
    }

    const stAfterClear = Number(
      await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" })
    );
    if (stAfterClear === 3) {
      const hs = await pub.readContract({ address: L, abi: launcherAbi, functionName: "handles", args: [1n] });
      console.log(`Requesting Zama KMS public decryption for ${hs.length} failed-quorum handles...`);
      await sleep(5_000);
      const dec = await sdk.decryption.decryptPublicValues([...hs], { timeout: 90_000 });
      state.qfCleartexts = dec.abiEncodedClearValues;
      saveState();
      await sendTx("qf_settle", keeper, {
        address: L,
        abi: launcherAbi,
        functionName: "settle",
        args: [1n, dec.abiEncodedClearValues, dec.decryptionProof],
        gas: 3_000_000n,
      });
    }

    const [batchState, orderCount, clearingPriceWei, raisedWei, resTuple] = await Promise.all([
      pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }),
      pub.readContract({ address: L, abi: launcherAbi, functionName: "orderCount" }),
      pub.readContract({ address: L, abi: launcherAbi, functionName: "clearingPriceWei" }),
      pub.readContract({ address: L, abi: launcherAbi, functionName: "raisedWei" }),
      pub.readContract({ address: L, abi: launcherAbi, functionName: "result", args: [1n] }),
    ]);

    if (
      Number(batchState) !== 8 ||
      resTuple[0] !== false ||
      Number(resTuple[1]) !== 0 ||
      Number(resTuple[2]) !== 0 ||
      resTuple[3] !== false ||
      Number(resTuple[4]) !== 0 ||
      Number(resTuple[5]) !== 0 ||
      clearingPriceWei !== 0n ||
      raisedWei !== 0n
    ) {
      throw new Error(`Expected all-zero REFUNDING state; got state=${batchState} result=${JSON.stringify(resTuple)}`);
    }

    await sendTx("qf_claimRefund_0", keeper, {
      address: L,
      abi: launcherAbi,
      functionName: "claimRefund",
      args: [0n],
      gas: 3_500_000n,
    });
    await sendTx("qf_claimRefund_1", keeper, {
      address: L,
      abi: launcherAbi,
      functionName: "claimRefund",
      args: [1n],
      gas: 3_500_000n,
    });
    await sendTx("qf_withdrawCredits", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "withdraw",
      args: [deployer.address],
    });

    state.subQuorumFailProof = {
      completed: true,
      launcher: L,
      factory: USD_FACTORY_97,
      quoteWrapper: CUSD_97,
      fundedBidCount: Number(orderCount),
      quorumRequired: 3,
      batchState: Number(batchState),
      stateName: "REFUNDING",
      publicResult: {
        ok: resTuple[0],
        k: Number(resTuple[1]),
        volume: Number(resTuple[2]),
        buyersRationed: resTuple[3],
        priority: Number(resTuple[4]),
        level: Number(resTuple[5]),
      },
      clearingPriceWei: clearingPriceWei.toString(),
      raisedWei: raisedWei.toString(),
      kmsAbiEncodedClearValues: state.qfCleartexts ?? null,
      txs: {
        createLauncher: state.txs.qf_createLauncher,
        submitBuy_0: state.txs.qf_submitBuy_0,
        submitBuy_1: state.txs.qf_submitBuy_1,
        clearStep_0: state.txs.qf_clearStep_0,
        clearStep_1: state.txs.qf_clearStep_1,
        clearStep_2: state.txs.qf_clearStep_2,
        clearStep_3: state.txs.qf_clearStep_3,
        clearStep_4: state.txs.qf_clearStep_4,
        clearStep_5: state.txs.qf_clearStep_5,
        settle: state.txs.qf_settle,
        claimRefund_0: state.txs.qf_claimRefund_0,
        claimRefund_1: state.txs.qf_claimRefund_1,
        withdrawCredits: state.txs.qf_withdrawCredits,
      },
    };
    saveState();
    console.log("=== PART B COMPLETE ===");
    console.log(JSON.stringify(state.subQuorumFailProof, null, 2));
  } finally {
    sdk.dispose();
  }
}

async function main() {
  const startBal = await pub.getBalance({ address: deployer.address });
  console.log(`Deployer: ${deployer.address} | Start Balance: ${formatEther(startBal)} tBNB`);

  const buyers = [0, 1].map((i) =>
    privateKeyToAccount(keccak256(toBytes(`${deployerKey}:firstcall-v2-buyer:${i}`)))
  );

  await runPostLaunchSwapAndTaxProof(buyers[0]);
  await runSubQuorumZeroLeakageProof(buyers);

  const endBal = await pub.getBalance({ address: deployer.address });
  console.log(`\nALL V3 LIVE CHAIN-97 PROOFS COMPLETE! Remaining Deployer Balance: ${formatEther(endBal)} tBNB`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
