/// <reference types="vite/client" />

declare module "../../scripts/package-widget.mjs" {
  export function readZipEntries(zipBuf: Buffer): Map<string, Buffer>;
}
