import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Discord loads the Activity in an iframe behind its proxy, so asset paths must be relative.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  base: "./",
  build: { outDir: "dist", sourcemap: false },
  server: {
    port: 5173,
    // The bot runs separately in development; the front reaches it through the same paths as in production.
    proxy: { "/api": "http://localhost:3000", "/ws": { target: "ws://localhost:3000", ws: true } },
  },
});
