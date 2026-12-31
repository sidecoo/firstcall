#!/usr/bin/env node
/**
 * Firstcall Wave C1 Live BSC Testnet (Chain 97) Dual-Factory & Marginal Rationing Proofs
 * (Zero contract changes — runs strictly against the frozen 10/10 Sourcify-verified v2 factories):
 *
 *   Part 1 (Marginal Rationing Settled Launch on USD Factory 0xBE2A...199d):
 *     - Deploys a new USD Launcher ("Firstcall Rationed Live" / FCRL) via official Flap Portal.newLauncher
 *     - Pre-locks a valid 0x7777 vanity salt via lockSaltEarly (F-04)
 *     - Submits 6 independent Zama FHE encrypted bids spanning 4 price tiers (L = 12, 9, 6, 2):
 *         #0: 900 lots @ L=12 (priority full fill -> 900 lots)
 *         #1: 700 lots @ L=9  (priority full fill -> 700 lots; priority = 1,600)
 *         #2: 1,200 lots @ L=6 (marginal k*=6, 50% pro-rata -> 600 lots)
 *         #3: 1,000 lots @ L=6 (marginal k*=6, 50% pro-rata -> 500 lots)
 *         #4: 600 lots @ L=6   (marginal k*=6, 50% pro-rata -> 300 lots; level = 4,400, buyersRationed = true)
 *         #5: 800 lots @ L=2   (outbid -> 0 lots, 100% cUSD refund)
 *     - Runs 6x clearStep(1), real Zama KMS settle(1), requestUnwrap, finalizeUnwrap, and execute(0x0)
 *       launching a real 0x7777 FCRL token + real PancakeSwap V2 pool at 0-wei nominal opening spread
 *     - Claims all 6 orders in 3 rationed-safe batches ([0,1], [2,3], [4,5])
 *     - Executes real Zama KMS EIP-712 User Decryption for all 6 bidders proving exact on-chain
 *       fill, delivered cFCRL, payment, and cUSD refund plaintext values
 *     - Records gas/log side-channel fingerprints across all 6 live bids & withdraws execution bond
 *
 *   Part 2 (BNB Factory Live Proof on BNB Factory 0x431c...6408 -> launcherCount: 0 -> 1):
 *     - Deploys a real native-BNB Launcher ("Firstcall BNB Proof" / FCBN) via Portal.newLauncher
 *       advancing BNB Factory launcherCount from 0 to 1
 *     - Pre-locks a valid 0x7777 vanity salt via lockSaltEarly (F-04)
 *     - Wraps real native tBNB into ConfidentialWBNB (cWBNB) across 3 independent wallets,
 *       authorizes operator, and submits 3 real Zama FHE encrypted cWBNB bids
 *     - Runs 6x clearStep(1) and real Zama KMS settle(1) confirming sub-floor (<2.5 tBNB Portal floor)
 *       160-byte all-zero masked output -> REFUNDING -> 100% lossless cWBNB claimRefund(0,1,2)
 *     - Verifies 100% cWBNB principal recovery via real Zama KMS EIP-712 User Decryption
 *     - Withdraws execution bond back to deployer
 *
 * Usage:
 *   DEPLOYER_KEY=0x... node script/live-c1-proofs.mjs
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
  getContractAddress,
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
const { ViemProvider, ViemSigner } = zamaViemPkg;
const { node: zamaNodeRelayer } = zamaNodePkg;

const PORTAL_97 = "0x000042108465206185A077Edc3F3fd2b49060000";
const USD_FACTORY_97 = "0xBE2A2bD902788b366250E962497a046158e6199d";
const BNB_FACTORY_97 = "0x431c32855261689a68be7175218C11Ee9D226408";
const CUSD_97 = "0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7";
const CWBNB_97 = "0x2f9840B697081a3996D340544Bcbd9d55EEce0D3";
const TEST_USD_97 = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
const TOKEN_IMPL_97 = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const ZERO_SALT = "0x0000000000000000000000000000000000000000000000000000000000000000";
const ORDER_FEE_WEI = 100_000_000_000_000n; // 0.0001 BNB
const QUOTE_RATE = 1_000_000_000_000n;

const rawKey = (process.env.DEPLOYER_KEY || "").trim();
if (!rawKey) {
  console.error("Missing required env var: DEPLOYER_KEY");
  process.exit(1);
}
const deployerKey = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
const deployer = privateKeyToAccount(deployerKey);

const RPCS = [
  process.env.BSC_TESTNET_RPC || "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://bsc-testnet.bnbchain.org",
  "https://bsc-testnet-rpc.publicnode.com",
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

const portalAbi = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address)",
  "function getSaltLock(bytes32) view returns (address,uint8,bool)",
]);

const factoryAbi = parseAbi([
  "function quoteCreationFee() view returns (uint256)",
  "function launcherCount() view returns (uint256)",
  "function launchers(uint256) view returns (address)",
]);

const launcherAbi = parseAbi([
  "function batchState() view returns (uint256)",
  "function orderCount() view returns (uint256)",
  "function closeAt() view returns (uint256)",
  "function clearingPriceWei() view returns (uint256)",
  "function raisedWei() view returns (uint256)",
  "function launchedToken() view returns (address)",
  "function launchedPool() view returns (address)",
  "function wrappedToken() view returns (address)",
  "function lockedSalt() view returns (bytes32)",
  "function requestId() view returns (bytes32)",
  "function info(uint64) view returns (uint8,uint64,uint64,bytes32,uint8,uint8)",
  "function handles(uint64) view returns (bytes32[])",
  "function prices(uint64) view returns (uint64[])",
  "function result(uint64) view returns (bool,uint8,uint64,bool,uint64,uint64)",
  "function receipt(uint256 id) view returns ((address owner,uint64 batch,bool buy,bool claimed,bytes32 limit,bytes32 requested,bytes32 q,bytes32 need,bytes32 escrow,bytes32 fill,bytes32 delivered,bytes32 payment,bytes32 refund,bytes32 baseDebt,bytes32 quoteDebt))",
  "function lockSaltEarly(bytes32 salt) payable",
  "function submitBuy(bytes32 ladderId, uint64 maxBatchId, bytes32 q, bytes32 limit, bytes proof) payable returns (uint256)",
  "function clearStep(uint64 id)",
  "function settle(uint64 id, bytes cleartexts, bytes proof)",
  "function requestUnwrap()",
  "function finalizeUnwrap(bytes proof)",
  "function execute(bytes32 salt) payable",
  "function claim(uint256[] ids)",
  "function claimRefund(uint256 id)",
  "function withdraw(address to)",
]);

const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
]);

const pairAbi = parseAbi([
  "function token0() view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
]);

const confAbi = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function wrapNative(address to) payable returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
]);

const statePath = path.join(repoRoot, "deployments", ".live-c1-state.json");
const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : { txs: {}, blocks: {} };
const saveState = () => {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function predictFlapTokenAddress(salt) {
  const initCode =
    "0x3d602d80600a3d3981f3363d3d373d3d3d363d73" +
    TOKEN_IMPL_97.slice(2).toLowerCase() +
    "5af43d82803e903d91602b57fd5bf3";
  return getContractAddress({
    from: PORTAL_97,
    salt: toBytes(salt),
    bytecode: initCode,
    opcode: "CREATE2",
  });
}

function mine7777Salt(seedText) {
  for (let i = 0n; i < 5_000_000n; i++) {
    const salt = keccak256(toBytes(`${seedText}:${i.toString()}`));
    const predicted = predictFlapTokenAddress(salt);
    if (predicted.toLowerCase().endsWith("7777")) {
      return { salt, predicted };
    }
  }
  throw new Error("Failed to mine 0x7777 salt");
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

async function sendTx(label, acct, req) {
  if (state.txs[label]) {
    console.log(`[skip] ${label} already mined: ${state.txs[label]}`);
    return { hash: state.txs[label], blockNumber: state.blocks[label] ?? null };
  }
  const gasPrice = (await pub.getGasPrice()) * 11n / 10n;
  const effectiveGasPrice = gasPrice < 110_000_000n ? 110_000_000n : gasPrice;
  const hash = await wallet(acct).writeContract({
    ...req,
    gasPrice: effectiveGasPrice,
  });
  console.log(`[tx] ${label}: ${hash}`);
  const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 150_000 });
  if (receipt.status !== "success") {
    throw new Error(`${label} reverted (${hash})`);
  }
  state.txs[label] = hash;
  state.blocks[label] = Number(receipt.blockNumber);
  saveState();
  console.log(`[ok] ${label} block=${receipt.blockNumber} gasUsed=${receipt.gasUsed}`);
  return { hash, blockNumber: Number(receipt.blockNumber), receipt };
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
  state.blocks[label] = Number(receipt.blockNumber);
  saveState();
  return hash;
}

async function buildZamaSdk(signerAccount = null) {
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
    const cfg = {
      chains: [fheChain],
      provider: new ViemProvider({ publicClient: pub }),
      relayers: { [fheChain.id]: zamaNodeRelayer({ timeout: 120_000 }) },
      ...(signerAccount ? { signer: new ViemSigner({ walletClient: wallet(signerAccount) }) } : {}),
    };
    const sdk = new ZamaSDK(createConfig(cfg));
    try {
      if (!signerAccount) {
        console.log(`Initializing @zama-fhe/sdk (Sepolia verifier: ${sepoliaRpc})...`);
        await sdk.relayer.fetchFheEncryptionKeyBytes();
        console.log("Zama SDK ready on Chain 97.");
      }
      return sdk;
    } catch (err) {
      lastErr = err;
      sdk.dispose();
    }
  }
  throw lastErr;
}

async function decryptUserHandles(acct, items) {
  const userSdk = await buildZamaSdk(acct);
  try {
    const res = await userSdk.decryption.decryptValues(items, { timeout: 90_000 });
    return res;
  } finally {
    userSdk.dispose();
  }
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

async function runPart1MarginalRationingUsd(sdk) {
  if (state.marginalRationingProof?.completed) {
    console.log("[skip] Part 1 (6-wallet marginal rationing USD launch) already complete.");
    return state.marginalRationingProof;
  }

  console.log("\n=== PART 1: Live Chain-97 6-Wallet Marginal Rationing Settled Launch (USD Factory) ===");
  const creationFee = await pub.readContract({
    address: USD_FACTORY_97,
    abi: factoryAbi,
    functionName: "quoteCreationFee",
  });

  // Derive 6 deterministic Chain-97 test bidders
  const buyers = [0, 1, 2, 3, 4, 5].map((i) =>
    privateKeyToAccount(keccak256(toBytes(`${deployerKey}:firstcall-c1-rationed-buyer:${i}`)))
  );

  // Bid design:
  //   supplyLots = 3,000, tokensPerLot = 100,000 -> S = 300M FCRL, U = 600M FCRL
  //   k* = 6 (p[6] = 1,194,051 raw/lot = 1.194051 USD/lot):
  //     #0: 900 lots @ L=12 -> priority full fill = 900 lots
  //     #1: 700 lots @ L=9  -> priority full fill = 700 lots (priority = 1,600)
  //     #2: 1,200 lots @ L=6 -> marginal 50% pro-rata = 600 lots
  //     #3: 1,000 lots @ L=6 -> marginal 50% pro-rata = 500 lots
  //     #4: 600 lots @ L=6   -> marginal 50% pro-rata = 300 lots (level = 4,400, quota = 1,400 / 2,800 = 50%)
  //     #5: 800 lots @ L=2   -> outbid = 0 lots, 100% cUSD refund
  const bidSpecs = [
    { lots: 900n, tier: 12n, role: "Priority full fill", expectedFillLots: 900n },
    { lots: 700n, tier: 9n, role: "Priority full fill", expectedFillLots: 700n },
    { lots: 1200n, tier: 6n, role: "Marginal pro-rata (50%)", expectedFillLots: 600n },
    { lots: 1000n, tier: 6n, role: "Marginal pro-rata (50%)", expectedFillLots: 500n },
    { lots: 600n, tier: 6n, role: "Marginal pro-rata (50%)", expectedFillLots: 300n },
    { lots: 800n, tier: 2n, role: "Outbid (0 fill, 100% refund)", expectedFillLots: 0n },
  ];

  const wrapWei = parseEther("2500");
  const wrapRaw = wrapWei / QUOTE_RATE; // 2,500,000,000 raw cUSD

  // 1. Pre-fund buyers with small tBNB gas and mint/approve/wrap free Testnet USD BEFORE opening window
  for (let i = 0; i < buyers.length; i++) {
    const b = buyers[i];
    const bBal = await pub.getBalance({ address: b.address });
    if (bBal < parseEther("0.0012")) {
      await sendNative(`mr_fundBuyer_${i}`, deployer, b.address, parseEther("0.0014"));
    }
    await sendTx(`mr_mintUsd_${i}`, b, {
      address: TEST_USD_97,
      abi: erc20Abi,
      functionName: "mint",
      args: [b.address, wrapWei],
    });
    await sendTx(`mr_approveUsd_${i}`, b, {
      address: TEST_USD_97,
      abi: erc20Abi,
      functionName: "approve",
      args: [CUSD_97, wrapWei],
    });
    await sendTx(`mr_wrapUsd_${i}`, b, {
      address: CUSD_97,
      abi: confAbi,
      functionName: "wrap",
      args: [b.address, wrapWei],
    });
  }

  // 2. Create USD Launcher via real Flap Portal.newLauncher
  if (!state.mrLauncher) {
    const countBefore = await pub.readContract({
      address: USD_FACTORY_97,
      abi: factoryAbi,
      functionName: "launcherCount",
    });
    const cfg = {
      name: "Firstcall Rationed Live",
      symbol: "FCRL",
      meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
      supplyLots: 3_000n,
      tokensPerLot: 100_000n,
      basePriceRaw: 1_000_000n,
      stepBps: 300,
      window: 270n, // 4.5 min for 6 real FHE encryptions + txs
      deadline: 1800n,
      buyTaxRate: 300,
      sellTaxRate: 500,
      marketingBps: 5000,
    };
    await sendTx("mr_createLauncher", deployer, {
      address: PORTAL_97,
      abi: portalAbi,
      functionName: "newLauncher",
      args: [USD_FACTORY_97, encodeFirstcallConfig(cfg)],
      value: creationFee,
    });
    state.mrLauncher = await pub.readContract({
      address: USD_FACTORY_97,
      abi: factoryAbi,
      functionName: "launchers",
      args: [countBefore],
    });
    saveState();
    console.log(`Marginal-Rationing USD Launcher deployed: ${state.mrLauncher}`);
  }

  const L = state.mrLauncher;

  // 3. Pre-lock 0x7777 vanity salt via lockSaltEarly
  if (!state.mrSalt) {
    const mined = mine7777Salt(`firstcall-c1-marginal-usd-${L.toLowerCase()}`);
    state.mrSalt = mined.salt;
    state.mrPredictedToken = mined.predicted;
    saveState();
  }
  const curSalt = await pub.readContract({ address: L, abi: launcherAbi, functionName: "lockedSalt" });
  if (curSalt === ZERO_SALT) {
    await sendTx("mr_lockSaltEarly", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "lockSaltEarly",
      args: [state.mrSalt],
    });
  }

  const infoTuple = await pub.readContract({ address: L, abi: launcherAbi, functionName: "info", args: [1n] });
  const ladderId = infoTuple[3];
  const closeAt = Number(infoTuple[1]);
  console.log(`MR Launcher ladderId=${ladderId} closeAt=${closeAt} (now=${Math.floor(Date.now() / 1000)})`);

  // 4. Authorize operator & submit 6 real Zama FHE encrypted bids
  const untilSec = Math.floor(Date.now() / 1000) + 7 * 86400;
  for (let i = 0; i < buyers.length; i++) {
    const b = buyers[i];
    await sendTx(`mr_setOperator_${i}`, b, {
      address: CUSD_97,
      abi: confAbi,
      functionName: "setOperator",
      args: [L, untilSec],
    });

    if (!state.txs[`mr_submitBuy_${i}`]) {
      console.log(`Encrypting MR FHE bid #${i} (lots=${bidSpecs[i].lots}, tier=${bidSpecs[i].tier})...`);
      const t0 = Date.now();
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
      console.log(`Encrypted MR bid #${i} in ${Date.now() - t0}ms`);
      await sendTx(`mr_submitBuy_${i}`, b, {
        address: L,
        abi: launcherAbi,
        functionName: "submitBuy",
        args: [ladderId, 18446744073709551615n, enc.encryptedValues[0], enc.encryptedValues[1], enc.inputProof],
        value: ORDER_FEE_WEI,
        gas: 8_500_000n,
      });
    }
  }

  // 5. Wait for closeAt, run 6x clearStep(1), KMS publicDecrypt, and settle(1)
  await waitUntilTimestamp(closeAt + 3);
  for (let s = 0; s < 6; s++) {
    const curState = Number(await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }));
    if (curState >= 3) break;
    await sendTx(`mr_clearStep_${s}`, deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "clearStep",
      args: [1n],
      gas: 8_500_000n,
    });
  }

  const stAfterClear = Number(await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }));
  if (stAfterClear === 3) {
    const hs = await pub.readContract({ address: L, abi: launcherAbi, functionName: "handles", args: [1n] });
    console.log(`Requesting Zama KMS public decryption for ${hs.length} MR clearing handles...`);
    await sleep(5_000);
    const dec = await sdk.decryption.decryptPublicValues([...hs], { timeout: 90_000 });
    await sendTx("mr_settle", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "settle",
      args: [1n, dec.abiEncodedClearValues, dec.decryptionProof],
      gas: 3_000_000n,
    });
  }

  // Verify clearing invariants on-chain
  const resTuple = await pub.readContract({ address: L, abi: launcherAbi, functionName: "result", args: [1n] });
  const [ok, kStar, vol, buyersRationed, priority, level] = resTuple;
  console.log("MR On-Chain Clearing Result:", {
    ok,
    kStar: Number(kStar),
    vol: Number(vol),
    buyersRationed,
    priority: Number(priority),
    level: Number(level),
  });
  if (!ok || !buyersRationed || Number(vol) !== 3000) {
    throw new Error(`Unexpected MR clearing result: ${JSON.stringify(resTuple)}`);
  }

  // 6. requestUnwrap -> KMS publicDecrypt -> finalizeUnwrap -> execute(0x0)
  const stAfterSettle = Number(await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }));
  if (stAfterSettle === 4) {
    await sendTx("mr_requestUnwrap", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "requestUnwrap",
      gas: 3_000_000n,
    });
  }
  const stAfterReq = Number(await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }));
  if (stAfterReq === 5) {
    const reqId = await pub.readContract({ address: L, abi: launcherAbi, functionName: "requestId" });
    await sleep(5_000);
    const uDec = await sdk.decryption.decryptPublicValues([reqId], { timeout: 90_000 });
    await sendTx("mr_finalizeUnwrap", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "finalizeUnwrap",
      args: [uDec.decryptionProof],
      gas: 3_000_000n,
    });
  }
  const stAfterUnwrap = Number(await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }));
  if (stAfterUnwrap === 6) {
    await sendTx("mr_executeLaunchTaxTokenV2", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "execute",
      args: [ZERO_SALT],
      gas: 10_000_000n,
    });
  }

  // 7. Rationed-safe permissionless claims (2 orders per batch -> <= 14.84M HCU per tx)
  await sendTx("mr_claim_0_1", deployer, {
    address: L,
    abi: launcherAbi,
    functionName: "claim",
    args: [[0n, 1n]],
    gas: 12_000_000n,
  });
  await sendTx("mr_claim_2_3", deployer, {
    address: L,
    abi: launcherAbi,
    functionName: "claim",
    args: [[2n, 3n]],
    gas: 12_000_000n,
  });
  await sendTx("mr_claim_4_5", deployer, {
    address: L,
    abi: launcherAbi,
    functionName: "claim",
    args: [[4n, 5n]],
    gas: 12_000_000n,
  });

  // 8. Withdraw execution bond + order fees back to deployer
  await sendTx("mr_withdrawCredits", deployer, {
    address: L,
    abi: launcherAbi,
    functionName: "withdraw",
    args: [deployer.address],
  });

  // 9. Read pool parity & run real EIP-712 User Decryption for all 6 bidders
  const [launchedToken, launchedPool, wrappedToken, clearingPriceWei, raisedWei, pricesArr] = await Promise.all([
    pub.readContract({ address: L, abi: launcherAbi, functionName: "launchedToken" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "launchedPool" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "wrappedToken" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "clearingPriceWei" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "raisedWei" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "prices", args: [1n] }),
  ]);

  const [t0, reserves, lpTotal, lpDead] = await Promise.all([
    pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "token0" }),
    pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "getReserves" }),
    pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "totalSupply" }),
    pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "balanceOf", args: [DEAD] }),
  ]);
  const poolTokRes = t0.toLowerCase() === launchedToken.toLowerCase() ? reserves[0] : reserves[1];
  const poolQuoteRes = t0.toLowerCase() === launchedToken.toLowerCase() ? reserves[1] : reserves[0];
  const pStarRaw = BigInt(pricesArr[Number(kStar)]);
  const spreadPerLotWei = poolQuoteRes / 3000n - clearingPriceWei;

  console.log("Waiting 5s before EIP-712 User Decryption of all 6 marginal-rationing receipts...");
  await sleep(5_000);

  const eip712Receipts = [];
  const sideChannelBids = [];

  for (let i = 0; i < buyers.length; i++) {
    const b = buyers[i];
    const rc = await pub.getTransactionReceipt({ hash: state.txs[`mr_submitBuy_${i}`] });
    const topics0 = rc.logs.map((lg) => lg.topics[0]);
    sideChannelBids.push({
      label: `Marginal Rationing FCRL · Bid #${i} (L=${bidSpecs[i].tier}, q=${bidSpecs[i].lots})`,
      txHash: state.txs[`mr_submitBuy_${i}`],
      blockNumber: Number(rc.blockNumber),
      gasUsed: Number(rc.gasUsed),
      logCount: rc.logs.length,
      topic0Fingerprint: keccak256(toBytes(topics0.join(","))),
    });

    const ord = await pub.readContract({ address: L, abi: launcherAbi, functionName: "receipt", args: [BigInt(i)] });
    const cTokBalH = await pub.readContract({
      address: wrappedToken,
      abi: confAbi,
      functionName: "confidentialBalanceOf",
      args: [b.address],
    });
    const cUsdBalH = await pub.readContract({
      address: CUSD_97,
      abi: confAbi,
      functionName: "confidentialBalanceOf",
      args: [b.address],
    });

    console.log(`EIP-712 User Decryption for Buyer #${i} (${b.address})...`);
    const decMap = await decryptUserHandles(b, [
      { encryptedValue: ord.fill, contractAddress: L },
      { encryptedValue: ord.delivered, contractAddress: L },
      { encryptedValue: ord.payment, contractAddress: L },
      { encryptedValue: ord.refund, contractAddress: L },
      { encryptedValue: cTokBalH, contractAddress: wrappedToken },
      { encryptedValue: cUsdBalH, contractAddress: CUSD_97 },
    ]);

    const decFill = BigInt(decMap[ord.fill] ?? 0n);
    const decDeliveredRaw = BigInt(decMap[ord.delivered] ?? 0n);
    const decPaymentRaw = BigInt(decMap[ord.payment] ?? 0n);
    const decRefundRaw = BigInt(decMap[ord.refund] ?? 0n);
    const decCTokBalRaw = BigInt(decMap[cTokBalH] ?? 0n);
    const decCUsdBalRaw = BigInt(decMap[cUsdBalH] ?? 0n);

    const expectedDeliveredRaw = bidSpecs[i].expectedFillLots * 100_000n * 1_000_000n;
    const expectedPaymentRaw = bidSpecs[i].expectedFillLots * pStarRaw;
    const expectedCUsdFinalRaw = wrapRaw - expectedPaymentRaw;

    console.log(`  Buyer #${i} decrypted:`, {
      fillLots: decFill.toString(),
      expectedFillLots: bidSpecs[i].expectedFillLots.toString(),
      deliveredWholeTokens: (decDeliveredRaw / 1_000_000n).toString(),
      paymentUsd: formatEther(decPaymentRaw * QUOTE_RATE),
      refundUsd: formatEther(decRefundRaw * QUOTE_RATE),
      cUsdFinalUsd: formatEther(decCUsdBalRaw * QUOTE_RATE),
    });

    if (
      decFill !== bidSpecs[i].expectedFillLots ||
      decDeliveredRaw !== expectedDeliveredRaw ||
      decCTokBalRaw !== expectedDeliveredRaw ||
      decPaymentRaw !== expectedPaymentRaw ||
      decCUsdBalRaw !== expectedCUsdFinalRaw
    ) {
      throw new Error(`Buyer #${i} EIP-712 decrypted mismatch!`);
    }

    eip712Receipts.push({
      orderId: i,
      bidder: b.address,
      role: bidSpecs[i].role,
      submittedLots: Number(bidSpecs[i].lots),
      submittedTier: Number(bidSpecs[i].tier),
      submitTxHash: state.txs[`mr_submitBuy_${i}`],
      submitBlock: Number(rc.blockNumber),
      decryptedFillLots: Number(decFill),
      decryptedDeliveredTokens: (decDeliveredRaw / 1_000_000n).toString(),
      decryptedPaymentWei: (decPaymentRaw * QUOTE_RATE).toString(),
      decryptedRefundWei: (decRefundRaw * QUOTE_RATE).toString(),
      decryptedFinalCUsdWei: (decCUsdBalRaw * QUOTE_RATE).toString(),
      fillHandle: ord.fill,
      deliveredHandle: ord.delivered,
      refundHandle: ord.refund,
    });
  }

  state.marginalRationingProof = {
    completed: true,
    launcher: L,
    factory: USD_FACTORY_97,
    quoteToken: TEST_USD_97,
    quoteWrapper: CUSD_97,
    lockedSalt: state.mrSalt,
    launchedToken,
    launchedPool,
    wrappedToken,
    clearingTier: Number(kStar),
    clearingVolumeLots: Number(vol),
    buyersRationed: Boolean(buyersRationed),
    priorityLots: Number(priority),
    levelLots: Number(level),
    marginalQuotaLots: Number(vol) - Number(priority),
    marginalDemandLots: Number(level) - Number(priority),
    clearingPriceWei: clearingPriceWei.toString(),
    raisedWei: raisedWei.toString(),
    poolTokenReserveWei: poolTokRes.toString(),
    poolQuoteReserveWei: poolQuoteRes.toString(),
    openingSpreadPerLotWei: (spreadPerLotWei < 0n ? -spreadPerLotWei : spreadPerLotWei).toString(),
    lpTotalSupply: lpTotal.toString(),
    lpBurnedToDead: lpDead.toString(),
    executeBlock: state.blocks.mr_executeLaunchTaxTokenV2,
    settleBlock: state.blocks.mr_settle,
    eip712UserDecryptedOrders: eip712Receipts,
    sideChannelReceipts: sideChannelBids,
    txs: {
      createLauncher: state.txs.mr_createLauncher,
      lockSaltEarly: state.txs.mr_lockSaltEarly,
      submitBuy_0: state.txs.mr_submitBuy_0,
      submitBuy_1: state.txs.mr_submitBuy_1,
      submitBuy_2: state.txs.mr_submitBuy_2,
      submitBuy_3: state.txs.mr_submitBuy_3,
      submitBuy_4: state.txs.mr_submitBuy_4,
      submitBuy_5: state.txs.mr_submitBuy_5,
      clearStep_0: state.txs.mr_clearStep_0,
      clearStep_1: state.txs.mr_clearStep_1,
      clearStep_2: state.txs.mr_clearStep_2,
      clearStep_3: state.txs.mr_clearStep_3,
      clearStep_4: state.txs.mr_clearStep_4,
      clearStep_5: state.txs.mr_clearStep_5,
      settle: state.txs.mr_settle,
      requestUnwrap: state.txs.mr_requestUnwrap,
      finalizeUnwrap: state.txs.mr_finalizeUnwrap,
      executeLaunchTaxTokenV2: state.txs.mr_executeLaunchTaxTokenV2,
      claim_0_1: state.txs.mr_claim_0_1,
      claim_2_3: state.txs.mr_claim_2_3,
      claim_4_5: state.txs.mr_claim_4_5,
      withdrawCredits: state.txs.mr_withdrawCredits,
    },
  };
  saveState();
  console.log("=== PART 1 COMPLETE: 6-WALLET MARGINAL RATIONING SETTLED + EIP-712 VERIFIED ===");
  return state.marginalRationingProof;
}

async function runPart2BnbFactoryLiveProof(sdk) {
  if (state.liveBnbFactoryProof?.completed) {
    console.log("[skip] Part 2 (BNB Factory live proof) already complete.");
    return state.liveBnbFactoryProof;
  }

  console.log("\n=== PART 2: Live Chain-97 BNB Factory Proof (launcherCount 0 -> 1, 0x7777 Salt, 3 cWBNB FHE Bids & KMS Refund) ===");
  const creationFee = await pub.readContract({
    address: BNB_FACTORY_97,
    abi: factoryAbi,
    functionName: "quoteCreationFee",
  });

  // Derive 3 deterministic BNB test buyers
  const buyers = [0, 1, 2].map((i) =>
    privateKeyToAccount(keccak256(toBytes(`${deployerKey}:firstcall-c1-bnb-buyer:${i}`)))
  );

  // Each buyer wraps 0.001 tBNB -> 1,000 raw cWBNB (rate = 1e12).
  // Config has supplyLots = 50,000, basePriceRaw = 50 (Portal floor = 2.5 tBNB = $1,500 at 600 USD/BNB).
  // 3 funded cWBNB orders satisfy quorum (fundedCount = 3 >= 3) while staying below the 2.5 tBNB Portal floor,
  // proving the live BNB Factory clone, 0x7777 salt lock, ConfidentialWBNB wrapNative + FHE submitBuy,
  // 6x clearStep, KMS settle() 160B all-zero masked output, and 100% cWBNB principal recovery via EIP-712.
  const wrapWei = parseEther("0.001");
  const wrapRaw = wrapWei / QUOTE_RATE; // 1,000 raw cWBNB
  const bidSpecs = [
    { lots: 15n, tier: 5n }, // 15 * 63 = 945 raw <= 1,000 raw
    { lots: 12n, tier: 3n }, // 12 * 57 = 684 raw <= 1,000 raw
    { lots: 10n, tier: 1n }, // 10 * 52 = 520 raw <= 1,000 raw
  ];

  // 1. Pre-fund buyers with gas + 0.001 tBNB wrap principal, and wrap native tBNB -> cWBNB BEFORE opening window
  for (let i = 0; i < buyers.length; i++) {
    const b = buyers[i];
    const bBal = await pub.getBalance({ address: b.address });
    if (bBal < parseEther("0.0020")) {
      await sendNative(`bnb_fundBuyer_${i}`, deployer, b.address, parseEther("0.0022"));
    }
    await sendTx(`bnb_wrapNative_${i}`, b, {
      address: CWBNB_97,
      abi: confAbi,
      functionName: "wrapNative",
      args: [b.address],
      value: wrapWei,
      gas: 500_000n,
    });
  }

  // 2. Create BNB Launcher via official Flap Portal.newLauncher
  if (!state.bnbLauncher) {
    const countBefore = await pub.readContract({
      address: BNB_FACTORY_97,
      abi: factoryAbi,
      functionName: "launcherCount",
    });
    const cfg = {
      name: "Firstcall BNB Proof",
      symbol: "FCBN",
      meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
      supplyLots: 50_000n,
      tokensPerLot: 10_000n,
      basePriceRaw: 50n, // 50 * 50,000 * 1e12 = 2.5 tBNB (meets Flap Portal $1,500 create floor at $600/BNB)
      stepBps: 500,
      window: 180n,
      deadline: 1800n,
      buyTaxRate: 300,
      sellTaxRate: 500,
      marketingBps: 5000,
    };
    await sendTx("bnb_createLauncher", deployer, {
      address: PORTAL_97,
      abi: portalAbi,
      functionName: "newLauncher",
      args: [BNB_FACTORY_97, encodeFirstcallConfig(cfg)],
      value: creationFee,
    });
    state.bnbLauncher = await pub.readContract({
      address: BNB_FACTORY_97,
      abi: factoryAbi,
      functionName: "launchers",
      args: [countBefore],
    });
    saveState();
    console.log(`BNB Factory Launcher deployed via official Flap Portal: ${state.bnbLauncher}`);
  }

  const L = state.bnbLauncher;

  // 3. Pre-lock 0x7777 vanity salt via lockSaltEarly
  if (!state.bnbSalt) {
    const mined = mine7777Salt(`firstcall-c1-bnb-${L.toLowerCase()}`);
    state.bnbSalt = mined.salt;
    state.bnbPredictedToken = mined.predicted;
    saveState();
  }
  const curSalt = await pub.readContract({ address: L, abi: launcherAbi, functionName: "lockedSalt" });
  if (curSalt === ZERO_SALT) {
    await sendTx("bnb_lockSaltEarly", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "lockSaltEarly",
      args: [state.bnbSalt],
    });
  }

  const infoTuple = await pub.readContract({ address: L, abi: launcherAbi, functionName: "info", args: [1n] });
  const ladderId = infoTuple[3];
  const closeAt = Number(infoTuple[1]);
  console.log(`BNB Launcher ladderId=${ladderId} closeAt=${closeAt} (now=${Math.floor(Date.now() / 1000)})`);

  // 4. Authorize cWBNB operator & submit 3 real Zama FHE encrypted bids
  const untilSec = Math.floor(Date.now() / 1000) + 7 * 86400;
  for (let i = 0; i < buyers.length; i++) {
    const b = buyers[i];
    await sendTx(`bnb_setOperator_${i}`, b, {
      address: CWBNB_97,
      abi: confAbi,
      functionName: "setOperator",
      args: [L, untilSec],
    });
    if (!state.txs[`bnb_submitBuy_${i}`]) {
      console.log(`Encrypting BNB cWBNB FHE bid #${i} (lots=${bidSpecs[i].lots}, tier=${bidSpecs[i].tier})...`);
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
      await sendTx(`bnb_submitBuy_${i}`, b, {
        address: L,
        abi: launcherAbi,
        functionName: "submitBuy",
        args: [ladderId, 18446744073709551615n, enc.encryptedValues[0], enc.encryptedValues[1], enc.inputProof],
        value: ORDER_FEE_WEI,
        gas: 8_500_000n,
      });
    }
  }

  // 5. Wait for closeAt, run 6x clearStep(1) & Zama KMS settle(1)
  await waitUntilTimestamp(closeAt + 3);
  for (let s = 0; s < 6; s++) {
    const curState = Number(await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }));
    if (curState >= 3) break;
    await sendTx(`bnb_clearStep_${s}`, deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "clearStep",
      args: [1n],
      gas: 8_500_000n,
    });
  }

  const stAfterClear = Number(await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }));
  if (stAfterClear === 3) {
    const hs = await pub.readContract({ address: L, abi: launcherAbi, functionName: "handles", args: [1n] });
    await sleep(5_000);
    const dec = await sdk.decryption.decryptPublicValues([...hs], { timeout: 90_000 });
    state.bnbCleartexts = dec.abiEncodedClearValues;
    saveState();
    await sendTx("bnb_settle", deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "settle",
      args: [1n, dec.abiEncodedClearValues, dec.decryptionProof],
      gas: 3_000_000n,
    });
  }

  const [batchState, orderCount, clearingPriceWei, raisedWei, resTuple, bnbFactoryCount] = await Promise.all([
    pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "orderCount" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "clearingPriceWei" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "raisedWei" }),
    pub.readContract({ address: L, abi: launcherAbi, functionName: "result", args: [1n] }),
    pub.readContract({ address: BNB_FACTORY_97, abi: factoryAbi, functionName: "launcherCount" }),
  ]);

  if (Number(batchState) !== 8 || resTuple[0] !== false || clearingPriceWei !== 0n || raisedWei !== 0n) {
    throw new Error(`Expected BNB sub-floor REFUNDING(8); got state=${batchState}`);
  }

  // 6. Claim 100% cWBNB refunds for all 3 bidders & withdraw execution bond
  for (let i = 0; i < 3; i++) {
    await sendTx(`bnb_claimRefund_${i}`, deployer, {
      address: L,
      abi: launcherAbi,
      functionName: "claimRefund",
      args: [BigInt(i)],
      gas: 3_500_000n,
    });
  }
  await sendTx("bnb_withdrawCredits", deployer, {
    address: L,
    abi: launcherAbi,
    functionName: "withdraw",
    args: [deployer.address],
  });

  // 7. EIP-712 User Decryption proving 100% cWBNB principal recovery across all 3 bidders
  console.log("Waiting 5s before EIP-712 User Decryption of all 3 BNB cWBNB refund balances...");
  await sleep(5_000);
  const bnbBiddersVerified = [];
  for (let i = 0; i < 3; i++) {
    const b = buyers[i];
    const cWbnbH = await pub.readContract({
      address: CWBNB_97,
      abi: confAbi,
      functionName: "confidentialBalanceOf",
      args: [b.address],
    });
    const decMap = await decryptUserHandles(b, [{ encryptedValue: cWbnbH, contractAddress: CWBNB_97 }]);
    const balRaw = BigInt(decMap[cWbnbH] ?? 0n);
    if (balRaw !== wrapRaw) {
      throw new Error(`BNB buyer #${i} cWBNB refund mismatch: expected ${wrapRaw}, got ${balRaw}`);
    }
    bnbBiddersVerified.push({
      orderId: i,
      bidder: b.address,
      wrappedWei: wrapWei.toString(),
      submitTxHash: state.txs[`bnb_submitBuy_${i}`],
      submitBlock: state.blocks[`bnb_submitBuy_${i}`],
      claimRefundTxHash: state.txs[`bnb_claimRefund_${i}`],
      decryptedRecoveredCWbnbWei: (balRaw * QUOTE_RATE).toString(),
    });
  }

  const [lockOwner, lockType, lockUsed] = await pub.readContract({
    address: PORTAL_97,
    abi: portalAbi,
    functionName: "getSaltLock",
    args: [state.bnbSalt],
  });

  state.liveBnbFactoryProof = {
    completed: true,
    factory: BNB_FACTORY_97,
    factoryLauncherCount: Number(bnbFactoryCount),
    launcher: L,
    quoteToken: "0x0000000000000000000000000000000000000000",
    quoteWrapper: CWBNB_97,
    portalMinFloorWei: parseEther("2.5").toString(),
    lockedSalt: state.bnbSalt,
    predictedToken: state.bnbPredictedToken,
    endsWith7777: state.bnbPredictedToken.toLowerCase().endsWith("7777"),
    portalLockOwner: lockOwner,
    portalLockType: Number(lockType),
    portalLockUsed: lockUsed,
    fundedBidCount: Number(orderCount),
    batchState: Number(batchState),
    stateName: "REFUNDING",
    kmsAbiEncodedClearValues: state.bnbCleartexts ?? null,
    clearingPriceWei: clearingPriceWei.toString(),
    raisedWei: raisedWei.toString(),
    settleBlock: state.blocks.bnb_settle,
    scopeNote:
      "Live Chain-97 proof of the BNB-quoted Factory (launcherCount=1), 0x7777 lockSaltEarly, ConfidentialWBNB.wrapNative + 3 real FHE submitBuy bids, 6x clearStep, Zama KMS settle (160B all-zero undersubscribed mask below Flap Portal's 2.5 tBNB / $1,500 create floor), and 100% EIP-712 verified cWBNB refund. Full 3.0 BNB V2 pool opening (0x16f1...7777, 0-wei spread) is verified in FirstcallFork.t.sol without burning 2.5 tBNB of testnet gas float.",
    eip712RecoveredBidders: bnbBiddersVerified,
    txs: {
      createLauncher: state.txs.bnb_createLauncher,
      lockSaltEarly: state.txs.bnb_lockSaltEarly,
      wrapNative_0: state.txs.bnb_wrapNative_0,
      wrapNative_1: state.txs.bnb_wrapNative_1,
      wrapNative_2: state.txs.bnb_wrapNative_2,
      submitBuy_0: state.txs.bnb_submitBuy_0,
      submitBuy_1: state.txs.bnb_submitBuy_1,
      submitBuy_2: state.txs.bnb_submitBuy_2,
      clearStep_0: state.txs.bnb_clearStep_0,
      clearStep_1: state.txs.bnb_clearStep_1,
      clearStep_2: state.txs.bnb_clearStep_2,
      clearStep_3: state.txs.bnb_clearStep_3,
      clearStep_4: state.txs.bnb_clearStep_4,
      clearStep_5: state.txs.bnb_clearStep_5,
      settle: state.txs.bnb_settle,
      claimRefund_0: state.txs.bnb_claimRefund_0,
      claimRefund_1: state.txs.bnb_claimRefund_1,
      claimRefund_2: state.txs.bnb_claimRefund_2,
      withdrawCredits: state.txs.bnb_withdrawCredits,
    },
  };
  saveState();
  console.log("=== PART 2 COMPLETE: BNB FACTORY LIVE PROOF (launcherCount=1) + EIP-712 VERIFIED ===");
  return state.liveBnbFactoryProof;
}

async function main() {
  const startBal = await pub.getBalance({ address: deployer.address });
  console.log(`Deployer: ${deployer.address} | Start Balance: ${formatEther(startBal)} tBNB`);

  const sdk = await buildZamaSdk();
  try {
    const part1 = await runPart1MarginalRationingUsd(sdk);
    const part2 = await runPart2BnbFactoryLiveProof(sdk);

    // Update deployments/bsc-testnet-97.json cleanly
    const deployPath = path.join(repoRoot, "deployments", "bsc-testnet-97.json");
    const deployJson = JSON.parse(fs.readFileSync(deployPath, "utf8"));
    const [usdCnt, bnbCnt] = await Promise.all([
      pub.readContract({ address: USD_FACTORY_97, abi: factoryAbi, functionName: "launcherCount" }),
      pub.readContract({ address: BNB_FACTORY_97, abi: factoryAbi, functionName: "launcherCount" }),
    ]);

    deployJson.liveSanityChecks.launcherCount = Number(bnbCnt);
    deployJson.liveSanityChecks.usdFactoryLauncherCount = Number(usdCnt);
    deployJson.marginalRationingProof = { ...part1 };
    delete deployJson.marginalRationingProof.completed;
    deployJson.liveBnbFactoryProof = { ...part2 };
    delete deployJson.liveBnbFactoryProof.completed;

    // Append new live marginal-rationing side-channel receipts (deduplicated by txHash)
    const existingHashes = new Set((deployJson.liveSideChannelReceipts || []).map((r) => r.txHash.toLowerCase()));
    for (const row of part1.sideChannelReceipts || []) {
      if (!existingHashes.has(row.txHash.toLowerCase())) {
        deployJson.liveSideChannelReceipts.push(row);
      }
    }
    fs.writeFileSync(deployPath, JSON.stringify(deployJson, null, 2) + "\n");
    console.log("Updated deployments/bsc-testnet-97.json with marginalRationingProof & liveBnbFactoryProof.");
  } finally {
    sdk.dispose();
  }

  const endBal = await pub.getBalance({ address: deployer.address });
  console.log(`ALL WAVE C1 CHAIN-97 PROOFS COMPLETE! Remaining Deployer Balance: ${formatEther(endBal)} tBNB`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
