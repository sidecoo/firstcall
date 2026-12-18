import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const widgetDir = path.join(repoRoot, "widget");
const outZip = path.join(widgetDir, "firstcall-launcher-detail-v1.zip");

const REQUIRED_FILES = ["Component.tsx", "i18n.json", "manifest.json"];
const EXPECTED_READS = [
  "batchState",
  "orderCount",
  "closeAt",
  "clearingPriceWei",
  "raisedWei",
  "launchedToken",
  "launchedPool",
  "wrappedToken",
];

function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  // Fixed DOS timestamp (2026-12-18 12:00:00) for deterministic ZIP builds
  const dosTime = (12 << 11) | (0 << 5) | 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 18;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const crc = zlib.crc32(data) >>> 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // local file header sig
    localHeader.writeUInt16LE(20, 4); // version needed 2.0
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // central dir sig
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export function readZipEntries(zipBuf) {
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error("ZIP end-of-central-directory signature not found");

  const entryCount = zipBuf.readUInt16LE(eocdOffset + 10);
  let pos = zipBuf.readUInt32LE(eocdOffset + 16);
  const out = new Map();

  for (let i = 0; i < entryCount; i++) {
    if (zipBuf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Invalid central directory signature at entry ${i}`);
    }
    const method = zipBuf.readUInt16LE(pos + 10);
    const expectedCrc = zipBuf.readUInt32LE(pos + 16);
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const uncompSize = zipBuf.readUInt32LE(pos + 24);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localOffset = zipBuf.readUInt32LE(pos + 42);
    const name = zipBuf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");

    if (zipBuf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Invalid local header for ${name}`);
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const raw = zipBuf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw);

    if (data.length !== uncompSize) {
      throw new Error(`Uncompressed length mismatch for ${name}`);
    }
    const actualCrc = zlib.crc32(data) >>> 0;
    if (actualCrc !== expectedCrc) {
      throw new Error(`CRC32 mismatch for ${name}: expected ${expectedCrc}, got ${actualCrc}`);
    }
    out.set(name, data);
    pos += 46 + nameLen + extraLen + commentLen;
  }

  return out;
}

function validateWidgetSources(files) {
  const manifest = JSON.parse(files.get("manifest.json").toString("utf8"));
  if (manifest.schemaVersion !== 2) throw new Error("manifest.schemaVersion must be 2");
  if (manifest.kind !== "launcher-ui") throw new Error("manifest.kind must be launcher-ui");
  if (manifest.entry !== "Component.tsx") throw new Error("manifest.entry must be Component.tsx");
  if (manifest.configContract !== "launcher-detail/v1") {
    throw new Error("manifest.configContract must be launcher-detail/v1");
  }
  const reads = Object.keys(manifest.reads ?? {});
  for (const key of EXPECTED_READS) {
    if (!reads.includes(key)) throw new Error(`manifest.reads missing ${key}`);
    if (manifest.reads[key].functionName !== key) {
      throw new Error(`manifest.reads.${key}.functionName mismatch`);
    }
  }

  const i18n = JSON.parse(files.get("i18n.json").toString("utf8"));
  const langs = ["en", "zh", "ko"];
  const baseKeys = Object.keys(i18n.en ?? {}).sort();
  if (baseKeys.length !== 27) throw new Error(`Expected 27 i18n keys, got ${baseKeys.length}`);
  for (const lang of langs) {
    const keys = Object.keys(i18n[lang] ?? {}).sort();
    if (JSON.stringify(keys) !== JSON.stringify(baseKeys)) {
      throw new Error(`i18n locale ${lang} keys diverge from en`);
    }
  }

  const componentSrc = files.get("Component.tsx").toString("utf8");
  if (!componentSrc.includes("export function Launcher")) {
    throw new Error("Component.tsx must export Launcher");
  }
  if (/https?:\/\//i.test(componentSrc)) {
    throw new Error("Component.tsx must not contain external URLs");
  }

  const factoryAddress = String(manifest.identity?.factoryAddress ?? "");
  const isZeroFactory = /^0x0{40}$/i.test(factoryAddress);
  const strictProduction = process.argv.includes("--strict-production");
  if (strictProduction && isZeroFactory) {
    throw new Error(
      "manifest.identity.factoryAddress is zero address (PENDING LIVE DEPLOYMENT); bind a deployed factory before production handoff"
    );
  }

  return {
    readsCount: reads.length,
    locales: langs,
    i18nKeyCount: baseKeys.length,
    factoryAddress,
    isZeroFactory,
    deploymentBindingStatus: isZeroFactory ? "PENDING LIVE DEPLOYMENT" : "BOUND LIVE FACTORY",
  };
}

function main() {
  const entries = REQUIRED_FILES.map((name) => {
    const filePath = path.join(widgetDir, name);
    if (!fs.existsSync(filePath)) throw new Error(`Missing widget source file: ${filePath}`);
    return { name, data: fs.readFileSync(filePath) };
  });

  const sourceMap = new Map(entries.map((e) => [e.name, e.data]));
  const summary = validateWidgetSources(sourceMap);

  const zipBuf = createZip(entries);
  fs.writeFileSync(outZip, zipBuf);

  // Re-read and verify byte-for-byte
  const verified = readZipEntries(fs.readFileSync(outZip));
  const verifiedNames = Array.from(verified.keys()).sort();
  if (JSON.stringify(verifiedNames) !== JSON.stringify([...REQUIRED_FILES].sort())) {
    throw new Error(`ZIP entry list mismatch: ${verifiedNames.join(", ")}`);
  }
  for (const { name, data } of entries) {
    if (name.includes("/") || name.includes("\\")) {
      throw new Error(`ZIP entry must be flat at archive root: ${name}`);
    }
    if (!verified.get(name).equals(data)) {
      throw new Error(`ZIP entry content mismatch for ${name}`);
    }
  }

  console.log(
    JSON.stringify(
      {
        zipPath: path.relative(repoRoot, outZip).replace(/\\/g, "/"),
        bytes: zipBuf.length,
        entries: verifiedNames,
        readsCount: summary.readsCount,
        locales: summary.locales,
        i18nKeyCount: summary.i18nKeyCount,
        factoryAddress: summary.factoryAddress,
        deploymentBindingStatus: summary.deploymentBindingStatus,
        status: summary.isZeroFactory ? "PENDING LIVE DEPLOYMENT" : "VERIFIED",
      },
      null,
      2
    )
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
