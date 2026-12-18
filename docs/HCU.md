# Firstcall HCU, Depth, and Local Gas Measurements

Measured with Forge 1.8.6, Solidity 0.8.27, `optimizer = true`, `optimizer_runs = 200`, Cancun EVM, `@fhevm/solidity 0.14.9`, `@openzeppelin/confidential-contracts 0.5.3`.

Reproduce:

```sh
forge test --match-contract FirstcallHcuTest -vv
```

Each row resets the HCU meter immediately before the measured call. All operations enforce the chain-97 safety bounds:
- Per-transaction HCU ≤ **15,000,000** (chain-97 hard ceiling: 20,000,000)
- Per-handle critical-path depth ≤ **4,000,000** (chain-97 hard ceiling: 5,000,000)
- Full-fill batch claim cap = **6 orders/tx** (measured 14,970,768 HCU ≤ 15,000,000)
- Rationed batch claim cap = **2 orders/tx** when `W % S == 0` (measured 14,838,512 HCU ≤ 15,000,000)
- Non-divisible scaled claim (`W % S != 0`) uses 2-step `prepareClaim` + `claim` (1 order/tx) to keep depth ≤ 2.45M

| Operation | HCU | Depth | Local Gas | Bound Status |
| --- | ---: | ---: | ---: | --- |
| `newLauncher` (K=32, clone + FHE init) | 1,024 | 32 | 2,487,652 | PASS |
| `submitBuy` first (K=32, 5-bit mux + 32 totals) | 12,712,216 | 1,665,000 | 6,349,896 | PASS |
| `submitBuy` subsequent (K=32) | 12,712,152 | 1,665,000 | 6,433,433 | PASS |
| `disclose` (3rd viewer) | 0 | 0 | 256,228 | PASS |
| `clearStep` phase 0 (32 flags + count tree) | 7,593,056 | 592,032 | 3,872,396 | PASS |
| `clearStep` phase 1 (32 edges + a/b trees) | 14,339,096 | 890,002 | 4,334,080 | PASS |
| `clearStep` phase 2 (choose k*, volume, ok) | 755,064 | 429,000 | 586,305 | PASS |
| `clearStep` phase 3a (levels 0..15 select) | 14,065,032 | 758,000 | 3,302,844 | PASS |
| `clearStep` phase 3b (levels 16..31 select) | 14,713,032 | 920,000 | 3,320,467 | PASS |
| `clearStep` phase 4 (publish 5 handles) | 220,064 | 110,000 | 602,799 | PASS |
| `settle` (KMS signature verification, 5 handles) | 0 | 0 | 307,698 | PASS |
| `requestUnwrap` (cWBNB burn + decrypt request) | 586,064 | 369,032 | 529,574 | PASS |
| `finalizeUnwrap` (cWBNB -> WBNB -> BNB) | 0 | 0 | 348,231 | PASS |
| `execute` (atomic lockSalt + launchTaxTokenV2 + wrap) | 217,128 | 217,032 | 3,870,767 | PASS |
| `claim` rationed x1 (`W % S == 0`, 3 viewers) | 7,419,256 | 3,465,096 | 2,300,719 | PASS |
| `claim` rationed x2 (`W % S == 0`, 3 viewers) | 14,838,512 | 3,682,064 | 4,481,438 | PASS |
| `claim` full x1 (`W % S == 0`) | 2,495,128 | 1,003,000 | 1,471,272 | PASS |
| `claim` full x6 (`W % S == 0`, max batch) | 14,970,768 | 2,088,000 | 8,199,972 | PASS |
| `prepareClaim` (`W % S != 0` scaled path) | 4,869,160 | 2,407,064 | 526,936 | PASS |
| `claim` scaled x1 (`W % S != 0` floor difference) | 6,189,224 | 2,452,064 | 1,585,535 | PASS |
| `claimShortfall` (retry debt) | 1,496,064 | 369,000 | 1,334,222 | PASS |
| `abort` + rewrap (`UNWRAPPED` -> cWBNB -> `REFUNDING`) | 586,064 | 531,032 | 525,372 | PASS |
| `claimRefund` x1 | 748,064 | 369,000 | 788,884 | PASS |
