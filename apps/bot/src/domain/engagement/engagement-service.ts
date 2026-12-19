import type { EconomyService } from "@/domain/economy/economy-service.ts";
import { EngagementError } from "@/domain/engagement/engagement-error.ts";
import {
  GIVEAWAY_RETENTION_DAYS,
  GIVEAWAY_RESERVE_SHARE_PERCENT,
  MAX_GIVEAWAY_MS,
  MAX_GIVEAWAY_WINNERS,
  MAX_OPEN_GIVEAWAYS_PER_GUILD,
  MAX_PRIZE_LENGTH,
  MAX_STARBOARD_THRESHOLD,
  MAX_STICKIES_PER_GUILD,
  MAX_STICKY_LENGTH,
  MIN_GIVEAWAY_MS,
  MIN_STARBOARD_THRESHOLD,
  STICKY_COOLDOWN_MS,
  birthdayDatesFor,
  daysUntilBirthday,
  isValidBirthday,
  parseStarboardEmoji,
  pickWinners,
  utcDay,
} from "@/domain/engagement/engagement-rules.ts";
import type { EngagementStore } from "@/domain/engagement/engagement-store.ts";
import type { Birthday, EngagementSettings, Giveaway, StarboardPost, Sticky } from "@/domain/engagement/engagement-types.ts";

/** What the giveaways need from the economy: the reserve's balance and a payout from it. */
type EconomyPort = Pick<EconomyService, "pools" | "payReward">;

/** Lecture des stickies d'un serveur gardée en mémoire : un message ne doit pas coûter une requête. */
const STICKY_CACHE_MS = 5 * 60_000;
const STICKY_CACHE_GUILDS = 2_000;
const SETTINGS_CACHE_MS = 60_000;
const SETTINGS_CACHE_GUILDS = 5_000;
/** Un passage ne traite pas plus d'anniversaires / de giveaways que cela : le reste attend le passage suivant. */
const BATCH = 200;

export type GiveawayStartInput = Readonly<{
  guildId: string;
  channelId: string;
  hostId: string;
  prize: string;
  coins: number;
  winners: number;
  durationMs: number;
  requiredRoleId: string | null;
}>;

export type GiveawayResult = Readonly<{ giveaway: Giveaway; paid: ReadonlyMap<string, number> }>;

export class EngagementService {
  private readonly stickyCache = new Map<string, Readonly<{ at: number; byChannel: Map<string, Sticky> }>>();
  private readonly lastRepost = new Map<string, number>();
  private readonly settingsCache = new Map<string, Readonly<{ at: number; settings: EngagementSettings }>>();

  constructor(
    private readonly store: EngagementStore,
    private readonly economy: EconomyPort,
    private readonly clock: () => Date = () => new Date(),
    private readonly random: () => number = Math.random,
  ) {}

  /** Lu à chaque réaction et chaque anniversaire : gardé 60 s en mémoire, jamais plus de `SETTINGS_CACHE_GUILDS` serveurs. */
  async settings(guildId: string): Promise<EngagementSettings> {
    const now = this.clock().getTime();
    const cached = this.settingsCache.get(guildId);

    if (cached && now - cached.at < SETTINGS_CACHE_MS) {
      return cached.settings;
    }

    const settings = await this.store.settings(guildId);

    if (this.settingsCache.size >= SETTINGS_CACHE_GUILDS) {
      const oldest = this.settingsCache.keys().next();

      if (!oldest.done) {
        this.settingsCache.delete(oldest.value);
      }
    }

    this.settingsCache.set(guildId, { at: now, settings });

    return settings;
  }

  private async saveSettings(settings: EngagementSettings): Promise<void> {
    await this.store.saveSettings(settings);
    this.settingsCache.delete(settings.guildId);
  }

  /** `channelId` null éteint le starboard. */
  async configureStarboard(guildId: string, channelId: string | null, threshold: number, emojiInput: string): Promise<EngagementSettings> {
    if (!Number.isInteger(threshold) || threshold < MIN_STARBOARD_THRESHOLD || threshold > MAX_STARBOARD_THRESHOLD) {
      throw new EngagementError("invalid_threshold");
    }

    const emoji = parseStarboardEmoji(emojiInput);

    if (!emoji) {
      throw new EngagementError("invalid_emoji");
    }

    const next: EngagementSettings = {
      ...(await this.settings(guildId)),
      starboardChannelId: channelId,
      starboardThreshold: threshold,
      starboardEmoji: emoji.display,
    };

    await this.saveSettings(next);

    return next;
  }

  async configureBirthdays(guildId: string, channelId: string | null, roleId: string | null): Promise<EngagementSettings> {
    const next: EngagementSettings = { ...(await this.settings(guildId)), birthdayChannelId: channelId, birthdayRoleId: roleId };

    await this.saveSettings(next);

    return next;
  }

  // Sticky messages

  async stickyFor(guildId: string, channelId: string): Promise<Sticky | null> {
    return (await this.stickiesOf(guildId)).get(channelId) ?? null;
  }

  async stickyList(guildId: string): Promise<readonly Sticky[]> {
    return [...(await this.stickiesOf(guildId)).values()];
  }

  async setSticky(guildId: string, channelId: string, content: string): Promise<void> {
    const text = content.trim();

    if (text.length === 0 || text.length > MAX_STICKY_LENGTH) {
      throw new EngagementError("sticky_missing");
    }

    if (!(await this.store.saveSticky(guildId, channelId, text, MAX_STICKIES_PER_GUILD))) {
      throw new EngagementError("sticky_limit", MAX_STICKIES_PER_GUILD);
    }

    this.stickyCache.delete(guildId);
  }

  async removeSticky(guildId: string, channelId: string): Promise<Sticky | null> {
    const existing = await this.stickyFor(guildId, channelId);

    if (!existing || !(await this.store.removeSticky(guildId, channelId))) {
      return null;
    }

    this.stickyCache.delete(guildId);

    return existing;
  }

  async recordStickyPost(guildId: string, channelId: string, messageId: string | null): Promise<void> {
    await this.store.setStickyMessage(guildId, channelId, messageId);
    this.stickyCache.delete(guildId);
  }

  /**
   * Autorise (une seule fois par `STICKY_COOLDOWN_MS` et par salon) la republication d'un sticky : un salon très actif ne
   * déclenche pas une suppression et un envoi à chaque message.
   */
  claimRepost(channelId: string): boolean {
    const now = this.clock().getTime();
    const last = this.lastRepost.get(channelId);

    if (last !== undefined && now - last < STICKY_COOLDOWN_MS) {
      return false;
    }

    if (this.lastRepost.size > 5_000) {
      for (const [key, at] of this.lastRepost) {
        if (now - at >= STICKY_COOLDOWN_MS) {
          this.lastRepost.delete(key);
        }
      }
    }

    this.lastRepost.set(channelId, now);

    return true;
  }

  private async stickiesOf(guildId: string): Promise<Map<string, Sticky>> {
    const now = this.clock().getTime();
    const cached = this.stickyCache.get(guildId);

    if (cached && now - cached.at < STICKY_CACHE_MS) {
      return cached.byChannel;
    }

    const byChannel = new Map((await this.store.stickies(guildId)).map((sticky) => [sticky.channelId, sticky] as const));

    if (this.stickyCache.size >= STICKY_CACHE_GUILDS) {
      const oldest = this.stickyCache.keys().next();

      if (!oldest.done) {
        this.stickyCache.delete(oldest.value);
      }
    }

    this.stickyCache.set(guildId, { at: now, byChannel });

    return byChannel;
  }

  // Birthdays

  async setBirthday(guildId: string, memberId: string, month: number, day: number, year: number | null): Promise<void> {
    if (!isValidBirthday(month, day, year, this.clock())) {
      throw new EngagementError("invalid_birthday");
    }

    await this.store.saveBirthday(guildId, memberId, month, day, year);
  }

  birthdayOf(guildId: string, memberId: string): Promise<Birthday | null> {
    return this.store.birthday(guildId, memberId);
  }

  removeBirthday(guildId: string, memberId: string): Promise<boolean> {
    return this.store.removeBirthday(guildId, memberId);
  }

  /** Les prochains anniversaires du serveur, les plus proches d'abord (aujourd'hui compris). */
  async upcomingBirthdays(guildId: string, limit: number): Promise<readonly (Birthday & { inDays: number })[]> {
    const now = this.clock();

    return (await this.store.birthdays(guildId, 1_000))
      .map((birthday) => ({ ...birthday, inDays: daysUntilBirthday(birthday.month, birthday.day, now) }))
      .sort((a, b) => a.inDays - b.inDays)
      .slice(0, limit);
  }

  /** Les anniversaires du jour (UTC) pas encore souhaités, tous serveurs, au plus `BATCH`. */
  dueBirthdays(): Promise<readonly Birthday[]> {
    const now = this.clock();

    return this.store.birthdaysOn(birthdayDatesFor(now), utcDay(now), BATCH);
  }

  markCelebrated(guildId: string, memberId: string, roleGiven: boolean): Promise<void> {
    return this.store.markCelebrated(guildId, memberId, utcDay(this.clock()), roleGiven);
  }

  /** Les rôles d'anniversaire à retirer : le jour de l'anniversaire est passé. */
  expiredBirthdayRoles(): Promise<readonly Birthday[]> {
    return this.store.expiredBirthdayRoles(utcDay(this.clock()), BATCH);
  }

  clearBirthdayRole(guildId: string, memberId: string): Promise<void> {
    return this.store.clearBirthdayRole(guildId, memberId);
  }

  // Starboard

  starboardPost(guildId: string, sourceMessageId: string): Promise<StarboardPost | null> {
    return this.store.starboardPost(guildId, sourceMessageId);
  }

  saveStarboardPost(post: StarboardPost): Promise<boolean> {
    return this.store.saveStarboardPost(post);
  }

  updateStars(guildId: string, sourceMessageId: string, stars: number): Promise<void> {
    return this.store.updateStars(guildId, sourceMessageId, stars);
  }

  removeStarboardPost(guildId: string, sourceMessageId: string): Promise<void> {
    return this.store.removeStarboardPost(guildId, sourceMessageId);
  }

  // Giveaways

  /**
   * Crée un giveaway. Un lot en pièces vient de la réserve du serveur (circuit fermé : rien n'est créé) et reste plafonné :
   * tous les giveaways ouverts ensemble n'engagent pas plus de `GIVEAWAY_RESERVE_SHARE_PERCENT` % de la réserve.
   */
  async startGiveaway(input: GiveawayStartInput): Promise<Giveaway> {
    const prize = input.prize.trim();

    if (prize.length === 0 || prize.length > MAX_PRIZE_LENGTH) {
      throw new EngagementError("giveaway_prize");
    }

    if (!Number.isInteger(input.winners) || input.winners < 1 || input.winners > MAX_GIVEAWAY_WINNERS) {
      throw new EngagementError("giveaway_winners", MAX_GIVEAWAY_WINNERS);
    }

    if (input.durationMs < MIN_GIVEAWAY_MS || input.durationMs > MAX_GIVEAWAY_MS) {
      throw new EngagementError("giveaway_duration");
    }

    if (!Number.isInteger(input.coins) || input.coins < 0) {
      throw new EngagementError("giveaway_coins_cap", 0);
    }

    if (input.coins > 0) {
      const reserve = (await this.economy.pools(input.guildId)).reserve;
      const committed = (await this.store.giveawaysOf(input.guildId, "open", MAX_OPEN_GIVEAWAYS_PER_GUILD + 1)).reduce(
        (sum, open) => sum + open.coins * open.winners,
        0,
      );
      const room = Math.floor((reserve * GIVEAWAY_RESERVE_SHARE_PERCENT) / 100) - committed;

      if (input.coins * input.winners > room) {
        throw new EngagementError("giveaway_coins_cap", Math.max(0, Math.floor(room / input.winners)));
      }
    }

    const created = await this.store.createGiveaway(
      {
        guildId: input.guildId,
        channelId: input.channelId,
        hostId: input.hostId,
        prize,
        coins: input.coins,
        winners: input.winners,
        requiredRoleId: input.requiredRoleId,
        endsAt: new Date(this.clock().getTime() + input.durationMs),
      },
      MAX_OPEN_GIVEAWAYS_PER_GUILD,
    );

    if (!created) {
      throw new EngagementError("giveaway_limit", MAX_OPEN_GIVEAWAYS_PER_GUILD);
    }

    return created;
  }

  setGiveawayMessage(id: string, messageId: string): Promise<void> {
    return this.store.setGiveawayMessage(id, messageId);
  }

  giveaway(id: string): Promise<Giveaway | null> {
    return this.store.giveaway(id);
  }

  /** Les giveaways proposés par la complétion des commandes : ouverts (`end`, `cancel`) ou terminés récemment (`reroll`). */
  giveawaysForCompletion(guildId: string, status: "open" | "ended"): Promise<readonly Giveaway[]> {
    return this.store.giveawaysOf(guildId, status, 25);
  }

  entryCount(id: string): Promise<number> {
    return this.store.entryCount(id);
  }

  /** Un clic sur « Participer » : s'inscrire, ou se retirer si déjà inscrit. `eligible` : le membre a le rôle exigé. */
  async toggleEntry(id: string, guildId: string, memberId: string, eligible: boolean): Promise<"joined" | "left"> {
    const giveaway = await this.store.giveaway(id);

    if (!giveaway || giveaway.guildId !== guildId) {
      throw new EngagementError("giveaway_not_found");
    }

    if (giveaway.status !== "open" || giveaway.endsAt.getTime() <= this.clock().getTime()) {
      throw new EngagementError("giveaway_closed");
    }

    if (!eligible) {
      throw new EngagementError("role_required");
    }

    const joined = await this.store.toggleEntry(id, guildId, memberId);

    if (joined === null) {
      throw new EngagementError("giveaway_closed");
    }

    return joined ? "joined" : "left";
  }

  /** Les giveaways échus à régler, tous serveurs, au plus `BATCH`. */
  dueGiveaways(): Promise<readonly Giveaway[]> {
    return this.store.dueGiveaways(this.clock(), BATCH);
  }

  /**
   * Tire les gagnants et clôt le giveaway. Un seul appel gagne : un second (clic sur « terminer » pendant le passage
   * automatique) renvoie `null`. Les pièces sont versées par la réserve, une fois par gagnant (clé d'idempotence).
   */
  async settle(id: string): Promise<GiveawayResult | null> {
    const giveaway = await this.store.giveaway(id);

    if (!giveaway || giveaway.status !== "open") {
      return null;
    }

    const winners = pickWinners(await this.store.entrants(id), giveaway.winners, this.random);

    if (!(await this.store.close(id, winners))) {
      return null;
    }

    const paid = new Map<string, number>();

    if (giveaway.coins > 0) {
      for (const winner of winners) {
        const amount = await this.economy.payReward(giveaway.guildId, winner, giveaway.coins, `giveaway:${id}:${winner}`, `giveaway:${id}`);

        paid.set(winner, amount);
      }
    }

    return { giveaway: { ...giveaway, status: "ended", winnerIds: winners }, paid };
  }

  /** Termine un giveaway avant l'heure prévue, puis tire. */
  async endNow(id: string, guildId: string): Promise<GiveawayResult | null> {
    const giveaway = await this.store.giveaway(id);

    if (!giveaway || giveaway.guildId !== guildId) {
      throw new EngagementError("giveaway_not_found");
    }

    return this.settle(id);
  }

  async cancel(id: string, guildId: string): Promise<Giveaway> {
    const giveaway = await this.store.giveaway(id);

    if (!giveaway || giveaway.guildId !== guildId) {
      throw new EngagementError("giveaway_not_found");
    }

    if (!(await this.store.cancel(id))) {
      throw new EngagementError("giveaway_closed");
    }

    return { ...giveaway, status: "cancelled" };
  }

  /** Nouveau tirage d'un giveaway terminé, parmi les participants qui ne sont pas les gagnants actuels. Refusé pour un lot en pièces (déjà versé). */
  async reroll(id: string, guildId: string): Promise<Giveaway> {
    const giveaway = await this.store.giveaway(id);

    if (!giveaway || giveaway.guildId !== guildId) {
      throw new EngagementError("giveaway_not_found");
    }

    if (giveaway.status === "open") {
      throw new EngagementError("giveaway_still_open");
    }

    if (giveaway.status === "cancelled") {
      throw new EngagementError("giveaway_closed");
    }

    if (giveaway.coins > 0) {
      throw new EngagementError("giveaway_coins_reroll");
    }

    const previous = new Set(giveaway.winnerIds);
    const winners = pickWinners(
      (await this.store.entrants(id)).filter((memberId) => !previous.has(memberId)),
      giveaway.winners,
      this.random,
    );

    if (winners.length === 0) {
      throw new EngagementError("no_entrants");
    }

    await this.store.setWinners(id, winners);

    return { ...giveaway, winnerIds: winners };
  }

  purgeExpired(now: Date): Promise<number> {
    return this.store.purgeGiveaways(new Date(now.getTime() - GIVEAWAY_RETENTION_DAYS * 24 * 3_600_000));
  }

  /** `/me forget` : l'anniversaire et les participations de ce membre. */
  forget(guildId: string, memberId: string): Promise<void> {
    return this.store.forgetMember(guildId, memberId);
  }
}
