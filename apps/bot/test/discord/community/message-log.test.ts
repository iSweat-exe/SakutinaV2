import { Collection } from "discord.js";
import { afterEach, expect, test } from "bun:test";

import { excerpt, logBulkDelete, logDelete, logEdit, rememberMessage } from "@/discord/community/message-log.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { DEFAULT_COMMUNITY_SETTINGS, type MessageLogSettings } from "@/domain/community/community-types.ts";
import { GUILD, createContext, type Sent } from "../../support/fakes.ts";
import { textOf } from "../../support/panel-text.ts";

const LOG = "journal";
const OPEN: MessageLogSettings = { ...DEFAULT_COMMUNITY_SETTINGS.messageLog, enabled: true, channelId: LOG };
const without = (...removed: string[]): MessageLogSettings => ({
  ...OPEN,
  events: OPEN.events.filter((event) => !removed.includes(event)),
});

/** Un serveur dont le salon du journal garde ce qu'on lui envoie dans `posted`. */
function world(settings: MessageLogSettings | null = OPEN) {
  const { context, communityStore } = createContext();
  const posted: Sent[] = [];
  const channel = { isSendable: () => true, send: async (payload: Sent) => void posted.push(payload) };
  const client = { guilds: { cache: new Map([[GUILD, { channels: { cache: new Map([[LOG, channel]]) } }]]) } };

  if (settings) {
    communityStore.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, messageLog: settings });
  }

  const message = (id: string, content: string, overrides: Record<string, unknown> = {}) => ({
    id,
    guildId: GUILD,
    channelId: "general",
    partial: false,
    author: { id: "aiko", bot: false },
    content,
    attachments: new Map<string, unknown>(),
    createdTimestamp: Date.now(),
    editedTimestamp: null,
    client,
    ...overrides,
  });

  return { context: context as HandlerContext, communityStore, posted, message };
}

const remember = (context: HandlerContext, message: unknown) => rememberMessage(context, message as never);

test("journal fermé : rien n'est gardé en mémoire ni publié", async () => {
  const { context, posted, message } = world(null);
  const sent = message("1", "bonjour");

  await remember(context, sent);
  await logDelete(context, sent as never);

  expect(context.messageCache.size).toBe(0);
  expect(posted).toEqual([]);
});

test("un message supprimé est publié avec son auteur et son contenu, puis oublié de la mémoire", async () => {
  const { context, posted, message } = world();
  const sent = message("1", "un secret de polichinelle");

  await remember(context, sent);
  expect(context.messageCache.size).toBe(1);

  // Discord ne renvoie plus que l'identifiant : tout vient de la mémoire du journal.
  await logDelete(context, message("1", "", { partial: true, author: null, content: null }) as never);

  expect(posted).toHaveLength(1);
  expect(textOf(posted[0])).toContain(messages.messageLog.deletedTitle);
  expect(textOf(posted[0])).toContain("<@aiko>");
  expect(textOf(posted[0])).toContain("<#general>");
  expect(textOf(posted[0])).toContain("> un secret de polichinelle");
  expect((posted[0] as { allowedMentions?: unknown }).allowedMentions).toEqual({ parse: [] });
  expect(context.messageCache.size).toBe(0);
});

test("un message supprimé que le journal ne connaît pas, et que Discord ne détaille pas, n'est pas publié", async () => {
  const { context, posted, message } = world();

  await logDelete(context, message("9", "", { partial: true, author: null }) as never);

  expect(posted).toEqual([]);
});

test("les bots, le salon du journal lui-même et les suppressions coupées par le panneau sont ignorés", async () => {
  const { context, posted, message } = world(without("message_delete"));

  await remember(context, message("1", "texte"));
  await logDelete(context, message("1", "texte") as never);
  expect(posted).toEqual([]);

  const open = world();
  await remember(open.context, open.message("2", "du bot", { author: { id: "robot", bot: true } }));
  // Les messages du bot sont gardés par le gestionnaire d'événement seulement hors bots : ici, la suppression est ignorée.
  await logDelete(open.context, open.message("2", "du bot", { author: { id: "robot", bot: true } }) as never);
  await logDelete(open.context, open.message("3", "dans le journal", { channelId: LOG }) as never);
  expect(open.posted).toEqual([]);
});

test("une modification est publiée avec l'avant et l'après ; un simple aperçu de lien ne l'est pas", async () => {
  const { context, posted, message } = world();

  await remember(context, message("1", "version un"));
  await logEdit(context, message("1", "version un") as never, message("1", "version deux", { editedTimestamp: Date.now() }) as never);

  expect(posted).toHaveLength(1);
  expect(textOf(posted[0])).toContain(messages.messageLog.editedTitle);
  expect(textOf(posted[0])).toContain("> version un");
  expect(textOf(posted[0])).toContain("> version deux");

  // Même texte (aperçu ajouté par Discord) : rien de plus.
  await logEdit(context, message("1", "version deux") as never, message("1", "version deux") as never);
  expect(posted).toHaveLength(1);

  // La mémoire suit : la suppression montre la dernière version.
  await logDelete(context, message("1", "", { partial: true, author: null }) as never);
  expect(textOf(posted[1])).toContain("> version deux");
});

test("une modification d'un message antérieur au journal est publiée avec « contenu indisponible » si Discord ne donne pas l'ancien texte", async () => {
  const { context, posted, message } = world();

  await logEdit(
    context,
    message("5", "", { partial: true, content: null }) as never,
    message("5", "nouveau texte", { editedTimestamp: Date.now() }) as never,
  );

  expect(posted).toHaveLength(1);
  expect(textOf(posted[0])).toContain(messages.messageLog.unknownContent);
  expect(textOf(posted[0])).toContain("> nouveau texte");

  // Sans date de modification et sans ancien texte, ce n'est qu'un aperçu : rien.
  await logEdit(
    context,
    message("6", "", { partial: true, content: null }) as never,
    message("6", "autre", { editedTimestamp: null }) as never,
  );
  expect(posted).toHaveLength(1);
});

test("modifications coupées par le panneau : pas de publication, mais la suppression garde la dernière version", async () => {
  const { context, posted, message } = world(without("message_edit"));

  await remember(context, message("1", "avant"));
  await logEdit(context, message("1", "avant") as never, message("1", "après", { editedTimestamp: Date.now() }) as never);
  expect(posted).toEqual([]);

  await logDelete(context, message("1", "", { partial: true, author: null }) as never);
  expect(textOf(posted[0])).toContain("> après");
});

test("une purge est publiée en un seul message : le nombre, puis un extrait de ce qu'on connaît", async () => {
  const { context, posted, message } = world();

  await remember(context, message("1", "premier"));
  await remember(context, message("2", "deuxième"));
  const deleted = new Collection<string, unknown>([
    ["1", message("1", "", { partial: true, author: null })],
    ["2", message("2", "", { partial: true, author: null })],
    ["3", message("3", "", { partial: true, author: null })],
  ]);

  await logBulkDelete(context, deleted as never);

  expect(posted).toHaveLength(1);
  expect(textOf(posted[0])).toContain(messages.messageLog.bulkTitle(3));
  expect(textOf(posted[0])).toContain("> premier");
  expect(textOf(posted[0])).toContain("> deuxième");
  expect(context.messageCache.size).toBe(0);
});

test("fermer le journal vide la mémoire du serveur au message suivant", async () => {
  const { context, communityStore, message } = world();

  await remember(context, message("1", "texte"));
  expect(context.messageCache.size).toBe(1);

  communityStore.configured.set(GUILD, { ...DEFAULT_COMMUNITY_SETTINGS, messageLog: { ...OPEN, enabled: false } });
  // Le cache des réglages dure quelques secondes : on le contourne avec un nouveau service sur le même stockage.
  const fresh = {
    ...context,
    communityService: new (context.communityService.constructor as new (store: unknown) => typeof context.communityService)(communityStore),
  };
  await remember(fresh as HandlerContext, message("2", "texte"));

  expect(context.messageCache.size).toBe(0);
});

test("l'extrait cite chaque ligne, coupe les longs textes et n'affiche jamais rien de vide", () => {
  expect(excerpt("a\nb")).toBe("> a\n> b");
  expect(excerpt("x".repeat(2_000)).length).toBeLessThan(1_000);
  expect(excerpt("   ")).toContain(messages.messageLog.noText);
});

// ------------------------------------------------------------------ pièces jointes

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

const attachment = (name: string, overrides: Record<string, unknown> = {}) => ({
  name,
  url: `https://cdn.discordapp.com/attachments/1/2/${name}`,
  size: 12,
  contentType: "image/png",
  ...overrides,
});

const withAttachments = (...list: ReturnType<typeof attachment>[]) => ({
  attachments: new Map(list.map((entry, index) => [String(index), entry])),
});

/** Fait répondre le « CDN » : `served` donne les octets par adresse ; les autres adresses répondent 404. */
function serve(served: Record<string, Uint8Array>) {
  const asked: string[] = [];
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    asked.push(url);

    return url in served ? new Response(served[url]) : new Response("", { status: 404 });
  }) as typeof fetch;

  return asked;
}

const sentFiles = (sent: Sent | undefined) => (sent as { files?: { name?: string; attachment?: Buffer }[] }).files ?? [];

test("un message supprimé avec une image est renvoyé avec l'image, qui s'affiche dans le panneau", async () => {
  const { context, posted, message } = world();
  const image = attachment("chat.png");
  serve({ [image.url]: new Uint8Array([1, 2, 3]) });
  const sent = message("1", "regardez", withAttachments(image));

  const { downloads } = await rememberMessage(context, sent as never);
  await downloads;
  await logDelete(context, message("1", "", { partial: true, author: null }) as never);

  expect(posted).toHaveLength(1);
  const [file] = sentFiles(posted[0]);
  expect(file?.name).toBe("1-chat.png");
  expect([...(file?.attachment as Buffer)]).toEqual([1, 2, 3]);
  expect(JSON.stringify(posted[0])).toContain("attachment://1-chat.png");
  expect(textOf(posted[0])).toContain("> regardez");
  expect(textOf(posted[0])).not.toContain(messages.messageLog.notResent.toUpperCase());
  expect(context.messageCache.bytes).toBe(0);
});

test("un fichier qui n'est pas une image est joint au message du journal", async () => {
  const { context, posted, message } = world();
  const pdf = attachment("devoir.pdf", { contentType: "application/pdf" });
  serve({ [pdf.url]: new Uint8Array([9]) });

  const { downloads } = await rememberMessage(context, message("1", "", withAttachments(pdf)) as never);
  await downloads;
  await logDelete(context, message("1", "", { partial: true, author: null }) as never);

  expect(sentFiles(posted[0]).map((file) => file.name)).toEqual(["1-devoir.pdf"]);
  expect(JSON.stringify(posted[0])).toContain("attachment://1-devoir.pdf");
});

test("une pièce trop grosse, introuvable ou d'ailleurs n'est pas renvoyée : son nom et son lien sont listés", async () => {
  const { context, posted, message } = world();
  const big = attachment("film.mp4", { size: 50 * 1024 * 1024, contentType: "video/mp4" });
  const gone = attachment("perdu.png");
  const elsewhere = attachment("piege.png", { url: "https://exemple.test/piege.png" });
  const asked = serve({});

  const { downloads } = await rememberMessage(context, message("1", "", withAttachments(big, gone, elsewhere)) as never);
  await downloads;
  await logDelete(context, message("1", "", { partial: true, author: null }) as never);

  // Seule la pièce plausible a été demandée au CDN de Discord.
  expect(asked).toEqual([gone.url]);
  expect(sentFiles(posted[0])).toEqual([]);
  expect(textOf(posted[0])).toContain(messages.messageLog.notResent.toUpperCase());
  for (const entry of [big, gone, elsewhere]) expect(textOf(posted[0])).toContain(entry.name);
});

test("un message supprimé avant la fin du téléchargement est journalisé avec des liens, sans planter", async () => {
  const { context, posted, message } = world();
  const image = attachment("vite.png");
  serve({ [image.url]: new Uint8Array([1]) });

  const { downloads } = await rememberMessage(context, message("1", "oups", withAttachments(image)) as never);
  await logDelete(context, message("1", "", { partial: true, author: null }) as never);
  await downloads;

  expect(sentFiles(posted[0])).toEqual([]);
  expect(textOf(posted[0])).toContain("vite.png");
  expect(context.messageCache.bytes).toBe(0);
});

test("suppressions non journalisées : aucune pièce jointe n'est téléchargée", async () => {
  const { context, message } = world(without("message_delete"));
  const image = attachment("inutile.png");
  const asked = serve({ [image.url]: new Uint8Array([1]) });

  const { downloads } = await rememberMessage(context, message("1", "", withAttachments(image)) as never);
  await downloads;

  expect(asked).toEqual([]);
  expect(context.messageCache.bytes).toBe(0);
});
