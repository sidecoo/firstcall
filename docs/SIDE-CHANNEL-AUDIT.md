# Firstcall Side-Channel & Selective Disclosure Audit (Chain 97)

> Quantitative audit of on-chain `submitBuy()` EVM gas usage, event log topology, and Zama fhEVM ACL enforcement across live BSC Testnet (Chain 97) transactions on the deployed v2 `FirstcallLauncherFactory (USD)` (`0xBE2A2bD902788b366250E962497a046158e6199d`). All bids listed below are team-controlled testnet runs (labeled candidly; not organic third-party volume).

## 1. Live Chain-97 `submitBuy()` Gas & Event Log Isomorphism

`Orders.take()` evaluates the 5-bit encrypted ladder mux (`_price`), executes `ERC7984.confidentialTransferFrom`, computes `funded = (q > 0) & (need > 0) & (t == need)` homomorphically, and updates all 32 encrypted tier cumulative totals (`side.totals[0..31]`) via constant-control-flow `FHE.select` — with zero data-dependent branching on bid size `q`, limit tier `L`, or funding status.

Measured directly from BSC Testnet (Chain 97) transaction receipts across all 4 deployed live USD Launchers (`0xc0Df...1E9E` settled `FCLV`, `0x0ccF...937F` sub-quorum abort, `0xA2Bb...6749` 40-day open demo, `0xAcf7...Ae46` 6-wallet marginal rationing `FCRL`):

| Live Testnet Bid (Chain 97) | Transaction Hash | Block | Gas Used | Event Logs | Topic-0 Sequence Fingerprint |
| --- | --- | ---: | ---: | ---: | --- |
| Settled `FCLV` · Bid #0 (first slot, cold) | `0xca5e6a36...8f16` | `149,382,792` | `5,804,970` | `244` | `0xfdf01e9369...` |
| Sub-Quorum Abort · Bid #0 (first slot, cold) | `0x517e3810...eb5f` | `150,180,486` | `5,804,966` | `244` | `0xfdf01e9369...` |
| 40-Day Open Demo · Seed #0 (first slot, cold) | `0xc4555bf0...8c5f` | `149,410,700` | `5,804,970` | `244` | `0xfdf01e9369...` |
| Marginal Rationing `FCRL` · Bid #0 (`L=12, q=900`, cold) | `0x90ba3c12...e522` | `151,607,991` | `5,804,958` | `244` | `0xfdf01e9369...` |
| Settled `FCLV` · Bid #1 (warm slot) | `0x88753fb4...8030` | `149,382,825` | `5,888,088` | `242` | `0xa6b965ddd0...` |
| Settled `FCLV` · Bid #2 (warm slot) | `0xa6ce8a82...5e8c` | `149,382,864` | `5,888,112` | `242` | `0xa6b965ddd0...` |
| Sub-Quorum Abort · Bid #1 (warm slot) | `0x34cf07e4...8fe0` | `150,180,507` | `5,888,100` | `242` | `0xa6b965ddd0...` |
| 40-Day Open Demo · Seed #1 (warm slot) | `0xebc5e141...9cd5` | `149,410,764` | `5,888,112` | `242` | `0xa6b965ddd0...` |
| 40-Day Open Demo · Live Guest Bid #2 (warm slot) | `0x74ab918e...97bf` | `151,592,996` | `5,888,076` | `242` | `0xa6b965ddd0...` |
| 40-Day Open Demo · Live Guest Bid #3 (warm slot) | `0xd735d4dd...7210` | `151,884,411` | `5,888,088` | `242` | `0xa6b965ddd0...` |
| Marginal Rationing `FCRL` · Bid #1 (`L=9, q=700`, warm) | `0x09886a82...31af` | `151,608,030` | `5,888,088` | `242` | `0xa6b965ddd0...` |
| Marginal Rationing `FCRL` · Bid #2 (`L=6, q=1200`, warm) | `0x1ad58df4...0563` | `151,608,074` | `5,888,088` | `242` | `0xa6b965ddd0...` |
| Marginal Rationing `FCRL` · Bid #3 (`L=6, q=1000`, warm) | `0xaa1c09ad...ed1a` | `151,608,116` | `5,888,100` | `242` | `0xa6b965ddd0...` |
| Marginal Rationing `FCRL` · Bid #4 (`L=6, q=600`, warm) | `0x4a74996d...df18` | `151,608,155` | `5,888,064` | `242` | `0xa6b965ddd0...` |
| Marginal Rationing `FCRL` · Bid #5 (`L=2, q=800`, warm) | `0x4bf75dd7...a3c3` | `151,608,194` | `5,888,112` | `242` | `0xa6b965ddd0...` |

### Key Findings

- **Cold first-slot bids (`Bid #0` across 4 different launchers with different sizes & tiers):** `5,804,958–5,804,970 gas` (max delta **`12 gas`**), **`244` logs**, **identical** topic-0 sequence (`0xfdf01e9369...`).
- **Warm subsequent bids (all 11 warm USD bids across 4 launchers — including live zero-wallet guest bids `#2` & `#3` on the 40-day Open Demo, sizes `250..1,200 lots`, tiers `L=2, 6, 9`):** `5,888,064–5,888,112 gas` (max delta **`48 gas`**, strictly attributable to random zero-byte count inside encrypted calldata), **`242` logs**, **identical** topic-0 sequence (`0xa6b965ddd0...`). Together with the 3 live `cWBNB` bids on BNB Factory Launcher `FCBN` (`0x3d68...9d98`), all **18 live Chain-97 `submitBuy` transactions** (15 USD + 3 BNB) preserve constant control flow.
- **64-Wallet, 16-Tier Stress Audit (`test/FirstcallScaleAndVault.t.sol`):** `test_scale_64Wallets16TiersUniformClearingAndClaims` (`[PASS]`, local fhEVM) executes 64 distinct wallets across 16 price tiers (`L = 0, 2, ..., 30`) with `window = 60s`, clearing at `k* = 10` (`p* = 75`, 50% marginal pro-rata, `0 wei` opening spread, 32× batch-2 claims, `0` dust). Across all 63 warm funded bids spanning 16 tiers, `submitBuy` gas ranges **`6,133,666–6,133,726`** (max delta **`60 gas`**).
- **Honest cold-slot caveat:** Slot #0 pays the one-time cold storage initialization difference (`~83k` gas / 2 extra FHE initialization events) compared to subsequent bids (`#1..N`), regardless of bid values; order index is already public metadata (`orderCount()`).
- **12-Wallet Marginal Rationing & Unfunded Spam Verification (`FirstcallFork.t.sol`):** `test_fork_12WalletMarginalRationingSideChannelAndDiscloseAcl` (`[PASS]`, real Flap Portal v1.3.0 BSC Testnet archive fork) exercises 12 distinct wallets across **9 distinct price tiers** (`L ∈ {0, 2, 4, 7, 9, 11, 15, 20, 31}`) and a **16x funded warm-slot bid-size range** (`50` to `800` lots across warm funded orders; `50` to `5,000` lots including the zero-capital spam order) — 4 priority (`L=9..20`), 4 marginal-tier rationed (`L=7`, `buyersRationed == true`, `priority=1,800`, `level=4,000`), 3 out-of-money (`L=0..4`, 100% refunded), and 1 zero-capital spammer (`5,000 lots @ L=31`, neutralized to `0` tokens & `0` cUSD drained). Measured per-bid execution gas:
  - Cold slot #0 (`600 @ L=20`): `6,035,831`
  - Warm funded slots #1–#10 (`50` to `800` lots — 16x scale across 7 distinct warm tiers `L=0..15`): **`6,153,394–6,153,466` gas** (max delta **`72 gas`** from encrypted calldata zero-byte variance; 5 bids tied at `6,153,466`)
  - Warm zero-capital spam slot #11 (`5,000 @ L=31`, `0 cUSD`): `6,137,305` (**~16,000 gas lower** than warm funded orders). **Honest leakage note:** an external observer monitoring EVM gas can distinguish an unfunded wallet holding zero wrapped `cUSD` balance from a funded bidder (due to the ERC-7984 `confidentialTransferFrom` empty-balance branch), while funded orders across the 16x size range and distinct tiers remain indistinguishable within the 72-gas calldata noise band.

## 2. Live Chain-97 `disclose(0, auditor)` Positive & Negative ACL Verification

Executed on live settled Launcher `0xc0Df8A16E33711C6443CD0557224C721eb821E9E` against Zama fhEVM ACL (`0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`):

| Field | Live Chain-97 Value |
| --- | --- |
| **Transaction** | `0xe70ff5bcdfe3251fa3b1d0a20276e5cc9c8b4221d05121c4f6791a664ddc1385` (block `151,446,585`, `456,582 gas`) |
| **Order Owner (`msg.sender`)** | `0x83dCEFE4403086d2B2b0D8E9cE9F642D189B4eF9` (Order #0) |
| **Authorized Auditor** | `0xCDb29717fE6Be3bEe176a8154236aa79FdD53Cb9` |
| **Unauthorized Probe Wallet** | `0xbC5d37d46683DCE4C50f59426a235dA5E9BFB4df` |
| **Escrow Handle** | `0x0f48230fc018980b0b9c400c9c698464fff0112964ff00000000000000610500` |
| **Delivered `cFCLV` Handle** | `0x426737f7978484bf909e9309c6994baea03c6cf63fff00000000000000610500` |
| **`ACL.persistAllowed(escrow, auditor)`** | **`true`** |
| **`ACL.persistAllowed(delivered, auditor)`** | **`true`** |
| **`ACL.persistAllowed(escrow, unauthorized)`** | **`false`** |
| **`ACL.persistAllowed(delivered, unauthorized)`** | **`false`** |

> **Trust Boundary Reminder (`F-09`):** `disclose(orderId, viewer)` grants permanent `FHE.allow` on order handles. Under OpenZeppelin `ERC7984` v0.5.3, any viewer holding ACL on a shared token handle can call `requestDiscloseEncryptedAmount()` to request public on-chain decryption. Only authorize trusted auditors or counterparties.
