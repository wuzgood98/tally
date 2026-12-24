import "./cloudflare/env.ts";
import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    compatibilityDate: "2026-12-23",
    domains: ["tally.g14o.dev"],
    entrypoint: "./cloudflare/worker.ts",
    env: {
      ASSETS: bindings.assets(),
      BETTER_AUTH_SECRET: bindings.secret(),
      BETTER_AUTH_URL: bindings.text(process.env.BETTER_AUTH_URL ?? ""),
      // The connection to the Postgres database, set up on Cloudflare.
      HYPERDRIVE: bindings.hyperdrive({
        dev: {
          connectionString: "postgres://tally:tally@localhost:5432/tally",
        },
        id: "e5b6e9ea851e4745ad8d14dc3a7bbd02",
      }),
      OPENROUTER_API_KEY: bindings.secret(),
      TALLY_DEMO: bindings.text(process.env.TALLY_DEMO ?? ""),
    },
    name: "tally",
    // Run next to the database, not next to the visitor: a page makes several
    // queries, and each would otherwise cross an ocean.
    placement: { region: "aws:us-east-1" },
    previewUrls: true,
    workersDev: false,
  }),
});
