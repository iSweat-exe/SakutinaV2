import { describe, expect, test } from "bun:test";

import { StaffAlerts, type StaffAlert } from "@/domain/telemetry/staff-alerts.ts";

const MB = 1_048_576;

function setup() {
  let now = new Date("2026-12-13T10:00:00Z");
  const sent: StaffAlert[] = [];
  const alerts = new StaffAlerts(() => now);

  alerts.attach(async (alert) => void sent.push(alert));

  return { alerts, sent, advance: (ms: number) => void (now = new Date(now.getTime() + ms)) };
}

describe("StaffAlerts", () => {
  test("warns once a day when the database nears 500 MB", () => {
    const { alerts, sent, advance } = setup();

    alerts.databaseSize(300 * MB);
    expect(sent).toHaveLength(0);

    alerts.databaseSize(460 * MB);
    alerts.databaseSize(470 * MB);
    expect(sent).toEqual([{ kind: "database", usedMb: 460, limitMb: 500 }]);

    advance(25 * 60 * 60_000);
    alerts.databaseSize(480 * MB);
    expect(sent).toHaveLength(2);
  });

  test("announces a repeated error once, then counts the repeats", () => {
    const { alerts, sent, advance } = setup();

    alerts.error("command", "casino slots", "boom", null);
    alerts.error("command", "casino slots", "boom", null);
    alerts.error("command", "casino slots", "boom", null);
    expect(sent).toHaveLength(1);

    advance(31 * 60_000);
    alerts.error("command", "casino slots", "boom", null);
    expect(sent[1]).toMatchObject({ kind: "error", grouped: 2 });
  });

  test("caps a burst of different errors", () => {
    const { alerts, sent } = setup();

    for (let index = 0; index < 20; index += 1) alerts.error("event", "x", `failure ${index}`, null);

    expect(sent).toHaveLength(5);
  });

  test("sends nothing before a notifier is attached", () => {
    expect(() => new StaffAlerts().error("job", "x", "boom", null)).not.toThrow();
  });
});
