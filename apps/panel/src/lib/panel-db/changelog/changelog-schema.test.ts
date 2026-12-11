import { expect, test } from "bun:test";
import { parseChangelog, parseMyChangelog } from "./changelog-schema";

const item = (extra: Record<string, unknown> = {}) => ({
  version: "0.13.0",
  date: "2026-12-10",
  title: "Journal",
  items: ["a", "b"],
  posted_at: null,
  ...extra,
});
const page = (extra: Record<string, unknown> = {}) => ({
  enabled: true,
  channel_id: "c1",
  text_channels: [{ id: "c1", name: "nouveautes", category: null }],
  page: 1,
  pages: 2,
  total: 6,
  items: [item()],
  ...extra,
});

test("parseChangelog accepte la forme de la fonction SQL", () => {
  expect(parseChangelog(page())).toMatchObject({
    enabled: true,
    channelId: "c1",
    pages: 2,
    items: [{ version: "0.13.0", items: ["a", "b"], postedAt: null }],
    textChannels: [{ id: "c1" }],
  });
  expect(parseChangelog(page({ channel_id: null, items: [item({ posted_at: "2026-12-10T10:00:00Z" })] }))).toMatchObject({
    channelId: null,
    items: [{ postedAt: "2026-12-10T10:00:00Z" }],
  });
});

test("parseChangelog refuse ce qui n'a pas la forme attendue", () => {
  expect(parseChangelog(null)).toBeNull();
  expect(parseChangelog(page({ enabled: "yes" }))).toBeNull();
  expect(parseChangelog(page({ page: 0 }))).toBeNull();
  expect(parseChangelog(page({ items: [item({ items: [1] })] }))).toBeNull();
  expect(parseChangelog(page({ text_channels: [{ id: 3 }] }))).toBeNull();
});

test("parseMyChangelog lit une page sans réglage", () => {
  expect(
    parseMyChangelog({ page: 1, pages: 1, total: 1, items: [{ version: "0.13.0", date: "2026-12-10", title: "J", items: ["a"] }] }),
  ).toMatchObject({ total: 1, items: [{ postedAt: null }] });
  expect(parseMyChangelog({ page: 1, pages: 1, total: 1 })).toBeNull();
});
