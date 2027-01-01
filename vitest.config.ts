import { defineConfig } from "vitest/config";
import wasm from "vite-plugin-wasm";

export default defineConfig({
  plugins: [wasm()],
  ssr: { noExternal: ["@dimforge/rapier3d"], resolve: { mainFields: ["module", "main"] } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
