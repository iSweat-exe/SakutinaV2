import { expect, test } from "bun:test";

import { readAppConfig } from "@sakutina/config";

const base = {
  DISCORD_TOKEN: "token",
  DISCORD_PRIMARY_GUILD_ID: "1317931106993180763",
};

test("accepte le port Render et le serveur historique", () => {
  const config = readAppConfig({ ...base, PORT: "3000", NODE_ENV: "test" });

  expect(config).toMatchObject({
    legacyGuildId: "1317931106993180763",
    port: 3000,
    environment: "test",
    databaseUrl: null,
    shardCount: null,
    databasePoolMax: 10,
    discordClientSecret: null,
    turnstileSecretKey: null,
    verificationApiSecret: null,
    verificationHashSalt: null,
    alertChannelId: null,
    trackPresence: false,
    registerCommandsOnStart: true,
    fontCacheDirectory: null,
    adminRoleIds: [],
    moderatorRoleIds: [],
  });
});

test("lit le nombre de shards : automatique par défaut, sinon un entier valide", () => {
  expect(readAppConfig({ ...base, NODE_ENV: "test" }).shardCount).toBeNull();
  expect(readAppConfig({ ...base, NODE_ENV: "test", SHARD_COUNT: "auto" }).shardCount).toBeNull();
  expect(readAppConfig({ ...base, NODE_ENV: "test", SHARD_COUNT: "3" }).shardCount).toBe(3);

  for (const invalid of ["0", "-1", "2.5", "beaucoup", "9999"]) {
    expect(() => readAppConfig({ ...base, NODE_ENV: "test", SHARD_COUNT: invalid })).toThrow("SHARD_COUNT");
  }
});

test("exige DATABASE_URL en production", () => {
  expect(() => readAppConfig({ ...base, NODE_ENV: "production" })).toThrow("DATABASE_URL");
  expect(
    readAppConfig({
      ...base,
      NODE_ENV: "production",
      DATABASE_URL: "postgres://x",
    }).databaseUrl,
  ).toBe("postgres://x");
});

test("lit les rôles et rejette les identifiants invalides", () => {
  const config = readAppConfig({
    ...base,
    ADMIN_ROLE_IDS: "111111111111111111, 222222222222222222",
  });

  expect(config.adminRoleIds).toEqual(["111111111111111111", "222222222222222222"]);
  expect(() => readAppConfig({ ...base, MODERATOR_ROLE_IDS: "abc" })).toThrow("MODERATOR_ROLE_IDS");
});

test("rejette un port invalide et un token manquant", () => {
  expect(() => readAppConfig({ ...base, PORT: "99999" })).toThrow("PORT");
  expect(() => readAppConfig({ DISCORD_PRIMARY_GUILD_ID: "1" })).toThrow("DISCORD_TOKEN");
});

test("le salon d'alertes doit être un identifiant Discord et la présence est désactivée par défaut", () => {
  expect(() => readAppConfig({ ...base, ALERT_CHANNEL_ID: "pas-un-id" })).toThrow("ALERT_CHANNEL_ID");

  const config = readAppConfig({ ...base, ALERT_CHANNEL_ID: "1317931106993180763", TRACK_PRESENCE: "true" });

  expect(config.alertChannelId).toBe("1317931106993180763");
  expect(config.trackPresence).toBe(true);
  expect(readAppConfig({ ...base, TRACK_PRESENCE: "no" }).trackPresence).toBe(false);
});

test("multi-serveur : le serveur historique est facultatif, mais doit être un identifiant Discord", () => {
  expect(readAppConfig({ DISCORD_TOKEN: "token" }).legacyGuildId).toBeNull();
  expect(() => readAppConfig({ DISCORD_TOKEN: "token", DISCORD_PRIMARY_GUILD_ID: "abc" })).toThrow("DISCORD_PRIMARY_GUILD_ID");
});

test("la publication des commandes au démarrage est active par défaut et se coupe", () => {
  expect(readAppConfig({ ...base }).registerCommandsOnStart).toBe(true);
  expect(readAppConfig({ ...base, REGISTER_COMMANDS_ON_START: "true" }).registerCommandsOnStart).toBe(true);

  for (const off of ["false", "0", "no", "OFF"]) {
    expect(readAppConfig({ ...base, REGISTER_COMMANDS_ON_START: off }).registerCommandsOnStart).toBe(false);
  }
});

test("le secret OAuth de l'Activity est facultatif", () => {
  expect(readAppConfig({ ...base, NODE_ENV: "test", DISCORD_CLIENT_SECRET: " abc " }).discordClientSecret).toBe("abc");
});

test("DATABASE_POOL_MAX règle la taille du pool et refuse les valeurs absurdes", () => {
  expect(readAppConfig({ ...base, NODE_ENV: "test", DATABASE_POOL_MAX: "15" }).databasePoolMax).toBe(15);

  for (const bad of ["0", "51", "abc", "2.5"]) {
    expect(() => readAppConfig({ ...base, NODE_ENV: "test", DATABASE_POOL_MAX: bad })).toThrow("DATABASE_POOL_MAX");
  }
});

test("DEVELOPER_IDS est facultatif et ne contient que des identifiants Discord", () => {
  expect(readAppConfig({ ...base }).developerIds).toEqual([]);
  expect(readAppConfig({ ...base, DEVELOPER_IDS: "111111111111111111, 222222222222222222" }).developerIds).toEqual([
    "111111111111111111",
    "222222222222222222",
  ]);
  expect(() => readAppConfig({ ...base, DEVELOPER_IDS: "moi" })).toThrow("DEVELOPER_IDS");
});
