#!/usr/bin/env node
/**
 * Firstcall v6 Live Chain-97 Proof & Hardening Script (zero contract redeployment):
 *   1. Pre-lock a valid 0x7777 vanity salt on the live 40-day OPEN Demo Launcher (0xA2Bb...6749)
 *      via creator lockSaltEarly(salt) (0 msg.value, uses existing saltFeeReserve), closing the
 *      post-clearing salt-veto vector on the interactive demo.
 *   2. Execute a live disclose(0, auditor) tx on settled Launcher 0xc0Df...1E9E from order #0 owner
 *      and verify Zama fhEVM ACL persistAllowed(handle, auditor) == true vs unauthorized == false.
 *   3. Inspect real live Chain-97 submitBuy receipts across settled, sub-quorum, and open launchers
 *      to record exact on-chain Gas & Event Log topology for docs/SIDE-CHANNEL-AUDIT.md.
 *
 * Usage:
 *   DEPLOYER_KEY=0x... node script/live-v6-proofs.mjs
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
const zamaChainsPkg = await importWeb("@zama-fhe/sdk/chains");

const {
  createPublicClient,
  createWalletClient,
  fallback,
  formatEther,
  getContractAddress,
  http,
  keccak256,
  parseAbi,
  toBytes,
} = viem;
const { privateKeyToAccount } = viemAccounts;
const { bscTestnet } = viemChains;
const { bscTestnet: bscTestnetFhe } = zamaChainsPkg;

const PORTAL_97 = "0x000042108465206185A077Edc3F3fd2b49060000";
const TOKEN_IMPL_97 = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";
const SETTLED_LAUNCHER = "0xc0Df8A16E33711C6443CD0557224C721eb821E9E";
const OPEN_DEMO_LAUNCHER = "0xA2Bb9bf629D193B272c3Df1e759278Da402A6749";
const ZERO_SALT = "0x0000000000000000000000000000000000000000000000000000000000000000";
const ACL_97 = bscTestnetFhe.aclContractAddress;

const rawKey = (process.env.DEPLOYER_KEY || "").trim();
if (!rawKey) {
  console.error("Missing required env var: DEPLOYER_KEY");
  process.exit(1);
}
const deployerKey = rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`;
const deployer = privateKeyToAccount(deployerKey);
const buyer0 = privateKeyToAccount(keccak256(toBytes(`${deployerKey}:firstcall-v2-buyer:0`)));
const auditor = privateKeyToAccount(keccak256(toBytes(`${deployerKey}:firstcall-v6-auditor`)));
const unauthorized = privateKeyToAccount(keccak256(toBytes(`${deployerKey}:firstcall-v6-unauthorized`)));

const RPCS = [
  process.env.BSC_TESTNET_RPC || "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://bsc-testnet.bnbchain.org",
  "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
];

const transport = fallback(RPCS.map((u) => http(u, { timeout: 25_000, retryCount: 2 })));
const pub = createPublicClient({ chain: bscTestnet, transport });
const wallet = (acct) => createWalletClient({ account: acct, chain: bscTestnet, transport });

const portalAbi = parseAbi([
  "function getSaltLock(bytes32) view returns (address,uint8,bool)",
]);

const launcherAbi = parseAbi([
  "function lockedSalt() view returns (bytes32)",
  "function saltFeeReserve() view returns (uint256)",
  "function lockSaltEarly(bytes32 salt) payable",
  "function disclose(uint256 id, address viewer)",
  "function receipt(uint256 id) view returns ((address owner,uint64 batch,bool buy,bool claimed,bytes32 limit,bytes32 requested,bytes32 q,bytes32 need,bytes32 escrow,bytes32 fill,bytes32 delivered,bytes32 payment,bytes32 refund,bytes32 baseDebt,bytes32 quoteDebt))",
]);

const aclAbi = parseAbi([
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
]);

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

async function main() {
  const deployPath = path.join(repoRoot, "deployments", "bsc-testnet-97.json");
  const deployJson = JSON.parse(fs.readFileSync(deployPath, "utf8"));
  const out = {
    executedAt: new Date().toISOString(),
    aclContract: ACL_97,
    openDemoSaltLock: {},
    discloseAclProof: {},
    liveSubmitBuyReceipts: [],
  };

  console.log(`Deployer: ${deployer.address} (${formatEther(await pub.getBalance({ address: deployer.address }))} tBNB)`);
  console.log(`Buyer #0: ${buyer0.address} (${formatEther(await pub.getBalance({ address: buyer0.address }))} tBNB)`);
  console.log(`Zama ACL (Chain 97): ${ACL_97}`);

  // 1. Pre-lock valid 0x7777 vanity salt on 40-day OPEN Demo Launcher (0xA2Bb...6749)
  let openSalt = await pub.readContract({
    address: OPEN_DEMO_LAUNCHER,
    abi: launcherAbi,
    functionName: "lockedSalt",
  });
  let openLockTx = deployJson.openDemoSaltLock?.txHash || "0x4ebba12772ea79d5f9045f661b08eaf242277eae0a63b38a6be5df64ae02f9f9";
  if (openSalt === ZERO_SALT) {
    const mined = mine7777Salt("firstcall-v6-open-demo-7777");
    console.log(`Mined 0x7777 salt for OPEN Demo: ${mined.salt} -> ${mined.predicted}`);
    const gasPrice = await pub.getGasPrice();
    const hash = await wallet(deployer).writeContract({
      address: OPEN_DEMO_LAUNCHER,
      abi: launcherAbi,
      functionName: "lockSaltEarly",
      args: [mined.salt],
      value: 0n,
      gasPrice: gasPrice < 100_000_000n ? 100_000_000n : gasPrice,
    });
    console.log(`[tx] openDemo lockSaltEarly: ${hash}`);
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (rc.status !== "success") throw new Error(`openDemo lockSaltEarly reverted (${hash})`);
    openSalt = mined.salt;
    openLockTx = hash;
    console.log(`[ok] openDemo lockSaltEarly block=${rc.blockNumber} gasUsed=${rc.gasUsed}`);
  } else {
    console.log(`[skip] OPEN Demo already has lockedSalt: ${openSalt}`);
  }

  const predictedOpen = predictFlapTokenAddress(openSalt);
  const [lockOwner, lockType, lockUsed] = await pub.readContract({
    address: PORTAL_97,
    abi: portalAbi,
    functionName: "getSaltLock",
    args: [openSalt],
  });
  out.openDemoSaltLock = {
    launcher: OPEN_DEMO_LAUNCHER,
    salt: openSalt,
    predictedToken: predictedOpen,
    endsWith7777: predictedOpen.toLowerCase().endsWith("7777"),
    portalLockOwner: lockOwner,
    portalLockType: Number(lockType),
    portalLockUsed: lockUsed,
    txHash: openLockTx,
  };
  console.log("OPEN Demo Salt Lock Verified:", out.openDemoSaltLock);

  // 2. Live disclose(0, auditor) + positive & negative ACL proof on settled Launcher 0xc0Df...1E9E
  const r0 = await pub.readContract({
    address: SETTLED_LAUNCHER,
    abi: launcherAbi,
    functionName: "receipt",
    args: [0n],
  });
  const escrowHandle = r0.escrow;
  const deliveredHandle = r0.delivered;
  const alreadyAllowed = await pub.readContract({
    address: ACL_97,
    abi: aclAbi,
    functionName: "persistAllowed",
    args: [deliveredHandle, auditor.address],
  });

  let discloseTx = deployJson.discloseAclProof?.txHash || "0xe70ff5bcdfe3251fa3b1d0a20276e5cc9c8b4221d05121c4f6791a664ddc1385";
  if (!alreadyAllowed) {
    const gasPrice = await pub.getGasPrice();
    const hash = await wallet(buyer0).writeContract({
      address: SETTLED_LAUNCHER,
      abi: launcherAbi,
      functionName: "disclose",
      args: [0n, auditor.address],
      gasPrice: gasPrice < 100_000_000n ? 100_000_000n : gasPrice,
    });
    console.log(`[tx] disclose(0, auditor): ${hash}`);
    const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (rc.status !== "success") throw new Error(`disclose reverted (${hash})`);
    discloseTx = hash;
    console.log(`[ok] disclose block=${rc.blockNumber} gasUsed=${rc.gasUsed}`);
  } else {
    console.log("[skip] Auditor already has ACL on order #0");
  }

  const [auditorEscrow, auditorDelivered, unauthEscrow, unauthDelivered] = await Promise.all([
    pub.readContract({ address: ACL_97, abi: aclAbi, functionName: "persistAllowed", args: [escrowHandle, auditor.address] }),
    pub.readContract({ address: ACL_97, abi: aclAbi, functionName: "persistAllowed", args: [deliveredHandle, auditor.address] }),
    pub.readContract({ address: ACL_97, abi: aclAbi, functionName: "persistAllowed", args: [escrowHandle, unauthorized.address] }),
    pub.readContract({ address: ACL_97, abi: aclAbi, functionName: "persistAllowed", args: [deliveredHandle, unauthorized.address] }),
  ]);

  out.discloseAclProof = {
    launcher: SETTLED_LAUNCHER,
    orderId: 0,
    owner: r0.owner,
    auditor: auditor.address,
    unauthorizedProbe: unauthorized.address,
    aclContract: ACL_97,
    escrowHandle,
    deliveredHandle,
    txHash: discloseTx,
    auditorEscrowAllowed: auditorEscrow,
    auditorDeliveredAllowed: auditorDelivered,
    unauthorizedEscrowAllowed: unauthEscrow,
    unauthorizedDeliveredAllowed: unauthDelivered,
  };
  console.log("Live disclose() ACL Proof:", out.discloseAclProof);

  // 3. Measure exact live Chain-97 submitBuy gas & event log topology across all 7 recorded live bids
  const liveBidHashes = [
    ["Settled FCLV · Bid #0 (first slot, cold)", deployJson.liveUsdPortalProof.txs.submitBuy_0],
    ["Settled FCLV · Bid #1 (warm)", deployJson.liveUsdPortalProof.txs.submitBuy_1],
    ["Settled FCLV · Bid #2 (warm)", deployJson.liveUsdPortalProof.txs.submitBuy_2],
    ["Sub-Quorum Abort · Bid #0 (first slot, cold)", deployJson.subQuorumFailProof.txs.submitBuy_0],
    ["Sub-Quorum Abort · Bid #1 (warm)", deployJson.subQuorumFailProof.txs.submitBuy_1],
    ["40-Day Open Demo · Seed #0 (first slot, cold)", deployJson.liveUsdPortalProof.txs.openDemoTeamSeedBid_0],
    ["40-Day Open Demo · Seed #1 (warm)", deployJson.liveUsdPortalProof.txs.openDemoTeamSeedBid_1],
  ];

  for (const [label, txHash] of liveBidHashes) {
    const rc = await pub.getTransactionReceipt({ hash: txHash });
    const topics0 = rc.logs.map((lg) => lg.topics[0]);
    out.liveSubmitBuyReceipts.push({
      label,
      txHash,
      blockNumber: Number(rc.blockNumber),
      gasUsed: Number(rc.gasUsed),
      logCount: rc.logs.length,
      topic0Fingerprint: keccak256(toBytes(topics0.join(","))),
    });
  }
  console.table(out.liveSubmitBuyReceipts.map(({ label, blockNumber, gasUsed, logCount, topic0Fingerprint }) => ({
    label,
    blockNumber,
    gasUsed,
    logCount,
    topicFp: topic0Fingerprint.slice(0, 12),
  })));

  // Persist into deployments/bsc-testnet-97.json
  deployJson.openDemoSaltLock = out.openDemoSaltLock;
  deployJson.discloseAclProof = out.discloseAclProof;
  deployJson.liveSideChannelReceipts = out.liveSubmitBuyReceipts;
  fs.writeFileSync(deployPath, JSON.stringify(deployJson, null, 2) + "\n");
  console.log("Updated deployments/bsc-testnet-97.json successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
