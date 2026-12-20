import path from "node:path";
import type { NextConfig } from "next";

/** The panel is a monorepo member: files are traced and compiled from the repository root (bun hoists node_modules there). */
const nextConfig: NextConfig = {
  cacheComponents: true,
  // Workspace package shipped as TypeScript source; it is the design format shared with the bot (see docs/embed-editor.md).
  transpilePackages: ["@sakutina/embed-design"],
  partialPrefetching: true,
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  turbopack: { root: path.join(import.meta.dirname, "../..") },
  // Links from before the panel was rebuilt: management pages used to live under `/servers/<id>/manage/`, and the V2 preview under `/v2`.
  async redirects() {
    return [
      { source: "/v2", destination: "/servers", permanent: true },
      { source: "/v2/:path*", destination: "/:path*", permanent: true },
      { source: "/servers/:guildId(\\d{5,25})", destination: "/servers/:guildId/dashboard", permanent: false },
      { source: "/servers/:guildId(\\d{5,25})/manage/:page*", destination: "/servers/:guildId/:page*", permanent: false },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn.discordapp.com", pathname: "/avatars/**" },
      { protocol: "https", hostname: "cdn.discordapp.com", pathname: "/icons/**" },
    ],
  },
};

export default nextConfig;
