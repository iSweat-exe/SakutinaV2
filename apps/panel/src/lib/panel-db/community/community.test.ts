import { expect, test } from "bun:test";
import { COMMUNITY_LIMITS, LOG_EVENTS, LOG_GROUPS, nameTemplateProblem, orderedEvents, parseCommunity } from "./community-schema";

const log = { enabled: false, channel_id: null, events: LOG_EVENTS as readonly string[] };

const community = (extra: Record<string, unknown> = {}) => ({
  counting: { enabled: true, channel_id: "t1" },
  suggestions: { enabled: true, channel_id: "t1", sent_30d: 4 },
  voice: { enabled: false, hub_channel_id: null, name_template: "{user}", user_limit: 0, active: 2 },
  message_log: { enabled: true, channel_id: "t2", events: ["voice_join", "message_delete"] },
  text_channels: [
    { id: "t1", name: "general", category: "Text" },
    { id: "t2", name: "logs", category: null },
  ],
  voice_channels: [{ id: "v1", name: "Lobby", category: "Voice" }],
  ...extra,
});

test("parseCommunity accepte la forme de la fonction SQL", () => {
  expect(parseCommunity(community())).toEqual({
    counting: { enabled: true, channelId: "t1" },
    suggestions: { enabled: true, channelId: "t1", sent30d: 4 },
    voice: { enabled: false, hubChannelId: null, nameTemplate: "{user}", userLimit: 0, active: 2 },
    messageLog: { enabled: true, channelId: "t2", events: ["message_delete", "voice_join"] },
    textChannels: [
      { id: "t1", name: "general", category: "Text" },
      { id: "t2", name: "logs", category: null },
    ],
    voiceChannels: [{ id: "v1", name: "Lobby", category: "Voice" }],
  });
});

test("parseCommunity refuse ce qui n'a pas la forme attendue", () => {
  expect(parseCommunity(null)).toBeNull();
  expect(parseCommunity({})).toBeNull();
  expect(parseCommunity(community({ suggestions: { enabled: "yes", channel_id: null, sent_30d: 0 } }))).toBeNull();
  expect(parseCommunity(community({ suggestions: { enabled: true, channel_id: 5, sent_30d: 0 } }))).toBeNull();
  expect(parseCommunity(community({ suggestions: { enabled: true, channel_id: null, sent_30d: -1 } }))).toBeNull();
  expect(
    parseCommunity(community({ voice: { enabled: false, hub_channel_id: null, name_template: "{user}", user_limit: 100, active: 0 } })),
  ).toBeNull();
  expect(
    parseCommunity(community({ voice: { enabled: false, hub_channel_id: null, name_template: 3, user_limit: 0, active: 0 } })),
  ).toBeNull();
  expect(parseCommunity(community({ message_log: { ...log, events: "message_edit" } }))).toBeNull();
  expect(parseCommunity(community({ message_log: { ...log, events: ["message_edit", "unknown_event"] } }))).toBeNull();
  expect(parseCommunity(community({ message_log: { enabled: true, channel_id: null } }))).toBeNull();
  expect(parseCommunity(community({ text_channels: "x" }))).toBeNull();
  expect(parseCommunity(community({ voice_channels: [{ id: 1, name: "a" }] }))).toBeNull();
});

test("parseCommunity ne laisse passer aucune donnée sur les auteurs de suggestions", () => {
  const parsed = parseCommunity(community({ suggestions: { enabled: true, channel_id: "t1", sent_30d: 1, author_id: "secret" } }));

  expect(JSON.stringify(parsed)).not.toContain("secret");
});

test("les événements du journal sont remis dans l'ordre de la page, sans doublon, et la liste de la page couvre tout", () => {
  expect(orderedEvents(["voice_join", "message_delete", "voice_join"])).toEqual(["message_delete", "voice_join"]);
  expect(orderedEvents([])).toEqual([]);
  expect(LOG_GROUPS.flatMap((group) => group.events.map((entry) => entry.event)).sort()).toEqual([...LOG_EVENTS].sort());
  expect(LOG_EVENTS).toHaveLength(18);
});

test("nameTemplateProblem applique les règles de la base", () => {
  expect(nameTemplateProblem("Salon de {user}")).toBeNull();
  expect(nameTemplateProblem("x".repeat(COMMUNITY_LIMITS.nameTemplateMax))).toBeNull();
  expect(nameTemplateProblem("   ")).not.toBeNull();
  expect(nameTemplateProblem("")).not.toBeNull();
  expect(nameTemplateProblem("x".repeat(COMMUNITY_LIMITS.nameTemplateMax + 1))).not.toBeNull();
  expect(nameTemplateProblem("a\nb")).not.toBeNull();
});

test("parseCommunity refuse un compteur mal formé ou absent", () => {
  expect(parseCommunity(community({ counting: { enabled: "yes", channel_id: null } }))).toBeNull();
  expect(parseCommunity(community({ counting: { enabled: true, channel_id: 3 } }))).toBeNull();
  expect(parseCommunity(community({ counting: undefined }))).toBeNull();
});
