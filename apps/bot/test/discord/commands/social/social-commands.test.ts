import { expect, test } from "bun:test";

import type { SceneInput } from "@sakutina/native";

import { createEmbedLibrary } from "@/app/embed-library.ts";
import { cardCommand } from "@/discord/commands/profile/card.ts";
import { interactCommands } from "@/discord/commands/interact/interact.ts";
import { divorceCommand } from "@/discord/commands/marry/divorce.ts";
import { proposeCommand } from "@/discord/commands/marry/propose.ts";
import { statusCommand } from "@/discord/commands/marry/status.ts";
import { parseId } from "@/discord/components/custom-id.ts";
import { forgetComponents } from "@/discord/components/forget.ts";
import { interactComponents } from "@/discord/components/interact.ts";
import { marryComponents } from "@/discord/components/marry.ts";
import { messages } from "@/discord/messages.ts";
import { SOCIAL_ACTIONS, directMessageScope, type SocialAction } from "@/domain/social/social-types.ts";
import { ME, OTHER, buttonInteraction, commandInteraction, createContext, isEphemeral, user, type Sent } from "../../../support/fakes.ts";
import { buttonsOf, nodesOf, textOf } from "../../../support/panel-text.ts";

type Context = ReturnType<typeof createContext>["context"];

const interactOf = (action: SocialAction) => interactCommands.find((command) => command.definition.name === action)!;
const mentionsOf = (sent: Sent | undefined) => (sent as { allowedMentions?: { users?: string[] } } | undefined)?.allowedMentions?.users;
const galleryUrls = (sent: Sent | undefined) => nodesOf(sent).flatMap((node) => (node.items ?? []).map((item) => item.media?.url));
const marryUser = user(OTHER, "Autre");
const THIRD = "333";

async function run(command: (typeof interactCommands)[number], context: Context, options: Parameters<typeof commandInteraction>[0] = {}) {
  const interaction = commandInteraction(options);

  await command.execute(interaction.fake, context, { role: "member" });

  return interaction.calls;
}

test("/interact : texte avec les deux membres, compteur de la cible, GIF et bouton « rendre » réservé à la cible", async () => {
  const { context } = createContext();
  const calls = await run(interactOf("hug"), context, { users: { member: marryUser } });

  // La réponse est différée (le GIF vient d'un service externe) puis publique.
  expect(calls.replies).toHaveLength(0);
  expect(calls.edits).toHaveLength(1);
  expect(isEphemeral(calls.edits[0])).toBe(false);
  expect(textOf(calls.edits[0])).toContain(`<@${ME}> fait un câlin à <@${OTHER}>.`);
  expect(textOf(calls.edits[0])).toContain(messages.social.interact.received(`<@${OTHER}>`, 1));
  expect(textOf(calls.edits[0])).toContain("Anime : Test Anime");
  expect(galleryUrls(calls.edits[0])).toEqual(["https://nekos.example/hug.gif"]);
  // Seule la cible est notifiée.
  expect(mentionsOf(calls.edits[0])).toEqual([OTHER]);

  const [back] = buttonsOf(calls.edits[0]);
  expect(back!.label).toBe("Rendre le câlin");
  expect(parseId(back!.custom_id!)).toMatchObject({
    namespace: "ia",
    action: "back",
    ownerId: OTHER,
    args: [ME, "hug", expect.any(String)],
  });
});

test("/interact sans cible : ni compteur, ni bouton", async () => {
  const { context } = createContext();
  const calls = await run(interactOf("pat"), context);

  expect(textOf(calls.edits[0])).toContain(`<@${ME}> veut des pat-pats !`);
  expect(textOf(calls.edits[0])).not.toContain("reçoit");
  expect(buttonsOf(calls.edits[0])).toHaveLength(0);
  expect(mentionsOf(calls.edits[0])).toEqual([]);
});

test("/interact : soi-même, un bot, une action ou un module fermé sont refusés en privé, sans rien compter ni appeler nekos.best", async () => {
  const { context, socialStore, gifs } = createContext();

  const self = await run(interactOf("hug"), context, { users: { member: user(ME, "Moi") } });
  expect(isEphemeral(self.replies[0])).toBe(true);
  expect(textOf(self.replies[0])).toContain(messages.social.interact.self);

  const bot = await run(interactOf("hug"), context, { users: { member: { ...marryUser, bot: true } } });
  expect(isEphemeral(bot.replies[0])).toBe(true);
  expect(textOf(bot.replies[0])).toContain(messages.social.interact.bot);

  socialStore.setActionEnabled("guild", "bite", false);
  const closed = await run(interactOf("bite"), context, { users: { member: marryUser } });
  expect(isEphemeral(closed.replies[0])).toBe(true);
  expect(textOf(closed.replies[0])).toContain(messages.social.interact.actionDisabled);
  expect(closed.edits).toHaveLength(0);

  socialStore.setSettings("guild", { enabled: false });
  const off = await run(interactOf("hug"), context, { users: { member: marryUser } });
  expect(textOf(off.replies[0])).toContain(messages.social.interact.moduleDisabled);

  expect(gifs.asked).toEqual([]);
  expect(await socialStore.increment("guild", OTHER, "hug")).toBe(1);
});

test("chaque action a ses textes : seul, avec une cible, en retour, et un bouton qui tient dans Discord", async () => {
  const { context } = createContext();

  for (const action of SOCIAL_ACTIONS) {
    const text = messages.social.actions[action];

    expect(text.description.length, action).toBeLessThanOrEqual(100);
    expect(text.alone("A")).toContain("A");
    expect(text.to("A", "B")).toMatch(/A.*B/);
    expect(text.back("A", "B")).toMatch(/A.*B/);
    expect(text.button.length, action).toBeLessThanOrEqual(80);

    const calls = await run(interactOf(action), context, { users: { member: marryUser } });

    expect(textOf(calls.edits[0]), action).toContain(text.to(`<@${ME}>`, `<@${OTHER}>`));
    expect(buttonsOf(calls.edits[0])[0]!.label, action).toBe(text.button);
  }
});

test("« Rendre » : la cible répond, son action est comptée pour l'auteur, le bouton disparaît", async () => {
  const { context, socialStore } = createContext();
  const sent = await run(interactOf("kiss"), context, { users: { member: marryUser } });
  const id = buttonsOf(sent.edits[0])[0]!.custom_id!;

  const click = buttonInteraction({ as: marryUser });
  await interactComponents.handle(click.fake, context, parseId(id)!, { role: "member" });

  expect(click.calls.edits).toHaveLength(1);
  expect(textOf(click.calls.edits[0])).toContain(`<@${OTHER}> rend son bisou à <@${ME}>.`);
  expect(textOf(click.calls.edits[0])).toContain(messages.social.interact.received(`<@${ME}>`, 1));
  expect(buttonsOf(click.calls.edits[0])).toHaveLength(0);
  expect(mentionsOf(click.calls.edits[0])).toEqual([ME]);
  // Le compteur de l'auteur est à 1 : le suivant donne 2.
  expect(await socialService(context).interact("guild", OTHER, ME, "kiss")).toMatchObject({ count: 2 });
  expect(await socialStore.increment("guild", OTHER, "kiss")).toBe(2);
});

const socialService = (context: Context) => context.socialService;

test("« Rendre » expire au bout de 10 minutes, et un module fermé entre-temps le refuse", async () => {
  const { context, socialStore } = createContext();
  const issued = Math.floor(Date.now() / 1_000);
  const press = async (seconds: number) => {
    const click = buttonInteraction({ as: marryUser });

    await interactComponents.handle(click.fake, context, parseId(`ia:back:${OTHER}:${ME}:hug:${seconds}`)!, { role: "member" });

    return click.calls;
  };

  const late = await press(issued - 601);
  expect(isEphemeral(late.replies[0])).toBe(true);
  expect(textOf(late.replies[0])).toContain(messages.social.interact.expired);
  expect(late.edits).toHaveLength(0);

  const fresh = await press(issued - 599);
  expect(fresh.edits).toHaveLength(1);

  socialStore.setActionEnabled("guild", "hug", false);
  const closed = await press(issued);
  expect(isEphemeral(closed.replies[0])).toBe(true);
  expect(closed.edits).toHaveLength(0);

  // Un identifiant mal formé est ignoré sans réponse ni erreur.
  const garbage = buttonInteraction({ as: marryUser });
  await interactComponents.handle(garbage.fake, context, parseId(`ia:back:${OTHER}:${ME}:slap:${issued}`)!, { role: "member" });
  await interactComponents.handle(garbage.fake, context, parseId(`ia:back:${OTHER}:${ME}:hug:abc`)!, { role: "member" });
  expect(garbage.calls.replies).toHaveLength(0);
  expect(garbage.calls.edits).toHaveLength(0);
});

// ------------------------------------------------------------------ messages privés

const dm = (channelId: string) => directMessageScope(channelId);

test("en message privé : compteur par conversation, séparé de celui des serveurs, et aucun réglage de serveur n'y joue", async () => {
  const { context, socialStore, gifs } = createContext();

  // Les réglages d'un serveur ne s'appliquent pas à une conversation privée.
  socialStore.setSettings("guild", { enabled: false, customGifsOnly: true });
  socialStore.setActionEnabled("guild", "hug", false);
  socialStore.addGif("guild", "hug", "https://serveur.example/hug.gif");

  const service = context.socialService;

  expect(await service.interact(dm("c1"), ME, OTHER, "hug")).toMatchObject({ count: 1, gif: { url: "https://nekos.example/hug.gif" } });
  expect(await service.interact(dm("c1"), ME, OTHER, "hug")).toMatchObject({ count: 2 });
  expect(await service.interact(dm("c1"), OTHER, ME, "hug")).toMatchObject({ count: 1 });
  expect(await service.interact(dm("c2"), ME, OTHER, "hug")).toMatchObject({ count: 1 });
  // Le serveur garde ses propres compteurs (il est fermé : on passe par le magasin).
  expect(await socialStore.increment("guild", OTHER, "hug")).toBe(1);
  expect(gifs.asked).toEqual(["hug", "hug", "hug", "hug"]);

  await expect(service.interact(dm("c1"), ME, ME, "hug")).rejects.toMatchObject({ code: "self" });
});

test("/me forget efface aussi les compteurs des conversations privées du membre, pas ceux des autres", async () => {
  const { context, socialStore } = createContext();

  await socialStore.increment(dm("c1"), ME, "hug");
  await socialStore.increment(dm("c2"), ME, "pat");
  await socialStore.increment(dm("c1"), OTHER, "hug");
  await socialStore.increment("guild", ME, "hug");

  const confirm = buttonInteraction({});
  await forgetComponents.handle(confirm.fake, context, parseId(`fg:confirm:${ME}`)!, { role: "member" });

  expect(await socialStore.increment(dm("c1"), ME, "hug")).toBe(1);
  expect(await socialStore.increment(dm("c2"), ME, "pat")).toBe(1);
  expect(await socialStore.increment(dm("c1"), OTHER, "hug")).toBe(2);
});

test("« Rendre » fonctionne en message privé : compteur de la conversation, bouton remplacé", async () => {
  const { context } = createContext();
  const sent = await run(interactOf("kiss"), context, { users: { member: marryUser }, guildId: null, channelId: "c1" });

  expect(textOf(sent.edits[0])).toContain(messages.social.actions.kiss.to(`<@${ME}>`, `<@${OTHER}>`));

  const click = buttonInteraction({ as: marryUser, guildId: null, channelId: "c1" });
  await interactComponents.handle(click.fake, context, parseId(buttonsOf(sent.edits[0])[0]!.custom_id!)!, { role: "member" });

  expect(click.calls.edits).toHaveLength(1);
  expect(textOf(click.calls.edits[0])).toContain(messages.social.interact.received(`<@${ME}>`, 1, true));
  expect(await context.socialService.interact(dm("c1"), OTHER, ME, "kiss")).toMatchObject({ count: 2 });
});

// ------------------------------------------------------------------ mariage

async function propose(context: Context, as = user(ME, "Moi"), target = marryUser) {
  return run(proposeCommand, context, { users: { member: target }, as });
}

test("/marry propose : demande publique avec Accepter et Refuser réservés à la personne demandée", async () => {
  const { context } = createContext();
  const calls = await propose(context);

  expect(calls.edits).toHaveLength(1);
  expect(textOf(calls.edits[0])).toContain(messages.social.marry.propose.text(`<@${ME}>`, `<@${OTHER}>`));
  expect(mentionsOf(calls.edits[0])).toEqual([OTHER]);
  expect(galleryUrls(calls.edits[0])).toEqual(["https://nekos.example/hug.gif"]);

  const [accept, decline] = buttonsOf(calls.edits[0]);
  expect([accept!.label, decline!.label]).toEqual(["Accepter", "Refuser"]);
  expect(parseId(accept!.custom_id!)).toMatchObject({ namespace: "mr", action: "accept", ownerId: OTHER, args: [ME, expect.any(String)] });
  expect(parseId(decline!.custom_id!)).toMatchObject({ action: "decline", ownerId: OTHER });
});

test("/marry propose : refusé en privé pour soi-même, un bot, un membre déjà marié ou un mariage fermé", async () => {
  const { context, socialStore } = createContext();
  const refused = (calls: Awaited<ReturnType<typeof propose>>, text: string) => {
    expect(isEphemeral(calls.replies[0])).toBe(true);
    expect(textOf(calls.replies[0])).toContain(text);
    expect(calls.edits).toHaveLength(0);
  };

  refused(await propose(context, user(ME, "Moi"), user(ME, "Moi")), messages.social.interact.self);
  refused(await propose(context, user(ME, "Moi"), { ...marryUser, bot: true }), messages.social.marry.bot);

  await socialStore.marry(THIRD, "444", new Date());
  refused(await propose(context, user(ME, "Moi"), user(THIRD, "Tiers")), messages.social.marry.targetMarried(`<@${THIRD}>`));
  refused(await propose(context, user(THIRD, "Tiers")), messages.social.marry.alreadyMarried);

  socialStore.setSettings("guild", { marriageEnabled: false });
  refused(await propose(context), messages.social.marry.marriageDisabled);
  socialStore.setSettings("guild", { marriageEnabled: true, enabled: false });
  refused(await propose(context), messages.social.interact.moduleDisabled);
});

async function proposalButtons(context: Context, issuedOffset = 0) {
  const calls = await propose(context);
  const [accept, decline] = buttonsOf(calls.edits[0]);
  const shift = (id: string) => id.replace(/:(\d+)$/, (_, seconds: string) => `:${Number(seconds) + issuedOffset}`);

  return { accept: shift(accept!.custom_id!), decline: shift(decline!.custom_id!) };
}

const click = async (context: Context, id: string, as = marryUser) => {
  const interaction = buttonInteraction({ as });

  await marryComponents.handle(interaction.fake, context, parseId(id)!, { role: "member" });

  return interaction.calls;
};

test("accepter : le mariage est écrit, le message est remplacé par les félicitations (sans boutons)", async () => {
  const { context, socialService } = createContext();
  const { accept } = await proposalButtons(context);
  const calls = await click(context, accept);

  expect(calls.edits).toHaveLength(1);
  expect(textOf(calls.edits[0])).toContain(messages.social.marry.accepted.text(`<@${ME}>`, `<@${OTHER}>`));
  expect(textOf(calls.edits[0])).toContain("10 %");
  expect(buttonsOf(calls.edits[0])).toHaveLength(0);
  expect(mentionsOf(calls.edits[0])).toEqual([ME]);
  expect(await socialService.marriageOf(ME)).toMatchObject({ memberA: ME, memberB: OTHER });
});

test("refuser : rien n'est écrit, le message est remplacé sur place", async () => {
  const { context, socialService } = createContext();
  const { decline } = await proposalButtons(context);
  const calls = await click(context, decline);

  expect(calls.updates).toHaveLength(1);
  expect(textOf(calls.updates[0])).toContain(messages.social.marry.declined.text(`<@${OTHER}>`));
  expect(buttonsOf(calls.updates[0])).toHaveLength(0);
  expect(await socialService.marriageOf(ME)).toBeNull();
});

test("une demande expire au bout de 5 minutes : plus de mariage possible", async () => {
  const { context, socialService } = createContext();
  const { accept, decline } = await proposalButtons(context, -301);

  const late = await click(context, accept);
  expect(textOf(late.updates[0])).toContain(messages.social.marry.expired.text);
  expect(buttonsOf(late.updates[0])).toHaveLength(0);
  expect((await click(context, decline)).updates).toHaveLength(1);
  expect(await socialService.marriageOf(ME)).toBeNull();
});

test("accepter alors que l'un des deux s'est marié entre-temps : refus, aucun mariage de plus", async () => {
  const { context, socialStore, socialService } = createContext();
  const { accept } = await proposalButtons(context);

  // L'auteur de la demande s'est marié ailleurs entre-temps.
  await socialStore.marry(ME, THIRD, new Date());
  let calls = await click(context, accept);
  expect(textOf(calls.edits[0])).toContain(messages.social.marry.targetMarried(`<@${ME}>`));
  expect(await socialService.marriageOf(OTHER)).toBeNull();

  // Celui qui accepte s'est marié ailleurs entre-temps.
  await socialService.divorce(ME);
  await socialStore.marry(OTHER, "444", new Date());
  calls = await click(context, accept);
  expect(textOf(calls.edits[0])).toContain(messages.social.marry.alreadyMarried);
  expect((await socialService.marriageOf(OTHER))!.memberB).toBe("444");
});

test("/marry status : célibataire, marié (global), mariage fermé", async () => {
  const { context, socialStore } = createContext();
  const status = async (member?: typeof marryUser) => run(statusCommand, context, member ? { users: { member } } : {});

  expect(textOf((await status()).replies[0])).toContain(messages.social.marry.status.single(`<@${ME}>`));

  await socialStore.marry(ME, OTHER, new Date("2026-03-04T00:00:00Z"));
  const married = await status(marryUser);
  expect(textOf(married.replies[0])).toContain(
    `<@${OTHER}> est marié à <@${ME}> depuis le <t:${Math.floor(Date.parse("2026-03-04T00:00:00Z") / 1_000)}:D>`,
  );

  socialStore.setSettings("guild", { marriageEnabled: false });
  const closed = await status();
  expect(isEphemeral(closed.replies[0])).toBe(true);
  expect(textOf(closed.replies[0])).toContain(messages.social.marry.marriageDisabled);
});

test("/marry divorce : l'un des deux seulement, même si le mariage est fermé sur ce serveur", async () => {
  const { context, socialStore, socialService } = createContext();

  const single = await run(divorceCommand, context);
  expect(isEphemeral(single.replies[0])).toBe(true);
  expect(textOf(single.replies[0])).toContain(messages.social.marry.divorce.notMarried);

  await socialStore.marry(ME, OTHER, new Date());
  socialStore.setSettings("guild", { marriageEnabled: false });

  const stranger = await run(divorceCommand, context, { as: user(THIRD, "Tiers") });
  expect(isEphemeral(stranger.replies[0])).toBe(true);
  expect(await socialService.marriageOf(ME)).not.toBeNull();

  const calls = await run(divorceCommand, context, { as: marryUser });
  expect(textOf(calls.replies[0])).toContain(messages.social.marry.divorce.text(`<@${OTHER}>`, `<@${ME}>`));
  expect(isEphemeral(calls.replies[0])).toBe(false);
  expect(await socialService.marriageOf(ME)).toBeNull();
});

test("/me forget efface les compteurs d'interactions et le mariage du membre, pas ceux des autres", async () => {
  const { context, socialStore, socialService } = createContext();

  await socialStore.increment("guild", ME, "hug");
  await socialStore.increment("guild", OTHER, "hug");
  await socialStore.marry(ME, OTHER, new Date());

  const confirm = buttonInteraction({});
  await forgetComponents.handle(confirm.fake, context, parseId(`fg:confirm:${ME}`)!, { role: "member" });

  expect(await socialService.marriageOf(ME)).toBeNull();
  expect(await socialService.marriageOf(OTHER)).toBeNull();
  expect(await socialStore.increment("guild", ME, "hug")).toBe(1);
  expect(await socialStore.increment("guild", OTHER, "hug")).toBe(2);
});

test("/me card : le conjoint s'affiche quand le membre est marié et que le mariage est ouvert", async () => {
  const { context, socialStore } = createContext();
  const scenes: SceneInput[] = [];
  const member = {
    id: ME,
    displayName: "Moi",
    joinedAt: null,
    user: { username: "moi", createdAt: new Date("2020-01-01"), fetch: async () => ({ bannerURL: () => null }) },
    roles: { highest: { id: "guild", name: "@everyone" } },
    displayAvatarURL: () => "",
    client: { users: { fetch: async (id: string) => user(id, `Membre ${id}`) } },
    guild: {
      id: "guild",
      name: "Serveur",
      memberCount: 3,
      iconURL: () => null,
      members: { fetch: async () => Promise.reject(new Error("unknown")) },
    },
  };
  const withRenderer = {
    ...context,
    sceneRenderer: {
      render: async (scene: SceneInput) => {
        scenes.push(scene);

        return new Uint8Array([1]);
      },
    },
    embedLibrary: createEmbedLibrary({ revalidate: false }),
    fontLoader: { load: async () => ({}) },
  } as unknown as Context;
  const card = async () => {
    const interaction = commandInteraction({ guild: { members: { fetch: async () => member } } });

    await cardCommand.execute(interaction.fake, withRenderer, { role: "member" });

    return interaction.calls;
  };
  const texts = () => scenes.at(-1)!.layers.flatMap((layer) => (layer.kind === "text" ? [layer.text] : []));

  const calls = await card();
  expect(calls.edits).toHaveLength(1);
  expect(texts()).toContain("Moi");
  expect(texts().some((text) => text?.startsWith("Partenaire"))).toBe(false);

  await socialStore.marry(ME, OTHER, new Date());
  await card();
  expect(texts()).toContain(`Partenaire : Membre ${OTHER}`);

  socialStore.setSettings("guild", { marriageEnabled: false });
  await card();
  expect(texts().some((text) => text?.startsWith("Partenaire"))).toBe(false);
});

test("/me card : sans moteur d'images, la commande répond qu'elle est indisponible", async () => {
  const { context } = createContext();
  const interaction = commandInteraction({});

  await cardCommand.execute(interaction.fake, { ...context, sceneRenderer: null } as unknown as Context, { role: "member" });

  expect(interaction.calls.replies).toHaveLength(1);
  expect(isEphemeral(interaction.calls.replies[0])).toBe(true);
  expect(textOf(interaction.calls.replies[0])).toContain(messages.card.unavailable);
});
