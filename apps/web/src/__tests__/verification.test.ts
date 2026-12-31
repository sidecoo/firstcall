import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import {
  evaluateSaltLock,
  predictFlapTokenAddress,
} from "../engine/saltVerifier";
import {
  computeOpeningParityFromReserves,
  evaluateLiveVerificationInvariants,
  evaluateSubQuorumSettleProof,
  inspectSubQuorumSettleInput,
} from "../engine/verifyLaunch";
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
});
