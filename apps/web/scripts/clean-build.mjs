import { rm } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const buildCache = resolve(webRoot, ".next");

if (dirname(buildCache) !== webRoot || basename(buildCache) !== ".next") {
  throw new Error("Refusing to clear an unexpected Next.js build-cache path.");
}

await rm(buildCache, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 });
