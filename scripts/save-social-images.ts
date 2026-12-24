/**
 * Second half of `pnpm build:cloudflare`: opens the finished build, fetches every social
 * image once and saves it with the site's files. Drawing one takes far more
 * work than a page, so visitors get the saved file and Cloudflare never has to
 * draw it on request.
 *
 * Runs on plain Node (type stripping).
 */
import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import { preview } from "vite";
import { z } from "zod";

const ROOT = path.join(import.meta.dirname, "..");
const OUTPUT = path.join(ROOT, ".cloudflare/output/v1/workers/default");
const ASSETS = path.join(OUTPUT, "assets");
const WORKER_CONFIG = path.join(OUTPUT, "worker.config.json");
const IMAGE_FILE = "opengraph-image";
const DYNAMIC_SEGMENT = /\[[^\]]+\]/gu;
const SITEMAP_URL = /(?<=<loc>)[^<]+/gu;

const workerConfigSchema = z.looseObject({
  assets: z.looseObject({ runWorkerFirst: z.array(z.string()) }),
});

const server = await preview({ logLevel: "warn", root: ROOT });

const load = async (pathname: string): Promise<Buffer> => {
  const response = await fetch(
    new URL(pathname, server.resolvedUrls?.local[0])
  );

  if (!response.ok) {
    throw new Error(`${pathname} answered ${response.status}`);
  }

  return Buffer.from(await response.arrayBuffer());
};

const sitemapPaths = async (): Promise<string[]> => {
  const sitemap = await load("/sitemap.xml");
  const urls = sitemap.toString("utf-8").match(SITEMAP_URL) ?? [];

  return urls.map((url) => new URL(url).pathname);
};

/** `/journal/[slug]` becomes one path per article listed in the sitemap. */
const expand = (route: string, pages: readonly string[]): string[] => {
  if (!route.includes("[")) {
    return [route];
  }

  const pattern = new RegExp(
    `^${route.replaceAll(DYNAMIC_SEGMENT, "[^/]+")}$`,
    "u"
  );

  const matches = pages.filter((page) => pattern.test(page));

  if (matches.length === 0) {
    throw new Error(`No page in the sitemap matches ${route}`);
  }

  return matches;
};

const imagePaths = async (): Promise<string[]> => {
  const pages = await sitemapPaths();
  const files = await readdir(path.join(ROOT, "app"), { recursive: true });

  const imageFiles = files.filter(
    (file) => path.basename(file) === `${IMAGE_FILE}.tsx`
  );

  return imageFiles.flatMap((file) => {
    const folder = path.dirname(file);
    const route = folder === "." ? "" : `/${folder.replaceAll("\\", "/")}`;

    return expand(route, pages).map((page) => `${page}/${IMAGE_FILE}`);
  });
};

try {
  const images = await imagePaths();

  for (const image of images) {
    const target = path.join(ASSETS, image);

    // One at a time: they are heavy to draw.
    // oxlint-disable-next-line no-await-in-loop
    const body = await load(image);

    // oxlint-disable-next-line no-await-in-loop
    await mkdir(path.dirname(target), { recursive: true });
    // oxlint-disable-next-line no-await-in-loop
    await writeFile(target, body);
  }

  // The files have no extension, so say what they are.
  const headers = images.map(
    (image) => `${image}\n  Content-Type: image/png\n`
  );

  await appendFile(path.join(ASSETS, "_headers"), `\n${headers.join("")}`);

  // From here on, these paths are served from the saved files. This can't sit
  // in cloudflare.config.ts: the app has to answer them until they are saved.
  const config = workerConfigSchema.parse(
    JSON.parse(await readFile(WORKER_CONFIG, "utf-8"))
  );

  config.assets.runWorkerFirst.push(...images.map((image) => `!${image}`));
  await writeFile(WORKER_CONFIG, JSON.stringify(config));

  process.stdout.write(`Saved ${images.length} social images.\n`);
} finally {
  await server.close();
}
