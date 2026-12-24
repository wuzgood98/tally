/**
 * Loads .env.cloudflare, the public settings of the Cloudflare site, over any
 * local ones. Kept out of .env.production so nobody's own server picks up
 * this site's address.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

const file = path.join(import.meta.dirname, "../.env.cloudflare");

Object.assign(process.env, parseEnv(readFileSync(file, "utf-8")));
