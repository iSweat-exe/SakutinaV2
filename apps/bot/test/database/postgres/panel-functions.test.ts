import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { actAs, installFakeSupabaseAuth, isForbidden } from "../../support/fake-supabase.ts";

/**
 * Garde-fous valables pour TOUTE fonction `panel_*`, présente ou future : le panneau n'a
 * d'autre protection que celle de ces fonctions (docs/architecture.md, « Panneau web »).
 * Ajouter une fonction (`bun run new panel-fn`) l'inscrit automatiquement ici.
 */

/** Aides internes : elles identifient l'appelant, elles ne renvoient pas de données. */
const HELPERS = new Set([
  "panel_role",
  "panel_assert_admin",
  "panel_assert_signed_in",
  "panel_caller_discord_id",
  "panel_automod_json",
  "panel_assert_member",
  "panel_assert_developer",
  "panel_assert_supreme",
  "panel_permission_level",
]);

/**
 * Fonctions « de l'appelant » : sans `p_guild_id`, elles ne renvoient que ce qui concerne la personne
 * connectée (la liste de ses serveurs). Première instruction : `PERFORM panel_assert_signed_in()`.
 * Toute autre fonction est une fonction d'un serveur, soumise à `panel_assert_admin(p_guild_id)`.
 */
const SELF = new Set(["panel_my_guilds", "panel_is_developer", "panel_is_supreme"]);

/**
 * Fonctions « du membre » (côté Utilisateur) : `p_guild_id` puis des arguments facultatifs ; elles ne renvoient que ce qui
 * concerne l'appelant dans un serveur dont il est membre. Première instruction : `PERFORM panel_assert_member(p_guild_id)`.
 */
const isMemberFunction = (name: string) => name.startsWith("panel_my_") && !SELF.has(name);

/**
 * Fonctions « du développeur » : sans argument, tous serveurs confondus, réservées aux identifiants de `bot_developer`
 * (l'équipe de l'application Discord). Première instruction : `PERFORM panel_assert_developer()`.
 */
const isDeveloperFunction = (name: string) => name.startsWith("panel_dev_");

/**
 * Fonctions « du suprême » : réservées à l'administrateur suprême du panneau (celui qui donne les permissions des autres
 * administrateurs). Première instruction : `PERFORM panel_assert_supreme()`.
 */
const isSupremeFunction = (name: string) => name.startsWith("panel_supreme_");

const MIGRATIONS = new URL("../../../src/database/postgres/migrations/", import.meta.url);
const sql = readdirSync(MIGRATIONS)
  .filter((file) => /^\d{4}_.+\.sql$/.test(file))
  .sort()
  .map((file) => readFileSync(new URL(file, MIGRATIONS), "utf8"))
  .join("\n");

/** Définitions `CREATE [OR REPLACE] FUNCTION panel_x(...) ... $$ corps $$;`. */
const definitions = [...sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION (panel_\w+)\(([^)]*)\)([\s\S]*?)\$\$([\s\S]*?)\$\$;/g)].map(
  (match) => ({
    name: match[1]!,
    header: match[3]!,
    body: match[4]!,
  }),
);
const dataFunctions = definitions.filter(
  (definition) =>
    !HELPERS.has(definition.name) &&
    !SELF.has(definition.name) &&
    !isMemberFunction(definition.name) &&
    !isDeveloperFunction(definition.name) &&
    !isSupremeFunction(definition.name),
);
const supremeFunctions = definitions.filter((definition) => isSupremeFunction(definition.name));
const developerFunctions = definitions.filter((definition) => isDeveloperFunction(definition.name));
const memberFunctions = definitions.filter((definition) => isMemberFunction(definition.name));
const selfFunctions = definitions.filter((definition) => SELF.has(definition.name));
const firstStatementOf = (body: string) =>
  body
    .replace(/^\s*(?:DECLARE[\s\S]*?)?BEGIN/i, "")
    .trim()
    .split(";")[0]!
    .trim();

test("il existe des fonctions de données à contrôler", () => {
  expect(dataFunctions.length).toBeGreaterThan(0);
});

for (const definition of definitions) {
  test(`${definition.name} : SECURITY DEFINER avec un search_path fixé`, () => {
    // Sans search_path fixé, une fonction SECURITY DEFINER peut être détournée par un objet homonyme.
    expect(definition.header).toContain("SECURITY DEFINER");
    expect(definition.header).toMatch(/SET search_path = public, pg_temp/);
  });

  test(`${definition.name} : EXECUTE retiré à PUBLIC`, () => {
    const revoked = [...sql.matchAll(/REVOKE ALL ON FUNCTION([^;]*?)FROM PUBLIC;/g)].some((match) =>
      new RegExp(`\\b${definition.name}\\(`).test(match[1]!),
    );

    expect(revoked, `${definition.name} doit figurer dans un REVOKE ALL … FROM PUBLIC`).toBe(true);
  });
}

for (const definition of dataFunctions) {
  test(`${definition.name} : vérifie l'administrateur avant toute lecture`, () => {
    expect(firstStatementOf(definition.body), "la première instruction doit être PERFORM panel_assert_admin(p_guild_id)").toBe(
      "PERFORM panel_assert_admin(p_guild_id)",
    );
  });
}

for (const definition of memberFunctions) {
  test(`${definition.name} : vérifie l'appartenance au serveur avant toute lecture`, () => {
    expect(firstStatementOf(definition.body), "la première instruction doit être PERFORM panel_assert_member(p_guild_id)").toBe(
      "PERFORM panel_assert_member(p_guild_id)",
    );
  });
}

for (const definition of developerFunctions) {
  test(`${definition.name} : vérifie le développeur avant toute lecture`, () => {
    expect(firstStatementOf(definition.body), "la première instruction doit être PERFORM panel_assert_developer()").toBe(
      "PERFORM panel_assert_developer()",
    );
  });
}

for (const definition of supremeFunctions) {
  test(`${definition.name} : vérifie l'administrateur suprême avant toute lecture`, () => {
    expect(firstStatementOf(definition.body), "la première instruction doit être PERFORM panel_assert_supreme()").toBe(
      "PERFORM panel_assert_supreme()",
    );
  });
}

for (const definition of selfFunctions) {
  test(`${definition.name} : vérifie la session Discord avant toute lecture`, () => {
    expect(firstStatementOf(definition.body), "la première instruction doit être PERFORM panel_assert_signed_in()").toBe(
      "PERFORM panel_assert_signed_in()",
    );
  });
}

let client: PGlite;
const OWNER = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";
const ELSEWHERE = "33333333-3333-3333-3333-333333333333";
const MEMBER = "44444444-4444-4444-4444-444444444444";
const DEVELOPER = "55555555-5555-5555-5555-555555555555";
const SUPREME = "66666666-6666-6666-6666-666666666666";

beforeAll(async () => {
  client = new PGlite();
  await migrate(drizzle(client) as unknown as Database);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES
      ('${OWNER}', 'discord', 'd-owner'), ('${STRANGER}', 'discord', 'd-stranger'), ('${ELSEWHERE}', 'discord', 'd-elsewhere'), ('${MEMBER}', 'discord', 'd-member'), ('${DEVELOPER}', 'discord', 'd-dev'), ('${SUPREME}', 'discord', '1138590489176707093');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-owner', 'owner'), ('autre', 'd-elsewhere', 'admin');
    -- Some writes are reserved to the owner of the server: the administrator used here is that owner.
    INSERT INTO bot_guild (guild_id, name, owner_id) VALUES ('g', 'Serveur', 'd-owner');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', 'd-member', 'Membre', now());
  `);
});

afterAll(async () => {
  await client.close();
});

test("chaque fonction de données refuse un inconnu, un anonyme et l'administrateur d'un autre serveur", async () => {
  const signatures = await client.query<{ name: string; required: number; first: string }>(
    `SELECT proname AS name, pronargs - pronargdefaults AS required, split_part(pg_get_function_arguments(oid), ' ', 1) AS first
     FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'panel\\_%'`,
  );

  for (const fn of signatures.rows.filter(
    (row) =>
      !HELPERS.has(row.name) &&
      !SELF.has(row.name) &&
      !isMemberFunction(row.name) &&
      !isDeveloperFunction(row.name) &&
      !isSupremeFunction(row.name),
  )) {
    expect(fn.first, `${fn.name} : le premier argument doit être p_guild_id`).toBe("p_guild_id");
    expect(fn.required, `${fn.name} : les arguments après p_guild_id doivent avoir une valeur par défaut`).toBe(1);

    for (const user of [STRANGER, null, ELSEWHERE]) {
      await actAs(client, user);
      expect(await isForbidden(client, `SELECT ${fn.name}('g')`), `${fn.name} ouvert à ${user ?? "un anonyme"}`).toBe(true);
    }

    // L'administrateur du bon serveur, lui, n'est pas refusé.
    await actAs(client, OWNER);
    expect(await isForbidden(client, `SELECT ${fn.name}('g')`), `${fn.name} refuse son propre administrateur`).toBe(false);
  }
});

test("chaque fonction du membre refuse un inconnu, un anonyme et l'administrateur étranger, et sert un membre", async () => {
  const signatures = await client.query<{ name: string; first: string }>(
    `SELECT proname AS name, split_part(pg_get_function_arguments(oid), ' ', 1) AS first
     FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'panel\\_my\\_%'`,
  );
  const member = signatures.rows.filter((row) => isMemberFunction(row.name));

  expect(member.length).toBeGreaterThan(0);

  for (const fn of member) {
    expect(fn.first, `${fn.name} : le premier argument doit être p_guild_id`).toBe("p_guild_id");

    // Ni un inconnu, ni un anonyme, ni un membre d'un autre serveur : le propriétaire d'un serveur n'y a pas de profil.
    for (const user of [STRANGER, null, ELSEWHERE]) {
      await actAs(client, user);
      expect(await isForbidden(client, `SELECT ${fn.name}('g')`), `${fn.name} ouvert à ${user ?? "un anonyme"}`).toBe(true);
    }

    await actAs(client, MEMBER);
    expect(await isForbidden(client, `SELECT ${fn.name}('g')`), `${fn.name} refuse un membre`).toBe(false);
  }
});

test("chaque fonction de l'appelant est sans argument et refuse un anonyme", async () => {
  const signatures = await client.query<{ name: string; args: number }>(
    `SELECT proname AS name, pronargs AS args FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'panel\\_%'`,
  );
  const self = signatures.rows.filter((row) => SELF.has(row.name));

  expect(self.map((row) => row.name).sort()).toEqual([...SELF].sort());

  for (const fn of self) {
    expect(fn.args, `${fn.name} : une fonction de l'appelant ne prend aucun argument`).toBe(0);

    await actAs(client, null);
    expect(await isForbidden(client, `SELECT ${fn.name}()`), `${fn.name} ouvert à un anonyme`).toBe(true);

    await actAs(client, STRANGER);
    expect(await isForbidden(client, `SELECT ${fn.name}()`), `${fn.name} refuse une session Discord`).toBe(false);
  }
});

/** Valeur factice d'un type d'argument : les fonctions du développeur refusent avant de lire l'argument. */
const dummyFor = (type: string): string =>
  type === "uuid"
    ? "'00000000-0000-0000-0000-000000000000'"
    : type === "uuid[]"
      ? "'{}'"
      : type === "timestamp with time zone"
        ? "now()"
        : type === "boolean"
          ? "false"
          : "'x'";

test("chaque fonction du développeur refuse un anonyme, un inconnu et un administrateur, et sert un développeur", async () => {
  const signatures = await client.query<{ name: string; args: string; count: number }>(
    `SELECT proname AS name, pg_get_function_arguments(oid) AS args, pronargs AS count FROM pg_proc
     WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'panel\\_dev\\_%'`,
  );
  const functions = signatures.rows.filter((row) => isDeveloperFunction(row.name));

  expect(functions.length).toBeGreaterThan(0);

  await client.exec(`INSERT INTO bot_developer (discord_id, source) VALUES ('d-dev', 'application')`);

  for (const fn of functions) {
    // Une lecture ne prend aucun argument ; seules les écritures `panel_dev_set_*` en prennent (validés en base).
    if (fn.count > 0) {
      expect(fn.name.startsWith("panel_dev_set_"), `${fn.name} : seule une écriture « panel_dev_set_ » prend des arguments`).toBe(true);
    }

    const call = `SELECT ${fn.name}(${fn.args
      .split(",")
      .filter((argument) => argument.trim() !== "")
      .map((argument) =>
        dummyFor(
          argument
            .trim()
            .replace(/^\S+\s+/, "")
            .split(" DEFAULT")[0] ?? "text",
        ),
      )
      .join(", ")})`;

    // Être propriétaire ou administrateur d'un serveur ne donne aucun droit sur le bot lui-même.
    for (const user of [STRANGER, null, ELSEWHERE, OWNER]) {
      await actAs(client, user);
      expect(await isForbidden(client, call), `${fn.name} ouvert à ${user ?? "un anonyme"}`).toBe(true);
    }

    await actAs(client, DEVELOPER);
    expect(await isForbidden(client, call), `${fn.name} refuse un développeur`).toBe(false);
  }
});

test("chaque fonction du suprême refuse un anonyme, un inconnu, un administrateur et un développeur, et sert le suprême", async () => {
  const signatures = await client.query<{ name: string; args: string }>(
    `SELECT proname AS name, pg_get_function_arguments(oid) AS args FROM pg_proc
     WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'panel\\_supreme\\_%'`,
  );

  expect(signatures.rows.length).toBeGreaterThan(0);

  await client.exec(`INSERT INTO bot_developer (discord_id, source) VALUES ('d-dev', 'application') ON CONFLICT DO NOTHING`);

  for (const fn of signatures.rows) {
    // Une lecture n'exige rien ; seule une écriture « panel_supreme_set_ » prend des arguments obligatoires.
    const required = fn.args.split(",").filter((argument) => argument.trim() !== "" && !argument.includes("DEFAULT"));
    const call = `SELECT ${fn.name}(${required
      .map((argument) =>
        dummyFor(
          argument
            .trim()
            .replace(/^\S+\s+/, "")
            .split(" DEFAULT")[0] ?? "text",
        ),
      )
      .join(", ")})`;

    for (const user of [STRANGER, null, ELSEWHERE, OWNER, DEVELOPER]) {
      await actAs(client, user);
      expect(await isForbidden(client, call), `${fn.name} ouvert à ${user ?? "un anonyme"}`).toBe(true);
    }

    await actAs(client, SUPREME);
    expect(await isForbidden(client, call), `${fn.name} refuse le suprême`).toBe(false);
  }
});

test("toute fonction de serveur qui appelle panel_assert_admin a une zone dans panel_function_area", async () => {
  const functions = await client.query<{ name: string }>(
    `SELECT proname AS name FROM pg_proc
     WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'panel\\_%' AND prosrc LIKE '%panel_assert_admin(%'
       AND proname <> 'panel_assert_admin'`,
  );
  const mapped = new Set(
    (await client.query<{ function_name: string }>("SELECT function_name FROM panel_function_area")).rows.map((row) => row.function_name),
  );

  expect(functions.rows.length).toBeGreaterThan(0);

  for (const fn of functions.rows) {
    expect(
      mapped.has(fn.name),
      `${fn.name} : ajouter une ligne à panel_function_area (nouvelle migration), sinon un administrateur restreint est refusé`,
    ).toBe(true);
  }

  // Et inversement : une zone ne désigne pas une fonction qui n'existe plus.
  const existing = new Set(
    (await client.query<{ name: string }>("SELECT proname AS name FROM pg_proc WHERE pronamespace = 'public'::regnamespace")).rows.map(
      (row) => row.name,
    ),
  );

  for (const name of mapped) {
    expect(existing.has(name), `${name} : zone d'une fonction inexistante`).toBe(true);
  }
});
