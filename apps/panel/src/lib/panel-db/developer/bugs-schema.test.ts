import { expect, test } from "bun:test";
import { parseBugReports } from "./bugs-schema";

const report = {
  id: "7c1a2b3c-0000-4000-8000-000000000001",
  guild_id: "1317931106993180763",
  guild_name: "Uwu Server",
  user_id: "100000000000000003",
  area: "professions",
  title: "La canne ne mord jamais",
  description: "Rien ne se passe.",
  steps: null,
  app_version: "0.6.0",
  status: "open",
  created_at: "2026-12-16T09:00:00+00:00",
  resolved_at: null,
  resolved_by: null,
};

test("parseBugReports accepte la forme de la fonction SQL", () => {
  expect(parseBugReports({ open: 1, resolved: 0, reports: [report] })).toEqual({
    open: 1,
    resolved: 0,
    reports: [
      {
        id: report.id,
        guildId: report.guild_id,
        guildName: "Uwu Server",
        userId: report.user_id,
        area: "professions",
        title: report.title,
        description: report.description,
        steps: null,
        appVersion: "0.6.0",
        status: "open",
        createdAt: report.created_at,
        resolvedAt: null,
        resolvedBy: null,
      },
    ],
  });
});

test("parseBugReports garde un rapport dont le serveur est parti et refuse un statut inconnu", () => {
  expect(parseBugReports({ open: 1, resolved: 0, reports: [{ ...report, guild_name: null }] })?.reports[0]?.guildName).toBeNull();
  expect(parseBugReports({ open: 1, resolved: 0, reports: [{ ...report, status: "wontfix" }] })).toBeNull();
  expect(parseBugReports({ open: -1, resolved: 0, reports: [] })).toBeNull();
  expect(parseBugReports(null)).toBeNull();
});
