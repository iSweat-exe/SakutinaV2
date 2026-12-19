import { expect, test } from "bun:test";

import { pendingRemovals, removeLater } from "@/discord/ui/auto-cleanup.ts";

test("removeLater supprime après le délai, sans lever si la suppression échoue", async () => {
  const removed: string[] = [];
  const before = pendingRemovals();

  removeLater(async () => void removed.push("a"), 5);
  removeLater(async () => Promise.reject(new Error("Unknown Message")), 5);
  expect(removed).toEqual([]);
  expect(pendingRemovals()).toBe(before + 2);

  await Bun.sleep(30);

  expect(removed).toEqual(["a"]);
  expect(pendingRemovals()).toBeLessThanOrEqual(before);
});
