import { describe, expect, test } from "bun:test";

import { MemoryToolsStore } from "@/database/in-memory/memory-tools-store.ts";
import { defaultSettings } from "@/domain/guilds/guild-types.ts";
import { normalizePollAnswers } from "@/domain/tools/poll.ts";
import { matchesCustomMessage, planPick, renderTemplate, ticketChannelName } from "@/domain/tools/tools-rules.ts";
import { ToolsService } from "@/domain/tools/tools-service.ts";
import { defaultOnboardingSettings, defaultTicketSettings, type CustomMessage } from "@/domain/tools/tools-types.ts";

const message = (patch: Partial<CustomMessage> = {}): CustomMessage => ({
  id: "m1",
  guildId: "g",
  name: "regles",
  trigger: "!règles",
  matchKind: "exact",
  response: "Lisez les règles.",
  enabled: true,
  cooldownSeconds: 30,
  ...patch,
});

describe("modèles de message", () => {
  test("les variables sont remplacées, les inconnues restent telles quelles", () => {
    expect(
      renderTemplate("Salut {user}, tu es le n°{count} de {server} ({name}) {autre}", {
        user: "<@1>",
        name: "Mika",
        server: "Uwu",
        count: 42,
      }),
    ).toBe("Salut <@1>, tu es le n°42 de Uwu (Mika) {autre}");
  });
});

describe("déclencheurs de messages personnalisés", () => {
  test("exact, début et contenu, sans tenir compte de la casse ni des espaces", () => {
    expect(matchesCustomMessage(message(), "  !RÈGLES ")).toBe(true);
    expect(matchesCustomMessage(message(), "!règles svp")).toBe(false);
    expect(matchesCustomMessage(message({ matchKind: "starts" }), "!règles svp")).toBe(true);
    expect(matchesCustomMessage(message({ matchKind: "contains" }), "dis, où sont les !règles ?")).toBe(true);
    expect(matchesCustomMessage(message({ matchKind: "contains" }), "rien")).toBe(false);
  });

  test("un déclencheur vide ne répond jamais", () => {
    expect(matchesCustomMessage(message({ trigger: "  ", matchKind: "contains" }), "n'importe quoi")).toBe(false);
  });

  test("le service respecte le délai entre deux réponses et ignore les messages coupés", async () => {
    const store = new MemoryToolsStore();
    let now = 1_000_000;
    const service = new ToolsService(store, () => now);
    store.messages.push(message());

    expect((await service.matchCustomMessage("g", "!règles"))?.name).toBe("regles");
    expect(await service.matchCustomMessage("g", "!règles")).toBeNull();
    now += 31_000;
    expect(await service.matchCustomMessage("g", "!règles")).not.toBeNull();
    expect(await service.matchCustomMessage("autre", "!règles")).toBeNull();

    store.messages[0] = message({ enabled: false });
    now += 60_000;
    expect(await service.matchCustomMessage("g", "!règles")).toBeNull();
  });
});

describe("tickets", () => {
  test("le nom du salon est borné et sans accent", () => {
    expect(ticketChannelName(7, "Éloïse_Ünïcode !!")).toBe("ticket-0007-eloise-unicode");
    expect(ticketChannelName(12345, "")).toBe("ticket-12345");
    expect(ticketChannelName(1, "a".repeat(80)).length).toBeLessThan(40);
  });

  test("le service lit les réglages avec leurs valeurs par défaut, et purge les tickets fermés depuis 30 jours", async () => {
    const store = new MemoryToolsStore();
    const service = new ToolsService(store);

    expect(await service.ticketSettings("g")).toEqual(defaultTicketSettings("g"));
    expect(await service.onboardingSettings("g")).toEqual(defaultOnboardingSettings("g"));

    const now = new Date("2026-12-31T00:00:00Z");
    const old = await store.createTicket({ guildId: "g", channelId: "a", openerId: "m", at: new Date("2026-10-01T00:00:00Z") });
    await store.closeTicket("a", "staff", new Date("2026-11-01T00:00:00Z"));
    await store.createTicket({ guildId: "g", channelId: "b", openerId: "m", at: now });

    expect(old.number).toBe(1);
    expect(await service.purgeTickets(now)).toBe(1);
    expect(await store.ticketByChannel("b")).not.toBeNull();
  });
});

describe("menus de rôles", () => {
  const menu = (mode: "toggle" | "add" | "remove" | "single", maxRoles = 0) => ({ mode, maxRoles, roleIds: ["a", "b", "c"] });
  const owned = new Set(["a", "b", "z"]);

  test("en mode « un seul », prendre un rôle rend les autres du menu, jamais ceux d'ailleurs", () => {
    expect(planPick(menu("single"), owned, "c", "press")).toEqual({ add: "c", remove: ["a", "b"], refusal: null });
    expect(planPick(menu("single"), owned, "a", "press")).toEqual({ add: null, remove: ["a"], refusal: null });
  });

  test("ajouter seulement, retirer seulement", () => {
    expect(planPick(menu("add"), owned, "a", "press").refusal).toBe("already");
    expect(planPick(menu("add"), owned, "a", "unreact").remove).toEqual([]);
    expect(planPick(menu("remove"), owned, "c", "press").refusal).toBe("not_held");
    expect(planPick(menu("remove"), owned, "a", "react").remove).toEqual(["a"]);
    expect(planPick(menu("remove"), owned, "a", "unreact").remove).toEqual([]);
  });

  test("la limite ne compte que les rôles du menu et n'empêche pas d'en rendre un", () => {
    expect(planPick(menu("toggle", 2), owned, "c", "press").refusal).toBe("limit");
    expect(planPick(menu("toggle", 3), owned, "c", "press").add).toBe("c");
    expect(planPick(menu("toggle", 2), owned, "a", "press").remove).toEqual(["a"]);
  });
});

describe("sondages", () => {
  test("les réponses vides sont ignorées, les doublons refusés", () => {
    expect(normalizePollAnswers([" Oui ", "Non", null, ""])).toEqual(["Oui", "Non"]);
    expect(normalizePollAnswers(["Oui", "oui"])).toBeNull();
  });
});
