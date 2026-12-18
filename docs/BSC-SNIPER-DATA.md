# BSC Mainnet 72-Hour Empirical Launch Sniping & Bundling Summary

This document summarizes the BNB Smart Chain Mainnet empirical measurement backing Firstcall's threat model and mechanism parameters.

## Measurement Window & Methodology

- **Chain:** BNB Smart Chain Mainnet (`chainId = 56`)
- **Launch Sniping Window (72 hours):** Blocks `139,445,529` to `140,021,132` (2026-12-15 14:57:55 to 2026-12-18 14:57:55 UTC+8)
- **Sandwich Window (24 hours):** Blocks `139,829,206` to `140,021,132` (reference BNB price: 432.5 USDT)
- **External Buy Definition:** Excludes the token creator address, the creation transaction's `tx.from`, and any buy executed inside the creation transaction itself. Window `N` spans the creation block (`N = 0`) through block `+N` inclusive.
- **PnL Scope:** Computed for BNB-quoted tokens (81% of Flap launches) using average-cost accounting on bonding-curve sells only; post-graduation PancakeSwap sells are excluded, making realized sniper profits a conservative lower bound.

---

## 1. Launch Sniping Speed (Flap vs. Reference Venue)

| Venue | Launches (72h) | Creation Block (`N = 0`) | `N = 1` | `N = 2` | `N = 3` | `N = 5` | `N = 10` | `N = 20` | Creator Self-Buy in Creation Tx |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Flap** | **27,622** | **9.3%** | **18.2%** | 19.0% | **19.7%** | 20.4% | 21.2% | **22.5%** | **87.7%** |
| four.meme (reference) | 9,367 | 2.4% | 2.9% | 3.3% | 3.6% | 4.0% | 4.4% | 5.0% | 65.6% |

- On Flap, external sniping jumps sharply from **9.3%** in the creation block (`N = 0`) to **18.2%** in the immediately following block (`N = 1`), and reaches **19.7%** within 3 blocks (`5,449` tokens with external buys).
- **87.7%** of Flap token creators execute a self-buy inside the token creation transaction (`creatorBuyQuote > 0`), obtaining tokens ahead of public buyers.

---

## 2. Early-Block Wallet Crowding & Capacity Calibration (Flap, Sniped Launches)

| Window `N` | Sniped Flap Tokens | Distinct Wallets (P50 / P90 / P99 / Max) | Buy Volume BNB (P50 / P90 / P99 / Max) | Gross Supply Share Bought (P50 / P90 / P99 / Max) |
| --- | ---: | --- | --- | --- |
| `N = 0` | 2,579 | 1 / 3 / 12 / 59 | 0.40 / 1.05 / 8.84 / 16.8 | 4.4% / 12.1% / 42.9% / 80% |
| `N = 3` | 5,449 | 2 / 5 / 15 / 61 | 0.24 / 1.46 / 5.13 / 16.8 | 3.7% / 16.5% / 43.8% / 80% |
| `N = 10` | 5,857 | 2 / 7 / 17 / 62 | 0.26 / 1.93 / 7.35 / 18.4 | 4.2% / 21.3% / 50.2% / 112%* |
| `N = 20` | 6,207 | 2 / 8 / 20 / 62 | 0.30 / 2.28 / 8.52 / 19.8 | 4.8% / 24.8% / 60.2% / 120%* |

*\*Gross buy share does not net intra-window sells and can exceed 100%. Firstcall supports up to `MAX_ORDERS = 1,024` encrypted bids per launch, comfortably exceeding the observed 20-block peak.*

---

## 3. First-Block Sniper Realized Profit & Funding Clusters (Flap, BNB-Quoted)

| Cohort | Tokens | Wallets | Capital Deployed (BNB) | Curve Sell Proceeds (BNB) | Sold Token Share | Realized PnL (Avg Cost) | Net of Gas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Flap Block-0 (`N = 0`)** | 1,141 | 979 | 944.4 | 620.1 | 70.5% | **+60.1 BNB** | **+58.8 BNB** |
| **Flap First 3 Blocks (`N <= 3`)** | 3,067 | 1,858 | 2,109.9 | 1,584.9 | 76.1% | **+102.3 BNB** | **+92.6 BNB** |

- **Later Buyers in the Same Block-0 Cohort:** Deployed **5,045 BNB** (recovering 4,411 BNB including unsold inventory).
- **Opening Price Impact:** Block-0 external buys pushed token price up by **1.12x median** (**3.9x P99**) before block 1.
- **Funding-Source Clustering (1-hop top-level transfer ≥ 0.01 BNB within 48h prior):**
  - **10.9%** of Flap block-0 external buyers shared a funding source with another block-0 buyer (**234 clusters**, averaging 2.5 wallets).
  - **214** sniped Flap tokens (**8.3%**) had at least one block-0 external buyer funded directly by the token creator (incomplete trace, conservative lower bound).
  - Same-transaction multi-wallet bundling was `0.0%` at `N = 0` (`0.02%` at `N <= 3`), showing coordination happens across separate transactions rather than atomic bundles.

---

## 4. Secondary Context: 24-Hour Sandwich Activity

Across 364,191 Flap curve trades and 571,467 PancakeSwap V2 trades (138 graduated Flap pools) in the trailing 24 hours, strict same-block sandwiches (shared `tx.from` or private `tx.to`, positive attacker net profit and victim loss) totaled only **8 trades** (~$394 combined victim loss; 28 including weaker holder-field matches). Accordingly, Firstcall's primary empirical target is **launch-time sniping and creator block-0 price advantage**, not secondary-market sandwiching.

---

## 5. Verification & Known Measurement Limits

- Spot-check verification sampled 6 sniping cases (3 Flap, 3 reference) and 6 sandwich cases against raw `eth_getBlockReceipts` transaction indices, `tx.from` identities, event logs, and status flags: **6/6** and **6/6** matched.
- Known conservative bounds: funding-source tracing stops at 1 hop and may include exchange hot wallets; post-graduation PancakeSwap sells are excluded from sniper PnL; non-BNB quote tokens (19% of Flap launches) are counted in launch frequency only.
