import { rm } from "node:fs/promises";

import { build } from "esbuild";

await rm(new URL("../dist", import.meta.url), { recursive: true, force: true });

await build({
  entryPoints: [new URL("../src/app.mts", import.meta.url).pathname],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node26",
  outfile: new URL("../dist/app.mjs", import.meta.url).pathname,
  banner: {
    js: "import { createRequire as createRequireForBundle } from 'node:module'; const require = createRequireForBundle(import.meta.url);",
  },
});
