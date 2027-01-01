import { getContractAddress, parseAbi, toBytes, type Address, type Hex } from "viem";
import { FLAP_TESTNET_PORTAL, ZERO_HANDLE, getPublicTestnetClient } from "./chain97";

/**
 * Flap DirectTaxToken EIP-1167 clone implementation on BSC Testnet (Chain 97).
 * Matches `TOKEN_IMPL_97` in `test/FirstcallFork.t.sol` and `script/live-usd-launch.mjs`.
 */
export const FLAP_TOKEN_IMPL_97: Address = "0x7777c57ff7dc441c1715b2e36fa581c48B782222";

const PORTAL_SALT_ABI = parseAbi([
  "function getSaltLock(bytes32 salt) view returns (address owner, uint8 saltType, bool used)",
]);

export type SaltLockStatus =
  | "VALID_LOCKED"
  | "VALID_LOCKED_USED"
  | "UNLOCKED"
  | "INVALID_NON_7777"
  | "OWNER_MISMATCH"
  | "RPC_UNAVAILABLE";

export interface SaltVerificationResult {
  status: SaltLockStatus;
  lockedSalt: Hex;
  predictedToken: Address | null;
  endsWith7777: boolean;
  portalLockOwner: Address | null;
  portalLockUsed: boolean | null;
  creatorVetoClosed: boolean;
  summary: string;
}

/**
 * Deterministic CREATE2 address prediction matching Flap Portal's EIP-1167 minimal proxy deployment.
 */
export function predictFlapTokenAddress(
  salt: Hex,
  portal: Address = FLAP_TESTNET_PORTAL,
  tokenImpl: Address = FLAP_TOKEN_IMPL_97
): Address {
  const initCode =
    `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${tokenImpl.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3` as Hex;
  return getContractAddress({
    from: portal,
    salt: toBytes(salt),
    bytecode: initCode,
    opcode: "CREATE2",
  });
}

/**
 * Pure classifier for lockedSalt + Portal.getSaltLock(salt) responses (deterministic & unit-testable).
 */
export function evaluateSaltLock(params: {
  launcherAddress: Address;
  lockedSalt: Hex;
  portalLockOwner: Address | null;
  portalLockUsed: boolean | null;
  batchState?: number;
  portal?: Address;
  tokenImpl?: Address;
}): SaltVerificationResult {
  const { launcherAddress, lockedSalt, portalLockOwner, portalLockUsed, batchState } = params;

  if (!lockedSalt || lockedSalt.toLowerCase() === ZERO_HANDLE) {
    return {
      status: "UNLOCKED",
      lockedSalt: ZERO_HANDLE,
      predictedToken: null,
      endsWith7777: false,
      portalLockOwner: null,
      portalLockUsed: null,
      creatorVetoClosed: false,
      summary:
        "Launch salt is not locked yet. Until the creator calls lockSaltEarly(valid7777Salt), a post-clearing invalid salt lock could force execute() to revert and fall back to a 100% principal refund after deadline.",
    };
  }

  const predictedToken = predictFlapTokenAddress(
    lockedSalt,
    params.portal ?? FLAP_TESTNET_PORTAL,
    params.tokenImpl ?? FLAP_TOKEN_IMPL_97
  );
  const endsWith7777 = predictedToken.toLowerCase().endsWith("7777");

  if (!endsWith7777) {
    return {
      status: "INVALID_NON_7777",
      lockedSalt,
      predictedToken,
      endsWith7777: false,
      portalLockOwner,
      portalLockUsed,
      creatorVetoClosed: false,
      summary: `Locked salt predicts ${predictedToken}, which does NOT end in 0x7777. Flap Portal will reject execute(); funds remain safe and return 100% of escrowed principal after deadline via abort().`,
    };
  }

  if (portalLockOwner && portalLockOwner.toLowerCase() !== launcherAddress.toLowerCase()) {
    return {
      status: "OWNER_MISMATCH",
      lockedSalt,
      predictedToken,
      endsWith7777: true,
      portalLockOwner,
      portalLockUsed,
      creatorVetoClosed: false,
      summary: `Portal salt lock owner (${portalLockOwner}) does not match this Launcher (${launcherAddress}).`,
    };
  }

  const settled = batchState === 9;
  if (portalLockUsed === true) {
    return {
      status: "VALID_LOCKED_USED",
      lockedSalt,
      predictedToken,
      endsWith7777: true,
      portalLockOwner,
      portalLockUsed: true,
      creatorVetoClosed: true,
      summary: settled
        ? `Vanity 0x7777 salt was pre-locked and consumed by Portal to deploy ${predictedToken}.`
        : `Vanity 0x7777 salt (${predictedToken}) is already marked used on Portal.`,
    };
  }

  return {
    status: "VALID_LOCKED",
    lockedSalt,
    predictedToken,
    endsWith7777: true,
    portalLockOwner,
    portalLockUsed: false,
    creatorVetoClosed: true,
    summary: `Launch salt locked and verified: predicts ${predictedToken} (ends in 7777), owned by this Launcher on Flap Portal, and unused. Post-clearing creator veto path is permanently closed.`,
  };
}

/**
 * Live Chain-97 RPC validator reading Portal.getSaltLock(lockedSalt).
 * Uses the full HTTPS-443-first fallback RPC list unless a single `rpcUrl` is explicitly forced.
 */
export async function verifySaltLockOnChain(params: {
  launcherAddress: Address;
  lockedSalt: Hex;
  batchState?: number;
  rpcUrl?: string;
  rpcUrls?: readonly string[];
}): Promise<SaltVerificationResult> {
  if (!params.lockedSalt || params.lockedSalt.toLowerCase() === ZERO_HANDLE) {
    return evaluateSaltLock({
      launcherAddress: params.launcherAddress,
      lockedSalt: ZERO_HANDLE,
      portalLockOwner: null,
      portalLockUsed: null,
      batchState: params.batchState,
    });
  }
  try {
    const client = getPublicTestnetClient(params.rpcUrl, params.rpcUrls);
    const [owner, , used] = await client.readContract({
      address: FLAP_TESTNET_PORTAL,
      abi: PORTAL_SALT_ABI,
      functionName: "getSaltLock",
      args: [params.lockedSalt],
    });
    return evaluateSaltLock({
      launcherAddress: params.launcherAddress,
      lockedSalt: params.lockedSalt,
      portalLockOwner: owner,
      portalLockUsed: used,
      batchState: params.batchState,
    });
  } catch {
    const offline = evaluateSaltLock({
      launcherAddress: params.launcherAddress,
      lockedSalt: params.lockedSalt,
      portalLockOwner: null,
      portalLockUsed: null,
      batchState: params.batchState,
    });
    return {
      ...offline,
      status: offline.endsWith7777 ? "RPC_UNAVAILABLE" : offline.status,
      creatorVetoClosed: false,
      summary: offline.endsWith7777
        ? `Salt predicts ${offline.predictedToken} (ends in 7777), but live Portal.getSaltLock() could not be queried right now.`
        : offline.summary,
    };
  }
}
