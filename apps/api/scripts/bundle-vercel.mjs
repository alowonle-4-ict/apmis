// Bundles the compiled API (dist/, CommonJS with decorator metadata from tsc) into one CommonJS file.
// NestJS 12 is ESM-only and Vercel's function runtime cannot require() ES modules, so esbuild inlines them.
import { build } from "esbuild";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// Kept external: Prisma ships native engines; swagger-ui-dist reads its assets from disk; class-validator and
// class-transformer are also loaded lazily by Nest's ValidationPipe, so DTO decorators and the pipe must share one copy.
const external = ["@prisma/client", ".prisma/client", "swagger-ui-dist", "class-validator", "class-transformer"];

const optionalNestPeers = {
  name: "optional-nest-peers",
  setup(pluginBuild) {
    // Nest lazily require()s optional integrations (microservices, websockets, fastify...). Leave missing ones external.
    pluginBuild.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind === "entry-point") return undefined;
      if (external.some((name) => args.path === name || args.path.startsWith(`${name}/`))) return { path: args.path, external: true };
      try { require.resolve(args.path, { paths: [args.resolveDir] }); return undefined; } catch { return { path: args.path, external: true }; }
    });
  }
};

await build({
  entryPoints: ["./dist/src/vercel-handler.js"],
  outfile: "dist/vercel/handler.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  keepNames: true,
  sourcemap: false,
  legalComments: "none",
  // Nest resolves optional packages with createRequire(import.meta.url); give it this file's URL in CommonJS.
  define: { "import.meta.url": "__apmisImportMetaUrl" },
  banner: { js: 'const __apmisImportMetaUrl = require("node:url").pathToFileURL(__filename).href;' },
  logLevel: "warning",
  plugins: [optionalNestPeers]
});
console.log("Bundled dist/vercel/handler.cjs");
