import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { Plugin } from "vite";

const ROOT = path.join(import.meta.dirname, "..");
const READER = "/lib/read-asset.ts";

/**
 * Swaps lib/read-asset.ts for a version with every file in these folders
 * packed in, because Cloudflare has no files to read at run time.
 */
export const packAssets = (folders: readonly string[]): Plugin => ({
  enforce: "pre",
  load(id) {
    if (!id.replaceAll("\\", "/").endsWith(READER)) {
      return null;
    }

    const files = Object.fromEntries(
      folders
        .flatMap((folder) =>
          readdirSync(path.join(ROOT, folder)).map(
            (name) => `${folder}/${name}`
          )
        )
        .map((file) => [file, readFileSync(path.join(ROOT, file), "base64")])
    );

    return `const files = ${JSON.stringify(files)};
export const readAsset = (file) => {
  if (!(file in files)) throw new Error("Not packed into the build: " + file);
  return Buffer.from(files[file], "base64");
};`;
  },
  name: "pack-assets",
});
