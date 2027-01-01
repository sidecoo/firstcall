import { describe, expect, it, vi } from "vitest";
import { encodeAbiParameters, encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import {
  evaluateSaltLock,
  predictFlapTokenAddress,
  verifySaltLockOnChain,
} from "../engine/saltVerifier";
import {
  ARCHIVE_CHAIN_97_RPCS,
  classifyVerificationStatus,
  computeOpeningParityFromReserves,
  evaluateLiveVerificationInvariants,
  evaluateSubQuorumSettleProof,
  inspectSubQuorumSettleInput,
} from "../engine/verifyLaunch";
import { CHAIN_97_RPCS } from "../engine/chain97";
import {
  decodeSealedBidTicket,
  encodeSealedBidTicket,
  verifyTicketBinding,
  type SealedBidTicket,
} from "../engine/sealedTicket";
import {
  HERO_DEFAULT_BIDDERS,
  runFairLaunchComparison,
} from "../engine/sequentialMarket";
import { LIVE_DEPLOYMENT } from "../engine/data";

describe("v6 Salt Validator, Live Receipt Parity Math & Permutation Invariance", () => {
  it("predicts exact Chain-97 0x7777 vanity token addresses for both settled FCLV and open demo salts", () => {
    const settledSalt = LIVE_DEPLOYMENT.liveUsdPortalProof!.lockedSalt as Hex;
    const expectedFclv = LIVE_DEPLOYMENT.liveUsdPortalProof!.launchedToken as Address;
    expect(predictFlapTokenAddress(settledSalt).toLowerCase()).toBe(expectedFclv.toLowerCase());

    const openSalt = LIVE_DEPLOYMENT.openDemoSaltLock!.salt as Hex;
    const expectedOpen = LIVE_DEPLOYMENT.openDemoSaltLock!.predictedToken as Address;
    const predictedOpen = predictFlapTokenAddress(openSalt);
    expect(predictedOpen.toLowerCase()).toBe(expectedOpen.toLowerCase());
    expect(predictedOpen.toLowerCase().endsWith("7777")).toBe(true);
  });

  it("classifies unlocked, valid-locked, used-locked, non-7777 invalid, and owner-mismatch salt states", () => {
    const launcher = LIVE_DEPLOYMENT.liveUsdPortalProof!.openDemoLauncher as Address;
    const validSalt = LIVE_DEPLOYMENT.openDemoSaltLock!.salt as Hex;
    const zeroSalt = ("0x" + "00".repeat(32)) as Hex;

    // 1. Unlocked
    const unlocked = evaluateSaltLock({
      launcherAddress: launcher,
      lockedSalt: zeroSalt,
      portalLockOwner: null,
      portalLockUsed: null,
      batchState: 1,
    });
    expect(unlocked.status).toBe("UNLOCKED");
    expect(unlocked.creatorVetoClosed).toBe(false);

    // 2. Valid locked (unused, OPEN)
    const validOpen = evaluateSaltLock({
      launcherAddress: launcher,
      lockedSalt: validSalt,
      portalLockOwner: launcher,
      portalLockUsed: false,
      batchState: 1,
    });
    expect(validOpen.status).toBe("VALID_LOCKED");
    expect(validOpen.endsWith7777).toBe(true);
    expect(validOpen.creatorVetoClosed).toBe(true);

    // 3. Valid locked (used, SETTLED)
    const validUsed = evaluateSaltLock({
      launcherAddress: launcher,
      lockedSalt: validSalt,
      portalLockOwner: launcher,
      portalLockUsed: true,
      batchState: 9,
    });
    expect(validUsed.status).toBe("VALID_LOCKED_USED");
    expect(validUsed.creatorVetoClosed).toBe(true);

    // 4. Invalid non-7777 salt (creator veto attempt)
    const badSalt = ("0x" + "11".repeat(32)) as Hex;
    const invalid = evaluateSaltLock({
      launcherAddress: launcher,
      lockedSalt: badSalt,
      portalLockOwner: launcher,
      portalLockUsed: false,
      batchState: 6,
    });
    expect(invalid.status).toBe("INVALID_NON_7777");
    expect(invalid.endsWith7777).toBe(false);
    expect(invalid.creatorVetoClosed).toBe(false);

    // 5. Portal lock owner mismatch
    const mismatch = evaluateSaltLock({
      launcherAddress: launcher,
      lockedSalt: validSalt,
      portalLockOwner: "0x000000000000000000000000000000000000dEaD",
      portalLockUsed: false,
      batchState: 1,
    });
    expect(mismatch.status).toBe("OWNER_MISMATCH");
    expect(mismatch.creatorVetoClosed).toBe(false);
  });

  it("computes exact integer clearing-to-pool parity for both token0/token1 orientations and catches tampered reserves", () => {
    const token = "0x8807C62935c2C4B854da9B77Eb1208488e177777" as Address;
    const quote = "0x190C989D5665a0e404B444b53CAE9AbCfb600157" as Address;
    const tokRes = 300_000_000n * 10n ** 18n;
    const quoteRes = 3_477_819n * 10n ** 15n;
    const clearingPriceWei = 1_159_273_000_000_000_000n;
    const supplyLots = 3_000n;

    // Case A: token0 == quote (actual FCLV V2 pool order)
    const normal = computeOpeningParityFromReserves({
      tokenAddress: token,
      token0: quote,
      reserve0: quoteRes,
      reserve1: tokRes,
      clearingPriceWei,
      supplyLots,
      poolTokenWei: tokRes,
    });
    expect(normal.exactParity).toBe(true);
    expect(normal.spreadPerLotWei).toBe(0n);
    expect(normal.crossProductResidual).toBe(0n);

    // Case B: reversed token0 == token
    const reversed = computeOpeningParityFromReserves({
      tokenAddress: token,
      token0: token,
      reserve0: tokRes,
      reserve1: quoteRes,
      clearingPriceWei,
      supplyLots,
      poolTokenWei: tokRes,
    });
    expect(reversed.exactParity).toBe(true);
    expect(reversed.spreadPerLotWei).toBe(0n);

    // Case C: deliberately tampered quote reserve (+1 wei/lot) MUST fail parity check
    const tampered = computeOpeningParityFromReserves({
      tokenAddress: token,
      token0: quote,
      reserve0: quoteRes + 3_000n,
      reserve1: tokRes,
      clearingPriceWei,
      supplyLots,
      poolTokenWei: tokRes,
    });
    expect(tampered.exactParity).toBe(false);
    expect(tampered.spreadPerLotWei).toBe(1n);
    expect(tampered.crossProductResidual).toBeGreaterThan(0n);
  });

  it("verifies 160-byte all-zero settle() cleartexts and rejects non-zero cleartexts", () => {
    const settleAbi = parseAbi(["function settle(uint64 id, bytes cleartexts, bytes proof)"]);
    const allZero = encodeAbiParameters(
      [{ type: "bool" }, { type: "uint8" }, { type: "uint64" }, { type: "uint64" }, { type: "uint64" }],
      [false, 0, 0n, 0n, 0n]
    );
    const nonZero = encodeAbiParameters(
      [{ type: "bool" }, { type: "uint8" }, { type: "uint64" }, { type: "uint64" }, { type: "uint64" }],
      [true, 5, 3000n, 1500n, 3600n]
    );

    const zeroCall = encodeFunctionData({
      abi: settleAbi,
      functionName: "settle",
      args: [1n, allZero, "0x1234"],
    });
    const nonZeroCall = encodeFunctionData({
      abi: settleAbi,
      functionName: "settle",
      args: [1n, nonZero, "0x1234"],
    });

    expect(inspectSubQuorumSettleInput(zeroCall)).toEqual({
      cleartextsBytes: 160,
      allZeroCleartexts: true,
    });
    expect(inspectSubQuorumSettleInput(nonZeroCall)).toEqual({
      cleartextsBytes: 160,
      allZeroCleartexts: false,
    });
  });

  it("preserves identical Firstcall uniform clearing price p* across arrival-order permutations while sequential pricing shifts", () => {
    const baseline = runFairLaunchComparison(HERO_DEFAULT_BIDDERS);
    const botFirst = runFairLaunchComparison([
      HERO_DEFAULT_BIDDERS[3]!,
      HERO_DEFAULT_BIDDERS[0]!,
      HERO_DEFAULT_BIDDERS[1]!,
      HERO_DEFAULT_BIDDERS[2]!,
    ]);
    const reversed = runFairLaunchComparison([...HERO_DEFAULT_BIDDERS].reverse());

    expect(baseline.firstcall.clearingPriceRaw).toBe(botFirst.firstcall.clearingPriceRaw);
    expect(baseline.firstcall.clearingPriceRaw).toBe(reversed.firstcall.clearingPriceRaw);
    expect(baseline.firstcall.spreadWei).toBe(0n);
    expect(botFirst.sequential.lateBuyerPremiumPct).toBeGreaterThan(20);
  });

  it("rejects OWNER_MISMATCH salt locks and wrong execute/settle targets in aggregate verification invariants", () => {
    const settledLauncher = LIVE_DEPLOYMENT.liveUsdPortalProof!.settledLauncher as Address;
    const validSalt = LIVE_DEPLOYMENT.liveUsdPortalProof!.lockedSalt as Hex;
    const token = LIVE_DEPLOYMENT.liveUsdPortalProof!.launchedToken as Address;
    const quote = LIVE_DEPLOYMENT.liveUsdPortalProof!.quoteToken as Address;
    const tokRes = 300_000_000n * 10n ** 18n;
    const quoteRes = 3_477_819n * 10n ** 15n;
    const parity = computeOpeningParityFromReserves({
      tokenAddress: token,
      token0: quote,
      reserve0: quoteRes,
      reserve1: tokRes,
      clearingPriceWei: 1_159_273_000_000_000_000n,
      supplyLots: 3_000n,
      poolTokenWei: tokRes,
    });

    const validSaltCheck = evaluateSaltLock({
      launcherAddress: settledLauncher,
      lockedSalt: validSalt,
      portalLockOwner: settledLauncher,
      portalLockUsed: true,
      batchState: 9,
    });

    const ownerMismatchSaltCheck = evaluateSaltLock({
      launcherAddress: settledLauncher,
      lockedSalt: validSalt,
      portalLockOwner: "0x000000000000000000000000000000000000dEaD",
      portalLockUsed: true,
      batchState: 9,
    });
    expect(ownerMismatchSaltCheck.endsWith7777).toBe(true);
    expect(ownerMismatchSaltCheck.status).toBe("OWNER_MISMATCH");

    // Baseline valid case passes
    expect(
      evaluateLiveVerificationInvariants({
        factoryBound: true,
        settledLauncher,
        executeReceiptStatus: "0x1",
        executeReceiptTo: settledLauncher,
        settleReceiptStatus: "success",
        settleReceiptTo: settledLauncher,
        parity,
        lpToDeadWei: 1000n,
        lpOtherWei: 0n,
        saltCheck: validSaltCheck,
        taxDispatchVerified: true,
        subQuorumVerified: true,
      })
    ).toBe(true);

    // Negative counterexample 1: OWNER_MISMATCH must FAIL even when salt ends with 7777
    expect(
      evaluateLiveVerificationInvariants({
        factoryBound: true,
        settledLauncher,
        executeReceiptStatus: "0x1",
        executeReceiptTo: settledLauncher,
        settleReceiptStatus: "0x1",
        settleReceiptTo: settledLauncher,
        parity,
        lpToDeadWei: 1000n,
        lpOtherWei: 0n,
        saltCheck: ownerMismatchSaltCheck,
        taxDispatchVerified: true,
        subQuorumVerified: true,
      })
    ).toBe(false);

    // Negative counterexample 2: execute receipt targeting a different address must FAIL
    expect(
      evaluateLiveVerificationInvariants({
        factoryBound: true,
        settledLauncher,
        executeReceiptStatus: "0x1",
        executeReceiptTo: "0x000000000000000000000000000000000000dEaD",
        settleReceiptStatus: "0x1",
        settleReceiptTo: settledLauncher,
        parity,
        lpToDeadWei: 1000n,
        lpOtherWei: 0n,
        saltCheck: validSaltCheck,
        taxDispatchVerified: true,
        subQuorumVerified: true,
      })
    ).toBe(false);
  });

  it("rejects reverted or wrong-target sub-quorum settle() receipts even with 160-byte all-zero calldata", () => {
    const subLauncher = LIVE_DEPLOYMENT.subQuorumFailProof!.launcher as Address;
    const settleAbi = parseAbi(["function settle(uint64 id, bytes cleartexts, bytes proof)"]);
    const allZero = encodeAbiParameters(
      [{ type: "bool" }, { type: "uint8" }, { type: "uint64" }, { type: "uint64" }, { type: "uint64" }],
      [false, 0, 0n, 0n, 0n]
    );
    const zeroCall = encodeFunctionData({
      abi: settleAbi,
      functionName: "settle",
      args: [1n, allZero, "0x1234"],
    });

    // Valid 0x1 status & matching target passes
    const valid = evaluateSubQuorumSettleProof({
      expectedLauncher: subLauncher,
      txTo: subLauncher,
      receiptStatus: "0x1",
      inputData: zeroCall,
      stateCode: 8,
      clearingPriceWei: 0n,
      raisedWei: 0n,
    });
    expect(valid.verified).toBe(true);
    expect(valid.txSucceeded).toBe(true);
    expect(valid.targetMatchesLauncher).toBe(true);

    // Negative counterexample 1: reverted receipt status ("0x0" / "reverted") MUST fail
    const reverted = evaluateSubQuorumSettleProof({
      expectedLauncher: subLauncher,
      txTo: subLauncher,
      receiptStatus: "0x0",
      inputData: zeroCall,
      stateCode: 8,
      clearingPriceWei: 0n,
      raisedWei: 0n,
    });
    expect(reverted.txSucceeded).toBe(false);
    expect(reverted.verified).toBe(false);

    // Negative counterexample 2: settle() sent to a different contract MUST fail
    const wrongTarget = evaluateSubQuorumSettleProof({
      expectedLauncher: subLauncher,
      txTo: "0x000000000000000000000000000000000000dEaD",
      receiptStatus: "0x1",
      inputData: zeroCall,
      stateCode: 8,
      clearingPriceWei: 0n,
      raisedWei: 0n,
    });
    expect(wrongTarget.targetMatchesLauncher).toBe(false);
    expect(wrongTarget.verified).toBe(false);
  });

  it("places HTTPS-443 RPC first, falls back cleanly when first RPC returns blocked HTML, and classifies RPC_UNAVAILABLE as unreachable (never mismatch)", async () => {
    // 1. Standard port 443 endpoint must be first in both lists (avoids :8545 firewall/AdGuard blocks)
    expect(ARCHIVE_CHAIN_97_RPCS[0]).toBe("https://bsc-testnet.bnbchain.org");
    expect(CHAIN_97_RPCS[0]).toBe("https://bsc-testnet.bnbchain.org");

    // 2. RPC_UNAVAILABLE must ALWAYS classify as "unreachable", NEVER "mismatch"
    expect(
      classifyVerificationStatus({ allVerified: false, saltStatus: "RPC_UNAVAILABLE" }).status
    ).toBe("unreachable");
    expect(
      classifyVerificationStatus({
        allVerified: false,
        saltStatus: "VALID_LOCKED_USED",
        bnbSaltStatus: "RPC_UNAVAILABLE",
      }).status
    ).toBe("unreachable");
    expect(
      classifyVerificationStatus({ allVerified: false, saltStatus: "OWNER_MISMATCH" }).status
    ).toBe("mismatch");

    // 3. Simulate first RPC returning blocked HTML page while second RPC succeeds (using real Chain-97 RPC URLs)
    const settledLauncher = LIVE_DEPLOYMENT.liveUsdPortalProof!.settledLauncher as Address;
    const settledSalt = LIVE_DEPLOYMENT.liveUsdPortalProof!.lockedSalt as Hex;
    const encodedGetSaltLock = encodeAbiParameters(
      [{ type: "address" }, { type: "uint8" }, { type: "bool" }],
      [settledLauncher, 0, true]
    );
    const encodedMulticall3 = encodeAbiParameters(
      [
        {
          type: "tuple[]",
          components: [
            { name: "success", type: "bool" },
            { name: "returnData", type: "bytes" },
          ],
        },
      ],
      [[{ success: true, returnData: encodedGetSaltLock }]]
    );
    const blockedSeedRpc = ARCHIVE_CHAIN_97_RPCS[1]; // :8545 seed simulated as blocked HTML
    const healthyHttpsRpc = ARCHIVE_CHAIN_97_RPCS[0]; // HTTPS 443 fallback

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith(blockedSeedRpc)) {
        return new Response("<!doctype html><html><body>403 Blocked by AdGuard</body></html>", {
          status: 403,
          headers: { "content-type": "text/html" },
        });
      }
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      const reqBody = JSON.parse(rawBody);
      const mkRes = (item: { id?: number; params?: Array<{ to?: string }> }) => {
        const toAddr = item.params?.[0]?.to?.toLowerCase() ?? "";
        const result = toAddr === "0xca11bde05977b3631167028862be2a173976ca11" ? encodedMulticall3 : encodedGetSaltLock;
        return {
          jsonrpc: "2.0",
          id: item.id ?? 1,
          result,
        };
      };
      const payload = Array.isArray(reqBody) ? reqBody.map(mkRes) : mkRes(reqBody);
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", mockFetch);

    try {
      const res = await verifySaltLockOnChain({
        launcherAddress: settledLauncher,
        lockedSalt: settledSalt,
        batchState: 9,
        rpcUrls: [blockedSeedRpc, healthyHttpsRpc],
      });
      expect(res.status).toBe("VALID_LOCKED_USED");
      expect(res.endsWith7777).toBe(true);
      expect(res.creatorVetoClosed).toBe(true);
      expect(mockFetch.mock.calls.length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("encodes, decodes, and enforces wallet/launcher binding on FC1 Sealed Bid Tickets", () => {
    const sample: SealedBidTicket = {
      v: 1,
      chainId: 97,
      launcher: "0xA2Bb9bf629D193B272c3Df1e759278Da402A6749",
      bidder: "0x83dCEFE4403086d2B2b0D8E9cE9F642D189B4eF9",
      ladderId: ("0x" + "ab".repeat(32)) as Hex,
      qHandle: ("0x" + "12".repeat(32)) as Hex,
      lHandle: ("0x" + "34".repeat(32)) as Hex,
      proof: "0xdeadbeef01020304",
      requiredEscrowWei: "298512750000000000000",
      createdAtSec: 1767270000,
    };

    const encoded = encodeSealedBidTicket(sample);
    expect(encoded.startsWith("FC1:")).toBe(true);
    const decoded = decodeSealedBidTicket(encoded);
    expect(decoded).toEqual(sample);

    expect(verifyTicketBinding(decoded, sample.launcher, sample.bidder).ok).toBe(true);
    // Replay from a different wallet MUST be rejected
    expect(
      verifyTicketBinding(decoded, sample.launcher, "0x000000000000000000000000000000000000dEaD").ok
    ).toBe(false);
    // Wrong launcher MUST be rejected
    expect(
      verifyTicketBinding(decoded, "0xc0Df8A16E33711C6443CD0557224C721eb821E9E", sample.bidder).ok
    ).toBe(false);
  });
});
