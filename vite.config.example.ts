import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [{
    name: "example-license",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "LICENSE.txt",
        source: readFileSync(new URL("./LICENSE", import.meta.url)),
      });
    },
  }],
  root: fileURLToPath(new URL("./example/", import.meta.url)),
  // The GitHub Pages site is served under /maplibre-gl-scale-hash/.
  base: "./",
  build: {
    outDir: "../docs",
    emptyOutDir: true,
    license: { fileName: "THIRD-PARTY-LICENSES.md" },
    chunkSizeWarningLimit: 1600,
  },
  server: { host: "127.0.0.1", port: 5333 },
});
