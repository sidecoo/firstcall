# Firstcall Threat Model

> Firstcall is an immutable, FHE-encrypted 32-tier subscription Launcher for Flap Pool Launch built on the shared Callbook v0.3 fixed-supply clearing engine and Zama fhEVM. Every claim below matches the deployed contract logic and verified test/fork evidence. All testnet, fork, and simulated components are explicitly labeled.

## 1. Selective Visibility (What Is Protected)

Cell-for-cell aligned with `visibility.json` (**8 facts × 8 actors**):

| Fact | Public | Subscriber | Other Subscribers | Creator | Keeper | Authorized Viewer | Zama KMS Threshold | RPC & Relayer | Mechanism |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Order quantity `q` and limit tier `L` | Hidden (FHE) | Visible | Hidden (FHE) | Hidden (FHE) | Hidden (FHE) | ACL Grant | Visible | Hidden (FHE) | FHE encrypted input (`euint64`, `euint8`); persistent ACL granted only to Launcher, order owner, and up to 3 explicit viewers via `disclose()`. Trust boundary (`F-09`): viewers receive permanent ACL on disclosed handles and should be fully trusted auditors/counterparties. |
| Required escrow `need = q * p_L` and actual transferred escrow `t` | Hidden (FHE) | Visible | Hidden (FHE) | Hidden (FHE) | Hidden (FHE) | ACL Grant | Visible | Hidden (FHE) | Computed homomorphically via 5-bit encrypted mux and ERC-7984 `confidentialTransferFrom`; persistent ACL limited to Launcher, owner, and viewers. Note (`F-09`): under OZ `ERC7984` v0.5.3, any account holding ACL on a token handle can call `requestDiscloseEncryptedAmount()` to request public decryption on-chain. |
| Per-tier cumulative demand `DL_k` (non-clearing tiers) and per-order snapshots | Hidden (FHE) | Hidden (FHE) | Hidden (FHE) | Hidden (FHE) | Hidden (FHE) | Hidden (FHE) | Visible | Hidden (FHE) | Encrypted `euint64` storage totals with `allowThis` only; never made publicly decryptable. |
| Individual fill `x_i`, delivered `cToken` amount, payment `x_i * p*`, cWBNB refund, and shortfall debts | Hidden (FHE) | Visible | Hidden (FHE) | Hidden (FHE) | Hidden (FHE) | ACL Grant | Visible | Hidden (FHE) | Computed homomorphically in `Orders.deliver()`; delivered via ERC-7984 `confidentialTransfer`; plaintext becomes public when the user unwraps OR if an explicitly authorized viewer invokes `ERC7984.requestDiscloseEncryptedAmount()` on a shared handle (`F-09`). |
| Batch clearing outcome (`ok`, `k*`, volume `S`, priority demand `A_p`, clearing-tier cumulative demand `A_lvl`) | Visible | Visible | Visible | Visible | Visible | Visible | Visible | Visible | Published once at end of Clearing phase 4 via `makePubliclyDecryptable` and verified on-chain with `FHE.checkSignatures`; failed batches mask all numeric fields to `0` and reveal only `ok=false`. |
| Total raised native BNB `R = S * p*`, launched token/pool/wrapper addresses, and initial V2 pool reserves `(S, R)` | Visible | Visible | Visible | Visible | Visible | Visible | Visible | Visible | Public on-chain during two-step cWBNB unwrap and atomic Flap Portal `launchTaxTokenV2`. |
| Bidder wallet address, submission timestamp, order count, per-order BNB keeper fee, `disclose()` viewer address, and wrap/unwrap amounts | Visible | Visible | Visible | Visible | Visible | Visible | Visible | Visible | Standard public EVM transaction metadata and ERC-20 wrap/unwrap events; wrapping cWBNB inside the sale window leaks a wallet's budget ceiling. |
| Client IP address and RPC/relayer request metadata | Not Visible | Not Visible | Not Visible | Not Visible | Not Visible | Not Visible | Not Visible | Visible | Observed at network transport layer by RPC provider and Zama relayer; out of scope for on-chain FHE (not FHE-encrypted). |

**What remains public:** Participant addresses, submission timestamps, total order count, the fixed `0.0001 BNB` keeper fee per order, `disclose()` viewer addresses, `wrap`/`unwrap` ERC-20 amounts, and the 5 aggregate clearing fields (`ok`, `k*`, `S`, `A_p`, `A_lvl`). When a subscriber later unwraps confidential ERC-7984 tokens or refunded cWBNB into plaintext ERC-20, the unwrapped amount becomes public. If the marginal clearing tier `k*` contains only 1–2 orders (or other orders in `k*` are known out-of-band), `A_lvl - A_p` can reveal the remaining order's size.

**Authorized Viewer Trust Boundary (`F-09`):** Calling `disclose(orderId, viewer)` grants permanent `FHE.allow` on the order's input and output handles (`escrow`, `delivered`, `refund`, debts). Under OpenZeppelin `ERC7984` v0.5.3, any account with `FHE.isAllowed(handle, msg.sender)` can also invoke `requestDiscloseEncryptedAmount(handle)` to make that shared ERC-7984 handle publicly decryptable on-chain. Subscribers should therefore only grant `disclose()` access to fully trusted auditors or counterparties.

## 2. Leakage Surface (BNB Privacy Whitepaper Five Categories)

1. **Identity:** *Not hidden.* Bidder addresses, creator address (via `LaunchExtensionHelper.encodeCreator`), and viewer addresses are public EVM addresses. Firstcall targets fair launch price discovery rather than sender anonymity.
2. **Assets & Balances:** *Partially hidden.* Subscriptions use `ConfidentialWBNB` (ERC-7984, 6 decimals, `1 raw = 10^12 wei`) and newly launched subscriber allocations are delivered via a per-launch OZ `FirstcallTokenWrapper` (ERC-7984). Individual escrows, fills, and refunds stay encrypted until a user explicitly calls `unwrap()`. Wrapping BNB into cWBNB during the open window leaks an upper bound on budget, so users are instructed to pre-wrap round amounts before the sale opens.
3. **Data & Credentials:** *Protected via FHE ACL.* Each bid's `(q, L)` and receipt handles are restricted to `(Launcher, owner, ≤3 viewers)`. No upgrade path exists (`FirstcallLauncherFactory.upgradeVaultImplementation` unconditionally reverts `ImmutableLauncher`), preventing any governance key from injecting post-hoc ACL grants to decrypt historical bids.
4. **Transaction Graph:** *Not hidden.* On-chain transfer events show which addresses interacted with the Launcher and which addresses were granted viewer access, though transfer amounts inside ERC-7984 remain encrypted.
5. **Intent & Execution:** *Strongly protected within the batch.* All bids in the open window are sealed in FHE ciphertexts until after `closeAt`. Neither the creator, block builders, nor sniper bots can observe individual limit prices or bid sizes before clearing, and all winning bids clear at one uniform price `p*` equal to the initial V2 pool price `R / S`.

## 3. Trust Assumptions

| Trusted Component | What It Sees | Worst-Case Misbehavior | Impact & Mitigation |
| --- | --- | --- | --- |
| **Zama KMS Threshold Committee** | Threshold shares of FHE ciphertexts | Colluding threshold could decrypt historical bids; liveness halt stalls `settle` or `finalizeUnwrap` | Inherent fhEVM cryptographic assumption. Any pre-unwrap stall is recoverable permissionlessly after `closeAt + deadline` via `abort()`. Pending-unwrap stall (`UNWRAP_REQUESTED`) still requires KMS decryption proof for `finalizeUnwrap` (honestly documented). |
| **Flap Pool Launch Portal (`0x00004210...0000`)** | Public `newLauncher`, `lockSalt`, `launchTaxTokenV2`, `launchQuoteConfig` | Flap can change `launchQuoteConfig` USD/BNB price, `launcherFactoryMultiplier`, or `SALT_LOCK_FEE`, or disable factory on mainnet | Live `SALT_LOCK_FEE` read dynamically; live creation floor rechecked at `requestUnwrap` AND `execute` (`_canLaunch`) against the registered clone's live `launcherFactoryMultiplier` (`F-02`); floor drop triggers automatic rewrap & full refund. Mainnet requires Flap audit, factory enablement, and live default-form calldata check (`F-10`). |
| **Flap Guardian (`0x00004d58...0000`)** | Public state only | Cannot upgrade Launchers (`upgradeVaultImplementation` reverts) and cannot cancel valid launches (`abortIfBelowFloor` reverts `FloorStillMet`) | Minimized to permissionless failure recovery only. |
| **WBNB & OZ ERC7984ERC20Wrapper** | Wrap/unwrap plaintext amounts | Bug or insolvency in underlying WBNB or OZ wrapper | Uses canonical BSC WBNB (`0xae13...a7cd` on chain 97) and unmodified OZ `ERC7984ERC20Wrapper` 0.5.3 with measured-balance `wrapExactReceived` guard against fee-on-transfer tokens. |
| **RPC Provider & Zama Relayer** | Client IP, wallet address, request timing | Metadata logging or censorship | Users may switch RPC/relayer endpoints; all contract transitions (`clearStep`, `settle`, `requestUnwrap`, `finalizeUnwrap`, `execute`, `abort`, `claim`) are permissionless. |

## 4. Adversaries & Attacks

| Adversary | Capability | Goal | Attack | Defense | Verification Test |
| --- | --- | --- | --- | --- | --- |
| **First-block sniper / MEV bot** | Mempool & block-0 ordering, multi-wallet bidding | Buy cheaper than public before/at pool open | Inspect bid prices or front-run pool creation | Sealed 32-tier FHE auction; `creatorBuyQuote = 0`; `antiSniperMode = 0`; uniform clearing price `p* == poolQuote / poolToken`; LP burned to `0x...dEaD` | `test_successFullLifecycleAndInitialPoolPriceParity`, `test_fork_endToEndRealFlapPortalAndPoolPriceParity` |
| **Vanity salt front-runner (`F-04`)** | Monitors public mempool for `execute(salt)` | Lock the 7777 salt first on Portal (`0.005 BNB`/attempt) to delay execution past `deadline` | Calls `Portal.lockSalt(salt, 0)` before Launcher on repeated public retries | `lockSalt` + `launchTaxTokenV2` execute atomically in one tx so failed attempts preserve `UNWRAPPED`, `saltFeeReserve`, and all funds; timeout rewraps cWBNB and refunds 100%. **Operational guidance:** keepers should submit `execute(salt)` via a **private RPC / MEV-protected builder** (never raw public mempool) and use `deadline >= 1800s` when public submission is unavoidable | `test_saltFrontrunRetryAndTimeoutRewrapRefund`, `test_fork_saltFrontrunAndTimeoutRewrapRefund` |
| **Zero-capital orderbook spammer (`F-01`)** | Submits up to `MAX_ORDERS = 1024` unfunded orders (`0 cWBNB`) | Exhaust all order slots during `OPEN` to DoS launch while recovering `FEE` as keeper | Spams 1,024 unfunded `submitBuy()` calls (`~0.66 BNB` gas at `0.1 gwei` + `0.1024 BNB` recoverable `FEE`) | Zero escrow theft possible (`r.q = 0`, refund strictly from actual `r.escrow`); `fundedCount < 3` safely cancels and refunds 100%. Residual liveness griefing cost (`~0.66 BNB` gas) is documented below; mainnet deployment can add per-wallet order caps and a non-refundable anti-spam fee split | `test_insufficientFundedOrdersUnder3Cancelled`, `test_unfundedOrderInSettledBatchCannotDrainEscrow` |
| **Malicious / compromised Portal or external caller** | Calls `initializeDistribution` directly or twice | Mint unbacked allocations or hijack `launchedToken` | Fake callback outside `EXECUTING` or duplicate callback inside `EXECUTING` | `onlyHub` + `_executing` + one-shot `_receivedDistribution` latch + post-call `launchedToken == t` verification | `test_fakeInitializeDistributionRejected` |
| **Reentrant contract** | Custom `receive()` fallback on ETH payout | Drain keeper credits or corrupt state | Reenter `withdraw()` during pull ETH transfer | `ReentrancyGuardTransient` on all external state-mutating entry points + CEI credit zeroing + `receive()` restricted strictly to `wbnb` | `test_reentrancyAndDirectEthBlocked` |
| **Unfunded / spam bidder** | Submits orders with `0` or insufficient cWBNB | Inflate demand curve or drain escrow via fake refunds | Submit `q > 0` without balance; claim refund from `need` | `funded = (q > 0) & (need > 0) & (t == need)`; unfunded orders zeroed homomorphically; refund always computed from actual transferred `t` (`r.escrow`), never `r.need`; `<3` funded bids cancel launch | `test_insufficientFundedOrdersUnder3Cancelled`, `mutation.ps1` (`refund from need`) |
| **Post-hoc upgrade attacker** | Compromised Guardian / admin key | Upgrade Launcher to grant ACL on historical FHE handles | Call `factory.upgradeVaultImplementation(evil)` | Unconditionally reverts `ImmutableLauncher()` | `test_factorySpecSchemaAndImmutability` |
| **Stale Portal quote / floor shift** | Flap lowers BNB/USD config mid-launch | Force `launchTaxTokenV2` to revert with `LaunchLiquidityTooLow` permanently | DoS funds in `UNWRAPPED` | `_canLaunch` rechecks live `launchQuoteConfig` + `graduationFloorV2ForLauncher` at both `requestUnwrap` and `execute`, plus permissionless `abortIfBelowFloor()` rewrapping BNB -> WBNB -> cWBNB | `test_floorRecheckFailureAndGuardianRestriction` |
| **Minimum supply / Portal remainder mismatch (`F-03`)** | Creator configures `supplyLots * tokensPerLot == 1` (`pToken == 1 ether`) | Trigger Portal skipping `initializeDistribution` (`rem <= 1 ether`), reverting `execute()` until `deadline` | Deploy Launcher with `1` whole token per half-supply | `FirstcallLauncherFactory._validateConfig` enforces `supplyLots * tokensPerLot >= 2` (`pToken >= 2 ether > 1 ether`) at creation time | `test_redteamF03_minSupplyFloorPreventsLaunchMismatch` |
| **Stale post-abort widget metrics (`F-06`)** | Launch clears (`ok=true`) then aborts due to floor drop or timeout | Display non-zero stale `clearingPriceWei` / `raisedWei` during `ABORTING`/`REFUNDING` | Read public widget getters after post-clearing abort | `clearingPriceWei()` and `raisedWei()` explicitly return `0` whenever `state == ABORTING || state == REFUNDING` | `test_redteamF06_abortedAndRefundingGettersReturnZero` |
| **Fee-on-transfer / ERC-1363 wrap bypass (`F-08`)** | Taxed token deducts fee during wrap or calls ERC-1363 `onTransferReceived` | Mint unbacked `cToken` or deadlock last claimers | Bypass measured `wrapExactReceived` or deliver `W < S * unit` | `FirstcallTokenWrapper.onTransferReceived` reverts (`DirectCallbackWrapDisabled`); `wrapExactReceived` measures exact `W`; `Orders.deliver` scales via `floor(W * X_i / S) - floor(W * X_{i-1} / S)` | `test_proportionalScalingWithTransferTaxOnWrap`, `testFuzz_fixedSupply32TierDifferential` (256 runs) |
| **HCU / depth DoS** | Large batch `claim` or deep FHE graph | Exceed chain-97 20M HCU or 5M depth limits | Submit >6 full claims or >2 rationed claims per tx | Hard caps: K=32 (6-step clear ≤14.71M HCU), full claim cap = 6 (14.97M HCU), rationed cap = 2 (14.84M HCU), 2-step `prepareClaim` when `W % S != 0` (depth ≤2.45M) | `FirstcallHcuTest`, `test_fullClaimBatchCap6AndRationedCap2` |

## 5. Empirical Problem Scale (BSC Mainnet Data)

Measured on BNB Smart Chain Mainnet blocks `139,445,529` to `140,021,132` (72 hours, 2026-12-15 14:57 to 2026-12-18 14:57 UTC+8; full summary in [`docs/BSC-SNIPER-DATA.md`](docs/BSC-SNIPER-DATA.md)):

- **27,622** newly launched Flap tokens observed in 72 hours.
- **9.3%** had external non-creator buy orders in the **creation block** (`N = 0`), **19.7%** within 3 blocks, and **22.5%** within 20 blocks.
- **87.7%** of Flap creators bought in their own creation transaction (`creatorBuyQuote > 0`).
- **+60.1 BNB** realized profit (+58.8 BNB net of gas; lower bound, curve sells only) extracted by **979** first-block external wallets (cost 944.4 BNB across 1,141 BNB-quoted tokens), while later buyers deployed **5,045 BNB** into the same cohort. First-block buyers pushed price up by **1.12x median (3.9x P99)** before block 1.
- **10.9%** of first-block external buyers shared a funding source with another first-block buyer (234 clusters), and **214** tokens (8.3% of sniped tokens) had at least one first-block buyer funded by the creator (lower bound).

Firstcall directly removes the block-0 price advantage: `creatorBuyQuote = 0`, all participants (including the creator, if they choose to subscribe) bid in sealed FHE ciphertexts, and 50% of supply seeds the V2 pool at the exact uniform clearing price `p*`.

## 6. Known Limitations & Abuse Risks

1. **No sender anonymity or Sybil resistance:** `fundedCount >= 3` prevents a 1- or 2-order degenerate launch, but a single actor controlling 3 funded wallets can still meet the minimum count.
2. **Sale-window wrapping leakage:** Wrapping BNB into cWBNB while `state == OPEN` reveals a wallet's budget ceiling via public `Deposit`/`Wrap` logs. Mitigation: UI instructs users to pre-wrap round amounts prior to sale start.
3. **Price discovery range:** Discovery is bounded by `[p_0, p_31]` (e.g., `~4.5x` at 5% step across 32 tiers). Demand exceeding `S` at `p_31` clears at `p_31` with pro-rata rationing.
4. **Integer rationing remainder:** Pro-rata integer truncation (`< 1 lot` per order) depends on submission order within the marginal tier `k*`, leaking ~1 bit of ordering information to bidders inside `k*`.
5. **Pending unwrap dependency:** While in `UNWRAP_REQUESTED`, burned cWBNB requires Zama KMS public decryption proof to complete `finalizeUnwrap` before funds can be rewrapped on timeout.
6. **Post-launch trading risk:** Equal initial pool price (`poolPrice == p*`) guarantees zero opening discount between subscribers and the pool; it does *not* guarantee profit after launch (AMM constant-product slippage and token sell taxes apply normally).
7. **Zero-capital slot exhaustion economics (`F-01`):** Filling all `MAX_ORDERS = 1024` bid slots with unfunded (`0 cWBNB`) orders costs ~`0.66 BNB` in EVM gas at `0.1 gwei` (`6.43M` gas/order); because the `0.0001 BNB` per-order `FEE` is 100% recycled to keepers, an adversary acting as keeper can recover the `0.1024 BNB` fee component while forcing launch cancellation. Funds remain 100% safe, but mainnet production deployments should layer a per-wallet order cap and non-refundable anti-spam fee split if operating on low-gas chains.
8. **Factory multiplier timing (`F-02`) & Flap default-form encoding (`F-10`):** During `Portal.newLauncher`, the Portal records `records[launcher]` only after `factory.newLauncher` returns, so creation-time `_checkFloor` evaluates against the default `10000 bps` multiplier; once registered, `_canLaunch` in `requestUnwrap()` and `execute()` enforces the live `launcherFactoryMultiplier` and automatically rewraps/refunds if a higher mainnet multiplier is not met. Before mainnet enablement, the live Flap `/create/launcher` frontend calldata format must be verified against `FirstcallLauncherFactory`'s canonical tuple decoding (`abi.decode(data, (FirstcallConfig))`).
9. **Authorized viewer permanence (`F-09`):** `disclose(orderId, viewer)` grants permanent `FHE.allow` on order handles; under OZ `ERC7984` v0.5.3, an authorized viewer can invoke `requestDiscloseEncryptedAmount()` to request public on-chain decryption of shared token handles. Only disclose to trusted parties.
10. **Public mempool salt front-running (`F-04`):** Repeatedly front-running `execute(salt)` in the public mempool costs `0.005 BNB` per attempt; keepers should broadcast `execute(salt)` via a private RPC / MEV-protected builder to eliminate mempool visibility.

## 7. Path to BNB Chain Mainnet

| Item | BSC Testnet (Chain 97, Current) | BNB Chain Mainnet (Chain 56, Required) |
| --- | --- | --- |
| Flap Portal (`hub`) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.0, unenabled factory allowed) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.1, creation pause + factory enablement gate active) |
| Flap Guardian | `0x00004d58290854c5E9880F4b5B1993c6Ad8b0000` | `0x9e27098dcD8844bcc6287a557E0b4D09C86B8a4b` (resolved via `LaunchVaultAddresses`) |
| WBNB | `0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd` | `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` (resolved via `LaunchVaultAddresses`) |
| Factory Enablement & Audit | Permissionless on testnet | Independent smart-contract & FHE audit + Flap team `setLauncherFactoryMultiplier(factory, bps, true)` |
| Zama fhEVM Stack | BSC Testnet fhEVM coprocessor & KMS | Mainnet Zama fhEVM coprocessor & production KMS SLA |
| UI Binding | Flap default form (`lf-v1`) + `widget/` (`launcher-detail/v1`) submitted via ZIP | Production Workbench review + dedicated encrypted order frontend |

## 8. Verification Evidence

All machine-readable evidence records are indexed in [`evidence.json`](evidence.json), covering:
- Local unit, state-machine, and security tests (`test/FirstcallUnit.t.sol`)
- 256-run 32-tier differential fuzzing against plaintext oracle (`test/FirstcallDifferential.t.sol`)
- Real BSC Testnet 97 Flap Portal v1.3.0 fork end-to-end launch, pool price parity, LP burn, and salt front-run rewrap tests (`test/FirstcallFork.t.sol`)
- HCU, critical-path depth, and gas measurements (`docs/HCU.md`, `test/FirstcallHcu.t.sol`)
- 6-mutant targeted mutation testing (`script/mutation.ps1`, `script/mutation.log`)
- Slither static analysis and disposition report (`docs/STATIC-ANALYSIS.md`)
- Independent blind red-team audit and Gate-4 remediation report (`docs/REDTEAM-REPORT.md`)
- BSC Testnet fork dry-run deployment (`script/DeployFirstcall.s.sol`)
