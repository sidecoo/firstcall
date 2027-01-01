import { useEffect, useState } from "react";
import {
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  fallback,
  formatEther,
  http,
  isAddress,
  keccak256,
  parseEther,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import {
  CHAIN_97_RPCS,
  CUSD_97,
  EXPLORER_BASE,
  FIRSTCALL_FACTORY_MINI_ABI,
  FIRSTCALL_LAUNCHER_ABI,
  FLAP_PORTAL_MINI_ABI,
  FLAP_TESTNET_PORTAL,
  FLAP_TESTNET_USD,
  QUOTE_RATE,
  USD_FACTORY_97,
  ZERO_HANDLE,
  buildApproveQuoteTx,
  buildClaimOrdersTx,
  buildMintTestUsdTx,
  buildSetOperatorTx,
  buildSubmitBuyTx,
  buildWrapQuoteTx,
  getPublicTestnetClient,
  readLiveLauncherSnapshot,
  sendPreparedTransaction,
  type WalletSession,
} from "../engine/chain97";
import { getOrInitializeBrowserFheSession, type BrowserFheSession } from "../engine/fheBrowser";
import { LIVE_DEPLOYMENT } from "../engine/data";
import { predictFlapTokenAddress } from "../engine/saltVerifier";

interface MiniAuctionPanelProps {
  wallet: WalletSession | null;
  fheSession: BrowserFheSession | null;
  onSessionReady: (session: BrowserFheSession) => void;
  onConnectWallet: () => void;
}

interface DecryptedOrderView {
  launcher: Address;
  orderId: number;
  owner: Address;
  fillHandle: Hex;
  deliveredHandle: Hex;
  refundHandle: Hex;
  decryptedFillLots: bigint;
  decryptedDeliveredRaw: bigint;
  decryptedPaymentRaw: bigint;
  decryptedRefundRaw: bigint;
}

function shortHex(hex: string, head = 8, tail = 6): string {
  if (!hex || hex.length <= head + tail + 3) return hex;
  return `${hex.slice(0, head)}...${hex.slice(-tail)}`;
}

function mine7777SaltQuick(seed: string): { salt: Hex; predicted: Address } {
  for (let i = 0; i < 400_000; i++) {
    const salt = keccak256(toBytes(`${seed}:${i}`));
    const predicted = predictFlapTokenAddress(salt);
    if (predicted.toLowerCase().endsWith("7777")) {
      return { salt, predicted };
    }
  }
  throw new Error("Could not mine 0x7777 salt within budget; retry.");
}

/**
 * Attack B: 60-Second Live Mini-Auction (uses frozen FirstcallLauncherFactory MIN_WINDOW = 60s, ZERO contract edits!)
 * plus live in-browser Zama KMS EIP-712 User Decryption for any settled launcher order.
 */
export function MiniAuctionPanel({
  wallet,
  fheSession,
  onSessionReady,
  onConnectWallet,
}: MiniAuctionPanelProps) {
  const defaultSettled =
    (LIVE_DEPLOYMENT.marginalRationingProof?.launcher ??
      LIVE_DEPLOYMENT.liveUsdPortalProof?.settledLauncher ??
      "0xAcf7F0f77E9b5802021FB5A03CD83Bb31a86Ae46") as Address;

  // 60s Live Mini-Auction State
  const [miniLots, setMiniLots] = useState<number>(1_200);
  const [miniTier, setMiniTier] = useState<number>(6);
  const [miniLauncher, setMiniLauncher] = useState<Address | null>(null);
  const [miniCloseAt, setMiniCloseAt] = useState<number | null>(null);
  const [miniOrderId, setMiniOrderId] = useState<number | null>(null);
  const [miniStep, setMiniStep] = useState<string | null>(null);
  const [miniError, setMiniError] = useState<string | null>(null);
  const [miniSettledToken, setMiniSettledToken] = useState<Address | null>(null);
  const [miniCountdown, setMiniCountdown] = useState<number>(0);

  // Live EIP-712 Self-Decryption State
  const [decryptLauncher, setDecryptLauncher] = useState<string>(defaultSettled);
  const [decryptOrderId, setDecryptOrderId] = useState<string>("0");
  const [decryptBusy, setDecryptBusy] = useState<string | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decryptedView, setDecryptedView] = useState<DecryptedOrderView | null>(null);

  useEffect(() => {
    if (!miniCloseAt) {
      setMiniCountdown(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, miniCloseAt - Math.floor(Date.now() / 1000));
      setMiniCountdown(rem);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [miniCloseAt]);

  /**
   * Launches a real 60-second USD auction on frozen Chain-97 USD Factory (0xBE2A...199d)
   * using the connected wallet + 2 ephemeral seed bidders so quorum (>=3) is immediately satisfied!
   */
  const handleStart60sRound = async () => {
    if (!wallet || !wallet.isTestnet97) {
      setMiniError("Connect a browser wallet on BSC Testnet (Chain 97) with ~0.015 tBNB gas float.");
      return;
    }
    setMiniError(null);
    setMiniSettledToken(null);
    try {
      const pub = getPublicTestnetClient();
      const creationFee = await pub.readContract({
        address: USD_FACTORY_97,
        abi: FIRSTCALL_FACTORY_MINI_ABI,
        functionName: "quoteCreationFee",
      });
      const countBefore = await pub.readContract({
        address: USD_FACTORY_97,
        abi: FIRSTCALL_FACTORY_MINI_ABI,
        functionName: "launcherCount",
      });

      const cfg = {
        name: "Firstcall 60s Live",
        symbol: "FC60",
        meta: "bafkreig4y5nwb4izyilbbmiydumvkld446d4k7j4ohg3x3q2lfel3fo4yq",
        supplyLots: 3_000n,
        tokensPerLot: 100_000n,
        basePriceRaw: 1_000_000n,
        stepBps: 300,
        window: 60n, // Frozen FirstcallLauncherFactory.MIN_WINDOW = 60 seconds!
        deadline: 900n,
        buyTaxRate: 300,
        sellTaxRate: 500,
        marketingBps: 5000,
      };
      const encodedCfg = encodeAbiParameters(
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
        [cfg]
      );

      setMiniStep("Step 1/4: Deploying 60-second USD Launcher via real Flap Portal.newLauncher...");
      const createHash = await sendPreparedTransaction(wallet.address, {
        to: FLAP_TESTNET_PORTAL,
        value: creationFee,
        data: encodeFunctionData({
          abi: FLAP_PORTAL_MINI_ABI,
          functionName: "newLauncher",
          args: [USD_FACTORY_97, encodedCfg],
        }),
      });
      await pub.waitForTransactionReceipt({ hash: createHash, timeout: 120_000 });

      const newLauncher = (await pub.readContract({
        address: USD_FACTORY_97,
        abi: FIRSTCALL_FACTORY_MINI_ABI,
        functionName: "launchers",
        args: [countBefore],
      })) as Address;
      setMiniLauncher(newLauncher);
      setDecryptLauncher(newLauncher);

      // Lock 0x7777 vanity salt
      setMiniStep("Step 2/4: Mining & pre-locking 0x7777 vanity salt via lockSaltEarly...");
      const mined = mine7777SaltQuick(`fc60-${newLauncher}-${Date.now()}`);
      const lockHash = await sendPreparedTransaction(wallet.address, {
        to: newLauncher,
        data: encodeFunctionData({
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "lockSaltEarly",
          args: [mined.salt],
        }),
      });
      await pub.waitForTransactionReceipt({ hash: lockHash, timeout: 120_000 });

      const snap = await readLiveLauncherSnapshot(newLauncher);
      setMiniCloseAt(snap.closeAt);

      // Prepare user FHE bid + 2 ephemeral seed bidders to meet >=3 quorum
      let activeFhe = fheSession;
      if (!activeFhe || activeFhe.signerAddress?.toLowerCase() !== wallet.address.toLowerCase()) {
        setMiniStep("Step 3/4: Initializing @zama-fhe/sdk for encrypted bidding...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: wallet.address });
        onSessionReady(activeFhe);
      }

      const requiredWei = BigInt(miniLots) * BigInt(snap.pricesRaw[miniTier] ?? 1_200_000) * QUOTE_RATE;
      const untilSec = Math.floor(Date.now() / 1000) + 7 * 86_400;

      setMiniStep("Step 3/4: Minting, wrapping cUSD & submitting your encrypted FHE bid...");
      for (const tx of [
        buildMintTestUsdTx(wallet.address, requiredWei),
        buildApproveQuoteTx(FLAP_TESTNET_USD, CUSD_97, requiredWei),
        buildWrapQuoteTx(CUSD_97, wallet.address, requiredWei),
        buildSetOperatorTx(CUSD_97, newLauncher, untilSec),
      ]) {
        const h = await sendPreparedTransaction(wallet.address, tx);
        await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
      }
      const encUser = await activeFhe.encryptBid({
        launcherAddress: newLauncher,
        bidderAddress: wallet.address,
        lots: miniLots,
        limitTier: miniTier,
      });
      const bidHash = await sendPreparedTransaction(
        wallet.address,
        buildSubmitBuyTx({
          launcherAddress: newLauncher,
          ladderId: snap.ladderId,
          encryptedQuantity: encUser.encryptedQuantity,
          encryptedLimit: encUser.encryptedLimit,
          inputProof: encUser.inputProof,
        })
      );
      await pub.waitForTransactionReceipt({ hash: bidHash, timeout: 120_000 });
      setMiniOrderId(0);
      setDecryptOrderId("0");

      // Fund & run 2 ephemeral seed bids (1,200 lots @ L=5 and 1,200 lots @ L=8) so quorum >= 3 is met!
      setMiniStep("Step 4/4: Submitting 2 ephemeral seed bids to guarantee >=3 quorum before 60s close...");
      const transport = fallback(CHAIN_97_RPCS.map((u) => http(u, { timeout: 20_000, retryCount: 1 })));
      const gasPrice = await pub.getGasPrice().catch(() => 100_000_000n);
      const effGasPrice = gasPrice < 110_000_000n ? 110_000_000n : gasPrice;

      const seedSpecs: Array<{ lots: number; tier: number }> = [
        { lots: 1_200, tier: 8 },
        { lots: 1_200, tier: 5 },
      ];
      for (const spec of seedSpecs) {
        const seedAcct = privateKeyToAccount(generatePrivateKey());
        const fundHash = await sendPreparedTransaction(wallet.address, {
          to: seedAcct.address,
          data: "0x",
          value: parseEther("0.0018"),
        });
        await pub.waitForTransactionReceipt({ hash: fundHash, timeout: 120_000 });

        const seedWallet = createWalletClient({ account: seedAcct, chain: bscTestnet, transport });
        let nonce = await pub.getTransactionCount({ address: seedAcct.address, blockTag: "pending" });
        const sendSeed = async (tx: { to: Address; data: Hex; value?: bigint; gas?: bigint }) => {
          const h = await seedWallet.sendTransaction({
            account: seedAcct,
            chain: bscTestnet,
            to: tx.to,
            data: tx.data,
            value: tx.value ?? 0n,
            gasPrice: effGasPrice,
            nonce: nonce++,
            ...(tx.gas ? { gas: tx.gas } : {}),
          });
          await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
        };

        const seedWei = BigInt(spec.lots) * BigInt(snap.pricesRaw[spec.tier] ?? 1_300_000) * QUOTE_RATE;
        const encSeed = await activeFhe.encryptBid({
          launcherAddress: newLauncher,
          bidderAddress: seedAcct.address,
          lots: spec.lots,
          limitTier: spec.tier,
        });
        await sendSeed(buildMintTestUsdTx(seedAcct.address, seedWei));
        await sendSeed(buildApproveQuoteTx(FLAP_TESTNET_USD, CUSD_97, seedWei));
        await sendSeed(buildWrapQuoteTx(CUSD_97, seedAcct.address, seedWei));
        await sendSeed(buildSetOperatorTx(CUSD_97, newLauncher, untilSec));
        await sendSeed(
          buildSubmitBuyTx({
            launcherAddress: newLauncher,
            ladderId: snap.ladderId,
            encryptedQuantity: encSeed.encryptedQuantity,
            encryptedLimit: encSeed.encryptedLimit,
            inputProof: encSeed.inputProof,
          })
        );
      }

      setMiniStep(null);
    } catch (err) {
      setMiniError(err instanceof Error ? err.message : "60-second live mini-auction failed.");
      setMiniStep(null);
    }
  };

  /**
   * Runs 6x clearStep(1) -> KMS decryptPublicValues -> settle(1) -> requestUnwrap -> finalizeUnwrap -> execute(0x0) -> claim([0])
   * once the 60s window expires!
   */
  const handleAutoSettle60s = async () => {
    if (!wallet || !wallet.isTestnet97 || !miniLauncher) return;
    setMiniError(null);
    try {
      const pub = getPublicTestnetClient();
      let activeFhe = fheSession;
      if (!activeFhe || activeFhe.signerAddress?.toLowerCase() !== wallet.address.toLowerCase()) {
        setMiniStep("Initializing @zama-fhe/sdk KMS client...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: wallet.address });
        onSessionReady(activeFhe);
      }

      for (let s = 0; s < 6; s++) {
        const st = Number(
          await pub.readContract({ address: miniLauncher, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "batchState" })
        );
        if (st >= 3) break;
        setMiniStep(`Clearing step ${s + 1}/6 on Chain 97...`);
        const h = await sendPreparedTransaction(wallet.address, {
          to: miniLauncher,
          gas: 8_500_000n,
          data: encodeFunctionData({ abi: FIRSTCALL_LAUNCHER_ABI, functionName: "clearStep", args: [1n] }),
        });
        await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
      }

      const stDec = Number(
        await pub.readContract({ address: miniLauncher, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "batchState" })
      );
      if (stDec === 3) {
        setMiniStep("Requesting Zama KMS threshold decryption & calling settle(1)...");
        const hs = (await pub.readContract({
          address: miniLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "handles",
          args: [1n],
        })) as Hex[];
        const dec = await activeFhe.decryptPublicValues(hs);
        const h = await sendPreparedTransaction(wallet.address, {
          to: miniLauncher,
          gas: 3_000_000n,
          data: encodeFunctionData({
            abi: FIRSTCALL_LAUNCHER_ABI,
            functionName: "settle",
            args: [1n, dec.abiEncodedClearValues, dec.decryptionProof],
          }),
        });
        await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
      }

      const stPriced = Number(
        await pub.readContract({ address: miniLauncher, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "batchState" })
      );
      if (stPriced === 4) {
        setMiniStep("Requesting cUSD unwrap...");
        const h = await sendPreparedTransaction(wallet.address, {
          to: miniLauncher,
          gas: 3_000_000n,
          data: encodeFunctionData({ abi: FIRSTCALL_LAUNCHER_ABI, functionName: "requestUnwrap" }),
        });
        await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
      }

      const stUnwrapReq = Number(
        await pub.readContract({ address: miniLauncher, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "batchState" })
      );
      if (stUnwrapReq === 5) {
        setMiniStep("Finalizing cUSD unwrap via Zama KMS proof...");
        const reqId = (await pub.readContract({
          address: miniLauncher,
          abi: FIRSTCALL_LAUNCHER_ABI,
          functionName: "requestId",
        })) as Hex;
        const uDec = await activeFhe.decryptPublicValues([reqId]);
        const h = await sendPreparedTransaction(wallet.address, {
          to: miniLauncher,
          gas: 3_000_000n,
          data: encodeFunctionData({
            abi: FIRSTCALL_LAUNCHER_ABI,
            functionName: "finalizeUnwrap",
            args: [uDec.decryptionProof],
          }),
        });
        await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
      }

      const stUnwrapped = Number(
        await pub.readContract({ address: miniLauncher, abi: FIRSTCALL_LAUNCHER_ABI, functionName: "batchState" })
      );
      if (stUnwrapped === 6) {
        setMiniStep("Executing atomic Flap Portal.launchTaxTokenV2 & seeding PancakeSwap V2 pool...");
        const h = await sendPreparedTransaction(wallet.address, {
          to: miniLauncher,
          gas: 10_000_000n,
          data: encodeFunctionData({
            abi: FIRSTCALL_LAUNCHER_ABI,
            functionName: "execute",
            args: [ZERO_HANDLE],
          }),
        });
        await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
      }

      if (miniOrderId !== null) {
        setMiniStep("Claiming your encrypted cToken allocation & refund...");
        const h = await sendPreparedTransaction(
          wallet.address,
          buildClaimOrdersTx(miniLauncher, [BigInt(miniOrderId)])
        );
        await pub.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
      }

      const tok = (await pub.readContract({
        address: miniLauncher,
        abi: FIRSTCALL_LAUNCHER_ABI,
        functionName: "launchedToken",
      })) as Address;
      setMiniSettledToken(tok);
      setMiniStep(null);
    } catch (err) {
      setMiniError(err instanceof Error ? err.message : "Auto-settle failed.");
      setMiniStep(null);
    }
  };

  /**
   * Live browser EIP-712 User Decryption for any settled Launcher + orderId owned by the connected wallet.
   */
  const handleLiveEip712Decrypt = async () => {
    if (!wallet || !wallet.isTestnet97) {
      setDecryptError("Connect the BSC Testnet wallet that owns this order to sign an EIP-712 decryption permit.");
      return;
    }
    if (!isAddress(decryptLauncher.trim())) {
      setDecryptError("Enter a valid settled Launcher address.");
      return;
    }
    const oid = Number.parseInt(decryptOrderId.trim(), 10);
    if (!Number.isInteger(oid) || oid < 0) {
      setDecryptError("Enter a valid non-negative Order ID.");
      return;
    }
    setDecryptError(null);
    setDecryptedView(null);
    try {
      const target = decryptLauncher.trim() as Address;
      const pub = getPublicTestnetClient();
      setDecryptBusy("Reading encrypted receipt handles from Chain 97...");
      const rec = (await pub.readContract({
        address: target,
        abi: FIRSTCALL_LAUNCHER_ABI,
        functionName: "receipt",
        args: [BigInt(oid)],
      })) as {
        owner: Address;
        fill: Hex;
        delivered: Hex;
        payment: Hex;
        refund: Hex;
      };
      if (rec.owner.toLowerCase() !== wallet.address.toLowerCase()) {
        throw new Error(
          `Order #${oid} is owned by ${shortHex(rec.owner, 6, 4)}, not your connected wallet ${shortHex(wallet.address, 6, 4)}. Zama ACL denies unauthorized EIP-712 decryption.`
        );
      }

      let activeFhe = fheSession;
      if (!activeFhe || activeFhe.signerAddress?.toLowerCase() !== wallet.address.toLowerCase()) {
        setDecryptBusy("Initializing wallet-bound @zama-fhe/sdk session...");
        activeFhe = await getOrInitializeBrowserFheSession({ walletAddress: wallet.address });
        onSessionReady(activeFhe);
      }

      setDecryptBusy("Sign EIP-712 permit in your wallet to decrypt your private fill & refund via Zama KMS...");
      const map = await activeFhe.decryptUserHandles([
        { encryptedValue: rec.fill, contractAddress: target },
        { encryptedValue: rec.delivered, contractAddress: target },
        { encryptedValue: rec.payment, contractAddress: target },
        { encryptedValue: rec.refund, contractAddress: target },
      ]);

      setDecryptedView({
        launcher: target,
        orderId: oid,
        owner: rec.owner,
        fillHandle: rec.fill,
        deliveredHandle: rec.delivered,
        refundHandle: rec.refund,
        decryptedFillLots: map[rec.fill] ?? 0n,
        decryptedDeliveredRaw: map[rec.delivered] ?? 0n,
        decryptedPaymentRaw: map[rec.payment] ?? 0n,
        decryptedRefundRaw: map[rec.refund] ?? 0n,
      });
    } catch (err) {
      setDecryptError(err instanceof Error ? err.message : "EIP-712 user decryption failed.");
    } finally {
      setDecryptBusy(null);
    }
  };

  return (
    <details className="fc-accordion card" data-testid="mini-auction-60s-panel">
      <summary>
        <span>
          <strong>60-Second Live Mini-Auction &amp; Browser EIP-712 Self-Decryption</strong>{" "}
          <span className="accordion-sub">
            — Launch a 60s Chain-97 round (frozen factory <code>MIN_WINDOW = 60s</code>), settle via KMS &amp; sign
            EIP-712 in browser
          </span>
        </span>
      </summary>

      <div className="fc-accordion-body">
        <div className="two-col-even" style={{ gap: "14px" }}>
          {/* Left: 60-Second Live Mini-Auction Runner */}
          <div className="tour-kv-card">
            <div className="tour-kv-title">
              <strong>Launch a Live 60-Second Chain-97 Round</strong>
              <span className="badge badge-emerald">MIN_WINDOW = 60S · ZERO CONTRACT EDITS</span>
            </div>
            <p className="tour-kv-desc">
              Frozen <code className="mono">FirstcallLauncherFactory</code> already permits{" "}
              <code className="mono">window = 60s</code>. Deploy a live 60s USD round with your wallet, place your bid
              plus 2 automated seed bids to reach quorum, auto-settle via Zama KMS, and decrypt your allocation right
              here (the 40-day Open Demo remains available above as zero-wallet fallback).
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              <label style={{ fontSize: "12px" }}>
                Lots:{" "}
                <input
                  type="number"
                  min={100}
                  max={3000}
                  value={miniLots}
                  onChange={(e) => setMiniLots(Math.max(100, Math.min(3000, Number(e.target.value) || 100)))}
                  className="inline-num-input"
                />
              </label>
              <label style={{ fontSize: "12px" }}>
                Tier (0–31):{" "}
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={miniTier}
                  onChange={(e) => setMiniTier(Math.max(0, Math.min(31, Number(e.target.value) || 0)))}
                  className="inline-num-input"
                  style={{ width: "64px" }}
                />
              </label>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "4px" }}>
              {!wallet ? (
                <button type="button" className="btn btn-active" onClick={onConnectWallet}>
                  Connect Chain-97 Wallet to Start 60s Round
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-amber"
                    disabled={Boolean(miniStep)}
                    onClick={() => void handleStart60sRound()}
                  >
                    {miniStep ? "Running..." : "1. Start 60s Live Round + Seed Bids"}
                  </button>
                  {miniLauncher && (
                    <button
                      type="button"
                      className="btn btn-active"
                      disabled={Boolean(miniStep) || miniCountdown > 0}
                      onClick={() => void handleAutoSettle60s()}
                    >
                      {miniCountdown > 0
                        ? `Window closes in ${miniCountdown}s...`
                        : "2. Auto-Settle via Zama KMS & Claim"}
                    </button>
                  )}
                </>
              )}
            </div>

            {miniLauncher && (
              <div className="callout callout-emerald" style={{ fontSize: "12px" }}>
                Live 60s Launcher:{" "}
                <a
                  href={`${EXPLORER_BASE}/address/${miniLauncher}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tour-link mono"
                >
                  {shortHex(miniLauncher)} ↗
                </a>
                {miniSettledToken && (
                  <span>
                    {" "}
                    · Settled 0x7777 Token:{" "}
                    <a
                      href={`${EXPLORER_BASE}/address/${miniSettledToken}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tour-link mono"
                    >
                      {shortHex(miniSettledToken)} ↗
                    </a>
                  </span>
                )}
              </div>
            )}
            {miniStep && <div className="callout callout-amber" style={{ fontSize: "12px" }}>{miniStep}</div>}
            {miniError && <div className="callout callout-crimson" style={{ fontSize: "12px" }}>{miniError}</div>}
          </div>

          {/* Right: Live Browser EIP-712 Self-Decryption */}
          <div className="tour-kv-card">
            <div className="tour-kv-title">
              <strong>Live Browser EIP-712 Self-Decryption</strong>
              <span className="badge badge-amber">SIGN PERMIT · DECRYPT OWN FILL</span>
            </div>
            <p className="tour-kv-desc">
              Own a claimed order on a settled 60s mini-auction or any Chain-97 Launcher? Sign an EIP-712 permit via{" "}
              <code className="mono">@zama-fhe/sdk</code> to decrypt your fill, delivered tokens, and refund directly
              from Zama KMS.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              <input
                type="text"
                className="input"
                aria-label="Settled Launcher address for EIP-712 decrypt"
                value={decryptLauncher}
                onChange={(e) => setDecryptLauncher(e.target.value)}
                style={{ flex: "1 1 200px", fontSize: "12px" }}
              />
              <input
                type="text"
                inputMode="numeric"
                className="inline-num-input"
                aria-label="Order ID for EIP-712 decrypt"
                value={decryptOrderId}
                onChange={(e) => setDecryptOrderId(e.target.value)}
                style={{ width: "68px" }}
              />
              <button
                type="button"
                className="btn btn-active"
                disabled={Boolean(decryptBusy)}
                onClick={() => void handleLiveEip712Decrypt()}
              >
                {decryptBusy ? "Decrypting..." : "Sign EIP-712 & Decrypt"}
              </button>
            </div>

            {decryptBusy && <div className="callout callout-amber" style={{ fontSize: "12px" }}>{decryptBusy}</div>}
            {decryptError && <div className="callout callout-crimson" style={{ fontSize: "12px" }}>{decryptError}</div>}

            {decryptedView && (
              <div className="guest-privacy-diff" style={{ marginTop: "6px" }}>
                <div className="guest-diff-pane guest-diff-public">
                  <strong>What BscScan Sees</strong>
                  <div className="mono" style={{ fontSize: "11px", marginTop: "4px" }}>
                    fill: {shortHex(decryptedView.fillHandle, 10, 4)}
                    <br />
                    delivered: {shortHex(decryptedView.deliveredHandle, 10, 4)}
                    <br />
                    refund: {shortHex(decryptedView.refundHandle, 10, 4)}
                  </div>
                </div>
                <div className="guest-diff-pane guest-diff-private">
                  <strong>What Only You See (EIP-712)</strong>
                  <div className="mono" style={{ fontSize: "11px", marginTop: "4px" }}>
                    Fill: {decryptedView.decryptedFillLots.toString()} lots
                    <br />
                    Delivered: {(decryptedView.decryptedDeliveredRaw / 1_000_000n).toLocaleString()} tokens
                    <br />
                    Refund: {formatEther(decryptedView.decryptedRefundRaw * QUOTE_RATE)} USD
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </details>
  );
}
