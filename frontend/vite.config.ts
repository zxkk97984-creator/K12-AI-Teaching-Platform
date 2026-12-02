import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { scenes } from "./src/features/experiences3d/catalog";

const apiProxyTarget = process.env.VITE_API_PROXY_TARGET ?? "http://127.0.0.1:18081";
const proxy = { "/health": apiProxyTarget, "/api": apiProxyTarget };
const sceneDirectory = new URL("./scene-players/", import.meta.url);
const sceneEntries = scenes.map(({ id }) => fileURLToPath(new URL(`${id}/index.html`, sceneDirectory)));

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    entries: ["index.html"],
  },
  build: {
    rollupOptions: {
      input: [fileURLToPath(new URL("./index.html", import.meta.url)), ...sceneEntries],
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, "/");
          if (!normalized.includes("/node_modules/")) return undefined;
          if (normalized.includes("/react-dom/") || normalized.includes("/react/") || normalized.includes("/scheduler/") || normalized.includes("/react-router")) {
            return "react-vendor";
          }
          if (normalized.includes("/@codemirror/") || normalized.includes("/@lezer/")) {
            return "codemirror-vendor";
          }
          if (normalized.includes("/katex/")) {
            return "katex-vendor";
          }
          if (normalized.includes("/react-markdown/") || normalized.includes("/remark-") || normalized.includes("/rehype-") || normalized.includes("/unified/") || normalized.includes("/mdast-") || normalized.includes("/hast-") || normalized.includes("/micromark")) {
            return "markdown-vendor";
          }
          if (normalized.includes("/three/")) {
            return "three-vendor";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 15173,
    strictPort: true,
    proxy,
    warmup: {
      clientFiles: [
        "./src/main.tsx",
        "./src/app/routing/pages.tsx",
        "./src/app/layout/AppLayout.tsx",
        "./src/pages/welcome/WelcomePage.tsx",
        "./src/pages/login/LoginPage.tsx",
        "./src/pages/workbench/WorkbenchPage.tsx",
      ],
    },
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
