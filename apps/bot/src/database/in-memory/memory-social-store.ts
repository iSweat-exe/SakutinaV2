import { SocialError } from "@/domain/social/social-error.ts";
import type { SocialStore } from "@/domain/social/social-store.ts";
import {
  DEFAULT_SOCIAL_SETTINGS,
  DIRECT_MESSAGE_SCOPE_PREFIX,
  isSocialAction,
  type CountKind,
  type Marriage,
  type MemberCounts,
  type RankedMember,
  type SocialAction,
  type SocialSettings,
} from "@/domain/social/social-types.ts";

type Key = Readonly<{ scope: string; memberId: string; action: string }>;

/** Clé d'un compteur : `<portée>:<membre>:<action>` (la portée d'une conversation privée contient elle-même un « : »). */
const keyOf = (scope: string, memberId: string, action: string) => `${scope}:${memberId}:${action}`;

function parseKey(key: string): Key {
  const parts = key.split(":");
  const action = parts.pop() ?? "";
  const memberId = parts.pop() ?? "";

  return { scope: parts.join(":"), memberId, action };
}

/**
 * Social en mémoire (développement et tests). Les réglages, actions fermées et GIF n'ont pas d'écriture côté bot (ils
 * viennent du panneau) : les méthodes `set*` et `addGif` servent aux tests, qui simulent ce que fait le panneau.
 */
export class MemorySocialStore implements SocialStore {
  private readonly settingsByGuild = new Map<string, SocialSettings>();
  private readonly closed = new Map<string, Set<SocialAction>>();
  private readonly gifs = new Map<string, string[]>();
  private readonly received = new Map<string, number>();
  private readonly given = new Map<string, number>();
  private readonly optedOut = new Set<string>();
  private readonly blocks = new Map<string, string[]>();
  private readonly celebrated = new Map<string, number>();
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
    return bump(this.received, keyOf(scope, memberId, action));
  }

  async incrementGiven(scope: string, memberId: string, action: SocialAction): Promise<number> {
    return bump(this.given, keyOf(scope, memberId, action));
  }

  async counts(scope: string, memberId: string): Promise<MemberCounts> {
    const collect = (source: Map<string, number>) => {
      const result: Partial<Record<SocialAction, number>> = {};

      for (const [key, count] of source) {
        const parsed = parseKey(key);

        if (parsed.scope === scope && parsed.memberId === memberId && isSocialAction(parsed.action)) {
          result[parsed.action] = count;
        }
      }

      return result;
    };

    return { received: collect(this.received), given: collect(this.given) };
  }

  async ranking(scope: string, kind: CountKind, action: SocialAction | null, limit: number): Promise<readonly RankedMember[]> {
    const totals = new Map<string, number>();

    for (const [key, count] of kind === "received" ? this.received : this.given) {
      const parsed = parseKey(key);

      if (parsed.scope === scope && (action === null || parsed.action === action)) {
        totals.set(parsed.memberId, (totals.get(parsed.memberId) ?? 0) + count);
      }
    }

    return (
      [...totals]
        .map(([memberId, total]) => ({ memberId, total }))
        // Même départage que la base : total décroissant, puis identifiant.
        .sort((a, b) => b.total - a.total || a.memberId.localeCompare(b.memberId))
        .slice(0, limit)
    );
  }

  async isOptedOut(memberId: string): Promise<boolean> {
    return this.optedOut.has(memberId);
  }

  async setOptedOut(memberId: string, optedOut: boolean): Promise<void> {
    if (optedOut) {
      this.optedOut.add(memberId);
    } else {
      this.optedOut.delete(memberId);
    }
  }

  async hasBlocked(blockerId: string, blockedId: string): Promise<boolean> {
    return (this.blocks.get(blockerId) ?? []).includes(blockedId);
  }

  async blockedBy(blockerId: string): Promise<readonly string[]> {
    return [...(this.blocks.get(blockerId) ?? [])].reverse();
  }

  async block(blockerId: string, blockedId: string): Promise<boolean> {
    const list = this.blocks.get(blockerId) ?? [];

    if (list.includes(blockedId)) {
      return false;
    }

    this.blocks.set(blockerId, [...list, blockedId]);

    return true;
  }

  async unblock(blockerId: string, blockedId: string): Promise<boolean> {
    const list = this.blocks.get(blockerId) ?? [];

    if (!list.includes(blockedId)) {
      return false;
    }

    this.blocks.set(
      blockerId,
      list.filter((id) => id !== blockedId),
    );

    return true;
  }

  async marriagesToCelebrate(year: number): Promise<readonly Marriage[]> {
    return [...new Set(this.marriages.values())].filter((marriage) => (this.celebrated.get(marriage.id) ?? 0) < year);
  }

  async markCelebrated(marriageId: string, year: number): Promise<void> {
    this.celebrated.set(marriageId, year);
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
    this.deleteWhere((key) => key.scope === guildId && key.memberId === memberId);
    this.optedOut.delete(memberId);
    this.blocks.delete(memberId);

    await this.divorce(memberId);
  }

  async forgetDirectMessages(memberId: string): Promise<void> {
    this.deleteWhere((key) => `${key.scope.split(":")[0]}:` === DIRECT_MESSAGE_SCOPE_PREFIX && key.memberId === memberId);
  }

  private deleteWhere(matches: (key: Key) => boolean): void {
    for (const source of [this.received, this.given]) {
      for (const key of [...source.keys()]) {
        if (matches(parseKey(key))) {
          source.delete(key);
        }
      }
    }
  }
}

function bump(source: Map<string, number>, key: string): number {
  const next = (source.get(key) ?? 0) + 1;

  source.set(key, next);

  return next;
}
