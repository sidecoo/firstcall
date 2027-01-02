# Flap Artifact Workbench Submission Guide — Firstcall

This directory contains **three official Flap UI packages** built and verified directly with `flap-sh/flap-vault-component-template` (`v0.1.56` / `@flapsdk/vault-runtime@0.1.56` for Launcher v1 & Mini App v2 baseline; `v0.1.57` / `@flapsdk/vault-runtime@0.1.57` for additive Mini App v3), correctly aligned to Firstcall's architecture as an `lf-v1` Pool Launch Launcher (note: `FCLV` uses Flap's native `MARKETING` + `DEFLATION` tax slots rather than a `pl-v1` launch Vault, so `Portal.getLaunchVault(FCLV) == address(0)` — the Launcher v1 and Format-7 Standalone Mini App v2/v3 packages below supersede the earlier Format-6 Vault UI experiment). Official Flap Workbench Creation Preview & Detail Preview links are currently pending Flap Workbench publication (not yet approved by Flap).

## Official Verified Deliverables

### Package 1 — Launcher Creation & Detail UI (`launcher-config-preview/v1`)

Built with official `yarn launcher:check-source` + `yarn launcher:package`:

| Field | Value |
| --- | --- |
| **Verified ZIP** | `widget/firstcall-launcher-config-preview-v1.zip` (`13,619` bytes) |
| **ZIP SHA-256** | `d286ffba798e319f360b6f46b679d8abb44a33aa3c85e9668c8fdd08ac4db8ad` |
| **Artifact ID** | `firstcall-launcher` |
| **Config Contract** | `launcher-config-preview/v1` (`surfaces: ["launcher-config", "launcher-ui"]`) |
| **Target Network** | BNB Smart Chain Testnet (`chainId: 97`) |
| **Bound Factory** | `0xBE2A2bD902788b366250E962497a046158e6199d` (`FirstcallLauncherFactory (USD)`, `lf-v1`, Sourcify `exact_match`) |
| **Reads & Bridge** | 12 zero-arg view getters (`FirstcallLauncher.sol`) + `transactions.create: true` (encodes 12-field `FirstcallConfig` via `host.encode()` & `host.submit({ kind: "create" })`) + `host.redirect("/apps/firstcall?launcher=...")` |
| **Validation Gate** | `yarn launcher:check-source widget/launcher-ui` **PASS** (`ok: true`, 0 issues) · `yarn launcher:package` **PASS** |
| **Source Folder** | `widget/launcher-ui/` (`Component.tsx`, `manifest.json`, `i18n.json` — symmetric `en` / `zh` / `ko`) |

### Package 2 — Standalone Mini App v2 (Submitted Baseline — Untouched)

Built with official `yarn app:check`, `yarn app:e2e`, `yarn app:package`, and `yarn app:verify-package` (`v0.1.56` baseline submitted in Flap Dev Group; preserved untouched):

| Field | Value |
| --- | --- |
| **Verified ZIP** | `widget/firstcall-miniapp-v2.zip` (`21,687` bytes) |
| **ZIP SHA-256** | `9ee1f3c958e4fe036753d7400c4417609a98c129ed9bbd62b0e0acbfabe99f6e` |
| **Package Format** | `flap-vault-ui-source-package` · **Format Version 7** (`flap-vault-package.json` + `qa/e2e-report.json`) |
| **Artifact ID** | `vaultui_firstcall_01MB2TVDG7PY5MT64RTDWAPHE6` |
| **Immutable Slug** | `firstcall` (public route `/apps/firstcall`, `mode: "mini-app"`, `appModel: "standalone"`, `match.bindings: []`) |
| **Runtime Provenance** | `@flapsdk/vault-runtime@0.1.56` (`gitHead: 1665d136efe89c63c761bf6f531c8da693db17f6`) |
| **Validation Gates** | `yarn app:check firstcall` **PASS** (`0 blocking / 5 non-blocking warnings`) · `yarn app:e2e firstcall` **PASS** (6/6 PC/iPad/H5 guest & connected, 0 blocking, 0 warning) · `yarn app:verify-package --self-contained` **PASS** |

### Package 3 — Standalone Mini App v3 Additive (`flap.sh/apps/firstcall`, Sealed Bid Tickets + Wave C Proofs)

Additive upgrade built with latest official `flap-sh/flap-vault-component-template` (`v0.1.57` / `@flapsdk/vault-runtime@0.1.57`, `gitHead: f1bb7f7afe4e7018a29ade15cd9841fca4036f1f`), leaving `v1` and `v2` ZIPs byte-for-byte untouched:

| Field | Value |
| --- | --- |
| **Verified Additive ZIP** | `widget/firstcall-miniapp-v3.zip` (`26,534` bytes) |
| **ZIP SHA-256** | `8650dbbc8a175fb8ccede2e33603970c1799279bce93360ceb92334ebe99bdf7` |
| **Package Format** | `flap-vault-ui-source-package` · **Format Version 7** (`flap-vault-package.json` + `qa/e2e-report.json`) |
| **Artifact ID** | `vaultui_firstcall_01MB2TVDG7PY5MT64RTDWAPHE6` |
| **Runtime Provenance** | `@flapsdk/vault-runtime@0.1.57` (`gitHead: f1bb7f7afe4e7018a29ade15cd9841fca4036f1f`) |
| **Declared Contracts** | Chain `97`: USD Factory `0xBE2A...199d`, BNB Factory `0x431c...6408`, Settled `FCLV` `0xc0Df...1E9E` (`claim`), 6-Wallet `FCRL` `0xAcf7...Ae46` (`claim`), 40-Day Open Demo `0xA2Bb...6749` (`submitBuy` capped `maxValueWei: 100000000000000`), Sub-Quorum `0x0ccF...937F`, Native BNB `FCBN` `0x3d68...9d98`, `FCLV`/`FCRL` tokens, Testnet USD (`mint`/`approve` with `approvalSpenders` & `maxApprovalWei` caps), `cUSD` wrapper (`wrap`/`setOperator`) |
| **New Capabilities** | **In-Flap Sealed Bid Ticket execution** (generate wallet-and-launcher-bound `FC1:...` ticket at `firstcall.sidecoo.com/seal`, paste inside Flap Mini App, execute `submitBuy` via `sdk.writeContract`) + all Wave C live proofs (`4 USD / 1 BNB` launchers, `FCRL` 6-wallet 50% pro-rata `0 wei` spread, `FCBN` native BNB factory) |
| **Validation Gates** | `yarn app:check firstcall` **PASS** (`0 blocking / 11 non-blocking warnings`, 1 `manual-review/standalone-wallet` per declared contract) · `yarn app:e2e firstcall` **PASS** (6/6 PC/iPad/H5 guest & connected, 0 blocking, 0 warning) · `yarn app:package firstcall` **PASS** · `yarn app:verify-package` **PASS** |
| **Source Folder** | `widget/mini-app/` (`Component.tsx`, `manifest.json`, `VaultABI.ts`, `i18n.json`) |

## Alignment With Flap PR #87 (`@flapsdk/vault-runtime/zama`)

`flap-sh/flap-vault-component-template` PR #87 (`feat: support Vault encryption and public decryption on BSC testnet`, head `35afecd`) introduces BSC Testnet Zama FHE host hooks (`useZamaVault.ts` / `zamaEncryption.ts`). Today, PR #87's `useZamaVault.ts` is scoped to bound Vaults (`!manifest.mode`, bound Vault address, and a single `euint64` ciphertext per proof).

- Proposed multi-value `euint64+euint8` & `mode: "mini-app"` `walletContracts` support on Flap PR #87 ([technical review comment & TypeScript patch](https://github.com/flap-sh/flap-vault-component-template/pull/87#issuecomment-8282299532)); ships the wallet-and-launcher-bound **Sealed Bid Ticket** flow (`/seal` -> `sdk.writeContract`) inside Flap Mini App v3 today.
- `widget/mini-app/Component.tsx` keeps defensive feature detection on the host runtime while delivering full in-Flap encrypted bid submission immediately without waiting on upstream merge.

## Handoff Snippet for Flap Dev Group

```text
Project: Firstcall (32-tier Zama FHE Sealed-Bid Pool Launch)
Chain: BSC Testnet (97)
USD Factory (lf-v1): 0xBE2A2bD902788b366250E962497a046158e6199d
BNB Factory (lf-v1): 0x431c32855261689a68be7175218C11Ee9D226408
Settled Launchers: FCLV 0xc0Df8A16E33711C6443CD0557224C721eb821E9E | FCRL 0xAcf7F0f77E9b5802021FB5A03CD83Bb31a86Ae46
Live 40-Day Open Demo (0x7777 salt locked): 0xA2Bb9bf629D193B272c3Df1e759278Da402A6749

Package 1 (Launcher Config + Detail, launcher-config-preview/v1 — untouched):
- File: widget/firstcall-launcher-config-preview-v1.zip (13,619 B)
- SHA-256: d286ffba798e319f360b6f46b679d8abb44a33aa3c85e9668c8fdd08ac4db8ad

Package 2 (Standalone Mini App v2 — submitted baseline, untouched):
- File: widget/firstcall-miniapp-v2.zip (21,687 B)
- SHA-256: 9ee1f3c958e4fe036753d7400c4417609a98c129ed9bbd62b0e0acbfabe99f6e

Package 3 (Standalone Mini App v3 Additive — Sealed Bid Tickets + Wave C Proofs, Template v0.1.57):
- File: widget/firstcall-miniapp-v3.zip (26,534 B)
- SHA-256: 8650dbbc8a175fb8ccede2e33603970c1799279bce93360ceb92334ebe99bdf7
- Artifact ID: vaultui_firstcall_01MB2TVDG7PY5MT64RTDWAPHE6
- Gate: yarn app:check PASS (0 blocking / 11 non-blocking warnings) + yarn app:e2e 6/6 PASS + yarn app:package PASS + yarn app:verify-package PASS
```
