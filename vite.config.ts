import "./cloudflare/env.ts";
import path from "node:path";

import { cloudflare } from "@cloudflare/vite-plugin";
import { staticAssetsAdapter } from "@vinext/cloudflare/cache/static-assets-adapter";
import vinext from "vinext";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

import { packAssets } from "./scripts/pack-assets.ts";

const NODE_DATABASE = "/lib/db/index.ts";

/** Swaps the Node database connection for the Cloudflare one. */
const cloudflareDatabase = (): Plugin => ({
  enforce: "pre",
  load(id) {
    if (!id.replaceAll("\\", "/").endsWith(NODE_DATABASE)) {
      return null;
    }

    const replacement = path.join(import.meta.dirname, "cloudflare/db.ts");

    return `export * from ${JSON.stringify(replacement.replaceAll("\\", "/"))};`;
  },
  name: "cloudflare-database",
});

/** `pnpm build:cloudflare`. Everything else uses Next.js itself. */
export default defineConfig({
  plugins: [
    packAssets(["assets/fonts"]),
    cloudflareDatabase(),
    vinext({
      cache: { cdn: staticAssetsAdapter() },
    }),
    cloudflare({
      inspectorPort: false,
      viteEnvironment: { childEnvironments: ["ssr"], name: "rsc" },
    }),
  ],
});
