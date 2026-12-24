/**
 * Stands in for lib/db/index.ts in the Cloudflare build (vite.config.ts), with
 * the same exports: always Postgres, never PGlite, connected per request.
 */
import "server-only";
import type { Connection } from "@/lib/db/client";

export { requestDatabase as getDb } from "./request-database";

export const databaseKind = (): Connection["kind"] => "postgres";

/** Nothing to prepare: `pnpm db:migrate` runs before a deploy. */
export const databaseReady = async (): Promise<void> => {
  await Promise.resolve();
};
