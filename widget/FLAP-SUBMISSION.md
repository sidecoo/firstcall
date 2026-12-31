# Flap Artifact Workbench Submission Guide — Firstcall

This directory contains **two official Flap UI packages** built and verified directly with `flap-sh/flap-vault-component-template` (`v0.1.56` / `@flapsdk/vault-runtime@0.1.56`, `gitHead: 1665d136efe89c63c761bf6f531c8da693db17f6`), correctly aligned to Firstcall's architecture as an `lf-v1` Pool Launch Launcher (note: `FCLV` uses Flap's native `MARKETING` + `DEFLATION` tax slots rather than a `pl-v1` launch Vault, so `Portal.getLaunchVault(FCLV) == address(0)` — the Launcher UI and Standalone Mini App v2 packages below supersede the earlier Format-6 Vault UI experiment).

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

### Package 2 — Standalone Mini App v2 (`flap.sh/apps/firstcall`, Format Version 7)

Built with official `yarn app:check`, `yarn app:e2e`, `yarn app:package`, and `yarn app:verify-package`:

| Field | Value |
| --- | --- |
| **Verified ZIP** | `widget/firstcall-miniapp-v2.zip` (`21,687` bytes) |
| **ZIP SHA-256** | `9ee1f3c958e4fe036753d7400c4417609a98c129ed9bbd62b0e0acbfabe99f6e` |
| **Package Format** | `flap-vault-ui-source-package` · **Format Version 7** (`flap-vault-package.json` + `qa/e2e-report.json`) |
| **Artifact ID** | `vaultui_firstcall_01MB2TVDG7PY5MT64RTDWAPHE6` |
| **Immutable Slug** | `firstcall` (public route `/apps/firstcall`, `mode: "mini-app"`, `appModel: "standalone"`, `match.bindings: []`) |
| **Runtime Provenance** | `@flapsdk/vault-runtime@0.1.56` (`gitHead: 1665d136efe89c63c761bf6f531c8da693db17f6`) |
| **Declared Contracts** | Chain `97`: USD Factory `0xBE2A...199d` (reads), Settled Launcher `0xc0Df...1E9E` (reads incl. `receipt(uint256)`, `result(uint64)`, `poolTokenWei()` + `claim(uint256[])`), 40-Day Open Demo `0xA2Bb...6749` (reads), Sub-Quorum Proof `0x0ccF...937F` (reads), `FCLV` Token `0x8807...7777` (reads) |
| **Validation Gates** | `yarn app:check firstcall` **PASS** (`0 blocking / 5 non-blocking warnings`, 1 `manual-review/standalone-wallet` per declared contract) · `yarn app:e2e firstcall` **PASS** (6/6 PC/iPad/H5 guest & connected, 0 blocking, 0 warning) · `yarn app:package firstcall` **PASS** · `yarn app:verify-package` **PASS** |
| **Source Folder** | `widget/mini-app/` (`Component.tsx`, `manifest.json`, `VaultABI.ts`, `i18n.json`) |

## Alignment With Flap PR #87 (`@flapsdk/vault-runtime/zama`)

`flap-sh/flap-vault-component-template` PR #87 (`feat: support Vault encryption and public decryption on BSC testnet`) introduces native BSC Testnet Zama FHE host adapters (`sdk.encryptUint64()` and `sdk.decryptPublicValues()`) into `@flapsdk/vault-runtime/zama`.

- `widget/mini-app/Component.tsx` already feature-detects `sdk.encryptUint64` and `sdk.decryptPublicValues` on `useFlapSdk({ chainId: 97 })` without modifying any template runtime internals.
- As soon as PR #87 is published from canary to stable npm `latest` and enabled on Flap's BSC Testnet preview host, Firstcall can upgrade its in-host Mini App v2 to encrypt `(q, L)` bids and verify KMS public decryption proofs natively inside `flap.sh/apps/firstcall` with zero contract changes.

## Handoff Snippet for Flap Dev Group

```text
Project: Firstcall (32-tier Zama FHE Sealed-Bid Pool Launch)
Chain: BSC Testnet (97)
USD Factory (lf-v1): 0xBE2A2bD902788b366250E962497a046158e6199d
Settled Launcher (FCLV 0x8807...7777): 0xc0Df8A16E33711C6443CD0557224C721eb821E9E
Live 40-Day Open Demo (0x7777 salt locked): 0xA2Bb9bf629D193B272c3Df1e759278Da402A6749

Package 1 (Launcher Config + Detail, launcher-config-preview/v1):
- File: widget/firstcall-launcher-config-preview-v1.zip (13,619 B)
- SHA-256: d286ffba798e319f360b6f46b679d8abb44a33aa3c85e9668c8fdd08ac4db8ad
- Artifact ID: firstcall-launcher
- Gate: yarn launcher:check-source PASS + yarn launcher:package PASS

Package 2 (Standalone Mini App v2, /apps/firstcall, Format Version 7):
- File: widget/firstcall-miniapp-v2.zip (21,687 B)
- SHA-256: 9ee1f3c958e4fe036753d7400c4417609a98c129ed9bbd62b0e0acbfabe99f6e
- Artifact ID: vaultui_firstcall_01MB2TVDG7PY5MT64RTDWAPHE6
- Gate: yarn app:check PASS (0 blocking / 5 non-blocking warnings) + yarn app:e2e 6/6 PASS + yarn app:package PASS + yarn app:verify-package PASS
```
