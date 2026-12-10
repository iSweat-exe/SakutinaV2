import { describe, expect, test } from "bun:test";

import { MemoryGuildStore } from "@/database/in-memory/memory-guild-store.ts";
import { GuildService, SETTINGS_TTL_MS } from "@/domain/guilds/guild-service.ts";
import { defaultSettings } from "@/domain/guilds/guild-types.ts";

const guild = { guildId: "g", name: "Uwu", icon: null, banner: null, ownerId: "o", memberCount: 3 };

function setup() {
  let now = 1_000_000;
  const store = new MemoryGuildStore();

  return { store, service: new GuildService(store, () => now), advance: (ms: number) => (now += ms) };
}

describe("réglages par serveur", () => {
  test("un serveur sans réglages reçoit les valeurs par défaut", async () => {
    const { service } = setup();

    expect(await service.settings("g")).toEqual(defaultSettings("g"));
  });

  test("les réglages changés en base (panneau) ne s'appliquent qu'après l'expiration du cache", async () => {
    const { store, service, advance } = setup();

    await service.settings("g");
    store.settings.set("g", { ...defaultSettings("g"), currencyName: "gemmes" });

    expect((await service.settings("g")).currencyName).not.toBe("gemmes");
    advance(SETTINGS_TTL_MS + 1);
    expect((await service.settings("g")).currencyName).toBe("gemmes");
  });

  test("changer le salon d'alertes s'applique tout de suite", async () => {
    const { service } = setup();

    await service.settings("g");
    await service.setAlertChannel("g", "c1");

    expect((await service.settings("g")).alertChannelId).toBe("c1");
  });

  test("retirer un serveur vide aussi son cache et ses gestionnaires", async () => {
    const { store, service } = setup();

    await service.sync(guild, ["a", "a", "b"], [{ channelId: "c", name: "général", category: null, position: 0 }]);
    expect(store.managers.get("g")).toEqual(["a", "b"]);

    store.settings.set("g", { ...defaultSettings("g"), currencyName: "gemmes" });
    await service.settings("g");
    await service.remove("g");
    store.settings.delete("g");

    expect(store.guilds.has("g")).toBe(false);
    expect(store.managers.has("g")).toBe(false);
    expect((await service.settings("g")).currencyName).toBe(defaultSettings("g").currencyName);
  });

  test("sync sans salons ne touche pas aux salons déjà connus ; avec salons vocaux, il les remplace", async () => {
    const { store, service } = setup();
    const text = [{ channelId: "c", name: "général", category: null, position: 0 }];
    const voice = [{ channelId: "v", name: "vocal", category: null, position: 1 }];

    await service.sync(guild, [], text);
    await service.sync(guild, []);
    expect(store.channels.get("g")).toEqual(text);

    await service.sync(guild, [], undefined, voice);
    expect(store.voiceChannels.get("g")).toEqual(voice);
  });

  test("retain oublie les serveurs quittés pendant que le bot était éteint", async () => {
    const { store, service } = setup();

    await service.sync(guild, []);
    await service.sync({ ...guild, guildId: "h" }, []);

    expect(await service.retain(["g"])).toBe(1);
    expect([...store.guilds.keys()]).toEqual(["g"]);
  });

  test("l'ancienne configuration n'est reprise qu'une fois, et jamais si elle est vide", async () => {
    const { store, service } = setup();
    const legacy = { ...defaultSettings("g"), adminRoleIds: ["r1"] };

    expect(await service.seedLegacySettings(defaultSettings("g"))).toBe(false);
    expect(store.settings.has("g")).toBe(false);

    expect(await service.seedLegacySettings(legacy)).toBe(true);
    expect(await service.seedLegacySettings({ ...legacy, adminRoleIds: ["autre"] })).toBe(false);
    expect((await service.settings("g")).adminRoleIds).toEqual(["r1"]);
  });
});
