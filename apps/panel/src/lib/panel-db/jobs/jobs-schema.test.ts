import { expect, test } from "bun:test";
import { parseJobs, parseMyJobs } from "./jobs-schema";

const levels = Array.from({ length: 20 }, (_, index) => ({ level: index + 1, target: (index + 1) * 10, xp: 30, coins: 60 }));
const job = (extra: Record<string, unknown> = {}) => ({
  id: "labourer",
  name: "Labourer",
  description: "x",
  metric: "work",
  levels,
  ...extra,
});

test("parseJobs lit le catalogue avec ses statistiques", () => {
  expect(parseJobs({ items: [job({ active: 3, masters: 1, average_level: 7.5 })] })).toMatchObject([
    { id: "labourer", active: 3, masters: 1, averageLevel: 7.5 },
  ]);
  expect(parseJobs({ items: [] })).toEqual([]);
  expect(parseJobs({ items: [job({ active: 3, masters: 1 })] })).toBeNull();
  expect(parseJobs({ items: [job({ active: 3, masters: 1, average_level: 1, levels: [{ level: 1 }] })] })).toBeNull();
  expect(parseJobs(null)).toBeNull();
});

test("parseMyJobs lit le métier exercé, les niveaux et la date de changement possible", () => {
  const mine = { enabled: true, active: "labourer", can_switch_at: "2026-12-13T10:00:00Z", items: [job({ level: 4, progress: 12 })] };

  expect(parseMyJobs(mine)).toMatchObject({ active: "labourer", canSwitchAt: "2026-12-13T10:00:00Z", items: [{ level: 4, progress: 12 }] });
  expect(parseMyJobs({ ...mine, active: null, can_switch_at: null })).toMatchObject({ active: null, canSwitchAt: null });
  expect(parseMyJobs({ ...mine, items: [job({ level: 21, progress: 0 })] })).toBeNull();
  expect(parseMyJobs({ ...mine, enabled: "yes" })).toBeNull();
});
