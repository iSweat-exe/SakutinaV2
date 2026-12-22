import { describe, expect, test } from "bun:test";
import { failureOf, isIdList, isText } from "./save-result";
import { parseAutomod, parseCustomMessages, parseOnboarding, parseRolePanels, parseTickets } from "./tools-schema";
import { PanelDataError, PanelForbiddenError } from "../errors";

const directory = {
  text_channels: [{ id: "c1", name: "accueil", category: null }],
  roles: [{ id: "r1", name: "Support", color: 255, assignable: false }],
  categories: [{ id: "k1", name: "Tickets" }],
};

const tickets = {
  ...directory,
  enabled: true,
  category_id: "k1",
  support_role_ids: ["r1"],
  log_channel_id: null,
  max_open: 2,
  panel_title: "Aide",
  panel_text: "Écrivez-nous.",
  open_count: 1,
  closed_30d: 4,
  recent: [{ number: 3, status: "open", created_at: "2026-12-01T10:00:00Z", closed_at: null }],
};

describe("tickets", () => {
  test("une réponse complète est lue en camelCase avec ses listes", () => {
    expect(parseTickets(tickets)).toMatchObject({
      enabled: true,
      categoryId: "k1",
      supportRoleIds: ["r1"],
      maxOpen: 2,
      openCount: 1,
      channels: [{ id: "c1", name: "accueil", category: null }],
      roles: [{ id: "r1", assignable: false }],
      recent: [{ number: 3, status: "open", closedAt: null }],
    });
  });

  test.each([
    ["un champ manquant", { ...tickets, max_open: undefined }],
    ["un statut inconnu", { ...tickets, recent: [{ ...tickets.recent[0], status: "pending" }] }],
    ["un rôle mal formé", { ...tickets, roles: [{ id: "r1" }] }],
    ["autre chose qu'un objet", []],
  ])("refuse %s", (_, value) => {
    expect(parseTickets(value)).toBeNull();
  });
});

describe("accueil", () => {
  const onboarding = {
    ...directory,
    welcome_enabled: true,
    welcome_channel_id: "c1",
    welcome_message: "Salut",
    farewell_enabled: false,
    farewell_channel_id: null,
    farewell_message: "Adieu",
    dm_enabled: false,
    dm_message: "Bienvenue",
    auto_role_ids: ["r1"],
  };

  test("lu tel quel, refusé s'il manque un réglage", () => {
    expect(parseOnboarding(onboarding)).toMatchObject({ welcomeEnabled: true, welcomeChannelId: "c1", autoRoleIds: ["r1"] });
    expect(parseOnboarding({ ...onboarding, dm_message: 3 })).toBeNull();
  });
});

describe("auto-modération", () => {
  const automod = {
    ...directory,
    spam: true,
    links: false,
    words: true,
    mentions: false,
    caps: true,
    invites: false,
    banned_words: ["arnaque"],
    mute_minutes: 30,
    exempt_role_ids: ["r1"],
    log_channel_id: "c1",
    actions_7d: 12,
  };

  test("toutes les règles sont lues", () => {
    expect(parseAutomod(automod)).toMatchObject({
      spam: true,
      caps: true,
      invites: false,
      bannedWords: ["arnaque"],
      muteMinutes: 30,
      actions7d: 12,
    });
    expect(parseAutomod({ ...automod, caps: "oui" })).toBeNull();
  });
});

describe("panneaux de rôles et messages personnalisés", () => {
  test("les menus de rôles", () => {
    const panel = {
      id: "p1",
      title: "Jeux",
      description: "",
      channel_id: "c1",
      mode: "single",
      kind: "reaction",
      max_roles: 0,
      status: "posted",
      posted: true,
      items: [{ role_id: "r1", label: "Support", duration_seconds: 3600, emoji: "🎮" }],
    };
    const value = { ...directory, panels: [panel], picks_7d: 4, auto_role_ids: ["r1"] };

    expect(parseRolePanels(value)).toMatchObject({
      picks7d: 4,
      autoRoleIds: ["r1"],
      panels: [{ mode: "single", kind: "reaction", items: [{ roleId: "r1", durationSeconds: 3600, emoji: "🎮" }] }],
    });
    expect(parseRolePanels({ ...value, panels: [{ ...panel, mode: "x" }] })).toBeNull();
    expect(parseRolePanels({ ...value, panels: [{ ...panel, items: [{ role_id: "r1", label: "A" }] }] })).toBeNull();
  });

  test("les réponses automatiques", () => {
    const item = { id: "m1", name: "regles", trigger: "!regles", match: "exact", response: "Lisez", enabled: true, cooldown_seconds: 30 };

    expect(parseCustomMessages({ limit: 50, items: [item] })?.items[0]).toMatchObject({ cooldownSeconds: 30, match: "exact" });
    expect(parseCustomMessages({ limit: 50, items: [{ ...item, match: "regex" }] })).toBeNull();
  });
});

describe("résultat d'enregistrement", () => {
  test("un refus de la base est présenté comme tel, une panne comme un nouvel essai", () => {
    expect(failureOf(new PanelForbiddenError())).toMatchObject({ ok: false, error: "forbidden" });
    expect(failureOf(new PanelDataError("panel_set_tickets: invalid roles"))).toMatchObject({ error: "invalid" });
    expect(failureOf(new PanelDataError("panel_set_tickets: connection reset"))).toMatchObject({ error: "unavailable" });
    expect(failureOf(new Error("boom"))).toMatchObject({ error: "unavailable" });
  });

  test("les contrôles d'entrée", () => {
    expect(isText("  a ", 1, 3)).toBe(true);
    expect(isText("   ", 1, 3)).toBe(false);
    expect(isIdList(["1", "2"], 2)).toBe(true);
    expect(isIdList(["1", "2", "3"], 2)).toBe(false);
    expect(isIdList(["a b"], 2)).toBe(false);
  });
});
