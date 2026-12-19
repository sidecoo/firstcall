#!/usr/bin/env node
/**
 * End-to-end live BSC Testnet (Chain 97) FHE launch script against the official Flap Pool Launch Portal.
 * Uses Flap's official mintable Testnet USD (0x190C989D5665a0e404B444b53CAE9AbCfb600157) so the entire
 * real Portal.launchTaxTokenV2 + PancakeSwap V2 pool + LP burn + Zama KMS decryption flow runs with ~0.02 tBNB.
 *
 * Usage:
 *   DEPLOYER_KEY=0x... USD_FACTORY_ADDRESS=0x... CUSD_ADDRESS=0x... node script/live-usd-launch.mjs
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
  toHex,
} = viem;
const { privateKeyToAccount } = viemAccounts;
const { bscTestnet } = viemChains;
const { createConfig, ZamaSDK } = zamaSdkPkg;
const { bscTestnet: bscTestnetFhe } = zamaChainsPkg;
const { ViemProvider } = zamaViemPkg;
const { node: zamaNodeRelayer } = zamaNodePkg;

const PORTAL_97 = "0x000042108465206185A077Edc3F3fd2b49060000";
const TEST_USD_97 = "0x190C989D5665a0e404B444b53CAE9AbCfb600157";
const TOKEN_IMPL_97 = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const ZERO_SALT = "0x0000000000000000000000000000000000000000000000000000000000000000";
const ORDER_FEE_WEI = 100_000_000_000_000n; // 0.0001 BNB

const rawKey = (process.env.DEPLOYER_KEY || "").trim();
const USD_FACTORY = (process.env.USD_FACTORY_ADDRESS || "").trim();
const CUSD_ADDRESS = (process.env.CUSD_ADDRESS || "").trim();
const OPEN_DEMO_ONLY = process.env.OPEN_DEMO_ONLY === "1";

if (!rawKey || !USD_FACTORY || !CUSD_ADDRESS) {
  console.error("Missing required env vars: DEPLOYER_KEY, USD_FACTORY_ADDRESS, CUSD_ADDRESS");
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

const portalAbi = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address launcherFactory, bytes data) payable returns (address)",
  "function getSaltLock(bytes32) view returns (address,uint8,bool)",
  "function getLaunchAllocation(address) view returns (uint256,uint256,uint256)",
  "event FlapNewLauncherCreated(address launcher, address launcherFactory, address creator, string description)",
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
  "function result(uint64) view returns (bool,uint8,uint64,bool,uint64,uint64)",
  "function lockSaltEarly(bytes32 salt) payable",
  "function submitBuy(bytes32 ladderId, uint64 maxBatchId, bytes32 q, bytes32 limit, bytes proof) payable returns (uint256)",
  "function clearStep(uint64 id)",
  "function settle(uint64 id, bytes cleartexts, bytes proof)",
  "function requestUnwrap()",
  "function finalizeUnwrap(bytes proof)",
  "function execute(bytes32 salt) payable",
  "function claim(uint256[] ids)",
  "function withdraw(address to)",
]);

const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
  "function totalSupply() view returns (uint256)",
]);

const pairAbi = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
]);

const confAbi = parseAbi([
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
]);

const statePath = path.join(repoRoot, "deployments", "live-usd-run.json");
const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")) : { txs: {} };
const saveState = () => {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function mine7777Salt(seedText) {
  const initCode =
    "0x3d602d80600a3d3981f3363d3d373d3d3d363d73" +
    TOKEN_IMPL_97.slice(2).toLowerCase() +
    "5af43d82803e903d91602b57fd5bf3";
  for (let i = 0n; i < 5_000_000n; i++) {
    const salt = keccak256(toBytes(`${seedText}:${i.toString()}`));
    const predicted = getContractAddress({
      from: PORTAL_97,
      salt: toBytes(salt),
      bytecode: initCode,
      opcode: "CREATE2",
    });
    if (predicted.toLowerCase().endsWith("7777")) {
      return { salt, predicted };
    }
  }
  throw new Error("Failed to mine 0x7777 vanity salt");
}

async function sendTx(label, acct, req) {
  if (state.txs[label]) {
    console.log(`[skip] ${label} already mined: ${state.txs[label]}`);
    return state.txs[label];
  }
  const gasPrice = (await pub.getGasPrice()) * 11n / 10n;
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

async function main() {
  const startBal = await pub.getBalance({ address: deployer.address });
  console.log(`Deployer: ${deployer.address} | Balance: ${formatEther(startBal)} tBNB`);
  console.log(`USD Factory: ${USD_FACTORY} | cUSD: ${CUSD_ADDRESS}`);

  const creationFee = await pub.readContract({
    address: USD_FACTORY,
    abi: factoryAbi,
    functionName: "quoteCreationFee",
  });
  console.log(`Factory quoteCreationFee: ${formatEther(creationFee)} tBNB`);

  if (!OPEN_DEMO_ONLY) {
    // Derive 3 deterministic testnet buyers + 1 fresh recipient wallet B
    const buyers = [0, 1, 2].map((i) =>
      privateKeyToAccount(keccak256(toBytes(`${deployerKey}:firstcall-v2-buyer:${i}`)))
    );
    const freshRecipientB = privateKeyToAccount(
      keccak256(toBytes(`${deployerKey}:firstcall-v2-recipient-b`))
    ).address;
    state.buyers = buyers.map((b) => b.address);
    state.freshRecipientB = freshRecipientB;
    saveState();

    // 1. Fund buyers with small tBNB gas, mint & wrap cUSD, and warm Zama SDK BEFORE opening the auction window
    const wrapWei = parseEther("2500");
    for (let i = 0; i < buyers.length; i++) {
      const b = buyers[i];
      const bBal = await pub.getBalance({ address: b.address });
      if (bBal < parseEther("0.0022")) {
        await sendNative(`fundBuyer_${i}`, deployer, b.address, parseEther("0.0028"));
      }
      await sendTx(`mintUsd_${i}`, b, {
        address: TEST_USD_97,
        abi: erc20Abi,
        functionName: "mint",
        args: [b.address, wrapWei],
      });
      await sendTx(`approveUsd_${i}`, b, {
        address: TEST_USD_97,
        abi: erc20Abi,
        functionName: "approve",
        args: [CUSD_ADDRESS, wrapWei],
      });
      await sendTx(`wrapUsd_${i}`, b, {
        address: CUSD_ADDRESS,
        abi: confAbi,
        functionName: "wrap",
        args: [b.address, wrapWei],
      });
    }

    const sdk = await buildZamaSdk();
    try {
      // 2. Create live USD-quoted Launcher via official Flap Portal.newLauncher
      if (!state.settledLauncher) {
        const countBefore = await pub.readContract({
          address: USD_FACTORY,
          abi: factoryAbi,
          functionName: "launcherCount",
        });
        const cfg = {
          name: "Firstcall Live",
          symbol: "FCLV",
          meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
          supplyLots: 3_000n,
          tokensPerLot: 100_000n,
          basePriceRaw: 1_000_000n, // 1.0 USD/lot -> $3,000 floor (meets create $1,500 & grad $3,000)
          stepBps: 300,
          window: 210n, // 3.5 minutes — buyers are already wrapped and SDK is pre-warmed
          deadline: 1800n,
          buyTaxRate: 300,
          sellTaxRate: 500,
          marketingBps: 5000,
        };
        await sendTx("createSettledLauncher", deployer, {
          address: PORTAL_97,
          abi: portalAbi,
          functionName: "newLauncher",
          args: [USD_FACTORY, encodeFirstcallConfig(cfg)],
          value: creationFee,
        });
        state.settledLauncher = await pub.readContract({
          address: USD_FACTORY,
          abi: factoryAbi,
          functionName: "launchers",
          args: [countBefore],
        });
        saveState();
        console.log(`Live Launcher deployed via official Flap Portal: ${state.settledLauncher}`);
      }

      const L = state.settledLauncher;

      // 3. Pre-lock 0x7777 vanity salt via lockSaltEarly (F-04 live proof)
      if (!state.settledSalt) {
        const mined = mine7777Salt(`firstcall-live-usd-${L.toLowerCase()}`);
        state.settledSalt = mined.salt;
        state.predictedToken = mined.predicted;
        saveState();
      }
      const curLockedSalt = await pub.readContract({
        address: L,
        abi: launcherAbi,
        functionName: "lockedSalt",
      });
      if (curLockedSalt === ZERO_SALT) {
        await sendTx("lockSaltEarly", deployer, {
          address: L,
          abi: launcherAbi,
          functionName: "lockSaltEarly",
          args: [state.settledSalt],
        });
      }

      const infoTuple = await pub.readContract({
        address: L,
        abi: launcherAbi,
        functionName: "info",
        args: [1n],
      });
      const ladderId = infoTuple[3];
      const closeAt = Number(infoTuple[1]);
      console.log(`Launcher ladderId=${ladderId} closeAt=${closeAt} (now=${Math.floor(Date.now() / 1000)})`);

      // 4. Authorize operator & submit 3 real FHE encrypted bids
      const bidSpecs = [
        { lots: 1200n, tier: 8n }, // Priority full fill
        { lots: 1200n, tier: 5n }, // Marginal tier pro-rata (900 lots)
        { lots: 1200n, tier: 5n }, // Marginal tier pro-rata (900 lots)
      ];
      const untilSec = Math.floor(Date.now() / 1000) + 7 * 86400;

      for (let i = 0; i < buyers.length; i++) {
        const b = buyers[i];
        await sendTx(`setOperator_${i}`, b, {
          address: CUSD_ADDRESS,
          abi: confAbi,
          functionName: "setOperator",
          args: [L, untilSec],
        });

        if (!state.txs[`submitBuy_${i}`]) {
          console.log(`Encrypting real Zama FHE bid #${i} (lots=${bidSpecs[i].lots}, tier=${bidSpecs[i].tier})...`);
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
          console.log(`Encrypted bid #${i} in ${Date.now() - t0}ms`);
          await sendTx(`submitBuy_${i}`, b, {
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
        const curState = Number(
          await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" })
        );
        if (curState >= 3) break;
        await sendTx(`clearStep_${s}`, deployer, {
          address: L,
          abi: launcherAbi,
          functionName: "clearStep",
          args: [1n],
          gas: 8_500_000n,
        });
      }

      const stAfterClear = Number(
        await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" })
      );
      if (stAfterClear === 3) {
        const hs = await pub.readContract({ address: L, abi: launcherAbi, functionName: "handles", args: [1n] });
        console.log(`Requesting Zama KMS public decryption for ${hs.length} clearing handles...`);
        await sleep(5_000);
        const dec = await sdk.decryption.decryptPublicValues([...hs], { timeout: 90_000 });
        await sendTx("settle", deployer, {
          address: L,
          abi: launcherAbi,
          functionName: "settle",
          args: [1n, dec.abiEncodedClearValues, dec.decryptionProof],
          gas: 3_000_000n,
        });
      }

      // 6. requestUnwrap -> Zama KMS publicDecrypt -> finalizeUnwrap
      const stAfterSettle = Number(
        await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" })
      );
      if (stAfterSettle === 4) {
        await sendTx("requestUnwrap", deployer, {
          address: L,
          abi: launcherAbi,
          functionName: "requestUnwrap",
          gas: 3_000_000n,
        });
      }

      const stAfterReq = Number(
        await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" })
      );
      if (stAfterReq === 5) {
        const reqId = await pub.readContract({ address: L, abi: launcherAbi, functionName: "requestId" });
        console.log(`Requesting Zama KMS public decryption for unwrap handle ${reqId}...`);
        await sleep(5_000);
        const uDec = await sdk.decryption.decryptPublicValues([reqId], { timeout: 90_000 });
        await sendTx("finalizeUnwrap", deployer, {
          address: L,
          abi: launcherAbi,
          functionName: "finalizeUnwrap",
          args: [uDec.decryptionProof],
          gas: 3_000_000n,
        });
      }

      // 7. execute(0x0) -> real official Flap Portal.launchTaxTokenV2!
      const stAfterUnwrap = Number(
        await pub.readContract({ address: L, abi: launcherAbi, functionName: "batchState" })
      );
      if (stAfterUnwrap === 6) {
        await sendTx("executeLaunchTaxTokenV2", deployer, {
          address: L,
          abi: launcherAbi,
          functionName: "execute",
          args: [ZERO_SALT],
          gas: 10_000_000n,
        });
      }

      // 8. Permissionless claims (batch 2 + batch 1)
      await sendTx("claim_0_1", deployer, {
        address: L,
        abi: launcherAbi,
        functionName: "claim",
        args: [[0n, 1n]],
        gas: 9_000_000n,
      });
      await sendTx("claim_2", deployer, {
        address: L,
        abi: launcherAbi,
        functionName: "claim",
        args: [[2n]],
        gas: 6_000_000n,
      });

      // 9. Read & record real on-chain verification metrics
      const [launchedToken, launchedPool, wrappedToken, clearingPriceWei, raisedWei, resTuple] = await Promise.all([
        pub.readContract({ address: L, abi: launcherAbi, functionName: "launchedToken" }),
        pub.readContract({ address: L, abi: launcherAbi, functionName: "launchedPool" }),
        pub.readContract({ address: L, abi: launcherAbi, functionName: "wrappedToken" }),
        pub.readContract({ address: L, abi: launcherAbi, functionName: "clearingPriceWei" }),
        pub.readContract({ address: L, abi: launcherAbi, functionName: "raisedWei" }),
        pub.readContract({ address: L, abi: launcherAbi, functionName: "result", args: [1n] }),
      ]);

      // Demonstrate WP-3 frontend flow on live chain: Buyer 0 confidentially transfers 10M cToken raw to Fresh Wallet B
      if (!state.txs.confidentialTransferToFreshB) {
        console.log(`Encrypting confidential transfer to fresh recipient ${freshRecipientB}...`);
        const transferRaw = 10_000_000n; // 10 whole tokens (rate 1e12 -> 10 * 1e6 raw)
        const encXfer = await sdk.encrypt(
          {
            values: [{ type: "euint64", value: transferRaw }],
            contractAddress: wrappedToken,
            userAddress: buyers[0].address,
          },
          { timeout: 120_000 }
        );
        await sendTx("confidentialTransferToFreshB", buyers[0], {
          address: wrappedToken,
          abi: confAbi,
          functionName: "confidentialTransfer",
          args: [freshRecipientB, encXfer.encryptedValues[0], encXfer.inputProof],
          gas: 5_000_000n,
        });
      }

      const [t0, reserves, lpTotal, lpDead] = await Promise.all([
        pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "token0" }),
        pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "getReserves" }),
        pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "totalSupply" }),
        pub.readContract({ address: launchedPool, abi: pairAbi, functionName: "balanceOf", args: [DEAD] }),
      ]);
      const poolTokRes = t0.toLowerCase() === launchedToken.toLowerCase() ? reserves[0] : reserves[1];
      const poolQuoteRes = t0.toLowerCase() === launchedToken.toLowerCase() ? reserves[1] : reserves[0];

      // Withdraw keeper bond + fee back to deployer before opening demo launcher
      await sendTx("withdrawCredits", deployer, {
        address: L,
        abi: launcherAbi,
        functionName: "withdraw",
        args: [deployer.address],
      });

      state.settledSummary = {
        launcher: L,
        quoteToken: TEST_USD_97,
        quoteWrapper: CUSD_ADDRESS,
        lockedSalt: state.settledSalt,
        launchedToken,
        launchedPool,
        wrappedToken,
        clearingTier: Number(resTuple[1]),
        clearingVolumeLots: Number(resTuple[2]),
        clearingPriceWei: clearingPriceWei.toString(),
        raisedWei: raisedWei.toString(),
        poolTokenReserveWei: poolTokRes.toString(),
        poolQuoteReserveWei: poolQuoteRes.toString(),
        lpTotalSupply: lpTotal.toString(),
        lpBurnedToDead: lpDead.toString(),
        freshRecipientB,
      };
      saveState();
      console.log("=== LIVE OFFICIAL FLAP PORTAL FHE LAUNCH COMPLETE ===");
      console.log(JSON.stringify(state.settledSummary, null, 2));
    } finally {
      sdk.dispose();
    }
  }

  // 10. Open a 40-day OPEN Demo Launcher for live browser wallet FHE bidding during judging
  if (!state.openDemoLauncher) {
    const countBefore = await pub.readContract({
      address: USD_FACTORY,
      abi: factoryAbi,
      functionName: "launcherCount",
    });
    const demoCfg = {
      name: "Firstcall Open Demo",
      symbol: "FCDM",
      meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
      supplyLots: 3_000n,
      tokensPerLot: 100_000n,
      basePriceRaw: 1_000_000n,
      stepBps: 300,
      window: 40n * 86400n, // 40 days — stays OPEN through entire hackathon & judging window
      deadline: 7n * 86400n,
      buyTaxRate: 300,
      sellTaxRate: 500,
      marketingBps: 5000,
    };
    await sendTx("createOpenDemoLauncher", deployer, {
      address: PORTAL_97,
      abi: portalAbi,
      functionName: "newLauncher",
      args: [USD_FACTORY, encodeFirstcallConfig(demoCfg)],
      value: creationFee,
    });
    state.openDemoLauncher = await pub.readContract({
      address: USD_FACTORY,
      abi: factoryAbi,
      functionName: "launchers",
      args: [countBefore],
    });
    const demoInfo = await pub.readContract({
      address: state.openDemoLauncher,
      abi: launcherAbi,
      functionName: "info",
      args: [1n],
    });
    state.openDemoCloseAt = Number(demoInfo[1]);
    state.openDemoLadderId = demoInfo[3];
    saveState();
    console.log(`Open 40-day Demo Launcher live: ${state.openDemoLauncher} (closeAt=${state.openDemoCloseAt})`);
  }

  const endBal = await pub.getBalance({ address: deployer.address });
  console.log(`Done! Remaining deployer balance: ${formatEther(endBal)} tBNB`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
