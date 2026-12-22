import { expect, test } from "bun:test";
import { activeWhat, activeWhen, dayLabel, durationLabel, muteLength, scheduledWhat, scheduledWhen } from "./moderation-format";
import type { ActiveSanction, ScheduledSanction } from "./moderation-schema";

const now = Date.parse("2026-12-21T10:00:00Z");
const active: ActiveSanction = {
  id: "mute:1",
  kind: "mute",
  memberId: "100000000000000001",
  name: "Aiko",
  avatar: null,
  reason: "spam",
  by: "Sakutina",
  createdAt: "2026-12-21T09:46:00Z",
  endsAt: "2026-12-21T10:46:00Z",
  revokeStatus: null,
};
const scheduled: ScheduledSanction = {
  id: 1,
  kind: "mute",
  memberId: "100000000000000001",
  name: "Aiko",
  reason: "Flooding",
  startsAt: "2026-12-22T20:00:00Z",
  endsAt: "2026-12-23T20:00:00Z",
  status: "pending",
  error: null,
};

test("les durées portent le nom du formulaire", () => {
  expect([600, 3_600, 86_400, 604_800, null].map(durationLabel)).toEqual(["10 min", "1 hour", "24 hours", "7 days", "Permanent"]);
  expect([1, 60, 90, 2_880].map(muteLength)).toEqual(["1 minute", "1 hour", "90 minutes", "2 days"]);
});

test("une sanction en cours dit son type, sa durée, son motif, son auteur et sa fin", () => {
  expect(activeWhat(active)).toBe("Mute · 60 min · spam · by Sakutina (auto-mod)");
  expect(activeWhen(active, now)).toBe("ends in 46 min");
  expect(activeWhat({ ...active, kind: "ban", by: "iSweat", endsAt: null, reason: "Raid account" })).toBe("Ban · Raid account · by iSweat");
  expect(activeWhen({ ...active, kind: "ban", endsAt: null }, now)).toBe("permanent");
  expect(activeWhat({ ...active, kind: "ban", createdAt: "2026-12-20T10:00:00Z", endsAt: "2026-12-27T10:00:00Z", by: "Discord" })).toBe(
    "Ban · 7 days · spam · by Discord",
  );
  expect(activeWhen({ ...active, kind: "ban", endsAt: "2026-12-21T09:59:00Z" }, now)).toBe("lifting now");
  expect(activeWhen({ ...active, kind: "warn", endsAt: "2026-12-26T10:00:00Z" }, now)).toBe("expires in 5 d");
});

test("une sanction programmée dit quand elle commence, ou pourquoi elle n'a pas eu lieu", () => {
  expect(scheduledWhat(scheduled)).toBe("Mute · 24 hours · Flooding");
  expect(scheduledWhen(scheduled, now)).toBe("starts Tomorrow, 20:00 UTC");
  expect(scheduledWhen({ ...scheduled, startsAt: "2026-12-21T09:00:00Z" }, now)).toBe("waiting for the bot");
  expect(scheduledWhat({ ...scheduled, status: "failed", error: "position" })).toBe(
    "Mute · 24 hours · Flooding · their Discord role is as high as yours",
  );
  expect(dayLabel(Date.parse("2026-12-24T01:00:00Z"), now)).toBe("Dec 24");
});
