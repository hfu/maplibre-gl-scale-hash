import { defineConfig } from "vite";

export default defineConfig({
  build: {
    outDir: "build",
    sourcemap: true,
    lib: {
      entry: "src/index.ts",
      name: "MapLibreGlScaleHash",
      fileName: "index",
    },
  },
});
