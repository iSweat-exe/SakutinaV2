import path from "node:path";
import type { NextConfig } from "next";

/**
 * Panneau expérimental : même base, mêmes fonctions `panel_*` et même session que `apps/panel`, mais une interface
 * entièrement faite des composants par défaut de shadcn/ui. Il lit le code de données du panneau actuel
 * (`../panel/src/lib`, repli de l'alias `@/*` dans tsconfig.json) au lieu de le copier.
 *
 * LOCAL UNIQUEMENT : aucun projet Vercel ni Render ne le déploie, et il refuse de démarrer en production
 * (voir `src/proxy.ts`).
 */
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  turbopack: { root: path.join(import.meta.dirname, "../..") },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn.discordapp.com", pathname: "/avatars/**" },
      { protocol: "https", hostname: "cdn.discordapp.com", pathname: "/icons/**" },
    ],
  },
};

export default nextConfig;
