import { isAddress, type Address, type Hex } from "viem";
import { CHAIN_97_ID } from "./chain97";

export const SEALED_TICKET_PREFIX = "FC1:";
const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;
const PROOF_HEX_RE = /^0x(?:[0-9a-fA-F]{2})+$/;

/**
 * Wallet-and-launcher-bound Zama FHE Sealed Bid Ticket.
 * Contains ONLY ciphertext handles + shared ZKPoK inputProof (zero plaintext q or L).
 * Bound cryptographically to `(launcher, bidder)` by Zama fhEVM input verification so no third party
 * can replay or front-run the ticket from another wallet.
 */
export interface SealedBidTicket {
  v: 1;
  chainId: 97;
  launcher: Address;
  bidder: Address;
  ladderId: Hex;
  qHandle: Hex;
  lHandle: Hex;
  proof: Hex;
  requiredEscrowWei: string;
  createdAtSec: number;
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (encoded.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeSealedBidTicket(ticket: SealedBidTicket): string {
  validateSealedBidTicketObject(ticket);
  return `${SEALED_TICKET_PREFIX}${toBase64Url(JSON.stringify(ticket))}`;
}

export function validateSealedBidTicketObject(raw: unknown): SealedBidTicket {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Sealed Bid Ticket must be a JSON object or FC1:... encoded string.");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1) throw new Error("Unsupported Sealed Bid Ticket version (expected v=1).");
  if (obj.chainId !== CHAIN_97_ID) {
    throw new Error(`Ticket targets chain ${String(obj.chainId)}, expected BSC Testnet (97).`);
  }
  if (typeof obj.launcher !== "string" || !isAddress(obj.launcher)) {
    throw new Error("Invalid launcher address inside Sealed Bid Ticket.");
  }
  if (typeof obj.bidder !== "string" || !isAddress(obj.bidder)) {
    throw new Error("Invalid bidder wallet address inside Sealed Bid Ticket.");
  }
  if (typeof obj.ladderId !== "string" || !BYTES32_RE.test(obj.ladderId)) {
    throw new Error("Invalid bytes32 ladderId inside Sealed Bid Ticket.");
  }
  if (typeof obj.qHandle !== "string" || !BYTES32_RE.test(obj.qHandle) || /^0x0+$/.test(obj.qHandle)) {
    throw new Error("Invalid encrypted quantity handle (qHandle).");
  }
  if (typeof obj.lHandle !== "string" || !BYTES32_RE.test(obj.lHandle) || /^0x0+$/.test(obj.lHandle)) {
    throw new Error("Invalid encrypted limit tier handle (lHandle).");
  }
  if (typeof obj.proof !== "string" || !PROOF_HEX_RE.test(obj.proof) || obj.proof.length < 10) {
    throw new Error("Invalid or empty Zama inputProof inside Sealed Bid Ticket.");
  }
  const requiredEscrowWei =
    typeof obj.requiredEscrowWei === "string" && /^[0-9]+$/.test(obj.requiredEscrowWei)
      ? obj.requiredEscrowWei
      : "0";
  const createdAtSec = typeof obj.createdAtSec === "number" && Number.isFinite(obj.createdAtSec) ? obj.createdAtSec : 0;

  return {
    v: 1,
    chainId: 97,
    launcher: obj.launcher as Address,
    bidder: obj.bidder as Address,
    ladderId: obj.ladderId as Hex,
    qHandle: obj.qHandle as Hex,
    lHandle: obj.lHandle as Hex,
    proof: obj.proof as Hex,
    requiredEscrowWei,
    createdAtSec,
  };
}

export function decodeSealedBidTicket(input: string): SealedBidTicket {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Paste a Sealed Bid Ticket (FC1:... or JSON) generated at firstcall.sidecoo.com/seal.");
  }
  let jsonText = trimmed;
  if (trimmed.startsWith(SEALED_TICKET_PREFIX)) {
    try {
      jsonText = fromBase64Url(trimmed.slice(SEALED_TICKET_PREFIX.length).trim());
    } catch {
      throw new Error("Malformed FC1 base64url ticket string.");
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Sealed Bid Ticket is not valid JSON or FC1:... payload.");
  }
  return validateSealedBidTicketObject(parsed);
}

export function verifyTicketBinding(
  ticket: SealedBidTicket,
  expectedLauncher: Address,
  connectedWallet: Address | null
): { ok: boolean; reason: string | null } {
  if (ticket.launcher.toLowerCase() !== expectedLauncher.toLowerCase()) {
    return {
      ok: false,
      reason: `Ticket is bound to launcher ${ticket.launcher}, not ${expectedLauncher}.`,
    };
  }
  if (connectedWallet && ticket.bidder.toLowerCase() !== connectedWallet.toLowerCase()) {
    return {
      ok: false,
      reason: `Ticket is bound to wallet ${ticket.bidder}, but connected wallet is ${connectedWallet}. Re-seal for your connected address (tickets cannot be replayed by another wallet).`,
    };
  }
  return { ok: true, reason: null };
}
