# Static Analysis Report (Slither — v2)

Slither `0.11.6` ran against the full Firstcall v2 production source tree (`contracts/`) compiled with Solidity `0.8.27` (`[profile.default]: optimizer = true, optimizer_runs = 20, via_ir = false`; `[profile.production]: optimizer = true, optimizer_runs = 20, via_ir = true`, Cancun EVM).

Reproduce:

```sh
slither . --filter-paths "node_modules|test/|script/" --exclude-dependencies
```

The v2 scan analyzed **68 contracts** with **102 detectors** and emitted **96 findings** (2 High, 67 Medium, 15 Low, 12 Informational — +2 benign findings vs v1 from v2's `lockSaltEarly` and dual-quote `quoteUnderlying`). Every High and Medium finding is accounted for and verified below; zero unaddressed High or Medium findings remain.

| Severity | Detector | Count | Disposition |
| --- | --- | ---: | --- |
| High | `arbitrary-send-eth` | 2 | **False positive / Intended fixed destination.** (1) `FirstcallFlapLib.launchOnPortal` sends `lockFee` and `poolQuoteWei` strictly to `hub` (the Flap Pool Launch Portal), set once at clone initialization by `FirstcallLauncherFactory` (which stores `hub` as `immutable` and accepts `newLauncher` only via `onlyHub`). (2) `FirstcallFlapLib.rewrapQuote` sends `expectedWei` strictly to `wbnb` (canonical WBNB) on native-BNB factories (`quoteUnderlying == address(0)`), set once from factory `immutable wbnb`. Neither destination is caller-controlled. |
| Medium | `divide-before-multiply` | 1 | **Safe by exact-divisibility branch guard.** `Orders.deliver` computes `unitScale = wrappedBase / S` and `FHE.mul(r.fill, unitScale)` exclusively inside `if (wrappedBase % S == 0)`. Because the remainder is proven zero, `fill * (W / S)` is algebraically identical to `floor(W * X_i / S) - floor(W * X_{i-1} / S)` with zero rounding loss. When `wrappedBase % S != 0`, the `else` branch performs 128-bit multiply-before-divide `_floorScale`. |
| Medium | `incorrect-equality` | 1 | **Intentional zero-receipt check.** `FirstcallLauncher.initializeDistribution` checks `if (got == 0) revert InvalidDistribution();` on the measured balance delta `after - before`. This is a standard non-zero transfer guard, not a balance-manipulation strict equality. |
| Medium | `reentrancy-no-eth` | 4 | **Protected by `ReentrancyGuardTransient`.** `CallbookBook.claim`, `clearStep`, `settle`, and `LaunchBook._launch` (called exclusively from `nonReentrant` `FirstcallLauncher.initialize`) all execute under transient reentrancy locks. External calls target fixed linked libraries (`Clearing`, `Orders`, `FirstcallFlapLib`), Zama FHE coprocessor, and immutable ERC-7984 wrappers. `initializeDistribution` is additionally guarded by `onlyHub`, `_executing`, and one-shot `_receivedDistribution`. |
| Medium | `uninitialized-local` | 11 | **Verified safe zero-initialized structs/arrays/locals.** Includes the 10 v1 locals (`Clearing._flags`, `_edges`, `_collect`, `verify`, `Orders._price`, `FirstcallFlapLib.descriptionJson`, `launchOnPortal.cb`, `LauncherHelper.escapeJson`) plus v2's `FirstcallLauncher._execute.lockFee`, which intentionally stays `0` when `lockedSalt != bytes32(0)` (salt already pre-locked via `lockSaltEarly`) and is explicitly assigned `_consumeSaltFeeReserve()` when `lockedSalt == bytes32(0)`. |
| Medium | `unused-return` | 50 | **Intentional side-effect calls.** 48 findings are `FHE.allowThis` / `FHE.allow` / `FHE.allowTransient` / `FHE.makePubliclyDecryptable` chaining return handles (ACL mutations revert on failure). 1 finding is `FirstcallFlapLib.deployAndWrap` discarding the encrypted `minted` handle returned by `wrapExactReceived` (while consuming exact plaintext `wrappedRaw` supply `W`). 1 finding is `FirstcallFlapLib.rewrapQuote` discarding `IQuoteConfWrapper.wrap`'s returned handle (the wrapped balance is credited directly to `address(this)`). |

## Low & Informational Summary

- **Low (15):** `missing-zero-check` (1, v2 `FirstcallLauncher.constructor(address quoteUnderlying_)` where `address(0)` is the explicit sentinel for native BNB quote factories), `reentrancy-benign` (7), `reentrancy-events` (1), `timestamp` (6). All state transitions use `ReentrancyGuardTransient`; timestamp comparisons (`block.timestamp > closeAt`, `block.timestamp > closeAt + deadline`) implement the open window and timeout boundaries.
- **Informational (12):** `cyclomatic-complexity` (1, `LauncherHelper.escapeJson`), `dead-code` (6, inherited base virtual hooks), `low-level-calls` (2, guarded pull `withdraw` with CEI credit zeroing and dust refund in `ConfidentialWBNB.wrapNative`), `missing-inheritance` (1), `naming-convention` (1, Flap Portal `SALT_LOCK_FEE()`), `unindexed-event-address` (1, Flap `IStrategy.FlapDistributionInitialized`).

*Note: Static analysis supplements, and does not replace, an independent smart-contract and cryptography audit prior to BNB Chain mainnet launch.*
