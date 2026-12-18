# Firstcall — Red-Team Security Audit & Gate-4 Remediation Report

**Audit Baseline Commit:** `59900e8802535c9fdf03086c7dc5f3f47e1c9a0e`  
**Audit Date:** 2026-12-18  
**Scope:** Smart contracts (`contracts/`), deployment script (`script/DeployFirstcall.s.sol`), Flap `launcher-detail/v1` widget & ZIP bundle (`widget/`), static web console (`apps/web/`), and repository documentation (`README.md`, `THREAT-MODEL.md`, `visibility.json`, `evidence.json`, `docs/HCU.md`, `docs/STATIC-ANALYSIS.md`).

---

## 1. Executive Summary

An independent, blind adversarial review audited the entire Firstcall codebase against time/HCU boundaries, external failure modes, state-machine & reentrancy invariants, algebraic token/ETH conservation, economic griefing vectors, FHE ACL permissions, and widget/frontend security.

- **Critical findings:** `0`
- **High findings:** `0`
- **Medium findings:** `4` (`F-01`, `F-02`, `F-03`, `F-04`)
- **Low findings:** `6` (`F-05`, `F-06`, `F-07`, `F-08`, `F-09`, `F-10`)
- **Informational notes:** `1` (`F-11`, 6 operational/hygiene sub-items)

Core homomorphic clearing (`Clearing.sol`), proportional prefix-telescoping delivery (`Orders.sol`), cWBNB/ETH conservation, Launcher immutability (`upgradeVaultImplementation` revert), and `initializeDistribution` callback isolation all held without Critical or High defects. All actionable contract, widget, packaging, and documentation findings were resolved or explicitly bounded in Gate-4 below.

---

## 2. Findings Disposition & Gate-4 Remediation Matrix

| ID | Severity | Finding Summary | Disposition | Concrete Change / Verification |
| --- | --- | --- | --- | --- |
| **F-01** | Medium | Zero-capital `MAX_ORDERS = 1024` slot exhaustion DoS (~0.66 BNB gas at 0.1 gwei, 100% keeper `FEE` recovery) | **Documented & Bounded** | Zero fund-loss confirmed (`r.q = 0`, refunds strictly from `r.escrow`, `<3` funded bids cancel cleanly). Documented exact gas/fee DoS economics and mainnet anti-spam mitigations (per-wallet cap + non-refundable fee split) in `THREAT-MODEL.md` §4 & §6. |
| **F-02** | Medium | Creation-time `_checkFloor` runs before `Portal.newLauncher` records `records[launcher]`, so custom `launcherFactoryMultiplier` applies only in `_canLaunch` | **Documented & Protected by Runtime Recheck** | Verified that registered clones enforce live `launcherFactoryMultiplier` in `_canLaunch` during both `requestUnwrap()` and `execute()`, safely rewrapping cWBNB and refunding 100% on mismatch. Documented in `THREAT-MODEL.md` §3 & §6 as a pre-mainnet enablement verification item. |
| **F-03** | Medium | Missing minimum supply bound allowed `supplyLots = 1, tokensPerLot = 1` (`pToken == rem == 1 ether`), causing Portal to skip `initializeDistribution` and `execute()` to revert `LaunchMismatch` | **Fixed in Code + Regression Tested** | Enforced `uint256(c.supplyLots) * uint256(c.tokensPerLot) >= 2` (`pToken >= 2 ether > 1 ether`) in `FirstcallLauncherFactory._validateConfig()`. Added `test_redteamF03_minSupplyFloorPreventsLaunchMismatch()` in `test/FirstcallUnit.t.sol` covering the exact counterexample (`1 x 1` reverts `InvalidSupply`) and both `2 x 1` (end-to-end `SETTLED`) and `1 x 2` boundary cases. Zero bytecode growth on `FirstcallLauncher`. |
| **F-04** | Medium | Repeated public-mempool vanity-salt front-running (`0.005 BNB`/attempt) can force timeout cancellation | **Mitigated Operationally & Documented** | Atomic `lockSalt + launchTaxTokenV2` guarantees zero fund/fee loss on front-run (`test_saltFrontrunRetryAndTimeoutRewrapRefund`, `test_fork_saltFrontrunAndTimeoutRewrapRefund`). Updated `THREAT-MODEL.md` §4 & §6 and `README.md` to specify **private RPC / MEV-protected builder** submission for `execute(salt)` and `deadline >= 1800s` fallback guidance. |
| **F-05** | Low | `widget/manifest.json` & packaged ZIP carry zero-address `factoryAddress` placeholder while workbench rendered unqualified `PASS` | **Fixed in Code + Repackaged + Tested** | Updated `apps/web/src/components/WidgetWorkbench.tsx` to detect `0x0000...0000` and render `PENDING LIVE DEPLOYMENT` instead of `PASS`. Updated `apps/web/scripts/package-widget.mjs` to emit `deploymentBindingStatus: "PENDING LIVE DEPLOYMENT"` (and hard-fail under `--strict-production`). Rebuilt `widget/firstcall-launcher-detail-v1.zip` and added Vitest assertion in `apps/web/src/__tests__/app.test.tsx`. |
| **F-06** | Low | `clearingPriceWei()` and `raisedWei()` returned stale non-zero values after post-clearing aborts (`ABORTING` / `REFUNDING`) | **Fixed in Code + Regression Tested** | Updated both getters in `contracts/FirstcallLauncher.sol` to return `0` whenever `s.state == State.ABORTING || s.state == State.REFUNDING`. Added `test_redteamF06_abortedAndRefundingGettersReturnZero()` covering pending-unwrap `ABORTING`, post-unwrap `REFUNDING`, and floor-drop `REFUNDING`. Verified `FirstcallLauncher` remains strictly under EIP-170. |
| **F-07** | Low | Uncaught `RangeError` in `widget/Component.tsx` `formatUtc()` on malformed `locale` or out-of-range timestamp (`> 8.64e12`) | **Fixed in Code + Repackaged + Tested** | Wrapped `Intl.DateTimeFormat(...).format(sec * 1000)` in `try/catch` and capped `sec <= 8_640_000_000_000`, returning `fallback` safely. Repackaged ZIP and added Vitest regression test with malformed locale `"zh_TW_INVALID!!"` and timestamp `"999999999999999"`. |
| **F-08** | Low | `FirstcallTokenWrapper` inherited unmeasured OZ `ERC7984ERC20Wrapper.onTransferReceived()` (ERC-1363 defense-in-depth) | **Fixed in Code** | Overrode `onTransferReceived()` in `contracts/wrappers/FirstcallTokenWrapper.sol` to revert `DirectCallbackWrapDisabled()`, ensuring every wrap passes through balance-delta measurement (`_wrapMeasured`). |
| **F-09** | Low | Viewers authorized via `disclose()` hold permanent ACL and can invoke OZ `ERC7984.requestDiscloseEncryptedAmount()` on shared handles | **Documented Trust Boundary** | Explicitly disclosed in `THREAT-MODEL.md` §1 & §6 and `visibility.json` that `disclose()` grants permanent ACL including public-decryption request capability on shared ERC-7984 handles. |
| **F-10** | Low | Canonical tuple decoding `abi.decode(data, (FirstcallConfig))` vs. Flap Default Form serialization requires live UI verification | **Documented Pre-Mainnet Gate** | Matches Flap's reference `CrowdLauncherFactory` pattern; logged as an explicit pre-mainnet live `/create/launcher` verification step in `THREAT-MODEL.md` §3 & §6. |
| **F-11** | Info | 6 operational/precision notes (`F-11a` repeat `abort` in `ABORTING`, `F-11b` fork block pin, `F-11c` `WidgetWorkbench` sample caption, `F-11d` EIP-170 margin, `F-11e` extra fork tax combos, `F-11f` `confidentialProtocolId`) | **Addressed (`a/b/c/d`), Noted (`e/f`)** | Added `s.state == State.ABORTING` guard to `CallbookBook.abort` (tested in `test_redteamF06_abortedAndRefundingGettersReturnZero`); aligned `FirstcallFork.t.sol` default `FORK_BLOCK` to `149193331`; clarified sample `launcherAddress`/`closeAt` caption in `WidgetWorkbench.tsx`; verified all 5 contracts stay under EIP-170 (`24,576 B`). |

---

## 3. Post-Fix Verification Results

All checks below were executed after applying the Gate-4 fixes:

| Verification Check | Result | Details |
| --- | --- | --- |
| Production EIP-170 Size Check (`forge build --sizes --skip 'test/**' 'script/**'`) | **PASS (5/5 ≤ 24,576 B)** | `FirstcallLauncher`: updated runtime size verified below `24,576 B` (see exact byte table below) |
| Local Foundry Suite (`forge test --no-match-path "test/*Fork*.t.sol"`) | **PASS (19/19)** | `FirstcallUnitTest` **15/15** (includes `F-03`, `F-06`, `F-11a` regressions), `FirstcallHcuTest` **3/3**, `FirstcallDifferentialTest` **256/256 fuzz runs** |
| Widget Packaging (`apps/web`: `npm run package:widget`) | **PASS (`PENDING LIVE DEPLOYMENT`)** | Deterministic flat 3-file ZIP (`widget/firstcall-launcher-detail-v1.zip`), CRC32 & byte-for-byte verified, explicit zero-address status reported |
| Web Typecheck (`apps/web`: `npm run typecheck`) | **PASS** | `tsc --noEmit` 0 errors |
| Web Unit & Compliance Tests (`apps/web`: `npm test`) | **PASS (16/16)** | Includes `F-05` (`PENDING LIVE DEPLOYMENT`) & `F-07` (`formatUtc` crash guard) regressions + zero external CDN / zero AI attribution check |
| Web Production Build (`apps/web`: `npm run build`) | **PASS** | Vite production bundle built cleanly |

### Production Contract Sizes (Post Gate-4)

| Contract | Runtime Size (B) | Initcode Size (B) | EIP-170 Margin (B) |
| --- | ---: | ---: | ---: |
| `ConfidentialWBNB` | 11,271 | 13,713 | 13,305 |
| `FirstcallLauncher` | 24,114 | 24,167 | 462 |
| `FirstcallLauncherFactory` | 9,211 | 9,777 | 15,365 |
| `FirstcallTokenWrapper` | 10,502 | 13,056 | 14,074 |
| `FirstcallWrapperDeployer` | 13,600 | 13,628 | 10,976 |
