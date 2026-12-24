import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Reads a file that ships with the project, by its path from the project
 * root. Cloudflare has no files to read at run time, so its build swaps this
 * module for one with the files packed in (scripts/pack-assets.ts).
 */
export const readAsset = (file: string): Buffer =>
  readFileSync(path.join(process.cwd(), file));
