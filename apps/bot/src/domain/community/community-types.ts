/** Les trois outils communautaires d'un serveur. Réglés depuis le panneau (`panel_set_suggestions`, `panel_set_temp_voice`, `panel_set_message_log`) ; tous coupés par défaut. */
export type SuggestionSettings = Readonly<{ enabled: boolean; channelId: string | null }>;

export type TempVoiceSettings = Readonly<{
  enabled: boolean;
  /** Le salon vocal où l'on entre pour obtenir le sien. */
  hubChannelId: string | null;
  /** `{user}` devient le nom du membre. */
  nameTemplate: string;
  /** 0 = aucune limite. */
  userLimit: number;
}>;

/**
 * Le journal du serveur (la table et ce nom viennent du journal de messages) : un salon et sept catégories d'événements
 * publiés dedans. Seuls les messages passent par la copie en mémoire ; le reste est publié puis oublié.
 */
export type MessageLogSettings = Readonly<{
  enabled: boolean;
  channelId: string | null;
  /** Messages modifiés (avant et après). */
  logEdits: boolean;
  /** Messages supprimés (contenu et pièces jointes). */
  logDeletes: boolean;
  /** Arrivées et départs de membres. */
  logMembers: boolean;
  /** Connexions, déconnexions et changements de salon vocal. */
  logVoice: boolean;
  /** Rôles créés, modifiés, supprimés, donnés ou retirés. */
  logRoles: boolean;
  /** Salons créés, modifiés, supprimés. */
  logChannels: boolean;
  /** Emojis ajoutés, renommés, supprimés. */
  logEmojis: boolean;
}>;

/** Les catégories que le journal peut publier (hors messages, gardés à part). */
export type LogCategory = "members" | "voice" | "roles" | "channels" | "emojis";

export type CommunitySettings = Readonly<{
  suggestions: SuggestionSettings;
  voice: TempVoiceSettings;
  messageLog: MessageLogSettings;
}>;

export const DEFAULT_COMMUNITY_SETTINGS: CommunitySettings = {
  suggestions: { enabled: false, channelId: null },
  voice: { enabled: false, hubChannelId: null, nameTemplate: "{user}", userLimit: 0 },
  messageLog: {
    enabled: false,
    channelId: null,
    logEdits: true,
    logDeletes: true,
    logMembers: true,
    logVoice: true,
    logRoles: true,
    logChannels: true,
    logEmojis: true,
  },
};

/**
 * Une suggestion envoyée. Le texte n'est jamais conservé (il vit dans le message Discord) ; l'auteur l'est côté bot
 * seulement, pour le délai entre deux suggestions et pour retrouver un abus : il n'est montré à personne.
 */
export type SuggestionRecord = Readonly<{
  id: string;
  guildId: string;
  authorId: string;
  channelId: string;
  messageId: string;
  createdAt: Date;
}>;

/** Un salon vocal créé par le bot pour un membre, supprimé quand il est vide. */
export type TempVoiceChannel = Readonly<{ channelId: string; guildId: string; ownerId: string; createdAt: Date }>;

/** Durée de conservation des suggestions côté bot (comme l'activité). */
export const SUGGESTION_RETENTION_DAYS = 30;
/** Délai minimal entre deux suggestions d'un même membre sur un serveur. */
export const SUGGESTION_COOLDOWN_MS = 5 * 60_000;
export const SUGGESTION_MIN_LENGTH = 10;
export const SUGGESTION_MAX_LENGTH = 1_000;
