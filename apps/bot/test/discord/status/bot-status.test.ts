import { expect, test } from "bun:test";
import { ActivityType, type Client } from "discord.js";

import { messages } from "@/discord/messages.ts";
import { STATUS_INTERVAL_MS, createBotStatus, statusLines } from "@/discord/status/bot-status.ts";

type Presence = { status: string; activities: { type: number; name: string }[] };

function fakeClient(guilds: number[]) {
  const presences: Presence[] = [];
  const client = {
    guilds: { cache: new Map(guilds.map((memberCount, index) => [String(index), { memberCount }])) },
    user: { setPresence: (presence: Presence) => presences.push(presence) },
  } as unknown as Client<true>;

  return { client, presences };
}

/** Un planificateur à la main : `tick()` déclenche le tour suivant. */
function manualScheduler() {
  let callback: (() => void) | null = null;
  const log = { intervals: [] as number[], cancelled: 0 };

  return {
    scheduler: {
      every: (next: () => void, ms: number) => {
        callback = next;
        log.intervals.push(ms);

        return "timer";
      },
      cancel: () => {
        callback = null;
        log.cancelled += 1;
      },
    },
    tick: () => callback?.(),
    log,
  };
}

test("les phrases : serveurs et membres d'abord, puis les astuces et la nouveauté, au singulier comme au pluriel", () => {
  expect(statusLines({ servers: 2, members: 1_240 })[0]).toBe("2 serveurs · 1 240 membres");
  expect(statusLines({ servers: 1, members: 1 })[0]).toBe("1 serveur · 1 membre");
  expect(statusLines({ servers: 2, members: 25_000 })[0]).toBe("2 serveurs · 25 k membres");

  const lines = statusLines({ servers: 2, members: 10 });
  expect(lines.slice(1, -1)).toEqual([...messages.status.tips]);
  expect(lines.at(-1)).toBe(messages.status.news);
  expect(lines.every((line) => line.length > 0 && line.length <= 128)).toBe(true);
});

test("au démarrage : en ligne, « Regarde », première phrase ; puis une phrase de plus toutes les 5 minutes, en boucle", () => {
  const { client, presences } = fakeClient([800, 440]);
  const { scheduler, tick, log } = manualScheduler();
  const status = createBotStatus(scheduler);

  status.start(client);

  expect(log.intervals).toEqual([STATUS_INTERVAL_MS]);
  expect(STATUS_INTERVAL_MS).toBe(300_000);
  expect(presences).toHaveLength(1);
  expect(presences[0]).toEqual({ status: "online", activities: [{ type: ActivityType.Watching, name: "2 serveurs · 1 240 membres" }] });

  const total = statusLines({ servers: 2, members: 1240 }).length;

  for (let turn = 1; turn < total; turn += 1) {
    tick();
  }

  const names = presences.map((presence) => presence.activities[0]!.name);
  expect(new Set(names).size).toBe(total);
  expect(names[1]).toBe(messages.status.tips[0]!);
  expect(names.at(-1)).toBe(messages.status.news);

  tick();
  expect(presences.at(-1)!.activities[0]!.name).toBe(names[0]!);
  expect(presences.every((presence) => presence.status === "online")).toBe(true);
});

test("les chiffres suivent les serveurs que le bot rejoint ; arrêter le statut arrête la rotation ; redémarrer repart du début", () => {
  const { client, presences } = fakeClient([10]);
  const { scheduler, tick, log } = manualScheduler();
  const status = createBotStatus(scheduler);

  status.start(client);
  status.stop();
  status.stop();
  expect(log.cancelled).toBe(1);
  tick();
  expect(presences).toHaveLength(1);

  (client.guilds.cache as Map<string, unknown>).set("x", { memberCount: 5 });
  status.start(client);
  expect(presences.at(-1)!.activities[0]!.name).toBe("2 serveurs · 15 membres");
});

test("un refus de Discord ne casse pas la rotation", () => {
  const { client } = fakeClient([1]);
  (client.user as unknown as { setPresence: () => never }).setPresence = () => {
    throw new Error("rate limited");
  };
  const { scheduler, tick } = manualScheduler();
  const status = createBotStatus(scheduler);

  expect(() => status.start(client)).not.toThrow();
  expect(() => tick()).not.toThrow();
});
