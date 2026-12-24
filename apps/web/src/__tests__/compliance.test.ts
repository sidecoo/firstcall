import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readZipEntries } from "../../scripts/package-widget.mjs";
import { WIDGET_I18N, WIDGET_MANIFEST } from "../engine/data";

const WEB_ROOT = path.resolve(__dirname, "../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "../..");
const WIDGET_DIR = path.join(REPO_ROOT, "widget");

function collectFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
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

describe("Security headers, Flap ZIP bundle, and zero external CDN compliance", () => {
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

  it("packages widget/firstcall-launcher-detail-v1.zip with exact 3 flat files matching sources", () => {
    const zipPath = path.join(WIDGET_DIR, "firstcall-launcher-detail-v1.zip");
    expect(fs.existsSync(zipPath)).toBe(true);

    const entries = readZipEntries(fs.readFileSync(zipPath));
    const names = Array.from(entries.keys()).sort();
    expect(names).toEqual(["Component.tsx", "i18n.json", "manifest.json"]);

    for (const name of names) {
      expect(name.includes("/")).toBe(false);
      expect(name.includes("\\")).toBe(false);
      const sourceBytes = fs.readFileSync(path.join(WIDGET_DIR, name));
      expect(entries.get(name)?.equals(sourceBytes)).toBe(true);
    }

    expect(WIDGET_MANIFEST.schemaVersion).toBe(2);
    expect(WIDGET_MANIFEST.configContract).toBe("launcher-detail/v1");
    expect(WIDGET_MANIFEST.identity.chainId).toBe(97);
    expect(WIDGET_MANIFEST.identity.factoryAddress).toBe("0xBE2A2bD902788b366250E962497a046158e6199d");
    expect(Object.keys(WIDGET_MANIFEST.reads)).toHaveLength(8);

    const enKeys = Object.keys(WIDGET_I18N.en).sort();
    expect(enKeys).toHaveLength(27);
    expect(Object.keys(WIDGET_I18N.zh).sort()).toEqual(enKeys);
    expect(Object.keys(WIDGET_I18N.ko).sort()).toEqual(enKeys);
  });

  it("contains zero external CDN URLs, local paths, or AI attribution in web console and widget sources", () => {
    const widgetFiles = [
      path.join(WIDGET_DIR, "Component.tsx"),
      path.join(WIDGET_DIR, "manifest.json"),
      path.join(WIDGET_DIR, "i18n.json"),
    ];
    const webFiles = [
      path.join(WEB_ROOT, "index.html"),
      ...collectFiles(path.join(WEB_ROOT, "src"), [".ts", ".tsx", ".css"]),
    ].filter((f) => !f.endsWith("compliance.test.ts") && !f.endsWith("app.test.tsx"));

    const forbiddenAlways = [
      /fonts\.googleapis\.com/i,
      /unpkg\.com/i,
      /jsdelivr\.net/i,
      /cdnjs\.cloudflare\.com/i,
      /Co-Authored-By/i,
      /\b(Claude|Gemini|OpenAI|ChatGPT|Anthropic)\b/i,
      /D:\\AI\\/i,
      /C:\\Users\\/i,
    ];

    const allowedWebUrls = new Set([
      "https://github.com/sidecoo/firstcall",
      "https://firstcall.sidecoo.com",
      "https://youtu.be/HgnGjawBHWU",
      "https://bsc-testnet-rpc.publicnode.com",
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

    for (const file of webFiles) {
      const content = fs.readFileSync(file, "utf8");
      for (const pattern of forbiddenAlways) {
        expect(content, `${path.relative(REPO_ROOT, file)} matched ${pattern}`).not.toMatch(pattern);
      }
      const urls = content.match(/https?:\/\/[^\s"'`<>)]+/gi) ?? [];
      for (const url of urls) {
        const allowed =
          allowedWebUrls.has(url) || allowedWebPrefixes.some((prefix) => url.startsWith(prefix));
        expect(allowed, `Unexpected URL ${url} in ${path.relative(REPO_ROOT, file)}`).toBe(true);
      }
    }

    // Verify root LICENSE and every evidence.json ref exists inside the repository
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
