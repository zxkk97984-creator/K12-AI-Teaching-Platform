import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const apiProxyTarget = process.env.VITE_API_PROXY_TARGET ?? "http://127.0.0.1:18081";
const proxy = { "/health": apiProxyTarget, "/api": apiProxyTarget };
const sceneDirectory = new URL("./scene-players/", import.meta.url);
const sceneEntries = readdirSync(sceneDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => fileURLToPath(new URL(`${name}/index.html`, sceneDirectory)));

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: { input: [fileURLToPath(new URL("./index.html", import.meta.url)), ...sceneEntries] },
  },
  server: {
    host: "127.0.0.1",
    port: 15173,
    strictPort: true,
    proxy,
  },
  // `k12 start` serves the built frontend through this preview server. Keep it
  // on the same origin/port as development so session cookies, CSRF origins and
  // existing links stay valid.
  preview: {
    host: "127.0.0.1",
    port: 15173,
    strictPort: true,
    proxy,
  },
  test: {
    environment: "jsdom",
    setupFiles: ["src/setupTests.ts"],
    // Keep the full suite below the point where lazy-import-heavy UI cases
    // contend for CPU and miss their own asynchronous assertions.
    maxWorkers: 4,
    testTimeout: 20_000,
    exclude: ["src/e2e/**", "**/node_modules/**", "**/dist/**"],
  },
});
