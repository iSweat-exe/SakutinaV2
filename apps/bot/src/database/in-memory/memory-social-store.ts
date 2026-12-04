import { SocialError } from "@/domain/social/social-error.ts";
import type { SocialStore } from "@/domain/social/social-store.ts";
import {
  DEFAULT_SOCIAL_SETTINGS,
  DIRECT_MESSAGE_SCOPE_PREFIX,
  type Marriage,
  type SocialAction,
  type SocialSettings,
} from "@/domain/social/social-types.ts";

/**
 * Social en mémoire (développement et tests). Les réglages, actions fermées et GIF n'ont pas d'écriture côté bot (ils
 * viennent du panneau) : les méthodes `set*` et `addGif` servent aux tests, qui simulent ce que fait le panneau.
 */
export class MemorySocialStore implements SocialStore {
  private readonly settingsByGuild = new Map<string, SocialSettings>();
  private readonly closed = new Map<string, Set<SocialAction>>();
  private readonly gifs = new Map<string, string[]>();
  private readonly counts = new Map<string, number>();
  private readonly marriages = new Map<string, Marriage>();
  private nextId = 1;

  async settings(guildId: string): Promise<SocialSettings> {
    return this.settingsByGuild.get(guildId) ?? DEFAULT_SOCIAL_SETTINGS;
  }

  setSettings(guildId: string, change: Partial<SocialSettings>): void {
    this.settingsByGuild.set(guildId, { ...(this.settingsByGuild.get(guildId) ?? DEFAULT_SOCIAL_SETTINGS), ...change });
  }

  async closedActions(guildId: string): Promise<ReadonlySet<SocialAction>> {
    return new Set(this.closed.get(guildId) ?? []);
  }

  setActionEnabled(guildId: string, action: SocialAction, enabled: boolean): void {
    const set = this.closed.get(guildId) ?? new Set<SocialAction>();

    if (enabled) {
      set.delete(action);
    } else {
      set.add(action);
    }

    this.closed.set(guildId, set);
  }

  async customGifs(guildId: string, action: SocialAction): Promise<readonly string[]> {
    return [...(this.gifs.get(`${guildId}:${action}`) ?? [])];
  }

  addGif(guildId: string, action: SocialAction, url: string): void {
    const key = `${guildId}:${action}`;
    this.gifs.set(key, [...(this.gifs.get(key) ?? []), url]);
  }

  async increment(scope: string, memberId: string, action: SocialAction): Promise<number> {
    const key = `${scope}:${memberId}:${action}`;
    const next = (this.counts.get(key) ?? 0) + 1;

    this.counts.set(key, next);

    return next;
  }

  async marriageOf(memberId: string): Promise<Marriage | null> {
    return this.marriages.get(memberId) ?? null;
  }

  async marry(first: string, second: string, at: Date): Promise<Marriage> {
    if (this.marriages.has(first)) {
      throw new SocialError("already_married");
    }

    if (this.marriages.has(second)) {
      throw new SocialError("target_married");
    }

    const marriage: Marriage = { id: `marriage-${this.nextId++}`, memberA: first, memberB: second, marriedAt: at };

    this.marriages.set(first, marriage);
    this.marriages.set(second, marriage);

    return marriage;
  }

  async divorce(memberId: string): Promise<Marriage | null> {
    const marriage = this.marriages.get(memberId);

    if (!marriage) {
      return null;
    }

    this.marriages.delete(marriage.memberA);
    this.marriages.delete(marriage.memberB);

    return marriage;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    for (const key of [...this.counts.keys()]) {
      if (key.startsWith(`${guildId}:${memberId}:`)) {
        this.counts.delete(key);
      }
    }

    await this.divorce(memberId);
  }

  async forgetDirectMessages(memberId: string): Promise<void> {
    // Clé : `dm:<salon>:<membre>:<action>`.
    for (const key of [...this.counts.keys()]) {
      const [prefix, , member] = key.split(":");

      if (`${prefix}:` === DIRECT_MESSAGE_SCOPE_PREFIX && member === memberId) {
        this.counts.delete(key);
      }
    }
  }
}
