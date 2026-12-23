# Flap Artifact Workbench Submission Guide — Firstcall

This directory contains the official **Format-Version 6** Flap Vault UI source package built and verified with `flap-sh/flap-vault-component-template` (`v0.1.56` / `@flapsdk/vault-runtime@0.1.56`).

## Verified Deliverable

| Field | Value |
| --- | --- |
| **Verified ZIP** | `widget/firstcall-verified-package.zip` (`18,581` bytes) |
| **ZIP SHA-256** | `eb2025b987d686c6950857f69448c462cb3cdec8633b1002747ebffa7ffeb14d` |
| **Package Format** | `flap-vault-ui-source-package` · **Format Version 6** (`flap-vault-package.json` + `qa/e2e-report.json`) |
| **Artifact ID** | `vaultui_firstcall-vault_01MAHT37N5954WZXGP89W61VXB` |
| **Runtime Provenance** | `@flapsdk/vault-runtime@0.1.56` (`gitHead: 1665d136efe89c63c761bf6f531c8da693db17f6`) |
| **Target Network** | BNB Smart Chain Testnet (`chainId: 97`) |
| **Bound Factory** | `0xBE2A2bD902788b366250E962497a046158e6199d` (`FirstcallLauncherFactory (USD)`, `lf-v1`, Sourcify `exact_match`) |
| **Bound 0x7777 Token** | `0x8807C62935c2C4B854da9B77Eb1208488e177777` (`FCLV`, launched via real official Flap Portal v1.3.0) |
| **Live Settled Launcher** | `0xc0Df8A16E33711C6443CD0557224C721eb821E9E` |
| **Live 40-Day OPEN Demo** | `0xA2Bb9bf629D193B272c3Df1e759278Da402A6749` |
| **Validation Gates** | `yarn vault:check` (0 blocking / 0 warning) · `yarn vault:e2e --chain 97` (12/12 PC/iPad/H5 PASS) · `yarn vault:verify-package` (PASS) |

## Handoff Steps in Flap Dev Group

1. Upload `widget/firstcall-verified-package.zip` directly in the Flap Dev Group (do **not** re-zip manually; Workbench validates `flap-vault-package.json` and SHA-256 hashes inside this exact archive).
2. Attach the metadata snippet below alongside the ZIP:

```text
Project: Firstcall (32-tier Zama FHE Uniform-Clearing Pool Launch)
Artifact ID: vaultui_firstcall-vault_01MAHT37N5954WZXGP89W61VXB
ZIP SHA-256: eb2025b987d686c6950857f69448c462cb3cdec8633b1002747ebffa7ffeb14d
Chain: BSC Testnet (97)
Factory (lf-v1): 0xBE2A2bD902788b366250E962497a046158e6199d
Test Token (0x7777, FCLV): 0x8807C62935c2C4B854da9B77Eb1208488e177777
Live Settled Launcher: 0xc0Df8A16E33711C6443CD0557224C721eb821E9E
Live Open Demo Launcher: 0xA2Bb9bf629D193B272c3Df1e759278Da402A6749
Validation: yarn vault:check (0 issues) + yarn vault:e2e --chain 97 (12/12 PASS) + yarn vault:verify-package (PASS)
```

3. Once Flap publishes the artifact in Workbench and returns the official **Flap UI Preview Link**, paste that preview link at the top of `README.md` and in the HackQuest submission form.

## Source Files Included

- `widget/vault-ui/Component.tsx` — Controlled Flap Vault UI reading live Chain-97 factory, launcher, and tax-token state via `@/src/sdk` + `@/src/ui` with phase gating, host risk display, wrong-network switching, and permissionless `claim([orderId])`.
- `widget/vault-ui/manifest.json` — Chain-97 factory + `0x7777` `FCLV` token binding (`en` / `zh`).
- `widget/vault-ui/VaultABI.ts` — Minimal ABI fragments for `FirstcallLauncherFactory`, `FirstcallLauncher`, and `FCLV` tax getters.
- `widget/vault-ui/i18n.json` — Symmetric `en` / `zh` translation dictionary.
- `widget/qa-report-summary.json` — Summary of the 12/12 deterministic Playwright E2E report embedded in `qa/e2e-report.json`.
