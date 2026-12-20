FROM oven/bun:1.5.0-slim AS base

WORKDIR /app

# Addon Rust : compilé pour Linux glibc, au même niveau de distribution (Debian bookworm) que l'image Bun.
FROM rust:1-slim-bookworm AS native
WORKDIR /native
COPY packages/native/Cargo.toml packages/native/Cargo.lock packages/native/build.rs ./
COPY packages/native/src ./src
COPY packages/native/assets ./assets
RUN cargo build --release --locked

# Interface de l'Activity : construite ici, servie ensuite par le bot depuis apps/activity/dist.
FROM base AS web
# tsconfig.base.json : apps/activity/tsconfig.json en hérite, Vite le lit pendant le build.
COPY package.json bun.lock tsconfig.base.json ./
COPY apps/bot/package.json ./apps/bot/package.json
COPY apps/activity/package.json ./apps/activity/package.json
COPY packages/config/package.json ./packages/config/package.json
COPY packages/activity-protocol/package.json ./packages/activity-protocol/package.json
COPY packages/native/package.json ./packages/native/package.json
COPY packages/embed-design/package.json ./packages/embed-design/package.json
RUN bun install --frozen-lockfile
COPY apps/activity ./apps/activity
COPY packages/activity-protocol ./packages/activity-protocol
RUN cd apps/activity && bun run build

FROM base AS installer
COPY package.json bun.lock ./
COPY apps/bot/package.json ./apps/bot/package.json
COPY packages/config/package.json ./packages/config/package.json
COPY packages/activity-protocol/package.json ./packages/activity-protocol/package.json
COPY packages/native/package.json ./packages/native/package.json
COPY packages/embed-design/package.json ./packages/embed-design/package.json
RUN bun install --frozen-lockfile --production

FROM base AS runner
WORKDIR /app

COPY --from=installer /app/node_modules ./node_modules
# Bun place les dépendances propres au bot dans apps/bot/node_modules (discord.js, postgres…) : sans elles, « Cannot find package 'discord.js' ».
COPY --from=installer /app/apps/bot/node_modules ./apps/bot/node_modules
COPY package.json index.ts ./
COPY apps/bot ./apps/bot
COPY packages/config ./packages/config
COPY packages/activity-protocol ./packages/activity-protocol
COPY packages/embed-design ./packages/embed-design
COPY packages/native/package.json packages/native/index.ts ./packages/native/
COPY --from=web /app/apps/activity/dist ./apps/activity/dist
COPY --from=native /native/target/release/libsakutina_native.so ./packages/native/dist/sakutina_native.node

EXPOSE 3000

CMD ["bun", "run", "start"]
