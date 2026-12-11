import { expect, test } from "bun:test";

import { compareCommand } from "@/discord/commands/phaethon/compare.ts";
import { profileCommand } from "@/discord/commands/phaethon/profile.ts";
import { searchComponents } from "@/discord/components/search.ts";
import { searchCommand } from "@/discord/commands/phaethon/search.ts";
import { describeIdentityEvent } from "@/discord/commands/phaethon/dossier-panel.ts";
import { messages } from "@/discord/messages.ts";
import {
  GUILD,
  ME,
  OTHER,
  buttonInteraction,
  commandInteraction,
  createContext,
  formInteraction,
  isEphemeral,
  selectInteraction,
  user,
  userSelectInteraction,
} from "../../../support/fakes.ts";
import { textOf } from "../../../support/panel-text.ts";

const other = user(OTHER, "Autre");
const me = user(ME, "Moi");
const facts = { characters: 5, isReply: false, attachments: 0, mentions: 0 };

test("/phaethon profile est privé, journalisé et montre l'identité d'un autre membre", async () => {
  const { context, auditLog, phaethonTracker } = createContext();
  phaethonTracker.recordInteraction(GUILD, OTHER, ME, new Date(), { reactions: 3 });
  phaethonTracker.recordGameSeconds(GUILD, OTHER, "Celeste", "playing", 3_600, new Date());
  const command = commandInteraction({ users: { member: other } });

  await profileCommand.execute(command.fake, context, { role: "admin" });

  const text = textOf(command.replies[0]);

  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(text).toContain("Autre");
  expect(text).toContain(`<@${ME}>`);
  expect(text).toContain("Celeste");
  expect(text).toContain("aucune donnée de contenu");

  const [event] = await auditLog.listForGuild(GUILD, 5);

  expect(event).toMatchObject({ action: "profile.viewed", actorId: ME, targetId: OTHER });
});

test("/phaethon profile sur soi-même n'affiche ni nom ni avatar en en-tête", async () => {
  const { context } = createContext();
  const self = commandInteraction({ users: { member: me } });
  const target = commandInteraction({ users: { member: other } });

  await profileCommand.execute(self.fake, context, { role: "admin" });
  await profileCommand.execute(target.fake, context, { role: "admin" });

  expect(textOf(self.replies[0])).not.toContain("-# Moi");
  expect(textOf(target.replies[0])).toContain("-# Autre");
  expect(JSON.stringify(self.replies[0])).not.toContain("cdn.test");
  expect(JSON.stringify(target.replies[0])).toContain("cdn.test");
});

test("/phaethon search n'a plus d'options : elle ouvre des filtres privés (menus, bouton, formulaire)", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await searchCommand.execute(command.fake, context, { role: "admin" });

  expect(searchCommand.definition.options ?? []).toEqual([]);
  expect(command.replies).toHaveLength(1);
  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(textOf(command.replies[0])).toContain(messages.phaethon.search.editor.hint);
});

test("la recherche : seuils et noctambules par le message, résultats au même endroit, critères journalisés", async () => {
  const { context, auditLog, tracker, phaethonTracker } = createContext();
  // Hier à 23 h UTC : toujours dans la fenêtre d'activité récente, quelle que soit la date du test.
  const lateYesterday = new Date();
  lateYesterday.setUTCDate(lateYesterday.getUTCDate() - 1);
  lateYesterday.setUTCHours(23, 0, 0, 0);

  for (let i = 0; i < 30; i += 1) {
    tracker.recordMessage(GUILD, OTHER, "c", lateYesterday, facts);
    phaethonTracker.recordMessageHour(GUILD, OTHER, lateYesterday);
  }

  await searchCommand.execute(commandInteraction({}).fake, context, { role: "admin" });
  const press = async (
    interaction: { fake: unknown; calls: { updates: unknown[]; replies: unknown[] } },
    raw: string,
    role: "admin" | "member" = "admin",
  ) => {
    const [namespace, action, ownerId, ...args] = raw.split(":");
    await searchComponents.handle(
      interaction.fake as never,
      context,
      { namespace: namespace!, action: action!, ownerId: ownerId!, args },
      { role },
    );

    return interaction.calls;
  };
  const id = (action: string) => `ps:${action}:${ME}`;

  await press(
    formInteraction({ fields: { minMessages: "10", minVoiceHours: "", joinedWithin: "", inactiveDays: "", game: "" } }),
    id("form"),
  );
  await press(buttonInteraction({}), id("night"));
  const result = await press(buttonInteraction({}), id("run"));
  const text = textOf(result.updates.at(-1) as never);

  expect(result.replies).toHaveLength(0);
  expect(text).toContain(`<@${OTHER}>`);
  expect(text).not.toContain(`<@${ME}>`);
  expect(text).toContain("≥ 10 msg");

  const [event] = await auditLog.listForGuild(GUILD, 5);

  expect(event).toMatchObject({ action: "profile.searched", actorId: ME });
  expect(String(event?.metadata.criteria)).toContain("≥ 10 msg");

  // Affiner : un jeu inconnu ne donne personne, sur le même message.
  await press(
    formInteraction({ fields: { minMessages: "", minVoiceHours: "", joinedWithin: "", inactiveDays: "", game: "Inconnu" } }),
    id("form"),
  );
  const none = await press(buttonInteraction({}), id("run"));
  expect(textOf(none.updates.at(-1) as never)).toContain(messages.phaethon.search.empty);

  // Un seuil invalide est refusé sans changer les critères ; un non-administrateur est ignoré.
  const bad = await press(
    formInteraction({ fields: { minMessages: "beaucoup", minVoiceHours: "", joinedWithin: "", inactiveDays: "", game: "" } }),
    id("form"),
  );
  expect(bad.updates).toHaveLength(0);
  expect(textOf(bad.replies[0] as never)).toContain(messages.phaethon.search.editor.invalidTitle);
  expect((await press(buttonInteraction({}), id("run"), "member")).updates).toHaveLength(0);
});

test("la recherche : étiquette, tri et membre se choisissent dans des menus ; « Réinitialiser » repart de zéro", async () => {
  const { context } = createContext();
  await searchCommand.execute(commandInteraction({}).fake, context, { role: "admin" });
  const handle = (interaction: { fake: unknown }, action: string) =>
    searchComponents.handle(interaction.fake as never, context, { namespace: "ps", action, ownerId: ME, args: [] }, { role: "admin" });

  await handle(selectInteraction({ values: ["social"] }), "tag");
  await handle(selectInteraction({ values: ["voice"] }), "sort");
  await handle(userSelectInteraction({ values: [OTHER] }), "user");
  expect(context.searchDrafts.get(GUILD, ME)).toEqual({ sort: "voice", tag: "social", talksTo: OTHER });

  await handle(selectInteraction({ values: ["any"] }), "tag");
  await handle(buttonInteraction({}), "reset");
  expect(context.searchDrafts.get(GUILD, ME)).toEqual({ sort: "messages" });
});

test("/phaethon compare affiche les deux membres, ce qu'ils s'échangent et journalise", async () => {
  const { context, auditLog, phaethonTracker } = createContext();
  phaethonTracker.recordInteraction(GUILD, ME, OTHER, new Date(), { replies: 2 });
  const command = commandInteraction({ users: { member_a: me, member_b: other } });

  await compareCommand.execute(command.fake, context, { role: "admin" });

  const text = textOf(command.replies[0]);

  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(text).toContain(`<@${ME}>`);
  expect(text).toContain(`<@${OTHER}>`);
  expect(text).toContain("**2** réponses");

  const [event] = await auditLog.listForGuild(GUILD, 5);

  expect(event).toMatchObject({ action: "profile.compared", targetId: ME, metadata: { other: OTHER } });
});

test("les changements d'identité sont décrits sans laisser passer de mention ni de Markdown", () => {
  const base = { id: "e", guildId: GUILD, memberId: ME, at: new Date() };

  expect(describeIdentityEvent({ ...base, kind: "nickname", oldValue: null, newValue: "**@everyone**" })).toBe(
    "Pseudo aucun → « \\*\\*\\@everyone\\*\\* »",
  );
  expect(describeIdentityEvent({ ...base, kind: "roles", oldValue: null, newValue: "+1,-2" })).toBe("Rôles +<@&1> -<@&2>");
  expect(describeIdentityEvent({ ...base, kind: "boost", oldValue: null, newValue: "2026-11-05T00:00:00Z" })).toBe("Boost activé");
  expect(describeIdentityEvent({ ...base, kind: "timeout", oldValue: "x", newValue: null })).toBe("Timeout levé");
});
