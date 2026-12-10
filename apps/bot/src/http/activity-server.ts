import { join, normalize, sep } from "node:path";

import { parseClientMessage } from "@/tables/messages.ts";
import { SESSION_TTL_MS, issueToken, verifyToken, type SessionClaims } from "@/tables/session-token.ts";
import type { Client, TableRegistry } from "@/tables/table-room.ts";
import { logger } from "@/shared/logger.ts";
import type { ServerMessage } from "@sakutina/activity-protocol";

const DISCORD_API = "https://discord.com/api";
const SNOWFLAKE = /^\d{17,20}$/;
/** Un message de client est une intention de quelques octets : au-delà, c'est autre chose. */
const MAX_MESSAGE_BYTES = 1_024;

export type SocketData = { claims: SessionClaims; client?: Client };

export type ActivityDeps = Readonly<{
  clientId: string;
  clientSecret: string;
  registry: TableRegistry;
  /** Le bot est-il présent sur ce serveur ? Sans lui, il n'y a ni économie ni casino. */
  knowsGuild: (guildId: string) => boolean;
  /** Dossier de l'interface construite (`apps/activity/dist`). */
  distDirectory: string;
  fetch?: typeof fetch;
  now?: () => number;
}>;

const json = (body: unknown, status = 200): Response => Response.json(body, { status });

type DiscordMember = Readonly<{ nick?: string | null; user?: Readonly<{ id?: string; username?: string; global_name?: string | null }> }>;

/**
 * Les routes de l'Activity : échange du code OAuth contre un jeton de table, WebSocket de jeu et fichiers de
 * l'interface. Le Client Secret ne sort jamais d'ici ; le client ne reçoit qu'un jeton signé, court et sans secret.
 */
export function createActivityHandler(deps: ActivityDeps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;

  async function token(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as { code?: unknown; guildId?: unknown; channelId?: unknown } | null;

    if (!body || typeof body.code !== "string" || body.code.length > 256 || typeof body.guildId !== "string" || typeof body.channelId !== "string" || !SNOWFLAKE.test(body.guildId) || !SNOWFLAKE.test(body.channelId)) {
      return json({ error: "bad_request" }, 400);
    }

    const exchange = await doFetch(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: deps.clientId, client_secret: deps.clientSecret, grant_type: "authorization_code", code: body.code }),
    });

    if (!exchange.ok) return json({ error: "unauthorized" }, 401);

    const { access_token: accessToken } = (await exchange.json()) as { access_token?: string };

    if (!accessToken) return json({ error: "unauthorized" }, 401);

    // Prouve que le joueur est bien membre de ce serveur : le serveur annoncé par le client n'est jamais cru sur parole.
    const memberResponse = await doFetch(`${DISCORD_API}/users/@me/guilds/${body.guildId}/member`, { headers: { Authorization: `Bearer ${accessToken}` } });

    if (!memberResponse.ok) return json({ error: "not_a_member" }, 403);

    const member = (await memberResponse.json()) as DiscordMember;
    const userId = member.user?.id;

    if (!userId || !SNOWFLAKE.test(userId)) return json({ error: "unauthorized" }, 401);

    if (!deps.knowsGuild(body.guildId)) return json({ error: "bot_absent" }, 403);

    const name = (member.nick || member.user?.global_name || member.user?.username || "Joueur").trim().slice(0, 32);
    const claims: SessionClaims = { userId, name, guildId: body.guildId, channelId: body.channelId, expiresAt: now() + SESSION_TTL_MS };

    return json({ token: issueToken(claims, deps.clientSecret), userId, username: name });
  }

  async function asset(url: URL): Promise<Response | undefined> {
    // Discord ouvre toujours l'Activity avec `frame_id` : sans lui, la racine reste la page de statut du bot, qui
    // partage ce service et ses domaines.
    if (url.pathname === "/" && !url.searchParams.has("frame_id")) return undefined;

    const requested = normalize(join(deps.distDirectory, url.pathname === "/" ? "index.html" : url.pathname));
    const inside = requested === deps.distDirectory || requested.startsWith(deps.distDirectory + sep);
    const file = Bun.file(requested);

    // Interface absente ou chemin inconnu : le reste du serveur répond (statut, 404), jamais une page à la place.
    if (!inside || !(await file.exists())) return undefined;

    const hashed = url.pathname.startsWith("/assets/");

    return new Response(file, { headers: { "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "no-cache" } });
  }

  return {
    /**
     * Répond aux requêtes de l'Activity ; `undefined` laisse la main au reste du serveur. Les chemins décident, pas
     * l'hôte : l'en-tête `Host` n'est pas fiable derrière les proxys de Render et de Discord.
     */
    async handle(request: Request, server: Bun.Server<SocketData>): Promise<Response | undefined> {
      const url = new URL(request.url);

      // La santé du bot (et sa lecture par le panneau) reste au bot.
      if (url.pathname.startsWith("/api/v1/")) return undefined;

      if (url.pathname === "/api/activity/token" && request.method === "POST") {
        return token(request).catch((error: unknown) => {
          logger.error("Activity token exchange failed", { error: error instanceof Error ? error.message : String(error) });

          return json({ error: "internal" }, 500);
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
        const client: Client = { send: (message: ServerMessage) => socket.send(JSON.stringify(message)) };

        socket.data.client = client;
        void deps.registry.room(claims.guildId, claims.channelId).join(claims.userId, claims.name, client).catch((error: unknown) => {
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
