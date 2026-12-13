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
 * Les événements que le journal du serveur sait publier, dans l'ordre où le panneau les présente. L'administrateur coche
 * exactement ceux qu'il veut (la base ne connaît que cette liste). Seuls les messages passent par la copie en mémoire ;
 * tout le reste est publié puis oublié.
 */
export const LOG_EVENTS = [
  "message_delete",
  "message_edit",
  "member_join",
  "member_leave",
  "member_role_add",
  "member_role_remove",
  "voice_join",
  "voice_leave",
  "voice_move",
  "role_create",
  "role_update",
  "role_delete",
  "channel_create",
  "channel_update",
  "channel_delete",
  "emoji_create",
  "emoji_update",
  "emoji_delete",
] as const;

export type LogEvent = (typeof LOG_EVENTS)[number];

/** Le journal du serveur (la table et ce nom viennent du journal de messages) : un salon et les événements publiés dedans. */
export type MessageLogSettings = Readonly<{
  enabled: boolean;
  channelId: string | null;
  events: readonly LogEvent[];
}>;

/** Cet événement est-il coché ? */
export const logs = (settings: Pick<MessageLogSettings, "events">, event: LogEvent): boolean => settings.events.includes(event);

import { DEFAULT_EVENT_SETTINGS, type RandomEventSettings } from "@/domain/community/random-events.ts";

/** Le salon du compteur infini ; `null` = éteint. Réglé par `/counting`. */
export type CountingSettings = Readonly<{ channelId: string | null }>;

export type CommunitySettings = Readonly<{
  counting: CountingSettings;
  suggestions: SuggestionSettings;
  voice: TempVoiceSettings;
  messageLog: MessageLogSettings;
  events: RandomEventSettings;
}>;

export const DEFAULT_COMMUNITY_SETTINGS: CommunitySettings = {
  counting: { channelId: null },
  suggestions: { enabled: false, channelId: null },
  voice: { enabled: false, hubChannelId: null, nameTemplate: "{user}", userLimit: 0 },
  messageLog: { enabled: false, channelId: null, events: LOG_EVENTS },
  events: DEFAULT_EVENT_SETTINGS,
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
