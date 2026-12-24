/**
 * A database connection for each request. A Cloudflare Worker can't use a
 * connection that another request opened, so nothing is kept between them.
 * Hyperdrive keeps the real connections to Postgres open, which makes these
 * cheap to start, and closes them when the request ends.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

/** A Worker may only have a handful of connections open per request. */
const MAX_CONNECTIONS = 5;

interface RequestStore {
  /** Undefined while the build prerenders, which must not query. */
  readonly connectionString: string | undefined;
  db?: Db;
}

const requests = new AsyncLocalStorage<RequestStore>();

/** Answers one request with its own database, connected on its first query. */
export const withRequestDatabase = async (
  connectionString: string | undefined,
  answer: () => Promise<Response>
): Promise<Response> => await requests.run({ connectionString }, answer);

export const requestDatabase = (): Db => {
  const store = requests.getStore();

  if (store?.connectionString === undefined) {
    throw new Error("The database can only be used while answering a request.");
  }

  store.db ??= drizzle({
    casing: "snake_case",
    client: new Pool({
      connectionString: store.connectionString,
      // No timer: the connections go when the request does.
      idleTimeoutMillis: 0,
      max: MAX_CONNECTIONS,
    }),
    schema,
  });

  return store.db;
};
