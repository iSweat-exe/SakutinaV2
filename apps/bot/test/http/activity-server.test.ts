import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createActivityHandler, type SocketData } from "@/http/activity-server.ts";
import { issueToken, verifyToken } from "@/tables/session-token.ts";
import { TableRegistry, type TableBank } from "@/tables/table-room.ts";
import type { ServerMessage } from "@sakutina/activity-protocol";

const GUILD = "111111111111111111";
const CHANNEL = "222222222222222222";
const USER = "333333333333333333";
const SECRET = "client-secret";

const bank: TableBank = {
  limits: async () => ({ enabled: true, min: 10, max: 500 }),
  wallet: async () => 1_000,
  stake: async () => undefined,
  double: async () => undefined,
  pay: async () => undefined,
  refund: async () => undefined,
};

const options = { betWindowMs: 5_000, turnMs: 5_000, resultMs: 5_000, deck: () => [], newId: () => "r", reactionGapMs: 0, launchMs: 10 };
const request = (path: string, init: RequestInit & { host?: string } = {}) =>
  new Request(`http://localhost${path}`, {
    ...init,
    headers: { host: init.host ?? "activity.example.pro", ...(init.headers as Record<string, string> | undefined) },
  });
const post = (body: unknown) => request("/api/activity/token", { method: "POST", body: JSON.stringify(body) });
async function until(condition: () => boolean, timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for the condition");

    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const server = { upgrade: () => false } as unknown as Bun.Server<SocketData>;

let dist: string;

beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), "activity-dist-"));
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "index.html"), "<html>accueil</html>");
  writeFileSync(join(dist, "assets", "app.js"), "console.log(1)");
});

/** A fake Discord: canned answers per endpoint, and the calls it received. */
function discord(overrides: { exchange?: Response; member?: Response; guilds?: Response } = {}) {
  const calls: { url: string; body: string; auth: string }[] = [];
  const fetchLike = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    calls.push({ url: target, body: String(init?.body ?? ""), auth: new Headers(init?.headers).get("authorization") ?? "" });

    if (target.endsWith("/oauth2/token")) return overrides.exchange ?? Response.json({ access_token: "user-access" });

    if (target.endsWith("/users/@me/guilds")) {
      return (
        overrides.guilds ??
        Response.json([
          { id: GUILD, name: "Uwu" },
          { id: "999999999999999999", name: "Ailleurs" },
        ])
      );
    }

    return overrides.member ?? Response.json({ nick: "Ana", user: { id: USER, username: "ana42", global_name: "Ana G" } });
  }) as unknown as typeof fetch;

  return { fetchLike, calls };
}

function handler(fake: ReturnType<typeof discord>, knowsGuild: boolean | ((guildId: string) => boolean) = true) {
  return createActivityHandler({
    clientId: "app",
    clientSecret: SECRET,
    registry: new TableRegistry(bank, options),
    knowsGuild: typeof knowsGuild === "function" ? knowsGuild : () => knowsGuild,
    distDirectory: dist,
    fetch: fake.fetchLike,
    now: () => 1_000,
  });
}

describe("routage par chemin", () => {
  test("la santé du bot reste au bot, quel que soit l'hôte", async () => {
    for (const host of ["activity.sakutina.isweat.xyz", "sakutina.isweat.xyz", "x.discordsays.com"]) {
      expect(await handler(discord()).handle(request("/api/v1/health", { host }), server)).toBeUndefined();
    }
  });

  test("l'Activity répond quel que soit l'en-tête Host (les proxys le réécrivent)", async () => {
    for (const host of ["activity.sakutina.isweat.xyz", "sakutina.isweat.xyz", "1566435489974845590.discordsays.com", "localhost"]) {
      const response = await handler(discord()).handle(request("/?frame_id=1", { host }), server);

      expect(await response!.text()).toContain("accueil");
    }
  });

  test("interface non construite : la page de statut du bot reste en place", async () => {
    const h = createActivityHandler({
      clientId: "app",
      clientSecret: SECRET,
      registry: new TableRegistry(bank, options),
      knowsGuild: () => true,
      distDirectory: join(dist, "absent"),
    });

    expect(await h.handle(request("/?frame_id=1"), server)).toBeUndefined();
  });

  test("une méthode autre que GET sur une page inconnue est laissée au bot", async () => {
    expect(await handler(discord()).handle(request("/", { method: "POST" }), server)).toBeUndefined();
  });
});

describe("version affichée dans l'interface", () => {
  test("le serveur donne la version et le commit court déployés, sans en faire une page", async () => {
    const h = createActivityHandler({
      clientId: "app",
      clientSecret: SECRET,
      registry: new TableRegistry(bank, options),
      knowsGuild: () => true,
      distDirectory: dist,
      build: { version: "1.2.3", commit: "0123456789abcdef" },
    });
    const response = (await h.handle(request("/api/activity/version"), server))!;

    expect(await response.json()).toEqual({ version: "1.2.3", commit: "0123456" });
    expect(await (await handler(discord()).handle(request("/api/activity/version"), server))!.json()).toEqual({
      version: null,
      commit: null,
    });
  });
});

describe("échange du code Discord", () => {
  test("un joueur membre du serveur reçoit un jeton signé, sans jamais voir le secret", async () => {
    const fake = discord();
    const response = (await handler(fake).handle(post({ code: "abc", guildId: GUILD, channelId: CHANNEL }), server))!;
    const body = (await response.json()) as { token: string; userId: string; username: string };

    expect(response.status).toBe(200);
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(body).toMatchObject({ userId: USER, username: "Ana" });
    expect(verifyToken(body.token, SECRET, 1_000)).toMatchObject({ userId: USER, guildId: GUILD, channelId: CHANNEL, name: "Ana" });
    // The secret goes to Discord only; the player's own token is what proves guild membership.
    expect(fake.calls[0]!.body).toContain("client_secret=client-secret");
    expect(fake.calls[1]).toMatchObject({ url: expect.stringContaining(`/guilds/${GUILD}/member`), auth: "Bearer user-access" });
  });

  test("requête mal formée : 400 sans appeler Discord", async () => {
    const fake = discord();

    for (const body of [
      null,
      {},
      { code: "x", guildId: "pas-un-id", channelId: CHANNEL },
      { code: 5, guildId: GUILD, channelId: CHANNEL },
      { code: "x".repeat(300), guildId: GUILD, channelId: CHANNEL },
    ]) {
      expect((await handler(fake).handle(post(body), server))!.status).toBe(400);
    }

    expect(fake.calls).toHaveLength(0);
  });

  test("code refusé par Discord : 401", async () => {
    const response = await handler(discord({ exchange: new Response("no", { status: 400 }) })).handle(
      post({ code: "x", guildId: GUILD, channelId: CHANNEL }),
      server,
    );

    expect(response!.status).toBe(401);
  });

  test("le joueur n'est pas membre du serveur annoncé : 403", async () => {
    const response = await handler(discord({ member: new Response("no", { status: 404 }) })).handle(
      post({ code: "x", guildId: GUILD, channelId: CHANNEL }),
      server,
    );

    expect(response!.status).toBe(403);
  });

  test("le bot n'est pas sur ce serveur : 403", async () => {
    const response = await handler(discord(), false).handle(post({ code: "x", guildId: GUILD, channelId: CHANNEL }), server);

    expect(response!.status).toBe(403);
  });
});

describe("photos de profil", () => {
  const HASH = "a".repeat(32);

  function withAvatar() {
    const fetched: string[] = [];
    const fetchLike = (async (url: string | URL | Request) => {
      const target = String(url);

      if (target.endsWith("/oauth2/token")) return Response.json({ access_token: "user-access" });
      if (target.includes("/member")) return Response.json({ nick: "Ana", user: { id: USER, username: "ana42", avatar: HASH } });

      fetched.push(target);

      return new Response("png-bytes", { headers: { "Content-Type": "image/png" } });
    }) as unknown as typeof fetch;

    return {
      fetched,
      handler: createActivityHandler({
        clientId: "app",
        clientSecret: SECRET,
        registry: new TableRegistry(bank, options),
        knowsGuild: () => true,
        distDirectory: dist,
        botAvatarUrl: () => "https://cdn.example/bot.png",
        fetch: fetchLike,
        now: () => 1_000,
      }),
    };
  }

  test("la photo d'un joueur connecté est relayée par le serveur, puis mise en cache", async () => {
    const { handler: h, fetched } = withAvatar();

    await h.handle(post({ code: "c", guildId: GUILD, channelId: CHANNEL }), server);

    for (let i = 0; i < 2; i += 1) {
      const response = await h.handle(request(`/api/activity/avatar/${USER}`), server);

      expect(response!.status).toBe(200);
      expect(await response!.text()).toBe("png-bytes");
    }

    expect(fetched).toEqual([`https://cdn.discordapp.com/avatars/${USER}/${HASH}.png?size=128`]);
  });

  test("un joueur inconnu : 404, sans appeler Discord", async () => {
    const { handler: h, fetched } = withAvatar();

    expect((await h.handle(request(`/api/activity/avatar/${USER}`), server))!.status).toBe(404);
    expect(fetched).toEqual([]);
  });

  test("le croupier porte la photo du bot", async () => {
    const { handler: h, fetched } = withAvatar();

    expect((await h.handle(request("/api/activity/avatar/bot"), server))!.status).toBe(200);
    expect(fetched).toEqual(["https://cdn.example/bot.png"]);
  });
});

describe("fichiers de l'interface", () => {
  test("avec frame_id (ouverture par Discord), la racine est l'interface ; les ressources sont servies", async () => {
    const h = handler(discord());

    expect(await (await h.handle(request("/?frame_id=123&instance_id=x"), server))!.text()).toContain("accueil");
    expect(await (await h.handle(request("/assets/app.js"), server))!.text()).toContain("console.log");
    expect((await h.handle(request("/assets/app.js"), server))!.headers.get("cache-control")).toContain("immutable");
  });

  test("sans frame_id, la racine reste la page de statut du bot", async () => {
    expect(await handler(discord()).handle(request("/"), server)).toBeUndefined();
  });

  test("un chemin inconnu n'est jamais remplacé par une page : le bot répond", async () => {
    expect(await handler(discord()).handle(request("/une/route/inconnue"), server)).toBeUndefined();
  });

  test("on ne sort jamais du dossier de l'interface", async () => {
    for (const path of ["/..%2f..%2f..%2fpackage.json", "/../../package.json", "/assets/../../../package.json"]) {
      expect(await handler(discord()).handle(request(path), server), path).toBeUndefined();
    }
  });

  test("une route d'API inconnue est un 404", async () => {
    expect((await handler(discord()).handle(request("/api/inconnue"), server))!.status).toBe(404);
  });
});

describe("WebSocket", () => {
  test("sans jeton valide : 401", async () => {
    expect((await handler(discord()).handle(request("/ws?token=faux"), server))!.status).toBe(401);
    expect((await handler(discord()).handle(request("/ws"), server))!.status).toBe(401);
  });

  describe("de bout en bout", () => {
    let listener: Bun.Server<SocketData>;
    let token: string;

    beforeAll(async () => {
      const h = handler(discord());
      token = ((await (await h.handle(post({ code: "x", guildId: GUILD, channelId: CHANNEL }), server))!.json()) as { token: string })
        .token;
      listener = Bun.serve<SocketData>({
        port: 0,
        websocket: h.websocket,
        fetch: (req, srv) => h.handle(req, srv) as Promise<Response | undefined>,
      });
    });

    afterAll(() => void listener.stop(true));

    test("on s'assoit, on mise, et on ne reçoit que sa vue de la table", async () => {
      const socket = new WebSocket(`ws://localhost:${listener.port}/ws?token=${token}`, {
        headers: { host: "activity.example.pro" },
      } as never);
      const messages: ServerMessage[] = [];
      socket.onmessage = (event) => messages.push(JSON.parse(String(event.data)) as ServerMessage);
      await new Promise((resolve) => (socket.onopen = resolve));
      await until(() => messages.length > 0);

      expect(messages.at(-1)).toMatchObject({ type: "table", table: { phase: "betting", you: USER, balance: 1_000 } });

      socket.send('{"type":"sit"}');
      socket.send("n'importe quoi");
      await until(() => (messages.at(-1) as { table?: { seats: unknown[] } }).table?.seats.length === 1);
      const last = messages.at(-1) as Extract<ServerMessage, { type: "table" }>;

      expect(last.table.seats).toMatchObject([{ memberId: USER, name: "Ana", status: "betting" }]);
      socket.close();
    });
  });
});

describe("lancée hors d'un serveur (conversation privée)", () => {
  const guilds = (code = "abc") => request("/api/activity/guilds", { method: "POST", body: JSON.stringify({ code }) });

  test("le joueur ne se voit proposer que les serveurs où le bot est, puis choisit avec un ticket à usage de session", async () => {
    const fake = discord();
    const h = handler(fake, (id) => id === GUILD);
    const listed = (await (await h.handle(guilds(), server))!.json()) as { ticket: string; guilds: { id: string; name: string }[] };

    expect(listed.guilds).toEqual([{ id: GUILD, name: "Uwu" }]);
    // The browser gets a ticket, never the Discord access token.
    expect(JSON.stringify(listed)).not.toContain("user-access");

    const linked = (await h.handle(post({ ticket: listed.ticket, guildId: GUILD, channelId: CHANNEL }), server))!;
    const body = (await linked.json()) as { token: string };

    expect(linked.status).toBe(200);
    expect(verifyToken(body.token, SECRET, 1_000)).toMatchObject({ userId: USER, guildId: GUILD, channelId: CHANNEL });
  });

  test("un ticket inconnu ou un serveur où le joueur n'est pas membre est refusé", async () => {
    const fake = discord({ member: new Response("{}", { status: 404 }) });
    const h = handler(fake);

    expect((await h.handle(post({ ticket: "inconnu", guildId: GUILD, channelId: CHANNEL }), server))!.status).toBe(401);

    const listed = (await (await h.handle(guilds(), server))!.json()) as { ticket: string };

    expect((await h.handle(post({ ticket: listed.ticket, guildId: GUILD, channelId: CHANNEL }), server))!.status).toBe(403);
  });

  test("un code ou un ticket, jamais les deux ni aucun", async () => {
    const h = handler(discord());

    expect((await h.handle(post({ guildId: GUILD, channelId: CHANNEL }), server))!.status).toBe(400);
    expect((await h.handle(post({ code: "a", ticket: "b", guildId: GUILD, channelId: CHANNEL }), server))!.status).toBe(400);
  });
});

describe("mode Aventure", () => {
  const seen: { identity: unknown; action: unknown }[] = [];
  const adventure = {
    handle: async (identity: unknown, action: { type: string }) => {
      seen.push({ identity, action });

      return action.type === "work"
        ? ({ ok: false, error: "rate_limited", details: { remainingMs: 2_500 } } as const)
        : ({ ok: true, data: { echo: action.type }, balance: { wallet: 5, bank: 0, currency: "pièces" } } as const);
    },
  } as unknown as NonNullable<Parameters<typeof createActivityHandler>[0]["adventure"]>;
  const h = createActivityHandler({
    clientId: "app",
    clientSecret: SECRET,
    registry: new TableRegistry(bank, options),
    knowsGuild: (guildId) => guildId === GUILD,
    distDirectory: dist,
    now: () => 1_000,
    adventure,
  });
  const signed = (claims: Partial<Parameters<typeof issueToken>[0]> = {}) =>
    issueToken({ userId: USER, name: "Ana", guildId: GUILD, channelId: CHANNEL, expiresAt: 10_000, ...claims }, SECRET);
  const act = (body: unknown, token: string | null = signed()) =>
    request("/api/activity/adventure", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });

  test("le joueur et le serveur viennent du jeton signé, jamais du corps", async () => {
    seen.length = 0;
    const response = (await h.handle(act({ type: "overview", guildId: "999999999999999999", memberId: "1", userId: "1" }), server))!;

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ ok: true, data: { echo: "overview" }, balance: { wallet: 5 } });
    expect(seen).toEqual([{ identity: { guildId: GUILD, memberId: USER }, action: { type: "overview" } }]);
  });

  test("sans jeton, avec un jeton falsifié ou expiré : 401", async () => {
    for (const token of [null, "abc.def", signed({ expiresAt: 500 }), `${signed()}x`]) {
      const response = (await h.handle(act({ type: "overview" }, token), server))!;

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, error: "unauthorized" });
    }
  });

  test("le bot a quitté le serveur : 403", async () => {
    expect((await h.handle(act({ type: "overview" }, signed({ guildId: "999999999999999999" })), server))!.status).toBe(403);
  });

  test("corps invalide, trop gros ou action inconnue : 400 ou 413, rien n'est exécuté", async () => {
    seen.length = 0;

    expect((await h.handle(act("pas du json"), server))!.status).toBe(400);
    expect((await h.handle(act({ type: "daily" }), server))!.status).toBe(400);
    expect((await h.handle(act({ type: "format_disk" }), server))!.status).toBe(400);
    expect((await h.handle(act({ type: "overview", filler: "x".repeat(2_000) }), server))!.status).toBe(413);
    expect(seen).toEqual([]);
  });

  test("un refus de débit donne 429 et Retry-After ; seule la méthode POST existe", async () => {
    const limited = (await h.handle(act({ type: "work", requestId: "abcdefgh" }), server))!;

    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("3");
    expect(await limited.json()).toMatchObject({ ok: false, error: "rate_limited" });
    expect((await h.handle(request("/api/activity/adventure"), server))!.status).toBe(404);
  });

  test("sans le service, le mode est indisponible", async () => {
    const bare = handler(discord());

    expect((await bare.handle(act({ type: "overview" }), server))!.status).toBe(503);
  });
});

describe("arrêt ou attente de l'instance", () => {
  test("aucune partie n'est ouverte : l'aventure et la connexion aux tables sont refusées", async () => {
    const h = createActivityHandler({
      clientId: "app",
      clientSecret: SECRET,
      registry: new TableRegistry(bank, options),
      knowsGuild: () => true,
      distDirectory: dist,
      closing: () => true,
    });
    const adventure = (await h.handle(request("/api/activity/adventure", { method: "POST", body: "{}" }), server))!;

    expect(adventure.status).toBe(503);
  });
});
