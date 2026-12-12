import { expect, test } from "bun:test";
import { parseDevOverview } from "./developer-schema";

const row = {
  guilds: 2,
  members: 150,
  humans: 130,
  unique_users: 120,
  guilds_joined_7d: 1,
  developers: 1,
  developers_synced_at: "2026-12-12T10:00:00Z",
  latest_version: "0.26.0",
  errors_24h: 4,
  jobs_late: 1,
  db_bytes: 1000,
  last_heartbeat_at: "2026-12-12T10:01:00Z",
  recent_guilds: [{ id: "123456", name: "Uwu", icon: null, member_count: 80, joined_at: "2026-12-01T00:00:00Z" }],
};

test("parseDevOverview accepte la forme de la fonction SQL", () => {
  expect(parseDevOverview(row)).toEqual({
    guilds: 2,
    members: 150,
    humans: 130,
    uniqueUsers: 120,
    guildsJoined7d: 1,
    developers: 1,
    developersSyncedAt: "2026-12-12T10:00:00Z",
    latestVersion: "0.26.0",
    errors24h: 4,
    jobsLate: 1,
    dbBytes: 1000,
    lastHeartbeatAt: "2026-12-12T10:01:00Z",
    recentGuilds: [{ id: "123456", name: "Uwu", icon: null, memberCount: 80, joinedAt: "2026-12-01T00:00:00Z" }],
  });
});

test("parseDevOverview accepte une base sans synchronisation ni version", () => {
  expect(parseDevOverview({ ...row, developers_synced_at: null, latest_version: null, recent_guilds: [] })).toMatchObject({
    developersSyncedAt: null,
    latestVersion: null,
    recentGuilds: [],
  });
});

test("parseDevOverview refuse ce qui n'a pas la forme attendue", () => {
  expect(parseDevOverview(null)).toBeNull();
  expect(parseDevOverview({ ...row, guilds: "2" })).toBeNull();
  expect(parseDevOverview({ ...row, guilds: -1 })).toBeNull();
  expect(parseDevOverview({ ...row, unique_users: undefined })).toBeNull();
  expect(parseDevOverview({ ...row, recent_guilds: [{ id: "../evil" }] })).toBeNull();
  expect(parseDevOverview({ ...row, recent_guilds: "x" })).toBeNull();
});
