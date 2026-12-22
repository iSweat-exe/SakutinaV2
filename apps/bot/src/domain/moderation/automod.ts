import type { AutomodSettings } from "@/domain/guilds/guild-types.ts";
import type { AutomodAction, AutomodRule } from "./automod-rules.ts";

export type { AutomodRule };

export type Violation = Readonly<{
  rule: AutomodRule | "filter";
  /** Whether the offence counts towards the sanction ladder. The message is deleted either way. */
  action: AutomodAction;
  filter?: Readonly<{ id: number; name: string }>;
}>;

/** What auto-moderation looks at. The text is never kept: it decides, then disappears. */
export type MessageFacts = Readonly<{
  guildId: string;
  memberId: string;
  /** Already passed through {@link cleanText}, forwarded messages included. */
  text: string;
  /** Distinct members mentioned (the ping of a reply does not count). */
  mentionedUsers: number;
  roleIds: readonly string[];
  /** The channel and, for a thread, its parent: a thread inherits what is set on its channel. */
  channelIds: readonly string[];
  /** An invite to another server. */
  foreignInvite: boolean;
  at: number;
}>;

/** Default number of messages in {@link BURST_WINDOW_MS} that makes spam, as does the same message 3 times in 30 s. */
export const BURST_MESSAGES = 5;
export const BURST_WINDOW_MS = 5_000;
export const REPEAT_MESSAGES = 3;
export const REPEAT_WINDOW_MS = 30_000;

/** Shorter messages are never shouting. */
export const CAPS_MIN_LETTERS = 11;

const LINK = /(?:discord(?:app)?\.com\/invite|discord\.(?:gg|me|io|li)|dsc\.gg)\/\S+|(?<![\w.-])\.gg\/\S+|https?:\/\/\S+|www\.\S+/i;
const INVITE_CODE = /(?:discord(?:app)?\.com\/invite|discord\.gg|(?<![\w.-])\.gg)\/([\w-]+)/gi;
/** Listing sites and vanity redirectors: never a link to the server itself. */
const THIRD_PARTY_INVITE = /(?:discord\.(?:me|io|li)|dsc\.gg)\/[\w-]+/i;
// Invisible characters slipped inside a word to get past a filter.
const INVISIBLE =
  /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;

/** The form every rule reads: composed accents, no invisible characters. */
export function cleanText(text: string): string {
  return text.replace(INVISIBLE, "").normalize("NFC");
}

/** The Discord invite codes of a text, and whether it advertises a server through a third-party site. */
export function inviteCodes(text: string): Readonly<{ codes: readonly string[]; thirdParty: boolean }> {
  return {
    codes: [...new Set([...text.matchAll(INVITE_CODE)].map((match) => match[1]!))],
    thirdParty: THIRD_PARTY_INVITE.test(text),
  };
}

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Mémoire à court terme du filtre de spam : pour chaque membre, l'heure et l'empreinte des messages des
 * 30 dernières secondes. Rien n'est écrit en base, et le texte lui-même n'est pas gardé.
 */
export class SpamWindow {
  private readonly recent = new Map<string, { at: number; text: string }[]>();

  /** Enregistre un message et dit s'il fait déborder la rafale ou la répétition. */
  observe(guildId: string, memberId: string, content: string, at: number, limit = BURST_MESSAGES): boolean {
    const key = `${guildId}:${memberId}`;
    const text = normalize(content);
    const window = (this.recent.get(key) ?? []).filter((entry) => at - entry.at <= REPEAT_WINDOW_MS);

    window.push({ at, text });
    this.recent.set(key, window);

    const burst = window.filter((entry) => at - entry.at <= BURST_WINDOW_MS).length >= limit;
    const repeated = text.length > 0 && window.filter((entry) => entry.text === text).length >= REPEAT_MESSAGES;

    return burst || repeated;
  }

  /** Oublie les membres silencieux depuis plus de 30 secondes. */
  sweep(now: number): void {
    for (const [key, window] of this.recent) {
      if (window.every((entry) => now - entry.at > REPEAT_WINDOW_MS)) {
        this.recent.delete(key);
      }
    }
  }

  /** Remet à zéro la mémoire d'un membre (après une sanction, il repart de zéro). */
  forget(guildId: string, memberId: string): void {
    this.recent.delete(`${guildId}:${memberId}`);
  }

  get size(): number {
    return this.recent.size;
  }
}

/** Mots interdits en mots entiers, sans tenir compte de la casse ni des accents composés. */
export function matchesBannedWord(content: string, words: readonly string[]): boolean {
  const list = words.map((word) => cleanText(word).trim()).filter(Boolean);

  if (list.length === 0) {
    return false;
  }

  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "iu");

  return pattern.test(cleanText(content));
}

/** Enough letters, and more than `percent` % of them capitals (100 %: all of them). */
export function isShouting(content: string, percent = 70): boolean {
  const letters = [...content].filter((char) => char.toLowerCase() !== char.toUpperCase());

  if (letters.length < CAPS_MIN_LETTERS) {
    return false;
  }

  const share = (letters.filter((char) => char === char.toUpperCase()).length / letters.length) * 100;

  return share > Math.min(percent, 99.99);
}

/** The built-in rules the message breaks, in order of precedence. A rule's exempt roles and channels skip it. */
export function evaluateAutomod(facts: MessageFacts, settings: AutomodSettings, spam: SpamWindow): readonly Violation[] {
  const applies = (name: AutomodRule) => {
    const rule = settings.rules[name];

    return (
      settings[name] &&
      !rule.exemptRoleIds.some((id) => facts.roleIds.includes(id)) &&
      !rule.exemptChannelIds.some((id) => facts.channelIds.includes(id))
    );
  };
  // Spam sees every message, even one another rule catches: a burst is measured as a whole.
  const burst = applies("spam") ? spam.observe(facts.guildId, facts.memberId, facts.text, facts.at, settings.rules.spam.threshold) : false;
  const broken: Readonly<Record<AutomodRule, () => boolean>> = {
    mentions: () => facts.mentionedUsers > settings.rules.mentions.threshold,
    spam: () => burst,
    invites: () => facts.foreignInvite,
    links: () => LINK.test(facts.text),
    words: () => matchesBannedWord(facts.text, settings.bannedWords),
    caps: () => isShouting(facts.text, settings.rules.caps.threshold),
  };
  const order: readonly AutomodRule[] = ["mentions", "spam", "invites", "links", "words", "caps"];

  return order.filter((name) => applies(name) && broken[name]()).map((name) => ({ rule: name, action: settings.rules[name].action }));
}

/** One sanction per message: the first rule that follows the ladder, else the first one broken. */
export function chooseViolation(violations: readonly Violation[]): Violation | null {
  return violations.find((violation) => violation.action === "ladder") ?? violations[0] ?? null;
}
