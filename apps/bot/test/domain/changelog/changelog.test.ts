import { expect, test } from "bun:test";

import packageJson from "../../../package.json" with { type: "json" };
import { MemoryChangelogStore } from "@/database/in-memory/memory-changelog-store.ts";
import { ChangelogService, MAX_CATCH_UP } from "@/domain/changelog/changelog-service.ts";
import { CHANGELOG, compareVersions, entriesUpTo, type ChangelogEntry } from "@/domain/changelog/entries.ts";

const entry = (version: string): ChangelogEntry => ({ version, date: "2026-12-10", title: `v${version}`, items: ["x"] });

test("la version courante du bot a son entrée, les versions sont uniques et rangées de la plus récente à la plus ancienne", () => {
  expect(
    CHANGELOG.some((item) => item.version === packageJson.version),
    `ajouter la version ${packageJson.version} à domain/changelog/entries.ts`,
  ).toBe(true);
  expect(CHANGELOG[0]!.version).toBe(packageJson.version);
  expect(new Set(CHANGELOG.map((item) => item.version)).size).toBe(CHANGELOG.length);

  for (let index = 1; index < CHANGELOG.length; index += 1) {
    expect(compareVersions(CHANGELOG[index - 1]!.version, CHANGELOG[index]!.version)).toBeGreaterThan(0);
  }

  for (const item of CHANGELOG) {
    expect(item.items.length).toBeGreaterThan(0);
    expect(item.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
});

test("les versions se comparent chiffre par chiffre", () => {
  expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
  expect(compareVersions("1.0", "1.0.0")).toBe(0);
  expect(entriesUpTo("0.2.0", [entry("0.3.0"), entry("0.2.0"), entry("0.1.0")]).map((item) => item.version)).toEqual(["0.1.0", "0.2.0"]);
});

const entries = ["0.6.0", "0.5.0", "0.4.0", "0.3.0", "0.2.0", "0.1.0"].map(entry);

function setup(current: string) {
  const store = new MemoryChangelogStore();
  const service = new ChangelogService(store, current, entries);
  const sent: Array<{ guildId: string; channelId: string; version: string }> = [];
  const send = async (guildId: string, channelId: string, item: ChangelogEntry) => {
    sent.push({ guildId, channelId, version: item.version });

    return true;
  };

  return { store, service, sent, send };
}

test("à la première activation, seule la version courante est annoncée", async () => {
  const { store, service, sent, send } = setup("0.5.0");

  store.enabled.set("g", "c1");

  expect(await service.publish(send)).toBe(1);
  expect(sent).toEqual([{ guildId: "g", channelId: "c1", version: "0.5.0" }]);
});

test("une version n'est jamais annoncée deux fois, même en relançant le passage", async () => {
  const { store, service, sent, send } = setup("0.5.0");

  store.enabled.set("g", "c1");
  await service.publish(send);
  await service.publish(send);
  await Promise.all([service.publish(send), service.publish(send)]);

  expect(sent).toHaveLength(1);
});

test("une nouvelle version est annoncée à son tour ; les manquées sont rattrapées dans la limite, de la plus ancienne à la plus récente", async () => {
  const first = setup("0.2.0");

  first.store.enabled.set("g", "c1");
  await first.service.publish(first.send);

  const later = new ChangelogService(first.store, "0.6.0", entries);

  await later.publish(first.send);

  const versions = first.sent.map((item) => item.version);

  expect(versions).toEqual(["0.2.0", "0.4.0", "0.5.0", "0.6.0"]);
  expect(versions.length - 1).toBe(MAX_CATCH_UP);
});

test("un envoi qui échoue rend la réservation : le passage suivant réessaie", async () => {
  const { store, service, sent } = setup("0.3.0");

  store.enabled.set("g", "c1");

  expect(await service.publish(async () => false)).toBe(0);
  expect(await store.posted("g")).toEqual(new Set());
  expect(await service.publish(async (guildId, channelId, item) => (sent.push({ guildId, channelId, version: item.version }), true))).toBe(
    1,
  );
  expect(sent.map((item) => item.version)).toEqual(["0.3.0"]);
});

test("un serveur qui n'a pas ouvert l'annonce ne reçoit rien ; chaque serveur est suivi à part", async () => {
  const { store, service, sent, send } = setup("0.5.0");

  store.enabled.set("a", "c1");
  store.enabled.set("b", "c2");
  await service.publish(send);

  expect(sent.map((item) => item.guildId).sort()).toEqual(["a", "b"]);
  expect(await store.posted("c")).toEqual(new Set());
});

test("sync recopie le journal en base pour que le panneau le lise", async () => {
  const { store, service } = setup("0.6.0");

  await service.sync();
  expect(store.entries.map((item) => item.version)).toEqual(entries.map((item) => item.version));
});

test("une version déjà réservée par un autre processus est sautée sans envoi", async () => {
  const { store, service, sent, send } = setup("0.2.0");

  store.enabled.set("g", "c1");
  store.postedVersions.set("g", new Set(["0.1.0"]));
  const claim = store.claim.bind(store);
  store.claim = async (guildId: string, version: string) => (version === "0.2.0" ? false : claim(guildId, version));

  expect(await service.publish(send)).toBe(0);
  expect(sent).toEqual([]);
});

test("une panne de la base sur un serveur n'empêche pas d'annoncer aux autres", async () => {
  const { store, service, sent, send } = setup("0.1.0");

  store.enabled.set("casse", "c1");
  store.enabled.set("sain", "c2");
  const posted = store.posted.bind(store);
  store.posted = async (guildId) => {
    if (guildId === "casse") throw new Error("db down");

    return posted(guildId);
  };

  expect(await service.publish(send)).toBe(1);
  expect(sent).toEqual([{ guildId: "sain", channelId: "c2", version: "0.1.0" }]);
});

test("un envoi qui lève une exception rend la réservation comme un échec", async () => {
  const { store, service } = setup("0.1.0");

  store.enabled.set("g", "c1");

  expect(
    await service.publish(async () => {
      throw new Error("Missing Access");
    }),
  ).toBe(0);
  expect((await store.posted("g")).size).toBe(0);
});

test("seule la dernière annonce reste : la précédente est supprimée quand la suivante est publiée", async () => {
  const store = new MemoryChangelogStore();
  store.enabled.set("g", "c1");
  const removed: string[] = [];
  const remove = async (_guildId: string, _channelId: string, messageId: string) => void removed.push(messageId);
  const publishAs = async (current: string) => {
    const service = new ChangelogService(store, current, entries);

    return service.publish(async (_guildId, channelId, item) => ({ channelId, messageId: `m-${item.version}` }), new Date(), remove);
  };

  await publishAs("0.4.0");
  expect(removed).toEqual([]);

  await publishAs("0.5.0");
  expect(removed).toEqual(["m-0.4.0"]);
  expect([...store.messages.keys()]).toEqual(["g:0.5.0"]);

  // Une suppression qui échoue n'est pas perdue : le tour suivant la reprend.
  const flaky = new ChangelogService(store, "0.6.0", entries);
  await flaky.publish(
    async (_guildId, channelId, item) => ({ channelId, messageId: `m-${item.version}` }),
    new Date(),
    async () => {
      throw new Error("missing permission");
    },
  );
  expect([...store.messages.keys()].sort()).toEqual(["g:0.5.0", "g:0.6.0"]);
});

test("l'ancienne annonce est supprimée AVANT que la nouvelle soit postée", async () => {
  const store = new MemoryChangelogStore();
  store.enabled.set("g", "c1");
  const events: string[] = [];
  const remove = async (_guildId: string, _channelId: string, messageId: string) => void events.push(`remove ${messageId}`);
  const send = async (_guildId: string, channelId: string, item: { version: string }) => {
    events.push(`send ${item.version}`);

    return { channelId, messageId: `m-${item.version}` };
  };

  await new ChangelogService(store, "0.4.0", entries).publish(send, new Date(), remove);
  await new ChangelogService(store, "0.5.0", entries).publish(send, new Date(), remove);

  expect(events).toEqual(["send 0.4.0", "remove m-0.4.0", "send 0.5.0"]);
});

test("une ancienne annonce déjà supprimée ou impossible à retirer n'empêche pas la nouvelle", async () => {
  const store = new MemoryChangelogStore();
  store.enabled.set("g", "c1");
  const send = async (_guildId: string, channelId: string, item: { version: string }) => ({ channelId, messageId: `m-${item.version}` });

  await new ChangelogService(store, "0.4.0", entries).publish(send, new Date(), async () => undefined);

  const denied = async () => {
    throw new Error("Missing Permissions");
  };

  expect(await new ChangelogService(store, "0.5.0", entries).publish(send, new Date(), denied)).toBe(1);
  expect(store.messages.has("g:0.5.0")).toBe(true);
});

test("sans message suivi, les annonces d'avant le suivi sont retrouvées dans le salon et supprimées", async () => {
  const store = new MemoryChangelogStore();
  store.enabled.set("g", "c1");
  const removed: string[] = [];
  const service = new ChangelogService(store, "0.4.0", entries);

  await service.publish(
    async (_guildId, channelId, item) => ({ channelId, messageId: `m-${item.version}` }),
    new Date(),
    async (_guildId, _channelId, messageId) => void removed.push(messageId),
    async () => ["old-1", "old-2"],
  );

  expect(removed).toEqual(["old-1", "old-2"]);

  // Un message déjà suivi suffit : la recherche dans le salon n'a pas lieu une seconde fois.
  let searched = 0;

  await new ChangelogService(store, "0.5.0", entries).publish(
    async (_guildId, channelId, item) => ({ channelId, messageId: `m-${item.version}` }),
    new Date(),
    async () => undefined,
    async () => {
      searched += 1;

      return [];
    },
  );
  expect(searched).toBe(0);
});

test("une recherche d'annonces qui échoue n'empêche pas la publication", async () => {
  const store = new MemoryChangelogStore();
  store.enabled.set("g", "c1");

  expect(
    await new ChangelogService(store, "0.4.0", entries).publish(
      async (_guildId, channelId, item) => ({ channelId, messageId: `m-${item.version}` }),
      new Date(),
      async () => undefined,
      async () => {
        throw new Error("Missing Access");
      },
    ),
  ).toBe(1);
});
