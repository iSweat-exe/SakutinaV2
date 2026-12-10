import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Discord charge l'Activity dans une iframe derrière son proxy : les chemins doivent être relatifs.
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { outDir: "dist", sourcemap: false },
  server: {
    port: 5173,
    // Le serveur de jeu (bot) tourne à part en local ; le front l'atteint par le même chemin qu'en production.
    proxy: { "/api": "http://localhost:3000", "/ws": { target: "ws://localhost:3000", ws: true } },
  },
});
