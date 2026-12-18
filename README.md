# Firstcall

**Firstcall** is an immutable, FHE-encrypted 32-tier subscription Launcher integrated natively with **Flap Pool Launch** (`Portal v1.3.0` on BSC Testnet / `v1.3.1` on BNB Chain) and **Zama fhEVM**.

- **Web Console:** https://firstcall.sidecoo.com
- **Demo Video:** https://youtu.be/XtuVjiDemPM (1:26)
- **Repository:** https://github.com/boowenchen/firstcall
- **License:** [MIT](LICENSE)

> **Shared Engine Disclosure:** Firstcall's fixed-supply encrypted clearing libraries (`contracts/core/Clearing.sol`, `Orders.sol`, `CallbookBook.sol`, `LaunchBook.sol`, `FixedSupplyBook.sol`) are adapted from our shared open-source `callbook` v0.3 encrypted batch-auction engine, extended here for deferred per-launch ERC-7984 token wrapper deployment, exact proportional delivery by actual wrapped supply `W`, and a 6-order full-claim batch cap (`<= 15M` HCU).

---

## Target Users

1. **Token Creators on Flap Pool Launch:** Projects seeking fair opening price discovery without block-0 sniping or creator-bundle optics (`creatorBuyQuote = 0`, 50% liquidity pooled at exact clearing price, LP burned to `0x...dEaD`, creator revenue strictly from transparent post-launch tax `MARKETING` slot).
2. **Subscribers / Community Buyers:** Participants who want to bid size and maximum valuation without leaking intent to the mempool, creators, or rival bidders, receiving confidential ERC-7984 token allocations and refunds.
3. **Permissionless Keepers:** Any third party can advance `clearStep`, `settle`, `requestUnwrap`, `finalizeUnwrap`, `execute`, `abort`, and `claim` in exchange for pull-credit BNB fees and execution bond shares.

---

## Why Firstcall: Empirical Sniping Scale on BSC Mainnet

Measured on **BNB Smart Chain Mainnet** across 72 hours (blocks `139,445,529` -> `140,021,132`, 2026-12-15 14:57 to 2026-12-18 14:57 UTC+8; **27,622** newly launched Flap tokens; full breakdown in [`docs/BSC-SNIPER-DATA.md`](docs/BSC-SNIPER-DATA.md)):

| Metric (72h BSC Mainnet Flap Launches) | Measured Value |
| --- | ---: |
| Total Flap launches analyzed | **27,622** |
| External non-creator buy in **creation block (`N = 0`)** | **9.3%** |
| External buy within 3 blocks / 20 blocks | **19.7%** / **22.5%** |
| Creators buying in their own creation tx | **87.7%** |
| First-block external wallets' realized profit (lower bound, curve sells only) | **+60.1 BNB** (+58.8 net of gas; 979 wallets, 944.4 BNB cost) |
| Later buyers' capital deployed into the same sniped cohort | **5,045 BNB** |
| First-block buyers sharing a funding source / creator-funded sniped tokens | **10.9%** (234 clusters) / **214 tokens** (8.3%) |

**What Firstcall changes:**
- Every subscriber bids `(quantity q, limit tier L)` in **Zama FHE ciphertexts** across **K = 32** strictly increasing price tiers, escrowing `q * p_L` in **cWBNB** (`ERC-7984`, 6 decimals, `1 raw = 10^12 wei`).
- After the window closes, the contract homomorphically finds the highest clearing price `p*` whose cumulative demand covers `S` (6-step clearing, every step `<= 14.71M` HCU).
- Total supply `U = 2S` is split **50% to the V2 liquidity pool (`S` tokens + `R = S * p*` BNB)** and **50% to subscribers (`S` tokens, wrapped into a per-launch OZ `ERC7984ERC20Wrapper`)**.
- **`creatorBuyQuote = 0`**, **`antiSniperMode = 0`**, LP burned to `0x...dEaD`, and **initial V2 pool price equals the exact clearing price `p*` (`0 wei` opening discount)**.

### Comparison with Prior Approaches

| Design | Privacy Scope | Price Discovery | Pool Launch Integration |
| --- | --- | --- | --- |
| **FogLaunch** | Encrypts only 0–100% progress / shallow hiding | Fixed price / no encrypted orderbook | Custom wrapper |
| **poodfun** (Groth16) | Anonymous participation, fixed-denomination notes (requires trusted setup) | None | Standalone pool |
| **signalx** (commit-reveal) | Plaintext amounts exposed on reveal | Reveal-phase leakage & selective non-reveal | Custom |
| **Firstcall (FHE)** | Bid size, limit price, escrow, fill, payment, refund, and token delivery remain FHE-encrypted (no trusted setup, no reveal phase) | **32-tier uniform clearing price `p*`**, exact `poolPrice == p*` | Full Flap `lf-v1` Factory + `IStrategy` + `encodeCreator` + `launcher-detail/v1` widget |

---

## Chains & Contract Addresses

### External Protocol Contracts Integrated

| Component | BSC Testnet (Chain 97) | BNB Chain Mainnet (Chain 56) | Explorer |
| --- | --- | --- | --- |
| Flap Pool Launch Portal (`hub`) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.0) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.1) | [BscScan Testnet](https://testnet.bscscan.com/address/0x000042108465206185A077Edc3F3fd2b49060000) / [Mainnet](https://bscscan.com/address/0x000042108465206185A077Edc3F3fd2b49060000) |
| Flap Guardian | `0x00004d58290854c5E9880F4b5B1993c6Ad8b0000` | `0x9e27098dcD8844bcc6287a557E0b4D09C86B8a4b` | Resolved via `LaunchVaultAddresses` |
| Canonical WBNB | `0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd` | `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` | [BscScan Testnet](https://testnet.bscscan.com/address/0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd) / [Mainnet](https://bscscan.com/address/0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c) |

### Firstcall Contracts (Live BSC Testnet — Chain 97)

Deployed live on **BSC Testnet (Chain 97)** via `script/DeployFirstcall.s.sol` (blocks `149,224,394`–`149,224,436`, deployer `0x34C6CAB59c8b40889bfCef4D9Fe741e9c9FD6c36`, `18,616,902` total gas / `0.00186 tBNB` at `0.1 gwei`; full manifest in [`deployments/bsc-testnet-97.json`](deployments/bsc-testnet-97.json)). **7/7 contracts verified on Sourcify** (`6 exact_match`, `1 match` for library-linked `FirstcallLauncher`). Mainnet (Chain 56) deployment is pending audit and Flap factory enablement.

| Contract | BSC Testnet (Chain 97) Address | Runtime Size (≤ 24,576 B) | Sourcify | Responsibility |
| --- | --- | ---: | --- | --- |
| `contracts/FirstcallLauncherFactory.sol` | [`0x0b615a3844EddC41c62E7a091f47fbc435c54fA9`](https://testnet.bscscan.com/address/0x0b615a3844EddC41c62E7a091f47fbc435c54fA9) | 9,211 B | `exact_match` | Flap `LauncherFactoryBase` (`lf-v1`), 12-field `launcherDataSchema()`, live `quoteCreationFee()` (`0.01 BNB`), immutable clone deployer (`upgradeVaultImplementation` reverts) |
| `contracts/FirstcallLauncher.sol` (impl) | [`0x7F1c8D6165A92329409be94Ff7C2746B2C06BCFE`](https://testnet.bscscan.com/address/0x7F1c8D6165A92329409be94Ff7C2746B2C06BCFE) | 24,114 B | `match` | Clone-safe FHE 32-tier fixed-supply Launcher, `IStrategy` callback guarded by `onlyHub` + `_executing` + one-shot latch, live floor recheck, atomic `lockSalt`+`launchTaxTokenV2`+wrap, 8 read-only widget getters |
| `contracts/wrappers/FirstcallWrapperDeployer.sol` | [`0x719d3397D6feea180C50C2d4B2Faa6D26C786d35`](https://testnet.bscscan.com/address/0x719d3397D6feea180C50C2d4B2Faa6D26C786d35) | 13,600 B | `exact_match` | Dedicated per-launch `FirstcallTokenWrapper` deployer keeping `FirstcallLauncher` under EIP-170 |
| `contracts/wrappers/ConfidentialWBNB.sol` | [`0x2f9840B697081a3996D340544Bcbd9d55EEce0D3`](https://testnet.bscscan.com/address/0x2f9840B697081a3996D340544Bcbd9d55EEce0D3) | 11,271 B | `exact_match` | OZ `ERC7984ERC20Wrapper` over canonical WBNB (`rate = 10^12`) with `wrapNative()` |
| `contracts/FirstcallFlapLib.sol` (lib) | [`0x11CbA8d998C63fc094de6DAee83bE5436c1226e0`](https://testnet.bscscan.com/address/0x11CbA8d998C63fc094de6DAee83bE5436c1226e0) | 9,006 B | `exact_match` | Linked library: Flap `description()` v1 JSON formatter (≤ 4KB), live `graduationFloorV2ForLauncher` recheck, `launchTaxTokenV2` parameter builder |
| `contracts/core/Orders.sol` (lib) | [`0x854FcbEe8996D2DAE3Ed8b5D8bc23d586bC35181`](https://testnet.bscscan.com/address/0x854FcbEe8996D2DAE3Ed8b5D8bc23d586bC35181) | 8,937 B | `exact_match` | Linked library: Callbook v0.3 K=32 encrypted order intake, snapshot, full/rationed/proportional-`W` claims, and shortfall settlement |
| `contracts/core/Clearing.sol` (lib) | [`0x3d6C10B297Feb5248f15f02fdd3D680b5166E27a`](https://testnet.bscscan.com/address/0x3d6C10B297Feb5248f15f02fdd3D680b5166E27a) | 7,331 B | `exact_match` | Linked library: 6-step K=32 homomorphic clearing price discovery (`<= 14.71M` HCU per step) |
| `contracts/wrappers/FirstcallTokenWrapper.sol` | Deployed per launch by `FirstcallWrapperDeployer` | 10,502 B | Chain-97 fork E2E verified | Per-launch OZ `ERC7984ERC20Wrapper` measuring actual received balance `W` via `wrapExactReceived()` (ERC-1363 unmeasured callback disabled) |

---

## Architecture

```
Flap Default Form (/create/launcher?chain=bnb-testnet&factory=...)
   │
   ▼  Portal.newLauncher{value: SALT_LOCK_FEE + 0.005 BNB}(factory, abi.encode(FirstcallConfig))
FirstcallLauncherFactory ("lf-v1", immutable Launchers — upgradeVaultImplementation reverts)
   │  clones immutable implementation + validates 32-tier ladder, pToken >= 2 ether, & live Portal floor
   ▼
FirstcallLauncher (clone, initializes FHE coprocessor, implements IStrategy & ILauncherDescription)
   ├─ OPEN:              submitBuy(ladderId, maxBatchId, encQ, encL, proof) -> cWBNB confidentialTransferFrom
   ├─ CLEARING:          6x clearStep(1) (32-tier encrypted flags, edges, choose, 16-tier collect x2, publish 5 handles)
   ├─ DECRYPTING:        settle(1, cleartexts, kmsProof) -> FHE.checkSignatures
   ├─ PRICED:            recheck live Portal floor -> requestUnwrap() -> finalizeUnwrap(proof) [cWBNB -> WBNB -> BNB]
   ├─ EXECUTING (1 tx):  lockSalt(vanity7777Salt) -> launchTaxTokenV2{value: R} -> Portal callback initializeDistribution
   │                     -> deploy FirstcallTokenWrapper (OZ ERC7984ERC20Wrapper) -> wrap exact received W -> SETTLED
   ├─ ABORTING/REFUNDING: undersubscribed / <3 funded / floor drop / salt-frontrun timeout -> rewrap BNB->WBNB->cWBNB -> 100% refund
   └─ SETTLED:           claim(ids[]) delivers floor(W*X_i/S) - floor(W*X_{i-1}/S) cToken + cWBNB refund + claimShortfall
```

---

## What Is Confidential & What Remains Public

Aligned cell-for-cell with [`visibility.json`](visibility.json) and [`THREAT-MODEL.md`](THREAT-MODEL.md) §1:

- **Confidential (FHE-encrypted on-chain):** Individual order quantity `q`, limit tier `L`, required escrow `q * p_L`, actual transferred escrow `t`, non-clearing cumulative demand totals `DL_k`, per-order snapshots, individual fill `x_i`, delivered `cToken` amount, payment `x_i * p*`, cWBNB refund, and shortfall debts. Persistent ACL is restricted to the Launcher, order owner, and up to 3 explicit viewers via `disclose()`.
- **Public on-chain:** Bidder wallet addresses, submission timestamps, total order count, fixed `0.0001 BNB` keeper fee per order, `disclose()` viewer addresses, ERC-20 wrap/unwrap amounts, the 5 aggregate clearing fields (`ok`, `k*`, `S`, `A_p`, `A_lvl` — masked to `0` on failed launches), total raised BNB `R = S * p*`, and launched token/pool/wrapper addresses.
- **Transport-layer metadata (not FHE-encrypted):** Client IP addresses and RPC/relayer request timing are visible to the RPC provider and Zama relayer, and not observed by on-chain participants.

---

## Known Limitations, Operational Guidance & Abuse Risks

1. **Private RPC / MEV-Protected Execution for `execute(salt)` (`F-04`):** Because `salt` is sent as plaintext calldata, repeated public-mempool front-running of `Portal.lockSalt` (`0.005 BNB`/attempt) could delay execution past `deadline` and force a refund (zero fund theft, liveness griefing only). Keepers should submit `execute(salt)` through a **private RPC / MEV-protected builder**; when private submission is unavailable, creators should configure `deadline >= 1800s`.
2. **Zero-Capital Orderbook Slot Exhaustion (`F-01`):** Filling all `MAX_ORDERS = 1,024` slots with unfunded (`0 cWBNB`) orders costs ~`0.66 BNB` gas at `0.1 gwei` (`0.1024 BNB` keeper `FEE` is recoverable if the attacker acts as keeper). Zero escrow theft is possible (`r.q = 0`, `<3` funded bids cancel cleanly and refund 100%); mainnet deployments can layer a per-wallet order cap and non-refundable anti-spam fee split.
3. **Authorized Viewer Trust Boundary (`F-09`):** `disclose(orderId, viewer)` grants permanent `FHE.allow` on order handles. Under OpenZeppelin `ERC7984` v0.5.3, any account holding ACL on a token handle can call `requestDiscloseEncryptedAmount()` to request public on-chain decryption. Disclose only to trusted auditors or counterparties.
4. **Factory Multiplier Timing (`F-02`) & Default Form Encoding (`F-10`):** Creation-time `_checkFloor` runs before `Portal.newLauncher` records `records[launcher]`, so custom `launcherFactoryMultiplier` values take effect in `_canLaunch` during `requestUnwrap()` and `execute()` (safely rewrapping and refunding on mismatch). Live `/create/launcher` form calldata encoding must be verified on testnet prior to mainnet enablement.
5. **Pre-Window Wrapping & Pending Unwrap Dependency:** Wrapping BNB into cWBNB during `State.OPEN` reveals a wallet's budget ceiling (pre-wrap round amounts before open). While in `UNWRAP_REQUESTED`, `finalizeUnwrap` depends on Zama KMS decryption availability before rewrap/refund can complete.
6. **Next Milestones:** Live Flap `/create/launcher` form calldata verification against the deployed BSC Testnet factory (`0x0b615a3844EddC41c62E7a091f47fbc435c54fA9`), independent security/FHE audit, and Flap mainnet (Chain 56) factory enablement.

---

## Simulated, Fork & Self-Operated Component Disclosure

| Component | Environment / Status | Honest Disclosure |
| --- | --- | --- |
| `test/FirstcallFork.t.sol` | **BSC Testnet 97 Fork (`block 149193331`)** | Runs against real deployed Flap Portal v1.3.0, canonical WBNB, real PancakeSwap V2, and Zama FHEVM + `HCULimit` in Foundry fork mode (**0 real tBNB spent**). |
| `script/DeployFirstcall.s.sol` | **Live Deployed on BSC Testnet 97 (`blocks 149224394–149224436`)** | Broadcast live on Chain 97 (`18.62M` gas / `0.00186 tBNB` at `0.1 gwei`). All 7 contracts verified on Sourcify (`6 exact_match`, `1 match`) and live `cast call` getters verified (`lf-v1`, `0.01 BNB` creation fee). Mainnet (Chain 56) not yet deployed. |
| `test/FirstcallUnit.t.sol`, `FirstcallDifferential.t.sol`, `FirstcallHcu.t.sol` | **Local fhEVM Harness** | Uses `@fhevm/forge` local coprocessor/KMS mock and `MockPortal` / `MockWBNB`. |
| `apps/web/` Launch Auction Desk | **Static In-Browser Simulator & Evidence Viewer** | Executes the exact Solidity clearing & prefix-telescoping math locally in TypeScript and renders bundled `deployments/bsc-testnet-97.json`, `visibility.json`, `evidence.json`, `docs/HCU.md`, and `widget/Component.tsx`. Does not broadcast live transactions. |
| `widget/firstcall-launcher-detail-v1.zip` | **VERIFIED (`BOUND LIVE FACTORY`, 4,855 B)** | `manifest.json` bound to live BSC Testnet factory `0x0b615a3844EddC41c62E7a091f47fbc435c54fA9` and packaged with `--strict-production` (0 errors). |

---

## Verification Summary

### 1. Real BSC Testnet 97 Flap Portal Fork E2E (`test/FirstcallFork.t.sol`)
Executed against live BSC Testnet block **`149193331`** (Portal `0x000042108465206185A077Edc3F3fd2b49060000`, WBNB `0xae13...a7cd`, real Pancake V2 Pair, real Zama FHEVM + `HCULimit`, **0 real tBNB spent**):
- **`test_fork_endToEndRealFlapPortalAndPoolPriceParity`**: **PASS**
  - `k* = 5`, `p* = 60` raw/lot (`0.00006 BNB/lot`, +20% above floor `p_0 = 50`), total raise `R = 3.0 BNB` (`3,000,000,000,000,000,000` wei).
  - Launched vanity token `0x16f1Dd413FeF8Ea512A982a9A5900B594B8B7777` (ends in `0x7777`), V2 pool `0xa3509131245d954D7A1A65aF466AFE2c6Bf79556`, wrapper `0xFb02F4fa07b34d7a3587051169EE9E18D237263C`.
  - Pool reserves: `500,000,000 ether` token & `3.0 BNB` WBNB -> **`poolWbnbRes / supplyLots == p*` (0 wei deviation)**; LP burned to `0x...dEaD` (`totalSupply - 1000`); `0` transfer tax on `initializeDistribution` & `FirstcallTokenWrapper` (`W == 5e14`); all 5 subscribers received exact confidential tokens & cWBNB refunds, and user 0 unwrapped back to real `FlapDirectTaxToken` ERC-20.
- **`test_fork_saltFrontrunAndTimeoutRewrapRefund`**: **PASS**
  - Front-runner locks vanity salt on real Portal -> Launcher reverts atomically keeping `UNWRAPPED` -> post-deadline `abort(1)` rewraps native BNB -> WBNB -> cWBNB and refunds 100% to all subscribers.

### 2. Local Unit, Differential, HCU, Mutation, Static Analysis & Red-Team
- **Foundry Offline Suites (`forge test --no-match-path "test/*Fork*.t.sol"`)**: **19/19 PASS**
  - `test/FirstcallUnit.t.sol`: **15/15 PASS** (includes Gate-4 red-team `F-03`, `F-06`, and `F-11a` regressions)
  - `test/FirstcallDifferential.t.sol`: **256/256 fuzz runs PASS** (0 counterexamples across K=32, random `S`, unfunded bids, and both `W % S == 0` and transfer-tax `W % S != 0` proportional scaling)
  - `test/FirstcallHcu.t.sol` (`docs/HCU.md`): **3/3 PASS** — all 23 operations `<= 15M` HCU & `<= 4M` depth (`claim full x6`: **14,970,768 HCU**, depth **2,088,000**; `claim rationed x2`: **14,838,512 HCU**, depth **3,682,064**; `clearStep` max: **14,713,032 HCU**)
- **Mutation Testing (`script/mutation.ps1`, `script/mutation.log`)**: **6/6 KILLED**
- **Slither 0.11.6 (`docs/STATIC-ANALYSIS.md`)**: 66 contracts, 102 detectors, all 2 High & 66 Medium findings documented and disposed with 0 unresolved issues.
- **Red-Team Audit & Gate-4 Remediation (`docs/REDTEAM-REPORT.md`)**: 0 Critical, 0 High, 4 Medium, 6 Low audited and addressed/bounded.
- **Web Console & Widget (`apps/web/`)**: **16/16 Vitest tests PASS**, `tsc --noEmit` 0 errors, `vite build` clean.
- **Live BSC Testnet Deployment (`deployments/bsc-testnet-97.json`)**: Broadcast live via `script/DeployFirstcall.s.sol` (blocks `149224394`–`149224436`, `18,616,902` gas / `0.00186 tBNB` at `0.1 gwei`): `FirstcallLauncherFactory` `0x0b615a3844EddC41c62E7a091f47fbc435c54fA9` (`exact_match`), `FirstcallLauncher` impl `0x7F1c8D6165A92329409be94Ff7C2746B2C06BCFE` (`match`), `FirstcallWrapperDeployer` `0x719d3397D6feea180C50C2d4B2Faa6D26C786d35` (`exact_match`), `ConfidentialWBNB` `0x2f9840B697081a3996D340544Bcbd9d55EEce0D3` (`exact_match`), plus linked libraries `FirstcallFlapLib`, `Orders`, and `Clearing` (`exact_match`). Live `cast call` confirmed `factorySpecVersion() = "lf-v1"`, `quoteCreationFee() = 0.01 BNB`, and `cWBNB.rate() = 1e12`.

---

## Reproduce Locally

```sh
# 1. Install dependencies (OZ confidential-contracts peerDep requires --legacy-peer-deps)
npm install --legacy-peer-deps

# 2. Build & check EIP-170 contract sizes (production contracts only)
forge build --sizes --skip 'test/**' 'script/**'

# 3. Run unit, HCU, and 256-run differential suites (19/19 PASS)
forge test --no-match-path "test/*Fork*.t.sol" -vv

# 4. Run real BSC Testnet 97 Flap Portal fork E2E tests (requires chain-97 RPC URL; 0 tBNB spent)
BNB_SMART_CHAIN_TESTNET_RPC_URL="https://bsc-testnet-rpc.publicnode.com" FORK_BLOCK=149193331 forge test --match-contract FirstcallForkTest -vv

# 5. Dry-run BSC Testnet deployment script on fork (no --broadcast)
forge script script/DeployFirstcall.s.sol --fork-url "https://bsc-testnet-rpc.publicnode.com" -vv

# 6. Run 6-mutant mutation suite (Windows PowerShell)
powershell -ExecutionPolicy Bypass -File script/mutation.ps1

# 7. Run Slither static analysis
slither . --filter-paths "node_modules|test/|script/" --exclude-dependencies

# 8. Package & verify Flap launcher-detail/v1 Workbench ZIP, typecheck, test (16/16), and build static Web Console
cd apps/web
npm install
npm run package:widget
npm run typecheck
npm test
npm run build
```

---

## Web Console (`apps/web/`) & Flap `launcher-detail/v1` Widget (`widget/`)

- **`apps/web/`**: Zero-CDN static Launch Auction Desk built with Vite, React 19, and strict TypeScript (with Cloudflare Pages `public/_headers` enforcing COOP `same-origin`, COEP `credentialless`, CORP `same-origin`, and strict CSP). Includes:
  1. Interactive K=32 fixed-supply clearing & 0-wei pool parity simulator (pre-loaded with the BSC Testnet 97 Flap Portal fork proof plus undersubscribed, rationed pro-rata, transfer-tax `W % S != 0`, and salt front-run rewrap presets), 50% fixed split parity table, and 72h BSC Mainnet sniper telemetry.
  2. Live Flap `launcher-detail/v1` Workbench preview rendering `widget/Component.tsx` across `EN`/`ZH`/`KO` (27 symmetric keys) and 6 lifecycle phases (`PREP`, `OPEN`, `CLEARING`, `UNWRAPPED`, `SETTLED`, `REFUNDING`), bound to the live BSC Testnet factory `0x0b615a3844EddC41c62E7a091f47fbc435c54fA9`.
  3. Selective Visibility Matrix bundled directly from root `visibility.json` distinguishing `HIDDEN (FHE)` vs `NOT VISIBLE` (transport layer).
  4. Live BSC Testnet (Chain 97) deployment ledger (`deployments/bsc-testnet-97.json`), Fork Proofs, 23-row HCU & depth budget, EIP-170 runtime sizes, and Slither 0.11.6 audit disposition ledger bundled directly from root `evidence.json`.
- **`widget/`**: Contains the 3-file read-only Flap Workbench package (`manifest.json`, `Component.tsx`, `i18n.json`) and its verified flat-root archive `widget/firstcall-launcher-detail-v1.zip` (**4,855 B**, `--strict-production` verified) conforming to `configContract: "launcher-detail/v1"`, bound to live Chain-97 `factoryAddress` `0x0b615a3844EddC41c62E7a091f47fbc435c54fA9`, reading 8 zero-arg getters from `FirstcallLauncher` (`batchState`, `orderCount`, `closeAt`, `clearingPriceWei`, `raisedWei`, `launchedToken`, `launchedPool`, `wrappedToken`) with `en`/`zh`/`ko` translations and inline JSX styles only.

## Third-Party SDKs & License

- **Zama fhEVM:** `@fhevm/solidity 0.14.9`, `@fhevm/forge 0.14.2`, `encrypted-types 0.0.4`
- **OpenZeppelin:** `@openzeppelin/confidential-contracts 0.5.3` (`ERC7984`, `ERC7984ERC20Wrapper`), `@openzeppelin/contracts 5.6.1`
- **Flap Pool Launch:** `LauncherFactoryBase` (`lf-v1`), `LauncherBase`, `IStrategy`, `LaunchExtensionHelper`, and `launcher-detail/v1` Workbench runtime contract
- **License:** All original Firstcall source code in this repository is licensed under the [MIT License](LICENSE).
- **Media Disclosure:** The published demo video (https://youtu.be/XtuVjiDemPM) uses synthesized English narration.

## Additional Documentation

- [`deployments/bsc-testnet-97.json`](deployments/bsc-testnet-97.json) — Live BSC Testnet (Chain 97) deployment addresses, tx hashes, gas metrics, Sourcify statuses, and live `cast call` readings
- [`THREAT-MODEL.md`](THREAT-MODEL.md) — 8-section Selective Visibility threat model & mainnet path
- [`visibility.json`](visibility.json) — Machine-readable visibility matrix (8 facts × 8 actors)
- [`evidence.json`](evidence.json) — Machine-readable verification evidence index
- [`docs/BSC-SNIPER-DATA.md`](docs/BSC-SNIPER-DATA.md) — 72h BSC Mainnet empirical Flap launch sniping & bundling summary
- [`docs/HCU.md`](docs/HCU.md) — Full 23-row HCU, depth, and gas measurement table
- [`docs/STATIC-ANALYSIS.md`](docs/STATIC-ANALYSIS.md) — Slither 0.11.6 full disposition report
- [`docs/REDTEAM-REPORT.md`](docs/REDTEAM-REPORT.md) — Independent blind red-team audit & Gate-4 remediation report (0 Critical, 0 High, 4 Medium, 6 Low)
- [`script/mutation.log`](script/mutation.log) — 6-mutant kill transcript
