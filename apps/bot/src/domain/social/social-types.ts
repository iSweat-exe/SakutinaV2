/**
 * Les interactions de `/interact` : le nom sert d'identifiant partout (sous-commande Discord, catégorie de GIF de
 * nekos.best, ligne de `social_count`, fonctions `panel_*`). Cette liste doit rester identique à `social_actions()` de la
 * migration 0026 ; `panel-social.test.ts` le vérifie. Les textes français sont dans `discord/messages.ts`.
 */
export const SOCIAL_ACTIONS = [
  "hug",
  "cuddle",
  "sleep",
  "confused",
  "blush",
  "think",
  "highfive",
  "bite",
  "shocked",
  "bleh",
  "bored",
  "nya",
  "pat",
  "angry",
  "kiss",
  "handshake",
  "cry",
  "lappillow",
  "blowkiss",
  "waifu",
  "laugh",
  "thumbsup",
  "shake",
  "yawn",
] as const;

export type SocialAction = (typeof SOCIAL_ACTIONS)[number];

/**
 * Où se compte une interaction : l'identifiant du serveur, ou `dm:<salon>` en message privé (chaque conversation a ses
 * propres compteurs, séparés de ceux des serveurs). Aucun réglage, GIF ou action fermée n'existe hors serveur.
 */
export const DIRECT_MESSAGE_SCOPE_PREFIX = "dm:";

export const directMessageScope = (channelId: string): string => `${DIRECT_MESSAGE_SCOPE_PREFIX}${channelId}`;

export const isDirectMessageScope = (scope: string): boolean => scope.startsWith(DIRECT_MESSAGE_SCOPE_PREFIX);

export function isSocialAction(value: string): value is SocialAction {
  return (SOCIAL_ACTIONS as readonly string[]).includes(value);
}

/** GIF ajoutés par un administrateur : au plus ce nombre par action et par serveur (aussi vérifié par le panneau). */
export const MAX_GIFS_PER_ACTION = 10;

/** Au plus ce nombre de personnes bloquées par membre. */
export const MAX_BLOCKS = 100;

/** Un mariage proposé ou une interaction rendue ne se répond plus passé ce délai. */
export const INTERACTION_REPLY_MS = 10 * 60_000;
export const PROPOSAL_MS = 5 * 60_000;

/** Bonus de la récompense quotidienne d'un membre marié (110 = +10 %), payé par la réserve du serveur comme un boost. */
export const MARRIAGE_DAILY_BOOST_PERCENT = 110;

export type SocialSettings = Readonly<{
  /** Coupe tout le module sur ce serveur. */
  enabled: boolean;
  /** Coupe `/marry propose` et `/marry status` (et le bonus quotidien) sur ce serveur. Divorcer reste toujours possible. */
  marriageEnabled: boolean;
  /** N'utiliser que les GIF du serveur quand l'action en a au moins un. */
  customGifsOnly: boolean;
}>;

export const DEFAULT_SOCIAL_SETTINGS: SocialSettings = { enabled: true, marriageEnabled: true, customGifsOnly: false };

export type Gif = Readonly<{ url: string; animeName?: string }>;

/** Où trouver un GIF quand le serveur n'en fournit pas : renvoie `null` au moindre problème. */
export interface GifProvider {
  random(action: SocialAction): Promise<Gif | null>;
}

/** Deux GIF toujours disponibles : le dernier recours quand ni le serveur ni le fournisseur n'en donnent. */
export const FALLBACK_GIFS: readonly string[] = [
  "https://media.tenor.com/kCZjTqCKiggAAAAC/hug.gif",
  "https://media.tenor.com/qF7mO4nnL0sAAAAC/anya-forger-spy-x-family.gif",
];

export type Marriage = Readonly<{
  id: string;
  memberA: string;
  memberB: string;
  marriedAt: Date;
}>;

/** L'autre époux du mariage de `memberId`. */
export function partnerOf(marriage: Marriage, memberId: string): string {
  return marriage.memberA === memberId ? marriage.memberB : marriage.memberA;
}

/** Compteurs d'un membre dans une portée : par action, ce qu'il a reçu et ce qu'il a fait. Les actions à zéro sont absentes. */
export type MemberCounts = Readonly<{
  received: Readonly<Partial<Record<SocialAction, number>>>;
  given: Readonly<Partial<Record<SocialAction, number>>>;
}>;

export type CountKind = "received" | "given";

/** Une ligne de classement : un membre et son total. */
export type RankedMember = Readonly<{ memberId: string; total: number }>;

/** Nombre de lignes d'un classement. */
export const RANKING_SIZE = 10;
