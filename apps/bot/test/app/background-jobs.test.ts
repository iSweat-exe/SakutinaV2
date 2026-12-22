import { expect, test } from "bun:test";

import { startBackgroundJobs } from "@/app/background-jobs.ts";

/** Runs the start-up purge with every dependency stubbed, `failing` names the steps that throw. */
async function purge(failing: readonly string[]) {
  const ran: string[] = [];
  let outcome: Promise<unknown> = Promise.resolve();
  const step = (name: string) => async () => {
    ran.push(name);

    if (failing.includes(name)) throw new Error(`${name} is broken`);

    return 0;
  };
  const idle = async () => 0;
  const dependencies = {
    telemetry: {
      job: (name: string, _interval: number, run: () => Promise<unknown>) => {
        const result = run();

        if (name === "retention purge") {
          outcome = result;
        }

        return result;
      },
    },
    activityService: { purgeExpired: step("activity") },
    auditLog: { purgeBefore: step("audit") },
    phaethonService: { purgeDeparted: step("phaethonDeparted"), purgeExpired: step("phaethon") },
    moderationService: { purgeExpired: step("warnings") },
    sanctionService: { purgeExpired: step("sanctions") },
    automodService: { purgeExpired: step("automod"), flush: async () => undefined },
    memberService: { purgeDeparted: step("profiles") },
    purgeCandles: step("candles"),
    purgeRaids: step("raids"),
    purgeAntiNuke: step("anti-nuke"),
    purgeVerification: step("verifications"),
    purgeSuggestions: step("suggestions"),
    purgeTickets: step("tickets"),
    purgeAutomations: step("automations"),
    purgeShop: step("shop"),
    purgeProgress: step("progress"),
    purgeProfessions: step("professions"),
    purgeEngagement: step("engagement"),
    payInterest: idle,
    runWeekly: idle,
    celebrateAnniversaries: idle,
    refreshQuote: idle,
    // Runs a minute after the start, even once the jobs are stopped.
    runChangelog: idle,
  } as unknown as Parameters<typeof startBackgroundJobs>[0];

  const jobs = startBackgroundJobs(dependencies);
  const error = await outcome.then(
    () => null,
    (reason: unknown) => reason,
  );
  jobs.stop();

  return { ran, error };
}

test("une purge en échec n'empêche pas les autres, et le passage est noté en échec", async () => {
  const { ran, error } = await purge(["audit", "tickets"]);

  expect(ran).toContain("warnings");
  expect(ran).toContain("profiles");
  expect(ran).toContain("engagement");
  expect(String(error)).toContain("auditEvents, tickets");
});

test("les fiches des membres partis attendent que leurs données Phaéthon soient effacées", async () => {
  const { ran } = await purge(["phaethonDeparted"]);

  expect(ran).not.toContain("profiles");
  expect(ran).toContain("engagement");
});
