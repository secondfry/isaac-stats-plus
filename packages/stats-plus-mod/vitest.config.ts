import { defineProject } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

// eslint-disable-next-line import/no-default-export
export default defineProject({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      json: "./src/testing/jsonStub.ts",
      // Its CommonJS dist cannot require isaac-typescript-definitions 43, which ships ESM as .js.
      "@isaac-stats-plus/essentials-addon": "../stats-plus-essentials-addon/src/index.ts",
    },
  },
  test: {
    globals: true,
    setupFiles: [
      "./src/testing/setup/reset.js",
      "./src/testing/setup/logger.js",
      "isaac-lua-polyfill",
    ],
  },
});
