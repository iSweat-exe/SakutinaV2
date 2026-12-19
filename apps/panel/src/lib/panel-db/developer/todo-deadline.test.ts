import { expect, test } from "bun:test";
import { describeDeadline, fromDateTimeInput, toDateTimeInput } from "./todo-deadline";

const NOW = Date.parse("2026-12-19T12:00:00Z");

test("describeDeadline : « due in … » arrondi vers le bas, « overdue by … » une fois passée, avec son niveau d'urgence", () => {
  expect(describeDeadline("2026-12-19T12:45:00Z", NOW)).toEqual({ label: "due in 45 min", level: "soon" });
  expect(describeDeadline("2026-12-19T15:30:00Z", NOW)).toEqual({ label: "due in 3 h", level: "soon" });
  expect(describeDeadline("2026-12-21T13:00:00Z", NOW)).toEqual({ label: "due in 2 d", level: "near" });
  expect(describeDeadline("2026-12-31T12:00:00Z", NOW)).toEqual({ label: "due in 12 d", level: "later" });
  expect(describeDeadline("2026-12-19T09:00:00Z", NOW)).toEqual({ label: "overdue by 3 h", level: "overdue" });
  expect(describeDeadline("2026-12-19T12:00:00Z", NOW)).toEqual({ label: "overdue by 1 min", level: "overdue" });
});

test("le sélecteur date et heure se lit et s'écrit en UTC", () => {
  expect(toDateTimeInput("2026-12-19T12:30:00+00:00")).toBe("2026-12-19T12:30");
  expect(toDateTimeInput(null)).toBe("");
  expect(fromDateTimeInput("2026-12-19T12:30")).toBe("2026-12-19T12:30:00Z");
  expect(fromDateTimeInput("")).toBeNull();
});
