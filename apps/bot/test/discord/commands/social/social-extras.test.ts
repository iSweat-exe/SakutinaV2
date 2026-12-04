import { expect, test } from "bun:test";

import { helpCommand } from "@/discord/commands/bot/help.ts";
import { groups } from "@/discord/commands/index.ts";
import { interactCommands } from "@/discord/commands/interact/interact.ts";
import { proposeCommand } from "@/discord/commands/marry/propose.ts";
import { statusCommand } from "@/discord/commands/marry/status.ts";
import { blockCommand } from "@/discord/commands/social/block.ts";
import { blockedCommand } from "@/discord/commands/social/blocked.ts";
import { privacyCommand } from "@/discord/commands/social/privacy.ts";
import { socialStatsCommand } from "@/discord/commands/social/stats.ts";
import { socialTopCommand } from "@/discord/commands/social/top.ts";
import { unblockCommand } from "@/discord/commands/social/unblock.ts";
import { parseId } from "@/discord/components/custom-id.ts";
import { forgetComponents } from "@/discord/components/forget.ts";
import { marryComponents } from "@/discord/components/marry.ts";
import { messages } from "@/discord/messages.ts";
import { createAnniversaryRunner } from "@/app/anniversary-runner.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { MAX_BLOCKS, SOCIAL_ACTIONS, directMessageScope } from "@/domain/social/social-types.ts";
import { ME, OTHER, buttonInteraction, commandInteraction, createContext, isEphemeral, user } from "../../../support/fakes.ts";
import { buttonsOf, textOf } from "../../../support/panel-text.ts";

type Context = ReturnType<typeof createContext>["context"];
type Options = Parameters<typeof commandInteraction>[0];

const other = user(OTHER, "Autre");
const THIRD = "333";
const hug = interactCommands.find((command) => command.definition.name === "hug")!;

async function run(command: { execute: (...args: never[]) => Promise<void> }, context: Context, options: Options = {}, role = "member") {
  const interaction = commandInteraction(options);

  await (command.execute as (...args: unknown[]) => Promise<void>)(interaction.fake, context, { role });

  return interaction.calls;
}

// ------------------------------------------------------------------ compteurs donnés, stats et classement

test("une interaction compte pour la cible (reçu) et pour celui qui la fait (donné) ; sans cible, rien n'est donné", async () => {
  const { context } = createContext();
  const service = context.socialService;

  await service.interact("guild", ME, OTHER, "hug");
  await service.interact("guild", ME, OTHER, "hug");
  await service.interact("guild", ME, null, "hug");

  expect(await service.counts("guild", OTHER)).toEqual({ received: { hug: 2 }, given: {} });
  expect(await service.counts("guild", ME)).toEqual({ received: {}, given: { hug: 2 } });
});

test("/social stats : reçu et fait par action, séparés par serveur et par conversation", async () => {
  const { context } = createContext();
  const service = context.socialService;

  await service.interact("guild", ME, OTHER, "hug");
  await service.interact("guild", OTHER, ME, "kiss");
  await service.interact(directMessageScope("c1"), ME, OTHER, "pat");

  const guildCalls = await run(socialStatsCommand, context);
  const guildText = textOf(guildCalls.replies[0]);

  expect(guildText).toContain("sur ce serveur");
  expect(guildText).toContain(messages.social.commands.stats.header(`<@${ME}>`, 1, 1));
  expect(guildText).toContain(messages.social.commands.stats.line("Câlin", 0, 1));
  expect(guildText).toContain(messages.social.commands.stats.line("Bisou", 1, 0));
  expect(guildText).not.toContain("Pat-pat");

  // Une conversation privée ne montre que ses propres compteurs, pour le membre demandé.
  const direct = await run(socialStatsCommand, context, { guildId: null, channelId: "c1", users: { member: other } });

  expect(textOf(direct.replies[0])).toContain("dans cette conversation");
  expect(textOf(direct.replies[0])).toContain(messages.social.commands.stats.line("Pat-pat", 1, 0));
  expect(textOf(direct.replies[0])).not.toContain("Câlin");

  const empty = await run(socialStatsCommand, context, { guildId: null, channelId: "c2" });
  expect(textOf(empty.replies[0])).toContain(messages.social.commands.stats.none(`<@${ME}>`));
});

test("/social top : les plus hauts d'abord, reçus ou faits, toutes actions ou une seule, par portée", async () => {
  const { context } = createContext();
  const service = context.socialService;

  await service.interact("guild", ME, OTHER, "hug");
  await service.interact("guild", ME, OTHER, "hug");
  await service.interact("guild", OTHER, ME, "kiss");
  await service.interact("guild", THIRD, OTHER, "kiss");
  await service.interact("autre-serveur", ME, THIRD, "hug");

  const received = textOf((await run(socialTopCommand, context)).replies[0]);

  expect(received).toContain(messages.social.commands.top.line(1, `<@${OTHER}>`, 3));
  expect(received).toContain(messages.social.commands.top.line(2, `<@${ME}>`, 1));
  expect(received).not.toContain(`<@${THIRD}> :`);

  const given = textOf((await run(socialTopCommand, context, { strings: { type: "given" } })).replies[0]);

  expect(given).toContain(messages.social.commands.top.line(1, `<@${ME}>`, 2));
  expect(given).toContain("Interactions faites");

  const kisses = textOf((await run(socialTopCommand, context, { strings: { action: "kiss" } })).replies[0]);

  expect(kisses).toContain(messages.social.commands.top.line(1, `<@${ME}>`, 1));
  expect(kisses).toContain("Bisou");

  const none = textOf((await run(socialTopCommand, context, { guildId: null, channelId: "c9" })).replies[0]);
  expect(none).toContain(messages.social.commands.top.none);
});

test("chaque action a un nom court et un choix de classement valide", () => {
  for (const action of SOCIAL_ACTIONS) {
    const name = messages.social.actionNames[action];

    expect(name.length, action).toBeGreaterThan(0);
    expect(name.length, action).toBeLessThanOrEqual(100);
  }

  expect(Object.keys(messages.social.actionNames).sort()).toEqual([...SOCIAL_ACTIONS].sort());
});

// ------------------------------------------------------------------ vie privée

test("/social privacy : refuser les interactions protège partout, en serveur comme en message privé ; on peut encore en faire", async () => {
  const { context, gifs } = createContext();

  const state = await run(privacyCommand, context, { as: other });
  expect(textOf(state.replies[0])).toContain(messages.social.commands.privacy.open);

  const closed = await run(privacyCommand, context, { as: other, booleans: { allow: false } });
  expect(isEphemeral(closed.replies[0])).toBe(true);
  expect(textOf(closed.replies[0])).toContain(messages.social.commands.privacy.nowClosed);
  expect(textOf((await run(privacyCommand, context, { as: other })).replies[0])).toContain(messages.social.commands.privacy.closed);

  for (const options of [{}, { guildId: null, channelId: "c1" }]) {
    const calls = await run(hug, context, { ...options, users: { member: other } });

    expect(isEphemeral(calls.replies[0])).toBe(true);
    expect(textOf(calls.replies[0])).toContain(messages.social.interact.declined);
    expect(calls.edits).toHaveLength(0);
  }

  expect(gifs.asked).toEqual([]);
  expect(await context.socialService.counts("guild", OTHER)).toEqual({ received: {}, given: {} });

  // Celui qui s'est protégé peut faire des interactions aux autres.
  const outgoing = await run(hug, context, { as: other, users: { member: user(ME, "Moi") } });
  expect(outgoing.edits).toHaveLength(1);

  await run(privacyCommand, context, { as: other, booleans: { allow: true } });
  expect((await run(hug, context, { users: { member: other } })).edits).toHaveLength(1);
});

test("/social block : la personne ne peut plus viser (interactions, mariage), sans le savoir ; débloquer rétablit", async () => {
  const { context } = createContext();

  const done = await run(blockCommand, context, { as: other, users: { member: user(ME, "Moi") } });
  expect(isEphemeral(done.replies[0])).toBe(true);
  expect(textOf(done.replies[0])).toContain(messages.social.commands.block.done(`<@${ME}>`));
  expect(textOf((await run(blockCommand, context, { as: other, users: { member: user(ME, "Moi") } })).replies[0])).toContain(
    messages.social.commands.block.already(`<@${ME}>`),
  );

  // Le message est celui d'un simple refus : rien ne révèle le blocage.
  const refused = await run(hug, context, { users: { member: other } });
  expect(textOf(refused.replies[0])).toContain(messages.social.interact.declined);
  expect(refused.edits).toHaveLength(0);

  const proposal = await run(proposeCommand, context, { users: { member: other } });
  expect(isEphemeral(proposal.replies[0])).toBe(true);
  expect(textOf(proposal.replies[0])).toContain(messages.social.interact.declined);

  // Dans l'autre sens, rien n'est bloqué : celui qui a bloqué peut viser.
  expect((await run(hug, context, { as: other, users: { member: user(ME, "Moi") } })).edits).toHaveLength(1);

  // Les autres personnes ne sont pas concernées.
  expect((await run(hug, context, { users: { member: user(THIRD, "Tiers") } })).edits).toHaveLength(1);

  const listed = await run(blockedCommand, context, { as: other });
  expect(isEphemeral(listed.replies[0])).toBe(true);
  expect(textOf(listed.replies[0])).toContain(`<@${ME}>`);

  const removed = await run(unblockCommand, context, { as: other, users: { member: user(ME, "Moi") } });
  expect(textOf(removed.replies[0])).toContain(messages.social.commands.unblock.done(`<@${ME}>`));
  expect(textOf((await run(unblockCommand, context, { as: other, users: { member: user(ME, "Moi") } })).replies[0])).toContain(
    messages.social.commands.unblock.notBlocked(`<@${ME}>`),
  );
  expect((await run(hug, context, { users: { member: other } })).edits).toHaveLength(1);
  expect(textOf((await run(blockedCommand, context, { as: other })).replies[0])).toContain(messages.social.commands.blocked.none);
});

test("/social block : pas soi-même, pas un bot, pas plus de 100 personnes", async () => {
  const { context } = createContext();

  const self = await run(blockCommand, context, { users: { member: user(ME, "Moi") } });
  expect(textOf(self.replies[0])).toContain(messages.social.commands.block.self);

  const bot = await run(blockCommand, context, { users: { member: { ...other, bot: true } } });
  expect(textOf(bot.replies[0])).toContain(messages.social.commands.block.bot);

  for (let index = 0; index < MAX_BLOCKS; index += 1) {
    await context.socialService.block(ME, `blocked-${index}`);
  }

  const full = await run(blockCommand, context, { users: { member: other } });
  expect(textOf(full.replies[0])).toContain(messages.social.commands.block.limit(MAX_BLOCKS));
  await expect(context.socialService.block(ME, other.id)).rejects.toBeInstanceOf(SocialError);
  // Bloquer à nouveau quelqu'un qui l'est déjà reste possible (rien ne change).
  expect(await context.socialService.block(ME, "blocked-0")).toBe(false);
});

test("« Rendre » respecte le refus de l'auteur d'origine (il peut s'être protégé entre-temps)", async () => {
  const { context } = createContext();
  const sent = await run(hug, context, { users: { member: other } });
  const id = buttonsOf(sent.edits[0])[0]!.custom_id!;

  await context.socialService.setOptedOut(ME, true);

  const { interactComponents } = await import("@/discord/components/interact.ts");
  const click = buttonInteraction({ as: other });
  await interactComponents.handle(click.fake, context, parseId(id)!, { role: "member" });

  expect(click.calls.edits).toHaveLength(0);
  expect(textOf(click.calls.replies[0])).toContain(messages.social.interact.declined);
});

test("/me forget efface aussi les compteurs donnés, le refus et les blocages du membre, pas ceux des autres", async () => {
  const { context } = createContext();
  const service = context.socialService;

  await service.interact("guild", ME, OTHER, "hug");
  await service.interact(directMessageScope("c1"), ME, OTHER, "hug");
  await service.setOptedOut(ME, true);
  await service.block(ME, THIRD);
  await service.block(OTHER, THIRD);
  await service.setOptedOut(OTHER, true);

  const confirm = buttonInteraction({});
  await forgetComponents.handle(confirm.fake, context, parseId(`fg:confirm:${ME}`)!, { role: "member" });

  expect((await service.counts("guild", ME)).given).toEqual({});
  expect((await service.counts(directMessageScope("c1"), ME)).given).toEqual({});
  expect(await service.isOptedOut(ME)).toBe(false);
  expect(await service.blockedBy(ME)).toEqual([]);
  // Ce que les autres ont reçu ou réglé ne bouge pas.
  expect((await service.counts("guild", OTHER)).received).toEqual({ hug: 1 });
  expect(await service.isOptedOut(OTHER)).toBe(true);
  expect(await service.blockedBy(OTHER)).toEqual([THIRD]);
});

// ------------------------------------------------------------------ mariage hors serveur

test("/marry fonctionne en message privé : demande, acceptation, statut avec anniversaire, sans réglage de serveur", async () => {
  const { context, socialStore, socialService } = createContext();

  // Les réglages d'un serveur (mariage fermé) ne s'appliquent pas à une conversation privée.
  socialStore.setSettings("guild", { marriageEnabled: false });

  const proposed = await run(proposeCommand, context, { guildId: null, channelId: "c1", users: { member: other } });
  expect(proposed.edits).toHaveLength(1);
  expect(textOf(proposed.edits[0])).toContain(messages.social.marry.propose.text(`<@${ME}>`, `<@${OTHER}>`));

  const [accept] = buttonsOf(proposed.edits[0]);
  const click = buttonInteraction({ as: other, guildId: null, channelId: "c1" });
  await marryComponents.handle(click.fake, context, parseId(accept!.custom_id!)!, { role: "member" });

  expect(textOf(click.calls.edits[0])).toContain(messages.social.marry.accepted.text(`<@${ME}>`, `<@${OTHER}>`));
  expect(await socialService.marriageOf(ME)).toMatchObject({ memberA: ME, memberB: OTHER });

  // Le mariage est global : le statut se lit aussi depuis un serveur dont le mariage est fermé.
  const status = await run(statusCommand, context, { guildId: null, channelId: "c1" });
  expect(textOf(status.replies[0])).toContain(`<@${ME}> est marié à <@${OTHER}>`);
  expect(textOf(status.replies[0])).toContain("Premier anniversaire le");

  const closed = await run(statusCommand, context);
  expect(isEphemeral(closed.replies[0])).toBe(true);
  expect(textOf(closed.replies[0])).toContain(messages.social.marry.marriageDisabled);
});

// ------------------------------------------------------------------ aide

test("/bot help : en message privé seulement les groupes ouverts hors serveur ; sur un serveur, selon le rôle", async () => {
  const { context } = createContext();
  const direct = textOf((await run(helpCommand, context, { guildId: null, channelId: "c1" })).replies[0]);

  for (const group of groups) {
    expect(direct.includes(`**/${group.name}**`), group.name).toBe(group.directMessages === true);
  }

  expect(direct).toContain("En message privé, seules");

  const member = textOf((await run(helpCommand, context)).replies[0]);

  expect(member).toContain("**/economy**");
  expect(member).toContain("`/interact`");
  // Un membre ne voit pas les commandes réservées : ni /mod, ni /server health.
  expect(member).not.toContain("**/mod**");
  expect(member).not.toContain("health");

  const owner = textOf((await run(helpCommand, context, {}, "owner")).replies[0]);

  expect(owner).toContain("**/mod**");
  expect(owner).toContain("health");

  // L'aide est privée.
  expect(isEphemeral((await run(helpCommand, context)).replies[0])).toBe(true);
});

// ------------------------------------------------------------------ anniversaire

test("les anniversaires : souhaités une seule fois par an, retentés après un échec, jamais en avance", async () => {
  const { context, socialStore } = createContext();
  const wedding = await socialStore.marry(ME, OTHER, new Date("2024-03-04T18:30:00Z"));
  const notified: string[] = [];
  let failing = true;
  const runAt = (iso: string) =>
    createAnniversaryRunner({
      socialService: context.socialService,
      now: () => new Date(iso),
      notify: async ({ marriage, years }) => {
        if (failing) {
          throw new Error("down");
        }

        notified.push(`${marriage.id}:${years}`);
      },
    })();

  expect(await runAt("2026-03-03T10:00:00Z")).toBe(0);
  // Un échec ne marque rien : le passage suivant réessaie.
  expect(await runAt("2026-03-04T10:00:00Z")).toBe(0);

  failing = false;
  expect(await runAt("2026-03-04T11:00:00Z")).toBe(1);
  expect(notified).toEqual([`${wedding.id}:2`]);
  // Pas deux fois la même année, même les jours suivants.
  expect(await runAt("2026-03-05T11:00:00Z")).toBe(0);
  // L'année suivante, oui.
  expect(await runAt("2027-03-04T11:00:00Z")).toBe(1);
  expect(notified).toEqual([`${wedding.id}:2`, `${wedding.id}:3`]);
});
