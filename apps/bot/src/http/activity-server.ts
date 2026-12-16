import { randomBytes } from "node:crypto";
import { join, normalize, sep } from "node:path";

import { parseClientMessage } from "@/tables/messages.ts";
import { SESSION_TTL_MS, issueToken, verifyToken, type SessionClaims } from "@/tables/session-token.ts";
import type { Client, TableRegistry } from "@/tables/table-room.ts";
import { logger } from "@/shared/logger.ts";
import type { ServerMessage } from "@sakutina/activity-protocol";

const DISCORD_API = "https://discord.com/api";
const DISCORD_CDN = "https://cdn.discordapp.com";
/** The player has this long to choose a server after signing in. */
const TICKET_TTL_MS = 10 * 60 * 1_000;
const SNOWFLAKE = /^\d{17,20}$/;
const AVATAR_HASH = /^(a_)?[0-9a-f]{32}$/;
const AVATAR_PATH = /^\/api\/activity\/avatar\/(\d{17,20}|bot)$/;
/** Enough for a few busy evenings; a miss only costs one more CDN fetch. */
const AVATAR_CACHE_MAX = 500;
/** A client message is a few bytes of intent; anything larger is not one. */
const MAX_MESSAGE_BYTES = 2_048;

export type SocketData = { claims: SessionClaims; client?: Client };

export type ActivityDeps = Readonly<{
  clientId: string;
  clientSecret: string;
  registry: TableRegistry;
  /** Without the bot in the guild there is no economy, hence no casino. */
  knowsGuild: (guildId: string) => boolean;
  /** Built interface (`apps/activity/dist`). */
  distDirectory: string;
  /** The bot's own avatar, shown for the dealer. */
  botAvatarUrl?: () => string | null;
  /** Version of the running bot and the commit it was deployed from, shown discreetly in the interface. */
  build?: Readonly<{ version: string; commit: string | null }>;
  fetch?: typeof fetch;
  now?: () => number;
}>;

const json = (body: unknown, status = 200): Response => Response.json(body, { status });

type DiscordMember = Readonly<{
  nick?: string | null;
  user?: Readonly<{ id?: string; username?: string; global_name?: string | null; avatar?: string | null }>;
}>;

/**
 * Activity routes: OAuth code exchange for a table token, the game WebSocket, and the interface files. The client
 * secret never leaves this module; the browser only ever gets a signed, short-lived token.
 */
export function createActivityHandler(deps: ActivityDeps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  // The browser never gets a Discord CDN URL (an Activity can only reach hosts it maps), so avatars are relayed from here.
  const avatarHashes = new Map<string, string>();
  const avatarCache = new Map<string, { body: ArrayBuffer; type: string }>();
  // Sign-ins waiting for a server choice. The Discord token stays here, in memory: the browser only holds the ticket.
  const tickets = new Map<string, { accessToken: string; expiresAt: number }>();

  async function avatar(id: string): Promise<Response> {
    let source: string | null = null;

    if (id === "bot") {
      source = deps.botAvatarUrl?.() ?? null;
    } else {
      const hash = avatarHashes.get(id);

      if (hash) source = `${DISCORD_CDN}/avatars/${id}/${hash}.png?size=128`;
    }

    if (!source) return json({ error: "Not found" }, 404);

    let cached = avatarCache.get(source);

    if (!cached) {
      const upstream = await doFetch(source);

      if (!upstream.ok) return json({ error: "Not found" }, 404);

      cached = { body: await upstream.arrayBuffer(), type: upstream.headers.get("content-type") ?? "image/png" };

      if (avatarCache.size >= AVATAR_CACHE_MAX) avatarCache.delete(avatarCache.keys().next().value!);

      avatarCache.set(source, cached);
    }

    return new Response(cached.body, { headers: { "Content-Type": cached.type, "Cache-Control": "public, max-age=3600" } });
  }

  const remember = (userId: string, hash: string | undefined): void => {
    if (hash && AVATAR_HASH.test(hash)) avatarHashes.set(userId, hash);
  };

  /** Exchanges the OAuth code of the Discord sign-in; `null` when Discord refuses it. */
  async function exchangeCode(code: string): Promise<string | null> {
    const exchange = await doFetch(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: deps.clientId,
        client_secret: deps.clientSecret,
        grant_type: "authorization_code",
        code,
      }),
    });

    if (!exchange.ok) return null;

    const { access_token: accessToken } = (await exchange.json()) as { access_token?: string };

    return accessToken ?? null;
  }

  /** Opened outside a server (DM, group call): the player picks which of their servers the game is linked to. */
  async function guilds(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as { code?: unknown } | null;

    if (!body || typeof body.code !== "string" || body.code.length > 256) return json({ error: "bad_request" }, 400);

    const accessToken = await exchangeCode(body.code);

    if (!accessToken) return json({ error: "unauthorized" }, 401);

    const response = await doFetch(`${DISCORD_API}/users/@me/guilds`, { headers: { Authorization: `Bearer ${accessToken}` } });

    if (!response.ok) return json({ error: "unauthorized" }, 401);

    const all = (await response.json()) as readonly { id?: unknown; name?: unknown }[];
    // Only servers where the bot is: elsewhere there is no economy to play with.
    const known = all.flatMap((guild) =>
      typeof guild.id === "string" && typeof guild.name === "string" && SNOWFLAKE.test(guild.id) && deps.knowsGuild(guild.id)
        ? [{ id: guild.id, name: guild.name.slice(0, 100) }]
        : [],
    );
    const at = now();

    for (const [key, pending] of tickets) if (pending.expiresAt <= at) tickets.delete(key);

    const ticket = randomBytes(24).toString("base64url");

    tickets.set(ticket, { accessToken, expiresAt: at + TICKET_TTL_MS });

    return json({ ticket, guilds: known });
  }

  async function token(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as {
      code?: unknown;
      ticket?: unknown;
      guildId?: unknown;
      channelId?: unknown;
    } | null;

    if (
      !body ||
      (body.code !== undefined && (typeof body.code !== "string" || body.code.length > 256)) ||
      (body.ticket !== undefined && (typeof body.ticket !== "string" || body.ticket.length > 64)) ||
      (body.code === undefined) === (body.ticket === undefined) ||
      typeof body.guildId !== "string" ||
      typeof body.channelId !== "string" ||
      !SNOWFLAKE.test(body.guildId) ||
      !SNOWFLAKE.test(body.channelId)
    ) {
      return json({ error: "bad_request" }, 400);
    }

    let accessToken: string | null;

    if (typeof body.ticket === "string") {
      const pending = tickets.get(body.ticket);

      accessToken = pending && pending.expiresAt > now() ? pending.accessToken : null;
    } else {
      accessToken = await exchangeCode(body.code as string);
    }

    if (!accessToken) return json({ error: "unauthorized" }, 401);

    // The guild id comes from the client, so membership is proven with the player's own token instead of trusted.
    const memberResponse = await doFetch(`${DISCORD_API}/users/@me/guilds/${body.guildId}/member`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!memberResponse.ok) return json({ error: "not_a_member" }, 403);

    const member = (await memberResponse.json()) as DiscordMember;
    const userId = member.user?.id;

    if (!userId || !SNOWFLAKE.test(userId)) return json({ error: "unauthorized" }, 401);

    if (!deps.knowsGuild(body.guildId)) return json({ error: "bot_absent" }, 403);

    const name = (member.nick || member.user?.global_name || member.user?.username || "Joueur").trim().slice(0, 32);
    const avatarHash = member.user?.avatar ?? undefined;

    remember(userId, avatarHash);

    const claims: SessionClaims = {
      userId,
      name,
      ...(avatarHash && AVATAR_HASH.test(avatarHash) ? { avatar: avatarHash } : {}),
      guildId: body.guildId,
      channelId: body.channelId,
      expiresAt: now() + SESSION_TTL_MS,
    };

    return json({ token: issueToken(claims, deps.clientSecret), userId, username: name });
  }

  async function asset(url: URL): Promise<Response | undefined> {
    // Discord always opens the Activity with `frame_id`. Without it the root stays the bot's status page, since this
    // service and its domains are shared with the bot.
    if (url.pathname === "/" && !url.searchParams.has("frame_id")) return undefined;

    const requested = normalize(join(deps.distDirectory, url.pathname === "/" ? "index.html" : url.pathname));
    const inside = requested === deps.distDirectory || requested.startsWith(deps.distDirectory + sep);
    const file = Bun.file(requested);

    // Missing build or unknown path: let the rest of the server answer (status, 404) instead of faking a page.
    if (!inside || !(await file.exists())) return undefined;

    const hashed = url.pathname.startsWith("/assets/");

    return new Response(file, { headers: { "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "no-cache" } });
  }

  return {
    /**
     * `undefined` hands the request back to the rest of the server. Routing is by path, never by `Host`: that header is
     * not reliable behind the Render and Discord proxies.
     */
    async handle(request: Request, server: Bun.Server<SocketData>): Promise<Response | undefined> {
      const url = new URL(request.url);

      // Bot health (also read by the panel) stays with the bot.
      if (url.pathname.startsWith("/api/v1/")) return undefined;

      if (url.pathname === "/api/activity/token" && request.method === "POST") {
        return token(request).catch((error: unknown) => {
          logger.error("Activity token exchange failed", { error: error instanceof Error ? error.message : String(error) });

          return json({ error: "internal" }, 500);
        });
      }

      if (url.pathname === "/api/activity/version" && request.method === "GET") {
        const commit = deps.build?.commit ?? null;

        return Response.json(
          { version: deps.build?.version ?? null, commit: commit ? commit.slice(0, 7) : null },
          { headers: { "Cache-Control": "no-cache" } },
        );
      }

      if (url.pathname === "/api/activity/guilds" && request.method === "POST") {
        return guilds(request).catch((error: unknown) => {
          logger.error("Activity guild list failed", { error: error instanceof Error ? error.message : String(error) });

          return json({ error: "internal" }, 500);
        });
      }

      const avatarMatch = request.method === "GET" ? AVATAR_PATH.exec(url.pathname) : null;

      if (avatarMatch) {
        return avatar(avatarMatch[1]!).catch((error: unknown) => {
          logger.warn("Activity avatar fetch failed", { error: error instanceof Error ? error.message : String(error) });

          return json({ error: "Not found" }, 404);
        });
      }

      if (url.pathname === "/ws") {
        const claims = verifyToken(url.searchParams.get("token") ?? "", deps.clientSecret, now());

        if (!claims) return json({ error: "unauthorized" }, 401);

        return server.upgrade(request, { data: { claims } }) ? undefined : json({ error: "upgrade_failed" }, 400);
      }

      if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);

      return request.method === "GET" || request.method === "HEAD" ? asset(url) : undefined;
    },

    websocket: {
      maxPayloadLength: MAX_MESSAGE_BYTES,
      open(socket: Bun.ServerWebSocket<SocketData>) {
        const { claims } = socket.data;

        remember(claims.userId, claims.avatar);

        const client: Client = { send: (message: ServerMessage) => socket.send(JSON.stringify(message)) };

        socket.data.client = client;
        void deps.registry
          .room(claims.guildId, claims.channelId)
          .join(claims.userId, claims.name, client)
          .catch((error: unknown) => {
            logger.error("Activity join failed", { error: error instanceof Error ? error.message : String(error) });
            client.send({ type: "error", code: "internal" });
          });
      },
      message(socket: Bun.ServerWebSocket<SocketData>, raw: string | Buffer) {
        const message = typeof raw === "string" ? parseClientMessage(raw) : null;

        if (message) {
          const { claims } = socket.data;

          void deps.registry.room(claims.guildId, claims.channelId).handle(claims.userId, message);
        }
      },
      close(socket: Bun.ServerWebSocket<SocketData>) {
        const { claims, client } = socket.data;

        void deps.registry.room(claims.guildId, claims.channelId).disconnect(claims.userId, client);
      },
    },
  };
}

export type ActivityHandler = ReturnType<typeof createActivityHandler>;
