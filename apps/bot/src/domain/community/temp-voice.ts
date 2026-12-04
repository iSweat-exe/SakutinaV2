import type { TempVoiceSettings } from "@/domain/community/community-types.ts";

/** Limite de Discord sur le nom d'un salon. */
export const CHANNEL_NAME_MAX = 100;

/**
 * Le nom du vocal d'un membre : `{user}` devient son nom d'affichage. Sans caractère de contrôle, jamais vide, au plus
 * 100 caractères (la limite de Discord).
 */
export function tempVoiceName(template: string, displayName: string): string {
  const name = template
    .replaceAll("{user}", displayName)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return (name || displayName || "Vocal").slice(0, CHANNEL_NAME_MAX);
}

/** Ce membre vient-il d'entrer dans le salon d'origine (et non d'y rester) ? */
export function enteredHub(settings: TempVoiceSettings, oldChannelId: string | null, newChannelId: string | null): boolean {
  return settings.enabled && settings.hubChannelId !== null && newChannelId === settings.hubChannelId && oldChannelId !== newChannelId;
}
