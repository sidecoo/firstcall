# Firstcall

**Firstcall** is an immutable, FHE-encrypted 32-tier subscription Launcher integrated natively with **Flap Pool Launch** (`Portal v1.3.0` on BSC Testnet / `v1.3.1` on BNB Chain) and **Zama fhEVM**, supporting both **native BNB (`cWBNB`)** and **ERC-20 USD (`cUSD`)** quote factories.

- **Web Console:** https://firstcall.sidecoo.com (zero-wallet 60-second judge tour above the fold + live Chain-97 browser FHE desk)
- **Flap UI Verified Package (Format-Version 6):** [`widget/firstcall-verified-package.zip`](widget/firstcall-verified-package.zip) (`18,581 B`, `SHA-256: eb2025b987d686c6950857f69448c462cb3cdec8633b1002747ebffa7ffeb14d`, `yarn vault:check` 0 issues, `yarn vault:e2e --chain 97` 12/12 PASS, `yarn vault:verify-package` **PASS** · Status: **verified & packaged for Flap Dev Group preview link issuance; not yet approved by Flap** · [Submission Guide](widget/FLAP-SUBMISSION.md))
- **Demo Video:** https://youtu.be/XtuVjiDemPM (1:26)
- **Repository:** https://github.com/sidecoo/firstcall (CI: [`.github/workflows/ci.yml`](.github/workflows/ci.yml))
- **License:** [MIT](LICENSE)

### 60-Second Judge Path (No Wallet Required)

| Step (~20s each) | Do This | Verify This |
| --- | --- | --- |
| **1. Live Flap Pool & `0 wei` Spread** | Open [firstcall.sidecoo.com](https://firstcall.sidecoo.com) (Step 1 above the fold) or [Flap Official Settled Pool](https://abc.flap.sh/launcher/0xc0Df8A16E33711C6443CD0557224C721eb821E9E?chain=bnb-testnet) | Real `0x7777` token [`FCLV`](https://testnet.bscscan.com/address/0x8807C62935c2C4B854da9B77Eb1208488e177777), real PancakeSwap V2 pool [`0x28a4...C0B6`](https://testnet.bscscan.com/address/0x28a488AB859BaAF18C18bD38A2677F247782C0B6) (`300M FCLV` / `3,477.819 USD` = `p*`, **`0 wei` spread**, `100%` LP burned, `creatorBuyQuote = 0`) |
| **2. Live Swap & `TaxProcessor.dispatch()`** | Click **Step 2** in the Judge Tour or open [`0x66d2...2c4b`](https://testnet.bscscan.com/tx/0x66d253bfee18d5564ad6cd29cc77b0e37663ec6552c0fcbb64d1c4fdacaa2c4b) | Combined `1,150 USD` buys + sell tax flush ([`0xe942...9efd`](https://testnet.bscscan.com/tx/0xe9429bca144349b7cba916d19f04e10f81908c336c5f6ac0e899a1744c699efd)) burned `1,233,721.66 FCLV`, routed `26.883 USD` into [`TaxProcessor`](https://testnet.bscscan.com/address/0x50AD182ed53f5749A51f9b94746aBF95d032E298), and Flap's keeper auto-dispatched `24.322697 USD` to creator `MARKETING` |
| **3. `<3` Quorum Zero-Leakage & Format-6 ZIP** | Click **Step 3** in the Judge Tour or open [`0xb3b9...42ce`](https://testnet.bscscan.com/tx/0xb3b9f16bf9a6205ba10b48b3cee1d81fc9a3b37f7a6be67ea1b216cf0e2942ce) | Oversubscribed 2-bidder launcher [`0x0ccF...937F`](https://testnet.bscscan.com/address/0x0ccFB469A3C5A6A16074Cfa3602f8D0903B3937F) decrypted **160 bytes of all zeros** (zero demand leakage) + `100%` lossless `cUSD` refunds; Format-Version 6 ZIP (`SHA-256: eb2025b9...ffeb14d`) passed `vault:verify-package` (pending Flap Dev Group preview link) |

> **Shared Engine Disclosure:** Firstcall's fixed-supply encrypted clearing libraries (`contracts/core/Clearing.sol`, `Orders.sol`, `CallbookBook.sol`, `LaunchBook.sol`, `FixedSupplyBook.sol`) are adapted from our shared open-source `callbook` v0.3 encrypted batch-auction engine, extended here for dual-quote (`BNB` / `ERC-20`) Flap Pool Launch settlement, creator early vanity-salt pre-locking (`lockSaltEarly`), deferred per-launch ERC-7984 token wrapper deployment, exact proportional delivery by actual wrapped supply `W`, and a 6-order full-claim batch cap (`<= 15M` HCU).

---

## Live Proof on the Real Official Flap Pool Launch Portal (BSC Testnet — Chain 97)

Firstcall v2 executed a **complete, live, end-to-end Zama FHE token launch** on the **real official Flap Pool Launch Portal (`0x000042108465206185A077Edc3F3fd2b49060000`)** using Flap's official mintable Testnet USD quote (`0x190C989D5665a0e404B444b53CAE9AbCfb600157`) and real Zama KMS threshold decryption (`deployments/bsc-testnet-97.json`):

| Live On-Chain Milestone (Chain 97) | Verified Value / Explorer Link |
| --- | --- |
| Settled USD Launcher Clone | [`0xc0Df8A16E33711C6443CD0557224C721eb821E9E`](https://testnet.bscscan.com/address/0xc0Df8A16E33711C6443CD0557224C721eb821E9E) ([`newLauncher` tx](https://testnet.bscscan.com/tx/0xa649bc94708e43891b80644c3f085147c1caaab4e7d5bdc8c41aff8655fb5ef0) · [Official Flap Page](https://abc.flap.sh/launcher/0xc0Df8A16E33711C6443CD0557224C721eb821E9E?chain=bnb-testnet)) |
| Early Vanity Salt Lock (`F-04`) | [`lockSaltEarly` tx](https://testnet.bscscan.com/tx/0x32eb9495b45b1a191a8dded26c39bc91ae29d0baa5d5247a374bb9367a569fab) |
| 3 Real Zama FHE Encrypted Bids | [`bid #0`](https://testnet.bscscan.com/tx/0xca5e6a36f7f22363a053f7958b76f64f92d751249b09dc697bf362ddac458f16) · [`bid #1`](https://testnet.bscscan.com/tx/0x88753fb490c95c2fa43ae14e21f55971ebe8fcfa0450131f1003675ed4198030) · [`bid #2`](https://testnet.bscscan.com/tx/0xa6ce8a82f019b6af74a8d9a8a0478d44d431db47bbdde624383f7936d1df5e8c) |
| Real Zama KMS Settlement & Unwrap | [`settle` tx](https://testnet.bscscan.com/tx/0xff65b58fd658e3008e23582327c3ea1e31b5264fc67d85247cbb126d1b4c989f) · [`finalizeUnwrap` tx](https://testnet.bscscan.com/tx/0x2ddaefa48a7c07ddd65d5e9a753000dcd969520f55c01c121647f63aaf8bd151) |
| Official `Portal.launchTaxTokenV2` Execution | [`execute(0x0)` tx](https://testnet.bscscan.com/tx/0xbb61b0fd28b99c5b270e8f8b68b45e1954823403fee86d49be661899430e13f7) |
| Launched `0x7777` Vanity Token (`FCLV`) | [`0x8807C62935c2C4B854da9B77Eb1208488e177777`](https://testnet.bscscan.com/address/0x8807C62935c2C4B854da9B77Eb1208488e177777) |
| Real PancakeSwap V2 USD Pool | [`0x28a488AB859BaAF18C18bD38A2677F247782C0B6`](https://testnet.bscscan.com/address/0x28a488AB859BaAF18C18bD38A2677F247782C0B6) (`300,000,000 FCLV` / `3,477.819 USD`, **`0 wei` spread**, `100%` LP burned to `0x...dEaD`) |
| Per-Launch `ERC-7984` Token Wrapper | [`0x460675D05a1eCCeC06eA45f9f2bC6Da30B7ddCDc`](https://testnet.bscscan.com/address/0x460675D05a1eCCeC06eA45f9f2bC6Da30B7ddCDc) |
| Permissionless Claims + Post-Claim `confidentialTransfer` | [`claim(0,1)`](https://testnet.bscscan.com/tx/0xa7043f27857cc92f0235e2a8841c847587ad0f89b31d1e867f45086c8dd9c221) · [`claim(2)`](https://testnet.bscscan.com/tx/0xdf3dde0bd84ec4bffa9a2963250ec3d4133c78320c0c17c84b7b488a0dce13a7) · [`confidentialTransfer -> Fresh B`](https://testnet.bscscan.com/tx/0x9510caad25213d82fcdefbc510841668469dbab526aa830a35eb25a122dd8734) |
| **Post-Launch V2 Swaps + `TaxProcessor` Dispatch Proof (v3)** | Combined `1,150 USD` buys ([`150 USD`](https://testnet.bscscan.com/tx/0x5b5b75c8c3023593fd4740196682f68fdac8a00e926300539d665ae3263233a9) + [`1,000 USD`](https://testnet.bscscan.com/tx/0x00031dc477477c4189cec5d6078c491edb6b31b5b71a7ecfe4f3644ddbb80af1)) & [`Sell + Tax Flush`](https://testnet.bscscan.com/tx/0xe9429bca144349b7cba916d19f04e10f81908c336c5f6ac0e899a1744c699efd) (`1,233,721.66 FCLV` burned to `0x...dEaD`, `26.883 USD` into TaxProcessor [`0x50AD...E298`](https://testnet.bscscan.com/address/0x50AD182ed53f5749A51f9b94746aBF95d032E298)) · [`Flap Keeper Auto-Dispatch (blk 150181246)`](https://testnet.bscscan.com/tx/0x66d253bfee18d5564ad6cd29cc77b0e37663ec6552c0fcbb64d1c4fdacaa2c4b) (`24.322697 USD` to creator `MARKETING` wallet + `2.560284 USD` Flap protocol fee; follow-up [`dispatch()`](https://testnet.bscscan.com/tx/0x66ae535ef4fa7d2186472168fefcd788d8b775e88251c828322f6f57c3ca87a7) confirmed 0 pending) |
| **Sub-Quorum (`<3`) Failed Auction 0-Leakage & Refund Proof (v3)** | Launcher [`0x0ccFB469...37F`](https://testnet.bscscan.com/address/0x0ccFB469A3C5A6A16074Cfa3602f8D0903B3937F) ([`create`](https://testnet.bscscan.com/tx/0x1b0efdc8b71850262b0f196f0b94a6467aa185249973f55a04a473d67e913178), 2 oversubscribed FHE bids `3,600 lots >= 3,000 supply`: [`#0`](https://testnet.bscscan.com/tx/0x517e3810dbfded0308757afce477875abcd5e02cc74ecd203603b6a3cef6eb5f) / [`#1`](https://testnet.bscscan.com/tx/0x34cf07e45fe88e8b720881b6d999e53765dbaba99a9879872c3938022c308fe0)) · [`KMS settle()`](https://testnet.bscscan.com/tx/0xb3b9f16bf9a6205ba10b48b3cee1d81fc9a3b37f7a6be67ea1b216cf0e2942ce) (**160 bytes of all zeros** — real total raised never leaked, `REFUNDING`) · [`claimRefund(0)`](https://testnet.bscscan.com/tx/0x24d59d2562b13e1bcc639810de00e505baabc180b6ad3ec3c77cbfa04dae3f21) · [`claimRefund(1)`](https://testnet.bscscan.com/tx/0xd7b00c841da4ddac99616e7bccad17b419d33398428eb96931d5b9ccbf34c8a0) (100% lossless `cUSD` refund) |
| **Live 40-Day `OPEN` Demo Launcher (Interactive Bidding)** | [`0xA2Bb9bf629D193B272c3Df1e759278Da402A6749`](https://testnet.bscscan.com/address/0xA2Bb9bf629D193B272c3Df1e759278Da402A6749) ([Official Flap Page](https://abc.flap.sh/launcher/0xA2Bb9bf629D193B272c3Df1e759278Da402A6749?chain=bnb-testnet), open until `2027-01-28`, pre-populated with 2 team-seeded FHE bids [`#0`](https://testnet.bscscan.com/tx/0xc4555bf05cb8823c317d3f3869066c2a83124431bc3c082d8dbe122e52478c5f) / [`#1`](https://testnet.bscscan.com/tx/0xebc5e141e935003e443123934947f09e8965cea90cb4674e7b5bbd77717a9cd5), testable with 1-Click Guided Bid in `apps/web`) |

---

## Target Users

1. **Token Creators on Flap Pool Launch:** Projects seeking fair opening price discovery without block-0 sniping or creator-bundle optics (`creatorBuyQuote = 0`, 50% liquidity pooled at exact clearing price, LP burned to `0x...dEaD`, creator revenue strictly from transparent post-launch tax `MARKETING` slot, vanity salt pre-locked via `lockSaltEarly`).
2. **Subscribers / Community Buyers:** Participants who want to bid size and maximum valuation without leaking intent to the mempool, creators, or rival bidders, receiving confidential ERC-7984 token allocations and refunds (and able to transfer confidentially to a fresh address via `ERC7984.confidentialTransfer`).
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
- Every subscriber bids `(quantity q, limit tier L)` in **Zama FHE ciphertexts** across **K = 32** strictly increasing price tiers, escrowing `q * p_L` in **cWBNB** or **cUSD** (`ERC-7984`, 6 decimals, `1 raw = 10^12 wei`).
- After the window closes, the contract homomorphically finds the highest clearing price `p*` whose cumulative demand covers `S` (6-step clearing, every step `<= 14.71M` HCU).
- Total supply `U = 2S` is split **50% to the V2 liquidity pool (`S` tokens + `R = S * p*` quote)** and **50% to subscribers (`S` tokens, wrapped into a per-launch OZ `ERC7984ERC20Wrapper`)**.
- **`creatorBuyQuote = 0`**, **`antiSniperMode = 0`**, LP burned to `0x...dEaD`, and **initial V2 pool price equals the exact clearing price `p*` (`0 wei` opening discount)**.

### Why Firstcall Beats Fixed-Raise, Commit-Reveal, Fixed-ZK, and Plaintext CCA

Cross-chain empirical literature documents the same launchpad failure mode observed in our 72h BSC Mainnet dataset (`27,622` Flap launches):
- **Szwajcok et al. (2026, ACM CCS, `arXiv:2609.10246`)** tracked **15 million** bonding-curve coins, categorizing five systematic manipulation modes (wash trading, creator obfuscation, coordinated dumps, copycats, and social media manipulation) alongside low-latency Manipulation-as-a-Service (MMaaS) tooling.
- **Gafarov (2026, `arXiv:2610.39458` preprint)** prospectively measured **200,443** token mints, documenting correlations between fast-wallet early-buyer teams, early curve concentration, and negative returns for later retail followers.
- **Uniswap Labs × Aztec Continuous Clearing Auction (CCA) Specification** demonstrated why uniform-price clearing coupled directly to opening AMM liquidity dominates fixed-price and first-come-first-served sniping rent.

**Breaking Flap's Uniform-Price Coupling:** Flap Pool Launch enforces `poolToken + distribution.amount == totalSupply`. Because variable clearing prices appear coupled to initial V2 reserves, most confidential launchers fall back to fixed-price crowdfunding without price discovery. Firstcall breaks this coupling mathematically via **fixed supply `U = 2S`** (`50%` V2 pool = `S` tokens, `50%` `FirstcallTokenWrapper` = `S` tokens) and **`poolQuote = S * p*`**, guaranteeing `poolPrice = (S * p*) / S = p*` (**exact `0 wei` opening spread**) for every clearing tier `k* in [0, 31]`.

| Launch Architecture | Sealed Demand Privacy | Opening Price Discovery | Flap Pool Parity, Failure Privacy & UI Package |
| --- | --- | --- | --- |
| **Fixed-Raise FHE Crowdfunding** | Encrypted contributions; zero-leakage fail achievable | **None** (falls back to static valuation due to `poolToken + distribution.amount == totalSupply` coupling) | Static raise only; no encrypted orderbook clearing |
| **Commit-Reveal Launchers** | Plaintext bid amounts exposed on reveal; vulnerable to last-revealer abort | Reveal-phase plaintext clearing | Two-phase UX friction; no FHE post-claim confidentiality |
| **Fixed-Denomination ZK Pools** | Anonymous notes (requires trusted setup); public deposit sizing | **None** (fixed curve / direct pool seed) | No encrypted orderbook price discovery |
| **Plaintext CCA (Uniswap × Aztec)** | Mid-auction demand curve visible on-chain to bots | Uniform clearing into AMM pool | Proves uniform clearing superiority, but lacks sealed FHE demand |
| **Firstcall (32-Tier FHE + Flap Pool Launch)** | **Single-phase Zama FHE** (`q`, `L`, escrow, fills, refunds, `cToken` transfers); zero reveal abort | **32-tier uniform clearing `p*`** solved in 6 bounded FHE steps (`<= 14.71M` HCU) | **Live official Flap Portal launch (`0 wei` spread, LP burned)** + live `TaxProcessor.dispatch()` + live `<3` quorum **all-zero 0-leakage** refund + **Format-Version 6 Verified Flap UI Package** (`yarn vault:verify-package` PASS) |

---

## Chains & Contract Addresses

### External Protocol Contracts Integrated

| Component | BSC Testnet (Chain 97) | BNB Chain Mainnet (Chain 56) | Explorer |
| --- | --- | --- | --- |
| Flap Pool Launch Portal (`hub`) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.0) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.1) | [BscScan Testnet](https://testnet.bscscan.com/address/0x000042108465206185A077Edc3F3fd2b49060000) / [Mainnet](https://bscscan.com/address/0x000042108465206185A077Edc3F3fd2b49060000) |
| Flap Guardian | `0x00004d58290854c5E9880F4b5B1993c6Ad8b0000` | `0x9e27098dcD8844bcc6287a557E0b4D09C86B8a4b` | Resolved via `LaunchVaultAddresses` |
| Canonical WBNB | `0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd` | `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` | [BscScan Testnet](https://testnet.bscscan.com/address/0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd) / [Mainnet](https://bscscan.com/address/0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c) |
| Official Flap Testnet USD | `0x190C989D5665a0e404B444b53CAE9AbCfb600157` | N/A (Testnet quote) | [BscScan Testnet](https://testnet.bscscan.com/address/0x190C989D5665a0e404B444b53CAE9AbCfb600157) |

### Firstcall v2 Contracts (Live BSC Testnet — Chain 97)

Deployed live on **BSC Testnet (Chain 97)** via `FOUNDRY_PROFILE=production` (`via_ir = true`, `optimizer_runs = 20`) and `script/DeployFirstcall.s.sol` (blocks `149,382,053`–`149,382,105`, deployer `0x34C6CAB59c8b40889bfCef4D9Fe741e9c9FD6c36`, `0.00209 tBNB` for the 8 new v2 contracts; full manifest in [`deployments/bsc-testnet-97.json`](deployments/bsc-testnet-97.json)). **10/10 contracts verified on Sourcify** (`8 exact_match`, `2 match` for library-linked `FirstcallLauncher` implementations).

| Contract | BSC Testnet (Chain 97) Address | Runtime Size (≤ 24,576 B) | Sourcify | Responsibility |
| --- | --- | ---: | --- | --- |
| `FirstcallLauncherFactory (USD)` | [`0xBE2A2bD902788b366250E962497a046158e6199d`](https://testnet.bscscan.com/address/0xBE2A2bD902788b366250E962497a046158e6199d) | 8,179 B | `exact_match` | Flap `LauncherFactoryBase` (`lf-v1`) bound to Flap Testnet USD / `cUSD` (`launcherCount = 3`: live settled + 40-day OPEN demo + `<3` quorum fail proof) |
| `FirstcallLauncher (USD impl)` | [`0x5951FF88Bd1C911E777519972686f96A0C872840`](https://testnet.bscscan.com/address/0x5951FF88Bd1C911E777519972686f96A0C872840) | **21,624 B** | `match` | Immutable ERC-20 USD-quoted Launcher (`2,952 B` EIP-170 margin), `lockSaltEarly`, `IStrategy` callback, 8 widget getters |
| `FirstcallTokenWrapper (cUSD)` | [`0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7`](https://testnet.bscscan.com/address/0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7) | 9,251 B | `exact_match` | OZ `ERC7984ERC20Wrapper` over Flap Testnet USD (`rate = 10^12`, 6 decimals) |
| `FirstcallLauncherFactory (BNB)` | [`0x431c32855261689a68be7175218C11Ee9D226408`](https://testnet.bscscan.com/address/0x431c32855261689a68be7175218C11Ee9D226408) | 8,179 B | `exact_match` | Flap `LauncherFactoryBase` (`lf-v1`) bound to native BNB / `cWBNB` |
| `FirstcallLauncher (BNB impl)` | [`0x13715179765D4bf4AbB4Fd65E9F0007869Ed3F8C`](https://testnet.bscscan.com/address/0x13715179765D4bf4AbB4Fd65E9F0007869Ed3F8C) | **21,624 B** | `match` | Immutable native-BNB Launcher (`2,952 B` EIP-170 margin), `lockSaltEarly`, `IStrategy` callback, 8 widget getters |
| `FirstcallWrapperDeployer` | [`0x719d3397D6feea180C50C2d4B2Faa6D26C786d35`](https://testnet.bscscan.com/address/0x719d3397D6feea180C50C2d4B2Faa6D26C786d35) | 13,600 B | `exact_match` | Dedicated per-launch `FirstcallTokenWrapper` deployer (reused verified v1 deployment built at `runs=200`; `12,192 B` under v2 production profile) |
| `ConfidentialWBNB` | [`0x2f9840B697081a3996D340544Bcbd9d55EEce0D3`](https://testnet.bscscan.com/address/0x2f9840B697081a3996D340544Bcbd9d55EEce0D3) | 11,271 B | `exact_match` | OZ `ERC7984ERC20Wrapper` over canonical WBNB (`rate = 10^12`) with `wrapNative()` (reused verified v1 deployment built at `runs=200`; `9,712 B` under v2 production profile) |
| `FirstcallFlapLib` (lib) | [`0xF934806FD70001ffB04a0fF3FDbAd79a8f642833`](https://testnet.bscscan.com/address/0xF934806FD70001ffB04a0fF3FDbAd79a8f642833) | 8,781 B | `exact_match` | Linked library: Flap `description()` JSON, live floor recheck, dual-quote unwrap/rewrap, `launchTaxTokenV2` builder |
| `Orders` (lib) | [`0x708040Ec694793bB49BB3DE34D13DBF91cE263AA`](https://testnet.bscscan.com/address/0x708040Ec694793bB49BB3DE34D13DBF91cE263AA) | 9,347 B | `exact_match` | Linked library: Callbook v0.3 K=32 encrypted order intake, snapshot, claims, and shortfall settlement |
| `Clearing` (lib) | [`0x4E99b09D0BC2703571833fc98E364e47a9BccF7F`](https://testnet.bscscan.com/address/0x4E99b09D0BC2703571833fc98E364e47a9BccF7F) | 6,626 B | `exact_match` | Linked library: 6-step K=32 homomorphic clearing price discovery (`<= 14.71M` HCU per step) |

---

## Architecture

```
Direct Portal Call (`Portal.newLauncher` via `script/live-usd-launch.mjs` or Web Console; Flap `/create/launcher` UI registration pending Workbench submission)
   │
   ▼  Portal.newLauncher{value: SALT_LOCK_FEE + 0.005 BNB}(factory, abi.encode(FirstcallConfig))
FirstcallLauncherFactory ("lf-v1", immutable Launchers — dedicated BNB or ERC-20 USD quote factory)
   │  clones immutable implementation (21,624 B) + validates 32-tier ladder, pToken >= 2 ether, & live Portal floor
   ▼
FirstcallLauncher (clone, initializes FHE coprocessor, implements IStrategy & ILauncherDescription)
   ├─ OPEN:              optional creator lockSaltEarly(vanity7777Salt) [fixes F-04]
   │                     submitBuy(ladderId, maxBatchId, encQ, encL, proof) -> cWBNB/cUSD confidentialTransferFrom
   ├─ CLEARING:          6x clearStep(1) (32-tier encrypted flags, edges, choose, 16-tier collect x2, publish 5 handles)
   ├─ DECRYPTING:        settle(1, cleartexts, kmsProof) -> FHE.checkSignatures
   ├─ PRICED:            recheck live Portal floor -> requestUnwrap() -> finalizeUnwrap(proof) [cWBNB->BNB or cUSD->USD]
   ├─ EXECUTING (1 tx):  use lockedSalt (or lockSalt) -> launchTaxTokenV2 -> Portal callback initializeDistribution
   │                     -> deploy FirstcallTokenWrapper (OZ ERC7984ERC20Wrapper) -> wrap exact received W -> SETTLED
   ├─ ABORTING/REFUNDING: undersubscribed / <3 funded / floor drop / timeout -> rewrap quote -> 100% refund
   └─ SETTLED:           claim(ids[]) delivers floor(W*X_i/S) - floor(W*X_{i-1}/S) cToken + quote refund + claimShortfall
                         -> subscribers may optionally call cToken.confidentialTransfer(freshWalletB, encAmt, proof)
```

---

## What Is Confidential & What Remains Public

Aligned cell-for-cell with [`visibility.json`](visibility.json) and [`THREAT-MODEL.md`](THREAT-MODEL.md) §1:

- **Confidential (FHE-encrypted on-chain):** Individual order quantity `q`, limit tier `L`, required escrow `q * p_L`, actual transferred escrow `t`, non-clearing cumulative demand totals `DL_k`, per-order snapshots, individual fill `x_i`, delivered `cToken` amount, payment `x_i * p*`, quote refund, shortfall debts, and post-claim `ERC7984.confidentialTransfer` amounts. Persistent ACL is restricted to the Launcher, order owner, and up to 3 explicit viewers via `disclose()`.
- **Public on-chain:** Bidder wallet addresses (including sender/recipient addresses on post-claim `confidentialTransfer`), submission timestamps, total order count, fixed `0.0001 BNB` keeper fee per order, `disclose()` viewer addresses, ERC-20 wrap/unwrap amounts, the 5 aggregate clearing fields (`ok`, `k*`, `S`, `A_p`, `A_lvl` — masked to `0` on failed launches), total raised quote `R = S * p*`, and launched token/pool/wrapper addresses.
- **Transport-layer metadata (not FHE-encrypted):** Client IP addresses and RPC/relayer request timing are visible to the RPC provider and Zama relayer, and not observed by on-chain participants.

---

## Known Limitations, Operational Guidance & Abuse Risks

1. **Early Vanity Salt Pre-Lock (`F-04` Mitigated in v2):** Creators can lock their `0x7777` vanity salt via `lockSaltEarly(salt)` immediately after creation (using the pre-funded `saltFeeReserve` before `execute`). If left unlocked until `execute(salt)`, keepers should use a private RPC or set `deadline >= 1800s`; repeated griefing can only cause a 100% refund and never steal funds.
2. **Zero-Capital Orderbook Slot Exhaustion (`F-01`):** Filling all `MAX_ORDERS = 1,024` slots with unfunded (`0 cWBNB`/`0 cUSD`) orders costs ~`0.66 BNB` gas at `0.1 gwei` (`0.1024 BNB` keeper `FEE` is recoverable if the attacker acts as keeper). Zero escrow theft is possible (`r.q = 0`, `<3` funded bids cancel cleanly and refund 100%).
3. **Authorized Viewer Trust Boundary (`F-09`):** `disclose(orderId, viewer)` grants permanent `FHE.allow` on order handles. Under OpenZeppelin `ERC7984` v0.5.3, any account holding ACL on a token handle can call `requestDiscloseEncryptedAmount()` to request public on-chain decryption. Disclose only to trusted auditors or counterparties.
4. **Factory Multiplier Timing (`F-02`) & Flap Default Form UI Registration (`F-10`):** Creation-time `_checkFloor` runs before `Portal.newLauncher` records `records[launcher]`, so custom `launcherFactoryMultiplier` values take effect in `_canLaunch` during `requestUnwrap()` and `execute()` (safely rewrapping and refunding on mismatch). Flap's testnet preview page `abc.flap.sh/launcher/<addr>?chain=bnb-testnet` already indexes and renders Firstcall launchers, while `abc.flap.sh/create/launcher?chain=bnb-testnet&factory=...` currently requires Workbench UI registration (`This Launcher factory has no registered UI`); creation currently runs via `Portal.newLauncher` directly until Workbench registration is completed.
5. **Pre-Window Wrapping & Mainnet v2.1 24h Cancellable Unwrap Escape Hatch:** Wrapping quote tokens during `State.OPEN` reveals a wallet's budget ceiling (pre-wrap round amounts before open). In the deployed v2 Chain-97 contracts (`OZ ERC7984ERC20Wrapper` 0.5.3), `UNWRAP_REQUESTED` requires a Zama KMS proof for `finalizeUnwrap`. For BNB Chain mainnet (v2.1, specified in [`THREAT-MODEL.md`](THREAT-MODEL.md) §6.5), a cancellable quote wrapper paired with a newly audited immutable `FirstcallLauncher` v2.1 implementation adds a **24h cancellable unwrap escape hatch (`cancelUnwrap(requestId)`)** that overrides `finalizeUnwrap`, atomically deletes `_unwrapRequests[requestId]` after `requestedAt + 24h` (preventing late-proof double-withdrawal), re-mints the burned `euint64` back to the Launcher, and transitions directly to `REFUNDING` for 100% lossless `cQuote` refunds (resolving Launcher-level lockup; bidder unwrapping of `cQuote` still relies on KMS once restored).
6. **Testnet Quote Disclosure:** The live Chain-97 official Portal launch proof (`0xc0Df...1E9E` -> token `0x8807...7777`) uses Flap's official publicly mintable Testnet USD quote (`0x190C...0157`) rather than real capital at risk; native BNB launch parity is verified in `test/FirstcallFork.t.sol`.

---

## Verification Summary

### 1. Live BSC Testnet (Chain 97) Official Flap Portal FHE Launch (`script/live-usd-launch.mjs`)
- **Settled Launcher:** `0xc0Df8A16E33711C6443CD0557224C721eb821E9E` (`lockSaltEarly` -> 3 real Zama FHE `submitBuy` txs -> 6x `clearStep` -> real Zama KMS `settle` & `finalizeUnwrap` -> `execute(0x0)` calling real `Portal.launchTaxTokenV2`).
- **Outcome:** Launched `0x8807C62935c2C4B854da9B77Eb1208488e177777` (`FCLV`), real PancakeSwap V2 pool `0x28a488AB859BaAF18C18bD38A2677F247782C0B6` (`300M FCLV` / `3,477.819 USD`, `k* = 5`, `p* = 1.159273 USD/lot`, **`0 wei` opening spread**, `100%` LP burned to `0x...dEaD`), wrapper `0x460675D05a1eCCeC06eA45f9f2bC6Da30B7ddCDc`, permissionless claims + buyer 0 `confidentialTransfer` to fresh wallet B.
- **Open Interactive Demo Launcher:** `0xA2Bb9bf629D193B272c3Df1e759278Da402A6749` (`OPEN` for 40 days until `2027-01-28`, pre-populated with 2 team-seeded FHE bids so reviewers can inspect an active encrypted book, connected to `apps/web` Live Chain-97 Desk and indexed on [`abc.flap.sh`](https://abc.flap.sh/launcher/0xA2Bb9bf629D193B272c3Df1e759278Da402A6749?chain=bnb-testnet)).

### 2. Real BSC Testnet 97 Flap Portal Fork E2E (`test/FirstcallFork.t.sol` — 3/3 PASS)
Verified against live BSC Testnet Flap Portal v1.3.0 (`0x000042108465206185A077Edc3F3fd2b49060000`), WBNB, official Testnet USD, real Pancake V2 Pairs, and real Zama FHEVM + `HCULimit` (tested at block `149,377,163` and independently re-verified on latest `publicnode` blocks `149,405,517+`):
- **`test_fork_endToEndRealFlapPortalAndPoolPriceParity`**: **PASS** (`k* = 5`, `R = 3.0 BNB`, token `0x16f1...7777`, pool `0xa350...9556`, `0 wei` spread, LP burned, 5/5 claims + ERC-20 unwrap).
- **`test_fork_endToEndRealFlapPortalUsdQuoteAndEarlySaltLock`**: **PASS** (`k* = 4`, `R = 3,376.524 USD`, `lockSaltEarly` + `execute(0x0)` with 0 native value, token `0xDe94...7777`, pool `0x7b90...8f98`, `0 wei` spread, LP burned).
- **`test_fork_saltFrontrunAndTimeoutRewrapRefund`**: **PASS** (real Portal salt front-run reverts atomically; post-deadline `abort(1)` rewraps and refunds 100%).

### 3. Local Unit, Differential, HCU, Mutation, Static Analysis & Web Suite
- **Foundry Offline Suites (`forge test --no-match-path "test/*Fork*.t.sol"`)**: **22/22 PASS** (`18` Unit — including full 55.9M-gas USD factory end-to-end + rewrap test and separate mismatched-wrapper revert test — + `3` HCU + `1` Differential `256/256` fuzz runs, 0 counterexamples).
- **HCU & Depth Bounds (`docs/HCU.md`)**: All 25 metered operations `<= 15M` HCU & `<= 4M` depth (`claim full x6`: **14.97M**, `claim rationed x2`: **14.84M**, `clearStep` max: **14.71M**, `lockSaltEarly`: **0 HCU**, USD `finalizeUnwrap`: **0 HCU**).
- **Mutation Testing (`script/mutation.ps1`, `script/mutation.log`)**: **9/9 KILLED** (including 2 USD-quote Portal approval & zero-native-value mutants) with byte-for-byte source restore.
- **Slither 0.11.6 (`docs/STATIC-ANALYSIS.md`)** & **Red-Team Audit (`docs/REDTEAM-REPORT.md`)**: 68 contracts, 102 detectors, 96 findings (0 Critical, 0 High unresolved; all High/Medium disposed), `F-04` mitigated in v2 via `lockSaltEarly`.
- **Web Console & Official Flap UI Packages (`apps/web/`, `widget/`)**: **18/18 Vitest tests PASS**, `tsc --noEmit` 0 errors, `vite build` clean (with above-the-fold 60-second zero-wallet judge tour, idle background `/encrypt.worker.js` FHE preloading, 1-Click Guided Testnet Bid, and Zama S3 CRS CSP allowlist verified); official Flap **Format-Version 6 Verified Vault UI Package** (`widget/firstcall-verified-package.zip`, `18,581 B`, SHA-256 `eb2025b987d686c6950857f69448c462cb3cdec8633b1002747ebffa7ffeb14d`, `yarn vault:check` 0 issues, `yarn vault:e2e --chain 97` 12/12 PASS, `yarn vault:verify-package` **PASS**; pending Flap Dev Group preview link issuance) plus companion `launcher-detail/v1` archive (`widget/firstcall-launcher-detail-v1.zip`, `4,931 B`).
- **Continuous Integration (`.github/workflows/ci.yml`)**: Automated GitHub Actions workflow running Foundry production size check + 22 offline contract tests, official Flap `vault:verify-package` + SHA-256 check on `widget/firstcall-verified-package.zip`, and `apps/web` typecheck, Vitest suite, and production build.

---

## Reproduce Locally

```sh
# 1. Install dependencies (OZ confidential-contracts peerDep requires --legacy-peer-deps)
npm install --legacy-peer-deps

# 2. Build & check production EIP-170 contract sizes (via_ir=true, runs=20 -> 21,624 B)
FOUNDRY_PROFILE=production forge build --sizes --skip 'test/**' 'script/**'

# 3. Run unit, HCU, and 256-run differential suites (22/22 PASS)
forge test --no-match-path "test/*Fork*.t.sol" -vv

# 4. Run real BSC Testnet 97 Flap Portal fork E2E tests on latest block (0 tBNB spent; pinning old FORK_BLOCK requires an archive RPC)
# On free public RPCs, running individual fork tests avoids node pruning timeouts:
BNB_SMART_CHAIN_TESTNET_RPC_URL="https://bsc-testnet-rpc.publicnode.com" forge test --match-test test_fork_endToEndRealFlapPortalUsdQuoteAndEarlySaltLock -vv
BNB_SMART_CHAIN_TESTNET_RPC_URL="https://bsc-testnet-rpc.publicnode.com" forge test --match-test test_fork_endToEndRealFlapPortalAndPoolPriceParity -vv
BNB_SMART_CHAIN_TESTNET_RPC_URL="https://bsc-testnet-rpc.publicnode.com" forge test --match-test test_fork_saltFrontrunAndTimeoutRewrapRefund -vv

# 5. Run 9-mutant mutation suite (Windows PowerShell)
powershell -ExecutionPolicy Bypass -File script/mutation.ps1

# 6. Package & verify Flap launcher-detail/v1 Workbench ZIP, typecheck, test (18/18), and build Web Console
cd apps/web
npm install
npm run package:widget -- --strict-production
npm run typecheck
npm test
npm run build
```

---

## Web Console (`apps/web/`) & Flap `launcher-detail/v1` Widget (`widget/`)

- **`apps/web/`**: Built with Vite, React 19, strict TypeScript, `viem`, and `@zama-fhe/sdk@3.9.2` (in-browser WASM worker `/encrypt.worker.js` with Cloudflare Pages `public/_headers` enforcing COOP `same-origin`, COEP `credentialless`, CORP `same-origin`, and strict CSP):
  1. **Live Chain-97 Desk (Default Tab):** Zero-wallet verification of the live official Flap Portal launch (`0x8807...7777` + `0x28a4...C0B6` + `0 wei` parity + 100% LP burn), plus live BSC Testnet wallet connection for the 40-day `OPEN` Demo Launcher (`0xA2Bb...6749`): free Testnet USD mint -> `cUSD` wrap -> `setOperator` -> in-browser Zama FHE `submitBuy` + post-claim `ERC7984.confidentialTransfer` demo.
  2. **Auction & Parity Desk:** Interactive K=32 fixed-supply clearing & 0-wei pool parity simulator and 72h BSC Mainnet sniper telemetry.
  3. **Flap Widget Workbench:** Live preview rendering `widget/Component.tsx` across `EN`/`ZH`/`KO` (27 symmetric keys) and 6 lifecycle phases, bound to live Chain-97 USD Factory `0xBE2A2bD902788b366250E962497a046158e6199d`.
  4. **Selective Visibility & Evidence Ledgers:** Bundled directly from root `visibility.json`, `evidence.json`, and `deployments/bsc-testnet-97.json`.
- **`widget/`**: 3-file read-only Flap Workbench package (`manifest.json`, `Component.tsx`, `i18n.json`) and its verified flat-root archive `widget/firstcall-launcher-detail-v1.zip` (`--strict-production` verified).

## Third-Party SDKs & License

- **Zama fhEVM:** `@fhevm/solidity 0.14.9`, `@fhevm/forge 0.14.2`, `@zama-fhe/sdk 3.9.2`, `encrypted-types 0.0.4`
- **OpenZeppelin:** `@openzeppelin/confidential-contracts 0.5.3` (`ERC7984`, `ERC7984ERC20Wrapper`), `@openzeppelin/contracts 5.6.1`
- **Flap Pool Launch:** `LauncherFactoryBase` (`lf-v1`), `LauncherBase`, `IStrategy`, `LaunchExtensionHelper`, and `launcher-detail/v1` Workbench runtime contract
- **License:** All original Firstcall source code in this repository is licensed under the [MIT License](LICENSE).
- **Media Disclosure:** The published demo video (https://youtu.be/XtuVjiDemPM) uses synthesized English narration.

## Additional Documentation

- [`deployments/bsc-testnet-97.json`](deployments/bsc-testnet-97.json) — Live BSC Testnet (Chain 97) v2 deployment addresses, Sourcify statuses, and real official Flap Portal launch proof
- [`THREAT-MODEL.md`](THREAT-MODEL.md) — 8-section Selective Visibility threat model & mainnet path
- [`visibility.json`](visibility.json) — Machine-readable visibility matrix (8 facts × 8 actors)
- [`evidence.json`](evidence.json) — Machine-readable verification evidence index
- [`docs/BSC-SNIPER-DATA.md`](docs/BSC-SNIPER-DATA.md) — 72h BSC Mainnet empirical Flap launch sniping & bundling summary
- [`docs/HCU.md`](docs/HCU.md) — Full 23-row HCU, depth, and gas measurement table
- [`docs/STATIC-ANALYSIS.md`](docs/STATIC-ANALYSIS.md) — Slither 0.11.6 full disposition report
- [`docs/REDTEAM-REPORT.md`](docs/REDTEAM-REPORT.md) — Independent blind red-team audit & Gate-4 / v2 remediation report
- [`script/mutation.log`](script/mutation.log) — 9-mutant kill transcript
