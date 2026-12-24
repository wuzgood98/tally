/** The Cloudflare Worker: Tally, with a database connection per request. */
import app from "vinext/server/app-router-entry";

import { withRequestDatabase } from "./request-database";

type AppArguments = Parameters<typeof app.fetch>;

type Env = AppArguments[1] & {
  readonly HYPERDRIVE?: { readonly connectionString: string };
};

const fetch = async (
  request: Request,
  env?: Env,
  context?: AppArguments[2]
): Promise<Response> =>
  await withRequestDatabase(
    env?.HYPERDRIVE?.connectionString,
    async () => await app.fetch(request, env, context)
  );

export default { fetch };
