import { expect, test } from "bun:test";
import { COMMUNITY_LIMITS, logsSomething, nameTemplateProblem, parseCommunity } from "./community-schema";

const log = { enabled: false, channel_id: null, log_edits: true, log_deletes: true, log_members: true, log_voice: true, log_roles: true, log_channels: true, log_emojis: true };

const community = (extra: Record<string, unknown> = {}) => ({
  suggestions: { enabled: true, channel_id: "t1", sent_30d: 4 },
  voice: { enabled: false, hub_channel_id: null, name_template: "{user}", user_limit: 0, active: 2 },
  message_log: { ...log, enabled: true, channel_id: "t2", log_edits: false },
  text_channels: [{ id: "t1", name: "general", category: "Text" }, { id: "t2", name: "logs", category: null }],
  voice_channels: [{ id: "v1", name: "Lobby", category: "Voice" }],
  ...extra,
});

test("parseCommunity accepte la forme de la fonction SQL", () => {
  expect(parseCommunity(community())).toEqual({
    suggestions: { enabled: true, channelId: "t1", sent30d: 4 },
    voice: { enabled: false, hubChannelId: null, nameTemplate: "{user}", userLimit: 0, active: 2 },
    messageLog: { enabled: true, channelId: "t2", logEdits: false, logDeletes: true, logMembers: true, logVoice: true, logRoles: true, logChannels: true, logEmojis: true },
    textChannels: [{ id: "t1", name: "general", category: "Text" }, { id: "t2", name: "logs", category: null }],
    voiceChannels: [{ id: "v1", name: "Lobby", category: "Voice" }],
  });
});

test("parseCommunity refuse ce qui n'a pas la forme attendue", () => {
  expect(parseCommunity(null)).toBeNull();
  expect(parseCommunity({})).toBeNull();
  expect(parseCommunity(community({ suggestions: { enabled: "yes", channel_id: null, sent_30d: 0 } }))).toBeNull();
  expect(parseCommunity(community({ suggestions: { enabled: true, channel_id: 5, sent_30d: 0 } }))).toBeNull();
  expect(parseCommunity(community({ suggestions: { enabled: true, channel_id: null, sent_30d: -1 } }))).toBeNull();
  expect(parseCommunity(community({ voice: { enabled: false, hub_channel_id: null, name_template: "{user}", user_limit: 100, active: 0 } }))).toBeNull();
  expect(parseCommunity(community({ voice: { enabled: false, hub_channel_id: null, name_template: 3, user_limit: 0, active: 0 } }))).toBeNull();
  expect(parseCommunity(community({ message_log: { ...log, log_edits: 1 } }))).toBeNull();
  // A server log written before the new kinds existed is not valid any more: the database always returns all seven.
  expect(parseCommunity(community({ message_log: { enabled: true, channel_id: null, log_edits: true, log_deletes: true } }))).toBeNull();
  expect(parseCommunity(community({ message_log: { ...log, log_emojis: undefined } }))).toBeNull();
  expect(parseCommunity(community({ text_channels: "x" }))).toBeNull();
  expect(parseCommunity(community({ voice_channels: [{ id: 1, name: "a" }] }))).toBeNull();
});

test("parseCommunity ne laisse passer aucune donnée sur les auteurs de suggestions", () => {
  const parsed = parseCommunity(community({ suggestions: { enabled: true, channel_id: "t1", sent_30d: 1, author_id: "secret" } }));

  expect(JSON.stringify(parsed)).not.toContain("secret");
});

test("logsSomething : au moins un type d'événement journalisé", () => {
  const none = { logEdits: false, logDeletes: false, logMembers: false, logVoice: false, logRoles: false, logChannels: false, logEmojis: false };

  expect(logsSomething(none)).toBe(false);
  expect(logsSomething({ ...none, logEmojis: true })).toBe(true);
});

test("nameTemplateProblem applique les règles de la base", () => {
  expect(nameTemplateProblem("Salon de {user}")).toBeNull();
  expect(nameTemplateProblem("x".repeat(COMMUNITY_LIMITS.nameTemplateMax))).toBeNull();
  expect(nameTemplateProblem("   ")).not.toBeNull();
  expect(nameTemplateProblem("")).not.toBeNull();
  expect(nameTemplateProblem("x".repeat(COMMUNITY_LIMITS.nameTemplateMax + 1))).not.toBeNull();
  expect(nameTemplateProblem("a\nb")).not.toBeNull();
});
