import { expect, test } from "bun:test";
import { changes, parseAntiNuke, parseRequest, toArguments, validPatch } from "./anti-nuke-schema";

const response = {
  generated_at: "2026-12-14T10:00:00+00:00",
  is_owner: true,
  settings: {
    enabled: true,
    response: "strip",
    auto_restore: true,
    restore_channels: true,
    restore_roles: true,
    restore_bans: true,
    restore_server: false,
    limit_channels: 3,
    limit_roles: 3,
    limit_members: 5,
    limit_webhooks: 3,
    limit_bots: 1,
  },
  missing_permissions: [],
  trusted: [{ id: "111111", name: "Nox" }],
  candidates: [{ id: "222222", name: "MEE6", bot: true }],
  snapshot: { taken_at: "2026-12-14T09:48:00+00:00", channels: 24, roles: 11 },
  stopped_30d: 2,
  restored_30d: 8,
  restoring: false,
  pending: null,
  last_failure: null,
  incidents: [
    {
      id: "i1",
      trigger: "channels_deleted",
      opened_at: "2026-12-14T03:12:04+00:00",
      stopped_at: "2026-12-14T03:12:44+00:00",
      state: "restored",
      actor: { name: null, bot: true, outcome: "roles_removed" },
      actors: 1,
      counts: { channel_delete: 6 },
      log: [{ at: "2026-12-14T03:12:04+00:00", code: "limit", data: { trigger: "channels_deleted" } }],
    },
  ],
};

test("parseAntiNuke accepts what the SQL function returns", () => {
  const parsed = parseAntiNuke(response);

  expect(parsed?.settings).toMatchObject({ enabled: true, limits: { members: 5 }, parts: { server: false }, trustedIds: ["111111"] });
  expect(parsed?.incidents[0]?.counts).toEqual({ channel_delete: 6 });
});

test("parseAntiNuke refuses anything off-shape", () => {
  expect(parseAntiNuke(null)).toBeNull();
  expect(parseAntiNuke({ ...response, settings: { ...response.settings, limit_bots: 0 } })).toBeNull();
  expect(parseAntiNuke({ ...response, incidents: [{ ...response.incidents[0], state: "gone" }] })).toBeNull();
});

test("only what changed is sent, under the names the database expects", () => {
  const saved = parseAntiNuke(response)!.settings;
  const patch = changes(saved, { ...saved, parts: { ...saved.parts, server: true } });

  expect(changes(saved, { ...saved })).toBeNull();
  expect(validPatch(patch)).toBe(true);
  expect(toArguments(patch!)).toEqual({ restore_channels: true, restore_roles: true, restore_bans: true, restore_server: true });
});

test("a malformed change is refused before reaching the database", () => {
  expect(validPatch({})).toBe(false);
  expect(validPatch({ limits: { channels: 30 } })).toBe(false);
  expect(validPatch({ trustedIds: ["abc"] })).toBe(false);
  expect(validPatch({ guildId: "x" })).toBe(false);
  expect(parseRequest({ status: "pending" })).toBe("pending");
  expect(parseRequest({})).toBeNull();
});
