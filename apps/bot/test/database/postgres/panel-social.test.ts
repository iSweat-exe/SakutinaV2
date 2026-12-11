import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresSocialStore } from "@/database/postgres/repositories/postgres-social-store.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { MAX_GIFS_PER_ACTION, SOCIAL_ACTIONS } from "@/domain/social/social-types.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs est déjà vérifié pour toute fonction panel_* par panel-functions.test.ts :
// ici, le contenu, la validation en base, l'isolation entre serveurs et le stockage du bot (mariage atomique).
const ADMIN = "11111111-1111-1111-1111-111111111111";
let client: PGlite;
let db: Database;
let store: PostgresSocialStore;

beforeAll(async () => {
  client = new PGlite();
  db = drizzle(client) as unknown as Database;
  store = new PostgresSocialStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin'), ('h', 'd-admin', 'admin');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', 'aiko', 'Aiko', now()), ('g', 'bao', 'Bao Li', now()), ('h', 'zed', 'Zed', now());
  `);
  await actAs(client, ADMIN);
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

const refused = async (name: string, ...args: unknown[]): Promise<string> => {
  try {
    await call(name, ...args);
  } catch (error) {
    return (error as Error).message;
  }

  return "";
};

const action = (social: Json, name: string): Json => (social.actions as Json[]).find((entry) => entry.action === name)!;
const GIF = "https://media.example.com/hug.gif";

test("un serveur sans réglage voit tout ouvert, sans GIF ni compteur, et les 24 actions dans l'ordre du bot", async () => {
  const social = await call("panel_social", "g");

  expect(social.settings).toEqual({ enabled: true, marriage_enabled: true, custom_gifs_only: false });
  expect(social.totals).toEqual({ interactions: 0, members: 0 });
  expect((social.actions as Json[]).map((entry) => entry.action)).toEqual([...SOCIAL_ACTIONS]);
  expect(action(social, "hug")).toMatchObject({ enabled: true, received: 0, gifs: [] });
});

test("régler le module : valeurs omises inchangées, journalisé avec son auteur", async () => {
  let social = await call("panel_set_social_settings", "g", null, false, null);
  expect(social.settings).toEqual({ enabled: true, marriage_enabled: false, custom_gifs_only: false });

  social = await call("panel_set_social_settings", "g", false, null, true);
  expect(social.settings).toEqual({ enabled: false, marriage_enabled: false, custom_gifs_only: true });

  // Sans aucune valeur : rien ne change et rien n'est journalisé.
  await call("panel_set_social_settings", "g");

  const audit = (await client.query("SELECT * FROM audit_event WHERE guild_id = 'g' AND action = 'settings.social' ORDER BY occurred_at"))
    .rows as Json[];
  expect(audit).toHaveLength(2);
  expect(audit[0]).toMatchObject({ actor_id: "d-admin", metadata: { marriage_enabled: false, source: "panel" } });

  // Un autre serveur n'est pas touché.
  expect((await call("panel_social", "h")).settings).toEqual({ enabled: true, marriage_enabled: true, custom_gifs_only: false });
  await call("panel_set_social_settings", "g", true, true, false);
});

test("fermer et rouvrir une action : le bot la voit fermée, une action inconnue est refusée", async () => {
  const social = await call("panel_set_social_action", "g", "bite", false);
  expect(action(social, "bite").enabled).toBe(false);
  expect(action(social, "hug").enabled).toBe(true);
  expect([...(await store.closedActions("g"))]).toEqual(["bite"]);
  expect([...(await store.closedActions("h"))]).toEqual([]);

  expect(action(await call("panel_set_social_action", "g", "bite", true), "bite").enabled).toBe(true);
  expect([...(await store.closedActions("g"))]).toEqual([]);

  expect(await refused("panel_set_social_action", "g", "slap", false)).toContain("invalid action");
  expect(await refused("panel_set_social_action", "g", null, false)).toContain("invalid action");
  expect(await refused("panel_set_social_action", "g", "hug", null)).toContain("invalid action");

  const audit = (await client.query("SELECT * FROM audit_event WHERE guild_id = 'g' AND action = 'social.action'")).rows as Json[];
  expect(audit).toHaveLength(2);
});

test("ajouter un GIF : validé, sans doublon, limité à 10 par action, retiré par identifiant et seulement sur son serveur", async () => {
  const social = await call("panel_set_social_gif", "g", "hug", `  ${GIF}  `, null, false);
  const [gif] = action(social, "hug").gifs as [Json];
  expect(gif).toMatchObject({ url: GIF });
  expect(await store.customGifs("g", "hug")).toEqual([GIF]);
  expect(await store.customGifs("h", "hug")).toEqual([]);

  for (const bad of [
    "http://insecure.example/a.gif",
    "ftp://x/a.gif",
    "https://has space.example/a.gif",
    "",
    `https://x.example/${"a".repeat(300)}`,
  ]) {
    expect(await refused("panel_set_social_gif", "g", "hug", bad, null, false), bad).toContain("invalid url");
  }

  expect(await refused("panel_set_social_gif", "g", "hug", GIF, null, false)).toContain("already exists");
  expect(await refused("panel_set_social_gif", "g", "slap", GIF, null, false)).toContain("invalid action");

  for (let i = 1; i < MAX_GIFS_PER_ACTION; i += 1) {
    await call("panel_set_social_gif", "g", "hug", `https://media.example.com/${i}.gif`, null, false);
  }

  expect(await refused("panel_set_social_gif", "g", "hug", "https://media.example.com/extra.gif", null, false)).toContain("too many");
  // Une autre action ou un autre serveur a son propre quota.
  await call("panel_set_social_gif", "g", "pat", GIF, null, false);
  await call("panel_set_social_gif", "h", "hug", GIF, null, false);

  expect(await refused("panel_set_social_gif", "h", null, null, gif.id, true)).toContain("unknown gif");
  const removed = await call("panel_set_social_gif", "g", null, null, gif.id, true);
  expect(action(removed, "hug").gifs).toHaveLength(MAX_GIFS_PER_ACTION - 1);
  expect(await refused("panel_set_social_gif", "g", null, null, gif.id, true)).toContain("unknown gif");

  const audit = (
    await client.query("SELECT action FROM audit_event WHERE guild_id = 'g' AND action LIKE 'social.gif.%' ORDER BY occurred_at")
  ).rows as Json[];
  expect(audit.filter((row) => row.action === "social.gif.added")).toHaveLength(MAX_GIFS_PER_ACTION + 1);
  expect(audit.filter((row) => row.action === "social.gif.removed")).toHaveLength(1);
});

test("les compteurs : recherche par nom, total par action, remise à zéro par membre, par action ou pour tout le serveur", async () => {
  expect(await store.increment("g", "aiko", "hug")).toBe(1);
  expect(await store.increment("g", "aiko", "hug")).toBe(2);
  await store.increment("g", "aiko", "pat");
  await store.increment("g", "bao", "hug");
  await store.increment("h", "zed", "hug");

  let social = await call("panel_social", "g");
  expect(social.totals).toEqual({ interactions: 4, members: 2 });
  expect(action(social, "hug").received).toBe(3);
  expect(action(social, "pat").received).toBe(1);

  const top = await call("panel_social_members", "g", "");
  expect(list(top).map((row: Json) => [row.member_id, row.name, row.total, row.counts])).toEqual([
    ["aiko", "Aiko", 3, { hug: 2, pat: 1 }],
    ["bao", "Bao Li", 1, { hug: 1 }],
  ]);
  expect(list(await call("panel_social_members", "g", "li")).map((row: Json) => row.member_id)).toEqual(["bao"]);
  expect(list(await call("panel_social_members", "g", "zed")).map((row: Json) => row.member_id)).toEqual([]);
  expect(await refused("panel_social_members", "g", "x".repeat(65))).toContain("invalid query");

  // Par membre et par action : seul ce compteur disparaît.
  social = await call("panel_reset_social_counts", "g", "aiko", "hug");
  expect(social.totals).toEqual({ interactions: 2, members: 2 });

  // Par action : tous les membres de ce serveur.
  social = await call("panel_reset_social_counts", "g", null, "hug");
  expect(action(social, "hug").received).toBe(0);
  expect(action(social, "pat").received).toBe(1);

  expect(await refused("panel_reset_social_counts", "g", null, "slap")).toContain("invalid action");
  expect(await refused("panel_reset_social_counts", "g", "a b", null)).toContain("invalid member");

  // Tout le serveur : l'autre serveur garde ses compteurs.
  social = await call("panel_reset_social_counts", "g");
  expect(social.totals).toEqual({ interactions: 0, members: 0 });
  expect((await call("panel_social", "h")).totals).toEqual({ interactions: 1, members: 1 });

  const audit = (await client.query("SELECT * FROM audit_event WHERE guild_id = 'g' AND action = 'social.reset' ORDER BY occurred_at"))
    .rows as Json[];
  expect(audit).toHaveLength(3);
  expect(audit[0]).toMatchObject({
    actor_id: "d-admin",
    target_id: "aiko",
    metadata: { action: "hug", rows: 1, total: 2, source: "panel" },
  });
  expect(audit[2]).toMatchObject({ target_id: null, metadata: { rows: 1, total: 1 } });
});

test("le panneau ne lit ni ne modifie les mariages", async () => {
  await store.marry("aiko", "bao", new Date());

  const functions = (await client.query<{ prosrc: string }>("SELECT prosrc FROM pg_proc WHERE proname LIKE '%social%'")).rows;
  expect(functions.length).toBeGreaterThan(0);

  for (const { prosrc } of functions) {
    expect(prosrc).not.toMatch(/(FROM|JOIN|INTO|UPDATE)\s+marriage/i);
  }

  await store.divorce("aiko");
});

test("mariage : un seul partenaire, atomique, et divorce par l'un des deux", async () => {
  const at = new Date("2026-01-02T03:04:05Z");
  const marriage = await store.marry("a", "b", at);
  expect(marriage).toMatchObject({ memberA: "a", memberB: "b", marriedAt: at });
  expect(await store.marriageOf("b")).toMatchObject({ id: marriage.id });

  // Le premier est marié : « already_married » ; le second : « target_married » ; rien d'écrit dans les deux cas.
  await expect(store.marry("a", "c", new Date())).rejects.toMatchObject({ code: "already_married" });
  await expect(store.marry("c", "b", new Date())).rejects.toMatchObject({ code: "target_married" });
  await expect(store.marry("c", "b", new Date())).rejects.toBeInstanceOf(SocialError);
  expect(await store.marriageOf("c")).toBeNull();
  expect((await client.query("SELECT count(*)::int AS n FROM marriage")).rows[0]).toEqual({ n: 1 });
  expect((await client.query("SELECT count(*)::int AS n FROM marriage_member")).rows[0]).toEqual({ n: 2 });

  expect(await store.divorce("b")).toMatchObject({ id: marriage.id });
  expect(await store.marriageOf("a")).toBeNull();
  expect(await store.divorce("a")).toBeNull();
  expect((await client.query("SELECT count(*)::int AS n FROM marriage_member")).rows[0]).toEqual({ n: 0 });

  // Une fois libres, ils peuvent se remarier avec d'autres.
  await store.marry("a", "c", new Date());
  expect(await store.marriageOf("c")).not.toBeNull();
  await store.divorce("c");
});

test("deux demandes simultanées pour le même membre : une seule aboutit", async () => {
  const results = await Promise.allSettled([store.marry("p", "q", new Date()), store.marry("r", "q", new Date())]);

  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  expect((await client.query("SELECT count(*)::int AS n FROM marriage")).rows[0]).toEqual({ n: 1 });
  await store.divorce("q");
});

test("/me forget : compteurs du serveur et mariage, pas ceux des autres serveurs ni des autres membres", async () => {
  await store.increment("g", "m1", "hug");
  await store.increment("h", "m1", "hug");
  await store.increment("g", "m2", "hug");
  await store.marry("m1", "m2", new Date());

  await store.forget("g", "m1");

  expect(await store.marriageOf("m1")).toBeNull();
  expect(await store.marriageOf("m2")).toBeNull();
  expect((await call("panel_social_members", "g", "m1")).length).toBe(0);
  expect((await call("panel_social_members", "h", "m1")).length).toBe(1);
  expect((await call("panel_social_members", "g", "m2")).length).toBe(1);
});

test("conversations privées : un compteur par salon (`dm:<salon>`), séparé des serveurs, effacé par /me forget sans toucher aux autres", async () => {
  expect(await store.increment("dm:c1", "p1", "hug")).toBe(1);
  expect(await store.increment("dm:c1", "p1", "hug")).toBe(2);
  expect(await store.increment("dm:c2", "p1", "hug")).toBe(1);
  expect(await store.increment("dm:c1", "p2", "hug")).toBe(1);
  expect(await store.increment("g", "p1", "hug")).toBe(1);

  // Une portée `dm:` n'est le serveur de personne : le panneau d'un serveur ne voit jamais ces lignes.
  expect((await call("panel_social_members", "g", "p1")).length).toBe(1);

  // Oublier un serveur ne touche pas aux conversations privées.
  await store.forget("g", "p1");
  expect(await store.increment("dm:c1", "p1", "hug")).toBe(3);

  await store.forgetDirectMessages("p1");
  expect(await store.increment("dm:c1", "p1", "hug")).toBe(1);
  expect(await store.increment("dm:c2", "p1", "hug")).toBe(1);
  expect(await store.increment("dm:c1", "p2", "hug")).toBe(2);
});

test("compteurs donnés : séparés des reçus, classement par portée, remise à zéro du panneau et /me forget", async () => {
  await store.increment("g2", "r1", "hug");
  await store.increment("g2", "r1", "hug");
  await store.increment("g2", "r2", "kiss");
  await store.incrementGiven("g2", "r2", "hug");
  expect(await store.incrementGiven("g2", "r2", "hug")).toBe(2);
  await store.incrementGiven("dm:z", "r2", "hug");

  expect(await store.counts("g2", "r1")).toEqual({ received: { hug: 2 }, given: {} });
  expect(await store.counts("g2", "r2")).toEqual({ received: { kiss: 1 }, given: { hug: 2 } });
  expect(await store.counts("dm:z", "r2")).toEqual({ received: {}, given: { hug: 1 } });

  expect(await store.ranking("g2", "received", null, 10)).toEqual([
    { memberId: "r1", total: 2 },
    { memberId: "r2", total: 1 },
  ]);
  expect(await store.ranking("g2", "received", "kiss", 10)).toEqual([{ memberId: "r2", total: 1 }]);
  expect(await store.ranking("g2", "given", null, 10)).toEqual([{ memberId: "r2", total: 2 }]);
  expect(await store.ranking("g2", "received", null, 1)).toHaveLength(1);
  expect(await store.ranking("vide", "received", null, 10)).toEqual([]);

  // Remise à zéro du panneau : les compteurs donnés partent avec les reçus du même serveur, pas ceux des autres portées.
  await client.exec("INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g2', 'd-admin', 'admin')");
  await call("panel_reset_social_counts", "g2", "r2");
  expect(await store.counts("g2", "r2")).toEqual({ received: {}, given: {} });
  expect((await store.counts("g2", "r1")).received).toEqual({ hug: 2 });
  expect((await store.counts("dm:z", "r2")).given).toEqual({ hug: 1 });

  await store.incrementGiven("g2", "r1", "pat");
  await store.forget("g2", "r1");
  expect(await store.counts("g2", "r1")).toEqual({ received: {}, given: {} });

  await store.forgetDirectMessages("r2");
  expect(await store.counts("dm:z", "r2")).toEqual({ received: {}, given: {} });
});

test("refus et blocages : globaux, sans doublon, jamais soi-même, effacés par /me forget (ceux posés par le membre seulement)", async () => {
  expect(await store.isOptedOut("o1")).toBe(false);
  await store.setOptedOut("o1", true);
  await store.setOptedOut("o1", true);
  expect(await store.isOptedOut("o1")).toBe(true);
  await store.setOptedOut("o1", false);
  expect(await store.isOptedOut("o1")).toBe(false);

  expect(await store.block("b1", "x1")).toBe(true);
  expect(await store.block("b1", "x1")).toBe(false);
  expect(await store.block("b1", "x2")).toBe(true);
  expect(await store.block("b2", "b1")).toBe(true);
  expect(await store.hasBlocked("b1", "x1")).toBe(true);
  expect(await store.hasBlocked("x1", "b1")).toBe(false);
  expect([...(await store.blockedBy("b1"))].sort()).toEqual(["x1", "x2"]);
  await expect(store.block("b1", "b1")).rejects.toThrow();

  expect(await store.unblock("b1", "x2")).toBe(true);
  expect(await store.unblock("b1", "x2")).toBe(false);

  await store.setOptedOut("b1", true);
  await store.forget("g", "b1");
  expect(await store.isOptedOut("b1")).toBe(false);
  expect(await store.blockedBy("b1")).toEqual([]);
  // Le blocage posé par un autre contre ce membre appartient à cet autre.
  expect(await store.hasBlocked("b2", "b1")).toBe(true);
});

test("anniversaire de mariage : proposé tant qu'il n'est pas noté pour l'année, noté une fois par an", async () => {
  const wedding = await store.marry("an1", "an2", new Date("2024-03-04T00:00:00Z"));

  expect((await store.marriagesToCelebrate(2026)).map((entry) => entry.id)).toContain(wedding.id);
  await store.markCelebrated(wedding.id, 2026);
  expect((await store.marriagesToCelebrate(2026)).map((entry) => entry.id)).not.toContain(wedding.id);
  expect((await store.marriagesToCelebrate(2027)).map((entry) => entry.id)).toContain(wedding.id);

  await store.divorce("an1");
});

test("les réglages lus par le bot suivent le panneau", async () => {
  expect(await store.settings("nouveau")).toEqual({ enabled: true, marriageEnabled: true, customGifsOnly: false });
  await call("panel_set_social_settings", "g", false, false, true);
  expect(await store.settings("g")).toEqual({ enabled: false, marriageEnabled: false, customGifsOnly: true });
});
