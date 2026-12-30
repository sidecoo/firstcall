import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import launcherManifest from "@repo/widget/launcher-ui/manifest.json";
import launcherI18n from "@repo/widget/launcher-ui/i18n.json";
import dualPkgSummary from "@repo/widget/miniapp-qa-summary.json";

const WEB_ROOT = path.resolve(__dirname, "../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "../..");
const WIDGET_DIR = path.join(REPO_ROOT, "widget");

function collectFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function sha256File(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

describe("Security headers, Official Flap Dual ZIPs, and zero AI/CDN compliance", () => {
  it("ships strict Cloudflare Pages _headers with COOP, COEP, CORP, and CSP", () => {
    const headersPath = path.join(WEB_ROOT, "public/_headers");
    const content = fs.readFileSync(headersPath, "utf8");
    expect(content).toContain("Cross-Origin-Opener-Policy: same-origin");
    expect(content).toContain("Cross-Origin-Embedder-Policy: credentialless");
    expect(content).toContain("Cross-Origin-Resource-Policy: same-origin");
    expect(content).toContain("Content-Security-Policy:");
    expect(content).toContain("object-src 'none'");
    expect(content).toContain("base-uri 'none'");
    expect(content).toContain("frame-ancestors 'none'");
    expect(content).toContain("X-Frame-Options: DENY");
    expect(content).toContain("X-Content-Type-Options: nosniff");
    expect(content).toContain("https://relayer.testnet.zama.org");
    expect(content).toContain("https://zama-mpc-testnet-public-efd88e2b.s3.eu-west-1.amazonaws.com");

    const viteConfig = fs.readFileSync(path.join(WEB_ROOT, "vite.config.ts"), "utf8");
    expect(viteConfig).toContain("https://zama-mpc-testnet-public-efd88e2b.s3.eu-west-1.amazonaws.com");
  });

  it("verifies both official Flap UI ZIP archives (launcher-config-preview/v1 & Mini App v2) with exact SHA-256", () => {
    const launcherZip = path.join(WIDGET_DIR, "firstcall-launcher-config-preview-v1.zip");
    const miniAppZip = path.join(WIDGET_DIR, "firstcall-miniapp-v2.zip");
    expect(fs.existsSync(launcherZip)).toBe(true);
    expect(fs.existsSync(miniAppZip)).toBe(true);

    expect(sha256File(launcherZip)).toBe(dualPkgSummary.launcherConfigPreviewPackage.sha256);
    expect(sha256File(miniAppZip)).toBe(dualPkgSummary.miniAppV2Package.sha256);

    expect(launcherManifest.schemaVersion).toBe(2);
    expect(launcherManifest.configContract).toBe("launcher-config-preview/v1");
    expect(launcherManifest.chainId).toBe(97);
    expect(launcherManifest.factoryAddress).toBe("0xBE2A2bD902788b366250E962497a046158e6199d");
    expect(launcherManifest.surfaces).toEqual(["launcher-config", "launcher-ui"]);

    const enKeys = Object.keys(launcherI18n.en).sort();
    expect(enKeys.length).toBeGreaterThanOrEqual(60);
    expect(Object.keys(launcherI18n.zh).sort()).toEqual(enKeys);
    expect(Object.keys(launcherI18n.ko).sort()).toEqual(enKeys);
  });

  it("contains zero external CDN URLs, local paths, stale numeric contradictions, or AI/TTS attribution", () => {
    const widgetFiles = [
      ...collectFiles(path.join(WIDGET_DIR, "launcher-ui"), [".ts", ".tsx", ".json"]),
      ...collectFiles(path.join(WIDGET_DIR, "mini-app"), [".ts", ".tsx", ".json"]),
    ];
    const webFiles = [
      path.join(WEB_ROOT, "index.html"),
      ...collectFiles(path.join(WEB_ROOT, "src"), [".ts", ".tsx", ".css"]),
      ...collectFiles(path.join(WEB_ROOT, "functions"), [".ts"]),
    ].filter((f) => !f.endsWith("compliance.test.ts") && !f.endsWith("app.test.tsx"));

    const docFiles = [
      path.join(REPO_ROOT, "README.md"),
      path.join(REPO_ROOT, "THREAT-MODEL.md"),
      path.join(WIDGET_DIR, "FLAP-SUBMISSION.md"),
      path.join(REPO_ROOT, "docs", "SIDE-CHANNEL-AUDIT.md"),
    ].filter((f) => fs.existsSync(f));

    const forbiddenAlways = [
      /fonts\.googleapis\.com/i,
      /unpkg\.com/i,
      /jsdelivr\.net/i,
      /cdnjs\.cloudflare\.com/i,
      /Co-Authored-By/i,
      /\b(Claude|Gemini|OpenAI|ChatGPT|Anthropic|ElevenLabs|Edge-TTS)\b/i,
      /\b(synthesized|text-to-speech|TTS|AI-generated|voiceover)\b/i,
      /D:\\AI\\/i,
      /C:\\Users\\/i,
    ];

    const forbiddenNumericDrift = [
      /6-mutant/i,
      /23\s*\/\s*23/,
      /23-row/i,
    ];

    const allowedWebUrls = new Set([
      "https://github.com/sidecoo/firstcall",
      "https://firstcall.sidecoo.com",
      "https://youtu.be/HgnGjawBHWU",
      "https://bsc-testnet-rpc.publicnode.com",
      "https://bsc-testnet.bnbchain.org",
      "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
      "https://data-seed-prebsc-2-s1.bnbchain.org:8545",
      "https://ethereum-sepolia-rpc.publicnode.com",
      "https://sepolia.drpc.org",
      "https://rpc.sepolia.org",
      "https://relayer.testnet.zama.org",
    ]);
    const allowedWebPrefixes = [
      "https://testnet.bscscan.com",
      "https://abc.flap.sh",
    ];

    for (const file of widgetFiles) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `${path.relative(REPO_ROOT, file)} must not contain URLs`).not.toMatch(/https?:\/\//i);
      for (const pattern of forbiddenAlways) {
        expect(content, `${path.relative(REPO_ROOT, file)} matched ${pattern}`).not.toMatch(pattern);
      }
    }

    for (const file of [...webFiles, ...docFiles]) {
      const content = fs.readFileSync(file, "utf8");
      for (const pattern of [...forbiddenAlways, ...forbiddenNumericDrift]) {
        expect(content, `${path.relative(REPO_ROOT, file)} matched ${pattern}`).not.toMatch(pattern);
      }
    }

    for (const file of webFiles) {
      const content = fs.readFileSync(file, "utf8");
      const urls = content.match(/https?:\/\/[^\s"'`<>)]+/gi) ?? [];
      for (const url of urls) {
        const allowed =
          allowedWebUrls.has(url) || allowedWebPrefixes.some((prefix) => url.startsWith(prefix));
        expect(allowed, `Unexpected URL ${url} in ${path.relative(REPO_ROOT, file)}`).toBe(true);
      }
    }

    expect(fs.existsSync(path.join(REPO_ROOT, "LICENSE"))).toBe(true);
    const evidence = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "evidence.json"), "utf8")) as Array<{
      ref: string;
    }>;
    for (const entry of evidence) {
      const target = path.join(REPO_ROOT, entry.ref);
      expect(fs.existsSync(target), `Missing evidence.json ref: ${entry.ref}`).toBe(true);
    }
  });
});
