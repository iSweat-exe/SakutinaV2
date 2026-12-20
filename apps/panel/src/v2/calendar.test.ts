import { expect, test } from "bun:test";
import { addDays, addMonths, formatIso, monthGrid, parseIso, toIso } from "./calendar";

test("parseIso rejects impossible dates", () => {
  expect(parseIso("2026-02-31")).toBeNull();
  expect(parseIso("2026-2-3")).toBeNull();
  expect(parseIso("2026-12-20")).toEqual({ year: 2026, month: 11, day: 20 });
});

test("monthGrid starts on Monday and covers whole weeks", () => {
  const grid = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  expect(grid.length % 7).toBe(0);
  expect(grid[0]).toEqual({ iso: "2026-11-30", day: 30, inMonth: false });
  expect(grid[1]).toEqual({ iso: "2026-12-01", day: 1, inMonth: true });
  expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
});

test("a month beginning on Monday has no leading days", () => {
  const grid = monthGrid(2026, 5); // June 2026 starts on a Monday
  expect(grid[0].iso).toBe("2026-06-01");
});

test("addDays and addMonths cross month and year boundaries", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  expect(addMonths(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
  expect(addMonths(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
  expect(toIso(2026, 12, 1)).toBe("2027-01-01");
});

test("formatIso does not depend on the local timezone", () => {
  expect(formatIso("2026-12-20")).toBe("Sun, 20 Dec 2026");
});
