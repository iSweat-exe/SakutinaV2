import { describe, expect, test } from "bun:test";
import { parseAutomodPage, RULE_KEYS } from "./automod-schema";

const rule = { enabled: false, action: "delete", threshold: null, exempt_role_ids: [], exempt_channel_ids: [], hits: 0 };
const page = {
  generated_at: "2026-12-22T12:00:00Z",
  rules: Object.fromEntries(RULE_KEYS.map((key) => [key, rule])),
  filters: [],
  ladder: [{ at: 1, action: "warn", minutes: null }],
  window_hours: 168,
  actions_7d: 0,
  checked_7d: 0,
  recent: [],
  exempt_role_ids: [],
  log_channel_id: null,
  text_channels: [],
  roles: [],
  categories: [],
};

describe("parseAutomodPage", () => {
  test("reads the page", () => {
    expect(parseAutomodPage(page)).toMatchObject({ windowHours: 168, ladder: [{ at: 1, action: "warn" }] });
  });

  test("refuses a missing rule or a malformed row", () => {
    expect(parseAutomodPage({ ...page, rules: {} })).toBeNull();
    expect(parseAutomodPage({ ...page, ladder: [{ at: 1, action: "kick", minutes: null }] })).toBeNull();
    expect(parseAutomodPage({ ...page, filters: [{ id: 1 }] })).toBeNull();
  });
});
