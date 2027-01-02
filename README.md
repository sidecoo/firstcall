# Firstcall

Firstcall lets token creators run sealed-bid fair launches on Flap Pool Launch (`Portal v1.3.0` / `v1.3.1`) where nobody sees your bid before the market opens. Every order stays Zama FHE-encrypted across 32 price tiers until close, then clears at one uniform price `p*` that seeds PancakeSwap V2 at **`0 wei` nominal opening spread** with `creatorBuyQuote = 0` and burned LP.

[**Live Demo**](https://firstcall.sidecoo.com) · [**2.5m Video**](https://youtu.be/k4CjIkIkKo0) · [**On-Chain Proof**](https://testnet.bscscan.com/tx/0xbb61b0fd28b99c5b270e8f8b68b45e1954823403fee86d49be661899430e13f7)

![Firstcall Fair-Launch Console UI on BSC Testnet](docs/media/firstcall-ui.png)

---

## Core Links & Official Flap UI Packages

Immutable 32-tier sealed-bid subscription Launcher supporting both **native BNB (`cWBNB`)** and **ERC-20 USD (`cUSD`)** quote factories, 50% supply pool seeding (`U = 2S`), 100% distributable LP burned to `0x...dEaD`, and transparent post-launch tax flow via Flap's `TaxProcessor`.

- **Live Web Console (Zero-Wallet 15s Comparison + Burner FHE Bid + Live RPC Verifier + 60s Mini-Auction + 6-Bidder Switcher):** https://firstcall.sidecoo.com
- **In-Flap Sealed Bid Ticket Generator (`/seal`):** https://firstcall.sidecoo.com/seal
- **Official Flap UI Package #1 (`launcher-config-preview/v1`, untouched baseline):** [`widget/firstcall-launcher-config-preview-v1.zip`](widget/firstcall-launcher-config-preview-v1.zip) (`13,619 B`, `SHA-256: d286ffba798e319f360b6f46b679d8abb44a33aa3c85e9668c8fdd08ac4db8ad`, `yarn launcher:check-source` + `yarn launcher:package` **PASS** · Submitted in Flap Dev Group; official Flap Workbench Creation Preview & Detail Preview links currently pending Flap Workbench publication)
- **Official Flap UI Package #2 (Standalone Mini App v2 — Submitted Baseline, untouched):** [`widget/firstcall-miniapp-v2.zip`](widget/firstcall-miniapp-v2.zip) (`21,687 B`, `SHA-256: 9ee1f3c958e4fe036753d7400c4417609a98c129ed9bbd62b0e0acbfabe99f6e`, Format Version 7, `v0.1.56` · Submitted in Flap Dev Group; pending Flap Workbench publication)
- **Official Flap UI Package #3 (Standalone Mini App v3 Additive — `/apps/firstcall`, Template `v0.1.57`):** [`widget/firstcall-miniapp-v3.zip`](widget/firstcall-miniapp-v3.zip) (`26,534 B`, `SHA-256: 8650dbbc8a175fb8ccede2e33603970c1799279bce93360ceb92334ebe99bdf7`, `yarn app:check` 0 blocking / 11 non-blocking warnings, `yarn app:e2e` 6/6 PASS, `yarn app:verify-package` **PASS** · Proposed multi-value `euint64+euint8` & mini-app support on [Flap PR #87](https://github.com/flap-sh/flap-vault-component-template/pull/87#issuecomment-8282299532); ships wallet-bound Sealed Bid Ticket flow inside Flap Mini App today · [Submission Guide](widget/FLAP-SUBMISSION.md))
- **Demo Video:** https://youtu.be/k4CjIkIkKo0
- **Repository:** https://github.com/sidecoo/firstcall (CI: [`.github/workflows/ci.yml`](.github/workflows/ci.yml))
- **License:** [MIT](LICENSE)

---

## Why Flap Benefits From Listing Firstcall

Flap already attracts massive launch demand (`27,622` launches observed in 72 hours on BSC Mainnet). Firstcall adds an opt-in sealed-bid Pool Launch tier where every participant wins:

| For Token Creators | For Community Buyers | For Flap Protocol |
| --- | --- | --- |
| **Fair-launch credibility with full tax revenue:** Launches through `Portal.launchTaxTokenV2` with `creatorBuyQuote = 0`, pre-locked `0x7777` vanity salt (`lockSaltEarly`), and burned LP — earning transparent post-launch tax revenue via `MARKETING` (`24.322697 USD` verified live on Chain 97 in Testnet USD). | **Sealed demand & uniform opening price:** Bid sizes and limit prices remain FHE-encrypted across 32 tiers until close. Every winning bidder clears at one uniform price `p*` equal to the opening V2 pool reserve ratio (`0 wei` nominal spread). Failed or sub-quorum (`<3` funded orders) batches mask public clearing output to 160 zero bytes and refund 100% of escrowed principal. | **Native fee flow, zero new custody risk:** Uses unmodified Flap Portal, `TaxProcessor`, and PancakeSwap V2 pairs — Flap's keeper auto-dispatched `2.560284 USD` in protocol fees on our Chain-97 swap proof (Testnet USD). Immutable launchers eliminate admin-key decryption risk and ship with official Flap `launcher-config-preview/v1` + Mini App v2 & v3 UI packages. |

---

## 60-Second Judge Path (No Wallet Required)

| Step | Do This | Verify This |
| --- | --- | --- |
| **1. 15s Comparison & Live RPC Parity Check** | Open [firstcall.sidecoo.com](https://firstcall.sidecoo.com) and click **Verify Real Launch on Chain 97** (or open [Official Flap Page](https://abc.flap.sh/launcher/0xc0Df8A16E33711C6443CD0557224C721eb821E9E?chain=bnb-testnet)) | Browser fetches `execute()` tx receipt [`0xbb61...13f7`](https://testnet.bscscan.com/tx/0xbb61b0fd28b99c5b270e8f8b68b45e1954823403fee86d49be661899430e13f7) live from Chain-97 RPC, decodes initial V2 `Sync` reserves (`300M FCLV` / `3,477.819 USD`), and computes **`0 wei` nominal opening spread** against `clearingPriceWei` (`1.159273 USD/lot`), with `100%` of distributable LP burned to `0x...dEaD` (`1,000 wei` V2 minimum lock at `0x0`) |
| **2. Zero-Wallet Real FHE Bid, 60s Mini-Auction & 6-Bidder Switcher** | Click **Place Live FHE Bid (No Wallet Needed)** on the 40-day Open Demo ([`0xA2Bb...6749`](https://testnet.bscscan.com/address/0xA2Bb9bf629D193B272c3Df1e759278Da402A6749), salt pre-locked to `0x8635...7777`, `orderCount = 4`), or switch between the 6 real settled `FCRL` bidders (`Public (BscScan)` vs `Bidder #0..#5`), or run a **60-Second Live Mini-Auction** with browser EIP-712 self-decryption | Browser encrypts `(q, L)` in local WASM (`@zama-fhe/sdk`) before requesting gas-only `0.0018 tBNB` via `/api/faucet`, mints & wraps free Testnet USD into `cUSD`, and broadcasts a real `submitBuy` transaction verifiable on BscScan (verified live on `firstcall.sidecoo.com`: guest bid `#2` [`0x74ab...97bf`](https://testnet.bscscan.com/tx/0x74ab918e2ba348b976047d26ba181c8460756a5f2368514e7ee205fed07797bf) & guest bid `#3` [`0xd735...7210`](https://testnet.bscscan.com/tx/0xd735d4dd1ebd8536021ffad3cdea19ad12c1de3bdb7e30fbf57685d142607210), block `151,884,411`, `orderCount = 4`) |
| **3. Tax Flow, `<3` Privacy Gate & Flap UI Packages** | Click Steps 2 & 3 in the Receipt Verifier or open **Flap Official UI Packages** tab | Team-controlled Testnet USD swaps flushed `1,233,721.66 FCLV` burn + `24.322697 USD` creator `MARKETING` + `2.560284 USD` Flap protocol fee ([`0x66d2...2c4b`](https://testnet.bscscan.com/tx/0x66d253bfee18d5564ad6cd29cc77b0e37663ec6552c0fcbb64d1c4fdacaa2c4b)); oversubscribed 2-order launcher [`0x0ccF...937F`](https://testnet.bscscan.com/address/0x0ccFB469A3C5A6A16074Cfa3602f8D0903B3937F) (`120%` demand, `<3` funded orders) output **160 bytes of all zeros** ([`0xb3b9...42ce`](https://testnet.bscscan.com/tx/0xb3b9f16bf9a6205ba10b48b3cee1d81fc9a3b37f7a6be67ea1b216cf0e2942ce)) and refunded 100% of escrowed `cUSD` principal |

> **Shared Engine Disclosure:** Firstcall's fixed-supply encrypted clearing libraries (`contracts/core/Clearing.sol`, `Orders.sol`, `CallbookBook.sol`, `LaunchBook.sol`, `FixedSupplyBook.sol`) are adapted from our shared open-source `callbook` v0.3 encrypted batch-auction engine. **Firstcall-specific product increments** built in this repository include: dual-quote (`BNB` / `ERC-20`) `FirstcallLauncherFactory` (`lf-v1`) & immutable `FirstcallLauncher`, Flap Pool Launch `FirstcallFlapLib` (`descriptionJson`, live `graduationFloorV2ForLauncher` recheck, `launchTaxTokenV2` + `IStrategy` callback), creator `lockSaltEarly` pre-locking (`F-04`) + frontend CREATE2 `0x7777` validator (`F-12`), per-launch `FirstcallWrapperDeployer` & measured-balance `FirstcallTokenWrapper`, live Chain-97 receipt verifier & zero-wallet guest FHE desk, and official Flap `launcher-config-preview/v1` + Standalone Mini App v2 & v3 packages.

---

## Live Proof on the Real Official Flap Pool Launch Portal (BSC Testnet — Chain 97)

Firstcall executed a **complete, live, end-to-end Zama FHE token launch** on the **real official Flap Pool Launch Portal (`0x000042108465206185A077Edc3F3fd2b49060000`)** using Flap's official mintable Testnet USD quote (`0x190C989D5665a0e404B444b53CAE9AbCfb600157`, non-monetary testnet asset) and real Zama KMS threshold decryption (`deployments/bsc-testnet-97.json`):

| Live On-Chain Milestone (Chain 97) | Verified Value / Explorer Link |
| --- | --- |
| Settled USD Launcher Clone | [`0xc0Df8A16E33711C6443CD0557224C721eb821E9E`](https://testnet.bscscan.com/address/0xc0Df8A16E33711C6443CD0557224C721eb821E9E) ([`newLauncher` tx](https://testnet.bscscan.com/tx/0xa649bc94708e43891b80644c3f085147c1caaab4e7d5bdc8c41aff8655fb5ef0) · [Official Flap Page](https://abc.flap.sh/launcher/0xc0Df8A16E33711C6443CD0557224C721eb821E9E?chain=bnb-testnet)) |
| Early Vanity Salt Lock (`F-04`) | [`lockSaltEarly` tx](https://testnet.bscscan.com/tx/0x32eb9495b45b1a191a8dded26c39bc91ae29d0baa5d5247a374bb9367a569fab) (predicts `0x8807...7777`) |
| 3 Real Zama FHE Encrypted Bids | [`bid #0`](https://testnet.bscscan.com/tx/0xca5e6a36f7f22363a053f7958b76f64f92d751249b09dc697bf362ddac458f16) · [`bid #1`](https://testnet.bscscan.com/tx/0x88753fb490c95c2fa43ae14e21f55971ebe8fcfa0450131f1003675ed4198030) · [`bid #2`](https://testnet.bscscan.com/tx/0xa6ce8a82f019b6af74a8d9a8a0478d44d431db47bbdde624383f7936d1df5e8c) (side-channel gas delta `<= 24 gas` on warm slots, [`docs/SIDE-CHANNEL-AUDIT.md`](docs/SIDE-CHANNEL-AUDIT.md)) |
| Real Zama KMS Settlement & Unwrap | [`settle` tx](https://testnet.bscscan.com/tx/0xff65b58fd658e3008e23582327c3ea1e31b5264fc67d85247cbb126d1b4c989f) · [`finalizeUnwrap` tx](https://testnet.bscscan.com/tx/0x2ddaefa48a7c07ddd65d5e9a753000dcd969520f55c01c121647f63aaf8bd151) |
| Official `Portal.launchTaxTokenV2` Execution | [`execute(0x0)` tx](https://testnet.bscscan.com/tx/0xbb61b0fd28b99c5b270e8f8b68b45e1954823403fee86d49be661899430e13f7) |
| Launched `0x7777` Vanity Token (`FCLV`) | [`0x8807C62935c2C4B854da9B77Eb1208488e177777`](https://testnet.bscscan.com/address/0x8807C62935c2C4B854da9B77Eb1208488e177777) |
| Real PancakeSwap V2 USD Pool | [`0x28a488AB859BaAF18C18bD38A2677F247782C0B6`](https://testnet.bscscan.com/address/0x28a488AB859BaAF18C18bD38A2677F247782C0B6) (`300,000,000 FCLV` / `3,477.819 USD`, **`0 wei` nominal opening spread** where `1 lot = 100,000 FCLV`, 100% distributable LP burned to `0x...dEaD` + `1,000 wei` V2 minimum liquidity locked at `0x0`) |
| Per-Launch `ERC-7984` Token Wrapper | [`0x460675D05a1eCCeC06eA45f9f2bC6Da30B7ddCDc`](https://testnet.bscscan.com/address/0x460675D05a1eCCeC06eA45f9f2bC6Da30B7ddCDc) |
| Permissionless Claims, Transfer & Selective `disclose()` ACL | [`claim(0,1)`](https://testnet.bscscan.com/tx/0xa7043f27857cc92f0235e2a8841c847587ad0f89b31d1e867f45086c8dd9c221) · [`claim(2)`](https://testnet.bscscan.com/tx/0xdf3dde0bd84ec4bffa9a2963250ec3d4133c78320c0c17c84b7b488a0dce13a7) · [`confidentialTransfer -> Fresh B`](https://testnet.bscscan.com/tx/0x9510caad25213d82fcdefbc510841668469dbab526aa830a35eb25a122dd8734) · [`disclose(0, auditor)`](https://testnet.bscscan.com/tx/0xe70ff5bcdfe3251fa3b1d0a20276e5cc9c8b4221d05121c4f6791a664ddc1385) (`ACL.persistAllowed(auditor) == true`, unauthorized `== false`) |
| **Post-Launch V2 Swaps + `TaxProcessor` Dispatch Proof** | Team-executed Testnet USD buys (`1,150 USD` combined: [`150 USD`](https://testnet.bscscan.com/tx/0x5b5b75c8c3023593fd4740196682f68fdac8a00e926300539d665ae3263233a9) + [`1,000 USD`](https://testnet.bscscan.com/tx/0x00031dc477477c4189cec5d6078c491edb6b31b5b71a7ecfe4f3644ddbb80af1)) & [`Sell + Tax Flush`](https://testnet.bscscan.com/tx/0xe9429bca144349b7cba916d19f04e10f81908c336c5f6ac0e899a1744c699efd) (`1,233,721.66 FCLV` burned to `0x...dEaD`, `26.883 USD` into TaxProcessor [`0x50AD...E298`](https://testnet.bscscan.com/address/0x50AD182ed53f5749A51f9b94746aBF95d032E298)) · [`Flap Keeper Auto-Dispatch (blk 150181246)`](https://testnet.bscscan.com/tx/0x66d253bfee18d5564ad6cd29cc77b0e37663ec6552c0fcbb64d1c4fdacaa2c4b) (`24.322697 USD` to creator `MARKETING` + `2.560284 USD` Flap protocol fee; follow-up [`dispatch()`](https://testnet.bscscan.com/tx/0x66ae535ef4fa7d2186472168fefcd788d8b775e88251c828322f6f57c3ca87a7) confirmed 0 pending) |
| **Sub-Quorum (`<3` Funded Orders) Masked Output & Principal Refund Proof** | Launcher [`0x0ccFB469...37F`](https://testnet.bscscan.com/address/0x0ccFB469A3C5A6A16074Cfa3602f8D0903B3937F) ([`create`](https://testnet.bscscan.com/tx/0x1b0efdc8b71850262b0f196f0b94a6467aa185249973f55a04a473d67e913178), 2 controlled oversubscribed FHE test orders totaling `3,600 lots` = 120% of `3,000` supply: [`#0`](https://testnet.bscscan.com/tx/0x517e3810dbfded0308757afce477875abcd5e02cc74ecd203603b6a3cef6eb5f) / [`#1`](https://testnet.bscscan.com/tx/0x34cf07e45fe88e8b720881b6d999e53765dbaba99a9879872c3938022c308fe0)) · [`KMS settle()`](https://testnet.bscscan.com/tx/0xb3b9f16bf9a6205ba10b48b3cee1d81fc9a3b37f7a6be67ea1b216cf0e2942ce) (**160 bytes of all zeros** — failed aggregate demand masked; addresses, timestamps, and order count remain public) · [`claimRefund(0)`](https://testnet.bscscan.com/tx/0x24d59d2562b13e1bcc639810de00e505baabc180b6ad3ec3c77cbfa04dae3f21) · [`claimRefund(1)`](https://testnet.bscscan.com/tx/0xd7b00c841da4ddac99616e7bccad17b419d33398428eb96931d5b9ccbf34c8a0) (100% escrowed `cUSD` principal refunded; gas & `0.0001 BNB` keeper fee excluded) |
| **Live 40-Day `OPEN` Demo Launcher (Salt Locked + Verified Zero-Wallet Guest Bids)** | [`0xA2Bb9bf629D193B272c3Df1e759278Da402A6749`](https://testnet.bscscan.com/address/0xA2Bb9bf629D193B272c3Df1e759278Da402A6749) ([Official Flap Page](https://abc.flap.sh/launcher/0xA2Bb9bf629D193B272c3Df1e759278Da402A6749?chain=bnb-testnet), open until `2027-01-28`, vanity salt pre-locked via [`lockSaltEarly`](https://testnet.bscscan.com/tx/0x4ebba12772ea79d5f9045f661b08eaf242277eae0a63b38a6be5df64ae02f9f9) predicting `0x8635...7777`, `orderCount = 4`: 2 team-seeded `Demo Seed Bids` [`#0`](https://testnet.bscscan.com/tx/0xc4555bf05cb8823c317d3f3869066c2a83124431bc3c082d8dbe122e52478c5f) / [`#1`](https://testnet.bscscan.com/tx/0xebc5e141e935003e443123934947f09e8965cea90cb4674e7b5bbd77717a9cd5) + live production zero-wallet guest FHE bids [`#2`](https://testnet.bscscan.com/tx/0x74ab918e2ba348b976047d26ba181c8460756a5f2368514e7ee205fed07797bf) & [`#3`](https://testnet.bscscan.com/tx/0xd735d4dd1ebd8536021ffad3cdea19ad12c1de3bdb7e30fbf57685d142607210), block `151,884,411`) |
| **Live 6-Wallet Marginal Rationing Settled Launch (`FCRL` + Real EIP-712 Decryption)** | Launcher [`0xAcf7...Ae46`](https://testnet.bscscan.com/address/0xAcf7F0f77E9b5802021FB5A03CD83Bb31a86Ae46) ([`create`](https://testnet.bscscan.com/tx/0x784212de0b43574bddaab3ccb6586cfb36d9a2851a659ca61306916a83a2c4b1), [`lockSaltEarly`](https://testnet.bscscan.com/tx/0x106d357257db95a706d479eb98100591162bed7b6f911ef5f5be9b338a74346a), [Official Flap Page](https://abc.flap.sh/launcher/0xAcf7F0f77E9b5802021FB5A03CD83Bb31a86Ae46?chain=bnb-testnet)) · 6 live FHE bids across 4 tiers (`L=12, 9, 6, 2`) -> KMS [`settle()`](https://testnet.bscscan.com/tx/0x5010455c9474dd2f8b50820d4894d316ec8d2d9db39c5f42dac4c2993ccacd8b) (blk `151,608,662`, `k*=6`, `p*=1.194051 USD/lot`, **`buyersRationed=true`**, `priority=1,600`, `level=4,400`, exact 50% marginal pro-rata) -> [`execute(0x0)`](https://testnet.bscscan.com/tx/0x9d4d64ad7831bbbff283d008ba013c77ab6a4ed832906b412e7858dc0c60dc54) (blk `151,608,715`) launching vanity token [`0xa9Bc...7777`](https://testnet.bscscan.com/address/0xa9Bc73db3aF336d47E1Bd7b4f8284DadDc2F7777) & V2 pool [`0x0161...1541`](https://testnet.bscscan.com/address/0x0161C248ed4187dEeC4DA5543567EA688b061541) (`300M FCRL` / `3,582.153 USD`, **`0 wei` spread**, LP burned) · 3× rationed batch-2 claims ([`0,1`](https://testnet.bscscan.com/tx/0x1ca471cd13e9246a5af9342b93ae81a7997b467c15fda94af0ba0075887c2f20) · [`2,3`](https://testnet.bscscan.com/tx/0x669bcd1e993eaa0f441b439812754f26f0711faa331bcb55f321bed868f686f7) · [`4,5`](https://testnet.bscscan.com/tx/0x015980ca9651da66d9eaa40c20ae73524eb4c78dd7bdc5aa7f73c36e0934ce7d)) + **6/6 Zama KMS EIP-712 User Decryption verified**: `#0=900`, `#1=700`, `#2=600 (50%)`, `#3=500 (50%)`, `#4=300 (50%)`, `#5=0 (100% cUSD refund)` |
| **Live Native BNB Factory Proof (`launcherCount = 1`, `cWBNB` + `0x7777` Salt + KMS Refund)** | BNB Factory [`0x431c...6408`](https://testnet.bscscan.com/address/0x431c32855261689a68be7175218C11Ee9D226408) deployed Launcher [`0x3d68...9d98`](https://testnet.bscscan.com/address/0x3d68428a2b6E66F1d7bC1d48F361788957509d98) ([`create`](https://testnet.bscscan.com/tx/0xc9941dd5979fe35b35039f91ba4a07b2bd09a6bf13d91db33dec834ba80e6142) · [Official Flap Page](https://abc.flap.sh/launcher/0x3d68428a2b6E66F1d7bC1d48F361788957509d98?chain=bnb-testnet)), pre-locked `0x7777` salt predicting `0xDeCC...7777` ([`lockSaltEarly`](https://testnet.bscscan.com/tx/0x41e5a911cbbfee5faaeee77a03e06871e0fab7e80017a338978a7952fa238283)), wrapped native tBNB via `ConfidentialWBNB.wrapNative` + 3 live FHE bids ([`#0`](https://testnet.bscscan.com/tx/0xe40b56530ec24805fa9a94fa2f1ee3537c57066f11959819b600d4564a31cde4) · [`#1`](https://testnet.bscscan.com/tx/0x27c96d0b793008db70c8ea5f99c19d53810079a781cf6be0a42f4df12c81e285) · [`#2`](https://testnet.bscscan.com/tx/0x1541ba0a3c0e5ce6949bf5ae9393c8e41311e1e08f0aeb9a6f7c3a0cb4e30394)) -> KMS [`settle()`](https://testnet.bscscan.com/tx/0x3dc5fd362697fab8eba631db2a5ff1d07678d5b6bf8b1b7786668629ca88c1c0) (blk `151,609,525`, 160B all-zero sub-floor mask `<2.5 tBNB` Portal create floor -> `REFUNDING`) -> 3× `claimRefund` ([`0`](https://testnet.bscscan.com/tx/0x5cd17593b779c90e64751ed13f84bbbf7a17e61546e8e0a4f496c5a9661ff324) · [`1`](https://testnet.bscscan.com/tx/0x9da44ad42148c419ebe5d12d8279f59f010ddc3f23a3d12bafa225a6f0af5df7) · [`2`](https://testnet.bscscan.com/tx/0x7a26594057b2e5129a36f9d0b29e39b7b181aa12cd0129460918883decca90ac)) + **3/3 EIP-712 verified 100% `cWBNB` principal recovery** (full `3.0 BNB` V2 pool opening `0x16f1...7777` verified in `FirstcallFork.t.sol` without burning `2.5 tBNB` testnet gas float) |

---

## Empirical Context on BSC Mainnet (Why Opt-In Sealed Pool Launch Matters)

Measured across 72 hours of standard bonding-curve Flap launches on **BNB Smart Chain Mainnet** (blocks `139,445,529` -> `140,021,132`, 2026-12-15 to 2026-12-18; **27,622** newly launched tokens; methodology & PnL scope in [`docs/BSC-SNIPER-DATA.md`](docs/BSC-SNIPER-DATA.md)):

- **9.3%** had external non-creator buys in the creation block (`N = 0`); **19.7%** within 3 blocks.
- **87.7%** of creators purchased inside their own creation transaction (`creatorBuyQuote > 0`).
- First-block external wallets extracted **+60.1 BNB** realized profit (lower bound, bonding-curve sells only; `979` wallets, `944.4 BNB` cost), while later buyers deployed `5,045 BNB` into the same cohort.

*Scope note:* That dataset measures standard Flap bonding-curve launches (not Pool Launch) and documents existing demand for fair-launch alternatives — it is not a forecast of Firstcall savings. Firstcall brings fair-launch creators to **Flap Pool Launch** with sealed 32-tier FHE price discovery, uniform clearing `p*`, `creatorBuyQuote = 0`, and direct PancakeSwap V2 pool seeding (after opening, standard AMM slippage and token transfer taxes apply normally).

### Core Protocol Differentiators (Verified Live & On Fork)

Firstcall pairs sealed-bid 32-tier uniform-price clearing directly with Flap's native Pool Launch lifecycle (`Portal v1.3.0`, `TaxProcessor`, `0x7777` vanity tokens, and PancakeSwap V2) on one frozen, 10/10 Sourcify-verified codebase:

| Firstcall Differentiator | Verified Engineering Proof |
| --- | --- |
| **32-Price Uniform Clearing & `0 wei` Opening Spread** | **6-step homomorphic clearing (`<= 14.71M` HCU)** solves one clearing price `p*` across 32 tiers and seeds 50% of supply (`U = 2S`) into PancakeSwap V2 at **`0 wei` nominal opening spread** — verified live on both `FCLV` (`0x28a4...C0B6`) and `FCRL` (`0x0161...1541`), plus **64-wallet / 16-tier stress test** (`60 gas` max warm bid delta across 16 tiers). |
| **50% Marginal Pro-Rata Rationing & `<3` Privacy Gate** | Oversubscribed marginal tiers ration proportionally under FHE without leaking loser bids (`FCRL`: `k*=6`, `buyersRationed=true`, **6/6 Zama KMS EIP-712 decrypted receipts**), while sub-quorum (`<3` funded orders) auctions mask all 5 public fields to **160 zero bytes** (`0x0ccF...937F`) and return 100% of escrowed principal. |
| **Dual USD & BNB Factories + Composable `TaxSplitVault`** | Both **ERC-20 USD (`launcherCount = 4`, 2 live V2 pools)** and **native BNB (`launcherCount = 1`: `FCBN` `REFUNDING` + `0x7777` salt + 3 `cWBNB` bids live on Chain 97; full `3.0 BNB` graduation verified on fork)** factories deployed on official Flap Portal v1.3.0, plus standalone additive **`contracts/extensions/FirstcallTaxSplitVault.sol`** (`3,260 B`) splitting creator `TaxProcessor` fees to contributors with zero changes to frozen contracts. |
| **Zero-Wallet Live Bidding + In-Flap Sealed Bid Tickets** | Live zero-wallet WASM FHE bidding + **60s live mini-auction** with in-browser EIP-712 self-decryption at `firstcall.sidecoo.com`, plus `/seal` wallet-and-launcher-bound **Sealed Bid Tickets** executed directly inside official Flap Mini App v3 (`widget/firstcall-miniapp-v3.zip`, Format-7, `app:check` + `app:e2e 6/6` + `app:verify-package` PASS). |

---

## Chains & Contract Addresses

### External Protocol Contracts Integrated

| Component | BSC Testnet (Chain 97) | BNB Chain Mainnet (Chain 56) | Explorer |
| --- | --- | --- | --- |
| Flap Pool Launch Portal (`hub`) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.0) | `0x000042108465206185A077Edc3F3fd2b49060000` (v1.3.1) | [BscScan Testnet](https://testnet.bscscan.com/address/0x000042108465206185A077Edc3F3fd2b49060000) / [Mainnet](https://bscscan.com/address/0x000042108465206185A077Edc3F3fd2b49060000) |
| Flap Guardian | `0x00004d58290854c5E9880F4b5B1993c6Ad8b0000` | `0x9e27098dcD8844bcc6287a557E0b4D09C86B8a4b` | Resolved via `LaunchVaultAddresses` |
| Canonical WBNB | `0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd` | `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` | [BscScan Testnet](https://testnet.bscscan.com/address/0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd) / [Mainnet](https://bscscan.com/address/0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c) |
| Official Flap Testnet USD | `0x190C989D5665a0e404B444b53CAE9AbCfb600157` | N/A (Testnet quote) | [BscScan Testnet](https://testnet.bscscan.com/address/0x190C989D5665a0e404B444b53CAE9AbCfb600157) |

### Firstcall v2 Contracts (Live BSC Testnet — Chain 97, Frozen & 10/10 Sourcify Verified)

Deployed live on **BSC Testnet (Chain 97)** via `FOUNDRY_PROFILE=production` (`via_ir = true`, `optimizer_runs = 20`) and `script/DeployFirstcall.s.sol` (blocks `149,382,053`–`149,382,105`, deployer `0x34C6CAB59c8b40889bfCef4D9Fe741e9c9FD6c36`, `0.00209 tBNB` for the 8 new v2 contracts; full manifest in [`deployments/bsc-testnet-97.json`](deployments/bsc-testnet-97.json)). **10/10 contracts verified on Sourcify** (`8 exact_match`, `2 match` for library-linked `FirstcallLauncher` implementations).

| Contract | BSC Testnet (Chain 97) Address | Runtime Size (≤ 24,576 B) | Sourcify | Responsibility |
| --- | --- | ---: | --- | --- |
| `FirstcallLauncherFactory (USD)` | [`0xBE2A2bD902788b366250E962497a046158e6199d`](https://testnet.bscscan.com/address/0xBE2A2bD902788b366250E962497a046158e6199d) | 8,179 B | `exact_match` | Flap `LauncherFactoryBase` (`lf-v1`) bound to Flap Testnet USD / `cUSD` (`launcherCount = 4`: settled `FCLV` + 40-day OPEN demo + `<3` fail proof + 6-wallet marginal rationing `FCRL`) |
| `FirstcallLauncher (USD impl)` | [`0x5951FF88Bd1C911E777519972686f96A0C872840`](https://testnet.bscscan.com/address/0x5951FF88Bd1C911E777519972686f96A0C872840) | **21,624 B** | `match` | Immutable ERC-20 USD-quoted Launcher (`2,952 B` EIP-170 margin), `lockSaltEarly`, `IStrategy` callback, read-only getters |
| `FirstcallTokenWrapper (cUSD)` | [`0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7`](https://testnet.bscscan.com/address/0xF426A94A8f6B6c2D6195a417Abc4d1ffcb0436f7) | 9,251 B | `exact_match` | OZ `ERC7984ERC20Wrapper` over Flap Testnet USD (`rate = 10^12`, 6 decimals) |
| `FirstcallLauncherFactory (BNB)` | [`0x431c32855261689a68be7175218C11Ee9D226408`](https://testnet.bscscan.com/address/0x431c32855261689a68be7175218C11Ee9D226408) | 8,179 B | `exact_match` | Flap `LauncherFactoryBase` (`lf-v1`) bound to native BNB / `cWBNB` (`launcherCount = 1`: live Chain-97 `FCBN` + `0x7777` salt + 3 `cWBNB` FHE bids + KMS refund; full 3.0 BNB pool E2E in Chain-97 fork) |
| `FirstcallLauncher (BNB impl)` | [`0x13715179765D4bf4AbB4Fd65E9F0007869Ed3F8C`](https://testnet.bscscan.com/address/0x13715179765D4bf4AbB4Fd65E9F0007869Ed3F8C) | **21,624 B** | `match` | Immutable native-BNB Launcher (`2,952 B` EIP-170 margin), `lockSaltEarly`, `IStrategy` callback |
| `FirstcallWrapperDeployer` | [`0x719d3397D6feea180C50C2d4B2Faa6D26C786d35`](https://testnet.bscscan.com/address/0x719d3397D6feea180C50C2d4B2Faa6D26C786d35) | 13,600 B | `exact_match` | Dedicated per-launch `FirstcallTokenWrapper` deployer (reused verified v1 deployment built at `runs=200`; `12,192 B` under v2 production profile) |
| `ConfidentialWBNB` | [`0x2f9840B697081a3996D340544Bcbd9d55EEce0D3`](https://testnet.bscscan.com/address/0x2f9840B697081a3996D340544Bcbd9d55EEce0D3) | 11,271 B | `exact_match` | OZ `ERC7984ERC20Wrapper` over canonical WBNB (`rate = 10^12`) with `wrapNative()` |
| `FirstcallFlapLib` (lib) | [`0xF934806FD70001ffB04a0fF3FDbAd79a8f642833`](https://testnet.bscscan.com/address/0xF934806FD70001ffB04a0fF3FDbAd79a8f642833) | 8,781 B | `exact_match` | Linked library: Flap `description()` JSON, live floor recheck, dual-quote unwrap/rewrap, `launchTaxTokenV2` builder |
| `Orders` (lib) | [`0x708040Ec694793bB49BB3DE34D13DBF91cE263AA`](https://testnet.bscscan.com/address/0x708040Ec694793bB49BB3DE34D13DBF91cE263AA) | 9,347 B | `exact_match` | Linked library: Callbook v0.3 K=32 encrypted order intake, snapshot, claims, and shortfall settlement |
| `Clearing` (lib) | [`0x4E99b09D0BC2703571833fc98E364e47a9BccF7F`](https://testnet.bscscan.com/address/0x4E99b09D0BC2703571833fc98E364e47a9BccF7F) | 6,626 B | `exact_match` | Linked library: 6-step K=32 homomorphic clearing price discovery (`<= 14.71M` HCU per step) |

---

## Architecture & Selective Visibility

```
Flap /create/launcher (`launcher-config-preview/v1`) or direct `Portal.newLauncher`
   │
   ▼  Portal.newLauncher{value: SALT_LOCK_FEE + 0.005 BNB}(factory, abi.encode(FirstcallConfig))
FirstcallLauncherFactory ("lf-v1", immutable Launchers — dedicated BNB or ERC-20 USD quote factory)
   │  clones immutable implementation (21,624 B) + validates 32-tier ladder, pToken >= 2 ether, & live Portal floor
   ▼
FirstcallLauncher (clone, initializes FHE coprocessor, implements IStrategy & ILauncherDescription)
   ├─ OPEN:              creator lockSaltEarly(vanity7777Salt) [verified on-chain via CREATE2 & Portal.getSaltLock]
   │                     submitBuy(ladderId, maxBatchId, encQ, encL, proof) -> cWBNB/cUSD confidentialTransferFrom
   ├─ CLEARING:          6x clearStep(1) (32-tier encrypted flags, edges, choose, 16-tier collect x2, publish 5 handles)
   ├─ DECRYPTING:        settle(1, cleartexts, kmsProof) -> FHE.checkSignatures
   ├─ PRICED:            recheck live Portal floor -> requestUnwrap() -> finalizeUnwrap(proof) [cWBNB->BNB or cUSD->USD]
   ├─ EXECUTING (1 tx):  use lockedSalt -> launchTaxTokenV2 -> Portal callback initializeDistribution
   │                     -> deploy FirstcallTokenWrapper (OZ ERC7984ERC20Wrapper) -> wrap exact received W -> SETTLED
   ├─ ABORTING/REFUNDING: undersubscribed / <3 funded orders / floor drop / timeout -> rewrap quote -> 100% principal refund
   └─ SETTLED:           claim(ids[]) delivers floor(W*X_i/S) - floor(W*X_{i-1}/S) cToken + quote refund + claimShortfall
```

Aligned cell-for-cell with [`visibility.json`](visibility.json) and [`THREAT-MODEL.md`](THREAT-MODEL.md) §1:
- **Confidential (FHE-encrypted on-chain):** Order quantity `q`, limit tier `L`, required escrow `q * p_L`, actual transferred escrow `t`, non-clearing cumulative demand totals `DL_k`, per-order snapshots, individual fill `x_i`, delivered `cToken` amount, payment `x_i * p*`, quote refund, shortfall debts, and post-claim `ERC7984.confidentialTransfer` amounts.
- **Public on-chain:** Bidder wallet addresses, submission timestamps, total order count, fixed `0.0001 BNB` keeper fee per order, `disclose()` viewer addresses, ERC-20 wrap/unwrap amounts, the 5 aggregate clearing fields (`ok`, `k*`, `S`, `A_p`, `A_lvl` — masked to 160 zero bytes on failed launches), total raised quote `R = S * p*`, and launched token/pool/wrapper addresses.

---

## Known Limitations & Operational Mitigations

1. **Creator Post-Clearing Invalid-Salt Veto (`F-12`) & Early Vanity Salt Lock (`F-04`):** In the frozen v2 contracts, `lockSaltEarly(salt)` allows locking a non-zero salt prior to `SETTLED`/`ABORTING`/`REFUNDING` and immediately calls `Portal.lockSalt(salt, 0)`. Against the real Flap Portal v1.3.0, attempting to lock a non-`0x7777` salt after clearing **reverts immediately with `VanityAddressRequirementNotMet(address)`**, atomically rolling back `lockedSalt` to `bytes32(0)` so any permissionless keeper can still execute with a valid `0x7777` salt (proven in `FirstcallFork.t.sol::test_fork_postClearingInvalidSaltVetoBlockedByRealPortal`). Against a hypothetical relaxed Portal that skips vanity validation in `lockSalt`, `FirstcallUnit.t.sol::test_v2_postClearingInvalidSaltVetoRevertsExecuteAndRefundsAll` proves `abort(1)` still restores 100% of escrowed principal after `deadline`. **Zero-redeploy mitigation:** `lockedSalt` is write-once; creators lock a verified `0x7777` salt before bidding opens (already locked on both `0xc0Df...1E9E` and open demo `0xA2Bb...6749`), and `apps/web` verifies `lockedSalt` live against CREATE2 `0x...7777` and `Portal.getSaltLock()`, warning users whenever a Launcher is unlocked or mismatched.
2. **Minimum 3 Funded Orders (`fundedCount >= 3`):** Prevents 1- or 2-order degenerate launches and masks failed aggregate demand, but does not prove 3 unique Sybil-resistant humans.
3. **Refund Scope:** Failed batches refund 100% of actual escrowed `cUSD`/`cWBNB` principal (`r.escrow`); EVM gas, the `0.0001 BNB` per-order keeper fee, and non-refundable pre-locked `SALT_LOCK_FEE` are excluded.
4. **Authorized Viewer Permanence (`F-09`):** `disclose(orderId, viewer)` grants permanent `FHE.allow`; under OZ `ERC7984` v0.5.3 an authorized viewer can request public decryption of shared handles. Disclose only to trusted auditors.
5. **Flap UI Packages & Official Preview Status:** Official `launcher-config-preview/v1` (`widget/firstcall-launcher-config-preview-v1.zip`), Standalone Mini App v2 baseline (`widget/firstcall-miniapp-v2.zip`, Format Version 7, untouched), and additive Standalone Mini App v3 (`widget/firstcall-miniapp-v3.zip`, Format Version 7, Template `v0.1.57`, adding In-Flap Sealed Bid Ticket execution + Wave C `FCRL`/`FCBN` proofs) are packaged and locally verified with `flap-sh/flap-vault-component-template`. Official Flap Workbench Creation Preview & Detail Preview links are currently pending Flap Workbench publication (not yet approved by Flap). Earlier Format-6 Vault UI packaging is superseded because `Portal.getLaunchVault(FCLV) == address(0)`.
6. **Zero-Capital Slot Exhaustion (`F-01`), Factory Multiplier Timing (`F-02`), & Mainnet v2.1 24h Cancellable Unwrap Escape Hatch:** Full analysis and v2.1 mainnet specification are documented in [`THREAT-MODEL.md`](THREAT-MODEL.md) §6.

---

## Verification Summary & Local Reproduction

- **Foundry Offline Suites (`forge test --no-match-path "test/*Fork*.t.sol"`)**: **25/25 PASS** (`19` Unit + `3` HCU + `1` Differential `256/256` fuzz runs, 0 counterexamples + `2` Scale & Additive Vault proofs in `test/FirstcallScaleAndVault.t.sol`: 64-wallet 16-tier uniform clearing with `60 gas` warm delta and standalone immutable `contracts/extensions/FirstcallTaxSplitVault.sol`, `3,260 B`).
- **Real BSC Testnet 97 Flap Portal Fork E2E (`test/FirstcallFork.t.sol` & `test/FirstcallTaxSplitFork.t.sol`)**: BNB `3.0 BNB` launch parity, USD launch + `lockSaltEarly`, salt front-run timeout rewrap, real Portal post-clearing invalid-salt veto rejection proof (`test_fork_postClearingInvalidSaltVetoBlockedByRealPortal`), 12-wallet marginal rationing + `disclose()` ACL (`test_fork_12WalletMarginalRationingSideChannelAndDiscloseAcl`), plus real Flap Portal v1.3.0 + `TaxProcessor` fork proof for standalone additive `FirstcallTaxSplitVault` (`test_fork_taxSplitVaultWithRealFlapPortalAndTaxProcessor` PASS: token `0x0d65...7777`, `TaxProcessor` `0xF196...F081` dispatched `30.206882 USD` split 60/25/15).
- **HCU & Depth Bounds (`docs/HCU.md`)**: All **25/25** metered operations `<= 15M` HCU & `<= 4M` depth (`claim full x6`: `14.97M`, `claim rationed x2`: `14.84M`, `clearStep` max: `14.71M`, `lockSaltEarly`: `0 HCU`).
- **Mutation Testing (`script/mutation.ps1`, `script/mutation.log`)**: **9/9 KILLED** with byte-for-byte source restore.
- **Side-Channel & `disclose()` ACL Audit (`docs/SIDE-CHANNEL-AUDIT.md`)**: All **15 live Chain-97 USD `submitBuy` receipts** across 4 USD Launchers (`<= 48 gas` warm delta across 11 warm slots, identical 242-log topic-0 fingerprints) + **3 live BNB `cWBNB` bids** on `FCBN` (**18 total live Chain-97 `submitBuy` transactions**) + 64-wallet 16-tier offline warm delta (`60 gas`) + live `disclose(0, auditor)` ACL verification (`0xe70f...1385`) + 6/6 EIP-712 decrypted marginal rationing receipts.
- **Slither 0.11.6 (`docs/STATIC-ANALYSIS.md`) & Internal Blind Review (`docs/REDTEAM-REPORT.md`)**: 68 contracts, 102 detectors, 0 Critical, 0 unresolved High/Medium.
- **Web Console & Official Flap Packages (`apps/web/`, `widget/`)**: Typecheck clean, **32/32 Vitest PASS** (clearing, HTTPS-443 RPC fallback + blocked-HTML & `unreachable` vs `mismatch` + honest UI RPC degradation verification, `FC1` Sealed Bid Ticket binding, live dual-pool receipt decoder, `/api/faucet` concurrency/redaction/origin guards, `/api/status` read-only dual-factory telemetry, compliance, UI), production Vite build clean, strict Cloudflare Pages COOP/COEP/CSP `_headers`, `/seal` ticket generator, 60-second live mini-auction + browser EIP-712 self-decryption, 6-bidder perspective switcher, plus official `launcher-config-preview/v1`, Mini App v2 (untouched), and Mini App v3 (additive) verified archives.

```sh
# 1. Install dependencies (OZ confidential-contracts peerDep requires --legacy-peer-deps)
npm install --legacy-peer-deps

# 2. Build & check production EIP-170 contract sizes (via_ir=true, runs=20 -> 21,624 B)
FOUNDRY_PROFILE=production forge build --sizes --skip 'test/**' 'script/**'

# 3. Run unit, HCU, 256-run differential, and 64-wallet/TaxSplitVault suites (25/25 PASS)
forge test --no-match-path "test/*Fork*.t.sol" -vv

# 4. Run 9-mutant mutation suite (Windows PowerShell)
powershell -ExecutionPolicy Bypass -File script/mutation.ps1

# 5. Typecheck, test, and build Web Console
cd apps/web
npm install
npm run typecheck
npm test
npm run build
```

## Third-Party SDKs & License

- **Zama fhEVM:** `@fhevm/solidity 0.14.9`, `@fhevm/forge 0.14.2`, `@zama-fhe/sdk 3.9.2`, `encrypted-types 0.0.4`
- **OpenZeppelin:** `@openzeppelin/confidential-contracts 0.5.3` (`ERC7984`, `ERC7984ERC20Wrapper`), `@openzeppelin/contracts 5.6.1`
- **Flap Pool Launch:** `LauncherFactoryBase` (`lf-v1`), `LauncherBase`, `IStrategy`, `LaunchExtensionHelper`, `launcher-config-preview/v1`, and `@flapsdk/vault-runtime@0.1.56` / `0.1.57`
- **License:** All original Firstcall source code in this repository is licensed under the [MIT License](LICENSE).

## Additional Documentation

- [`deployments/bsc-testnet-97.json`](deployments/bsc-testnet-97.json) — Live BSC Testnet (Chain 97) v2 deployment addresses, Sourcify statuses, live launch, open salt lock, `disclose()` ACL, and side-channel receipts
- [`THREAT-MODEL.md`](THREAT-MODEL.md) — 8-section Selective Visibility threat model, `F-12` salt-veto analysis & mainnet v2.1 path
- [`visibility.json`](visibility.json) — Machine-readable visibility matrix (8 facts × 8 actors)
- [`evidence.json`](evidence.json) — Machine-readable verification evidence index
- [`docs/SIDE-CHANNEL-AUDIT.md`](docs/SIDE-CHANNEL-AUDIT.md) — Live Chain-97 Gas & Log side-channel isomorphism and `disclose()` ACL verification
- [`docs/BSC-SNIPER-DATA.md`](docs/BSC-SNIPER-DATA.md) — 72h BSC Mainnet empirical Flap launch context summary
- [`docs/HCU.md`](docs/HCU.md) — Full 25-row HCU, depth, and gas measurement table
- [`docs/STATIC-ANALYSIS.md`](docs/STATIC-ANALYSIS.md) — Slither 0.11.6 full disposition report
- [`docs/REDTEAM-REPORT.md`](docs/REDTEAM-REPORT.md) — Internal blind red-team review & Gate-4 / v2 remediation report
- [`widget/FLAP-SUBMISSION.md`](widget/FLAP-SUBMISSION.md) — Official Flap UI packages (`launcher-config-preview/v1` + Mini App v2 & v3) handoff & PR #87 alignment guide
- [`script/mutation.log`](script/mutation.log) — 9-mutant kill transcript
