import { DEFAULT_ANTI_RAID, type AntiRaidSettings } from "@/domain/anti-raid/anti-raid-rules.ts";
import { defaultCasinoSettings, type CasinoSettings } from "@/domain/casino/casino-rules.ts";
import { IDLE_TAX_DEFAULT_PERMILLE, SALARY_BUDGET_DEFAULT_PERMILLE, WEALTH_TAX_DEFAULT_PERMILLE } from "@/domain/economy/economy-rules.ts";
import { DEFAULT_WINDOW_HOURS, type LadderStep } from "@/domain/moderation/automod-ladder.ts";
import { DEFAULT_RULES, type AutomodRules } from "@/domain/moderation/automod-rules.ts";

/** Un serveur où le bot est présent, tel que le panneau l'affiche. */
export type BotGuild = Readonly<{
  guildId: string;
  name: string;
  /** Hash de l'icône Discord, ou `null`. */
  icon: string | null;
  /** Hash de la bannière Discord, ou `null`. */
  banner: string | null;
  ownerId: string;
  memberCount: number;
  /** Membres sans les bots, quand le bot a la liste des membres en mémoire ; sinon `null`/absent. */
  humanCount?: number | null;
}>;

/** Un salon où le bot peut écrire : proposé dans le panneau pour recevoir les alertes. */
export type GuildChannelEntry = Readonly<{ channelId: string; name: string; category: string | null; position: number }>;

/** Interrupteurs de module (l'anti-raid a le sien dans `antiRaid.enabled`). */
export type ModuleSettings = Readonly<{
  /** Interrupteur général du casino, au-dessus des réglages par jeu. */
  casino: boolean;
  /** Coupé : Phaéthon ne publie plus d'alertes (la collecte continue). */
  phaethon: boolean;
  /** Coupé : la page Profiling du panneau est masquée (rien ne change côté bot). */
  profiling: boolean;
  /** Fermé par défaut : ouvert, `/nsfw` répond dans les salons soumis à une limite d'âge, et nulle part ailleurs. */
  nsfw: boolean;
}>;

export const DEFAULT_MODULES: ModuleSettings = { casino: true, phaethon: true, profiling: true, nsfw: false };

/** Réglages propres à un serveur, lus par le bot. */
export type GuildSettings = Readonly<{
  guildId: string;
  /** Rôles reconnus comme administrateurs du bot, en plus des permissions Discord. */
  adminRoleIds: readonly string[];
  /** Rôles reconnus comme modérateurs du bot. */
  moderatorRoleIds: readonly string[];
  /** Salon où Phaéthon publie ses alertes ; sans lui, les alertes sont seulement journalisées. */
  alertChannelId: string | null;
  /** Nom de la monnaie affiché aux membres (« pièces » par défaut). */
  currencyName: string;
  /**
   * Budget quotidien des salaires (`/economy work` et `/economy daily`), en pour mille de la réserve (10 = 1 % par
   * jour), partagé entre les membres actifs.
   */
  salaryBudgetPermille: number;
  /** Pièces offertes à chaque nouveau membre à son arrivée ; 0 = aucune. */
  startingBalance: number;
  /** Part prélevée par le serveur sur chaque `/economy pay`, en pourcentage entier (0 à 25). */
  transferTaxPercent: number;
  /**
   * Intérêt quotidien de la banque, en pour mille (0 = aucun, 50 au plus = 5 %). Payé par le trésor du serveur, jamais
   * créé de rien.
   */
  bankInterestPermille: number;
  /** Impôt hebdomadaire sur la fortune au-delà du seuil, en pour mille : membres actifs, puis comptes inactifs. */
  wealthTaxPermille: number;
  idleTaxPermille: number;
  /** Jeux du casino : ouverts ou fermés, et mise maximale de chacun. */
  casino: CasinoSettings;
  /** Auto-modération : chaque filtre s'active séparément (tous éteints par défaut). */
  automod: AutomodSettings;
  /** Anti-raid : détection des rafales d'arrivées et réponse (éteint par défaut). */
  antiRaid: AntiRaidSettings;
  modules: ModuleSettings;
}>;

export type AutomodSettings = Readonly<{
  /** Messages répétés ou en rafale. */
  spam: boolean;
  /** Tout lien posté. */
  links: boolean;
  /** Messages contenant un mot de `bannedWords`. */
  words: boolean;
  /** Trop de personnes mentionnées d'un coup. */
  mentions: boolean;
  /** Messages de plus de 10 lettres écrits surtout en majuscules. */
  caps: boolean;
  /** Invitations vers d'autres serveurs Discord. */
  invites: boolean;
  bannedWords: readonly string[];
  /** Rôles que l'auto-modération laisse tranquilles (en plus des modérateurs et administrateurs). */
  exemptRoleIds: readonly string[];
  /** Salon où chaque intervention est signalée ; `null` = aucun. */
  logChannelId: string | null;
  /** Durée du mute de l'échelle par défaut, en minutes. */
  muteMinutes: number;
  /** Action, seuil et exemptions de chaque règle. */
  rules: AutomodRules;
  /** `null` : l'échelle par défaut (voir `defaultLadder`). */
  ladder: readonly LadderStep[] | null;
  /** Fenêtre sur laquelle les infractions d'un membre s'additionnent. */
  windowHours: number;
}>;

export const DEFAULT_AUTOMOD: AutomodSettings = {
  spam: false,
  links: false,
  words: false,
  mentions: false,
  caps: false,
  invites: false,
  bannedWords: [],
  exemptRoleIds: [],
  logChannelId: null,
  muteMinutes: 60,
  rules: DEFAULT_RULES,
  ladder: null,
  windowHours: DEFAULT_WINDOW_HOURS,
};

export const DEFAULT_CURRENCY = "pièces";

export function defaultSettings(guildId: string): GuildSettings {
  return {
    guildId,
    adminRoleIds: [],
    moderatorRoleIds: [],
    alertChannelId: null,
    currencyName: DEFAULT_CURRENCY,
    salaryBudgetPermille: SALARY_BUDGET_DEFAULT_PERMILLE,
    startingBalance: 0,
    transferTaxPercent: 0,
    bankInterestPermille: 0,
    wealthTaxPermille: WEALTH_TAX_DEFAULT_PERMILLE,
    idleTaxPermille: IDLE_TAX_DEFAULT_PERMILLE,
    casino: defaultCasinoSettings(),
    automod: DEFAULT_AUTOMOD,
    antiRaid: DEFAULT_ANTI_RAID,
    modules: DEFAULT_MODULES,
  };
}
