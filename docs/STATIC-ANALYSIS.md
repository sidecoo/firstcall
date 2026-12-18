# Static Analysis Report (Slither)

Slither `0.11.6` ran against the entire production source tree (`contracts/`) compiled with Solidity `0.8.27` (`optimizer = true`, `optimizer_runs = 200`, Cancun EVM).

Reproduce:

```sh
slither . --filter-paths "node_modules|test/|script/" --exclude-dependencies
```

The scan analyzed **66 contracts** with **102 detectors** and emitted **94 findings** (2 High, 66 Medium, 14 Low, 12 Informational). Every High and Medium finding is accounted for and verified below; zero unaddressed High or Medium findings remain.

| Severity | Detector | Count | Disposition |
| --- | --- | ---: | --- |
| High | `arbitrary-send-eth` | 2 | **False positive / Intended fixed destination.** (1) `FirstcallFlapLib.launchOnPortal` sends `lockFee` and `poolQuoteWei` strictly to `hub` (the Flap Pool Launch Portal), which is set once at clone initialization by `FirstcallLauncherFactory` (which itself stores `hub` as `immutable` and accepts `newLauncher` only via `onlyHub`). (2) `FirstcallLauncher._rewrap` sends `expectedWei` strictly to `wbnb` (canonical WBNB), set once at clone initialization from factory `immutable wbnb`. Neither destination is caller-controlled. |
| Medium | `divide-before-multiply` | 1 | **Safe by exact-divisibility branch guard.** `Orders.deliver` computes `unitScale = wrappedBase / S` and `FHE.mul(r.fill, unitScale)` exclusively inside `if (wrappedBase % S == 0)`. Because the remainder is proven zero, `fill * (W / S)` is algebraically identical to `floor(W * X_i / S) - floor(W * X_{i-1} / S)` with zero rounding loss. When `wrappedBase % S != 0`, the `else` branch performs 128-bit multiply-before-divide `_floorScale`. |
| Medium | `incorrect-equality` | 1 | **Intentional zero-receipt check.** `FirstcallLauncher.initializeDistribution` checks `if (got == 0) revert InvalidDistribution();` on the measured balance delta `after - before`. This is a standard non-zero transfer guard, not a balance-manipulation strict equality. |
| Medium | `reentrancy-no-eth` | 4 | **Protected by `ReentrancyGuardTransient`.** `CallbookBook.claim`, `clearStep`, `settle`, and `LaunchBook._launch` (called exclusively from `nonReentrant` `FirstcallLauncher.initialize`) all execute under transient reentrancy locks. External calls target fixed linked libraries (`Clearing`, `Orders`), Zama FHE coprocessor, and immutable ERC-7984 wrappers. `initializeDistribution` is additionally guarded by `onlyHub`, `_executing`, and one-shot `_receivedDistribution`. |
| Medium | `uninitialized-local` | 10 | **Verified safe zero-initialized structs/arrays/counters.** `Clearing._flags` (`c`), `_edges` (`a`, `b`), `_collect` (`values`), `Clearing.verify` (`r`), and `Orders._price` (`lv`) populate every consumed index before reduction or return. `FirstcallFlapLib.descriptionJson` (`d`) assigns all 9 fields before `LauncherHelper.toJson(d)`. `FirstcallFlapLib.launchOnPortal` (`cb`) intentionally passes zero-initialized `CreatorBuyParams` because `creatorBuyQuote == 0`. `LauncherHelper.escapeJson` (`extra`, `p`) rely on Solidity's guaranteed `0` initialization for `uint256` locals. |
| Medium | `unused-return` | 50 | **Intentional side-effect calls.** 48 findings are `FHE.allowThis` / `FHE.allow` / `FHE.allowTransient` / `FHE.makePubliclyDecryptable` chaining return handles (ACL mutations revert on failure). 1 finding is `FirstcallFlapLib.deployAndWrap` discarding the encrypted `minted` handle returned by `wrapExactReceived` (while consuming the exact plaintext `wrappedRaw` supply `W`; the minted tokens reside directly in the Launcher's ERC-7984 balance). 1 finding is `FirstcallLauncher._rewrap` discarding `cWBNB.wrap`'s returned handle (the wrapped balance is credited directly to `address(this)`). |

## Low & Informational Summary

- **Low (14):** `reentrancy-benign` (7), `reentrancy-events` (1), `timestamp` (6). All state transitions use `ReentrancyGuardTransient`; timestamp comparisons (`block.timestamp > closeAt`, `block.timestamp > closeAt + deadline`) directly implement the specified open window and post-close timeout boundaries.
- **Informational (12):** `cyclomatic-complexity` (1, `LauncherHelper.escapeJson`), `dead-code` (6, inherited base virtual hooks from `LauncherBase`/`LauncherFactoryBase`/`CallbookBook`), `low-level-calls` (2, guarded pull `withdraw` with CEI credit zeroing and dust refund in `ConfidentialWBNB.wrapNative`), `missing-inheritance` (1, `FirstcallTokenWrapper` vs internal interface), `naming-convention` (1, Flap Portal's `SALT_LOCK_FEE()` ABI name), `unindexed-event-address` (1, Flap `IStrategy.FlapDistributionInitialized` ABI spec).

*Note: Static analysis supplements, and does not replace, an independent smart-contract and cryptography audit prior to BNB Chain mainnet launch.*
