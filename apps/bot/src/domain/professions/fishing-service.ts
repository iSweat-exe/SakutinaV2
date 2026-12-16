import {
  planAbandon,
  planAttach,
  planBite,
  planCast,
  planExpire,
  planReel,
  staleKind,
  FISHING_ID,
  BAIT_ID,
  type CastResult,
  type ReelOutcome,
} from "@/domain/professions/fishing.ts";
import type { Clock } from "@/domain/professions/profession-service.ts";
import type { ProfessionStore } from "@/domain/professions/profession-store.ts";
import type { CastRef, CastRow } from "@/domain/professions/profession-types.ts";
import { levelOf } from "@/domain/professions/profession-rules.ts";

export type Random = () => number;

/** La pêche d'un membre : niveau, appâts et ligne brute (`biteAt` ne se transmet jamais à un client : la touche doit rester une surprise). */
export type FishingStatus = Readonly<{ level: number; xp: number; bait: number; cast: CastRow | null }>;

/** Une ligne reprise par le balayage : où est son message, pour le mettre à jour. */
export type SettledCast = Readonly<{
  guildId: string;
  memberId: string;
  channelId: string | null;
  messageId: string | null;
  kind: "abandoned" | "escaped";
}>;

/**
 * Gameplay de la pêche : lancer, la touche, remonter. Chaque transition est atomique en base (la ligne du membre est
 * verrouillée), donc un double clic, une réaction et un minuteur qui arrivent ensemble ne produisent qu'une issue. Les
 * minuteurs et les messages sont du côté Discord ; ce service ne dort jamais.
 */
export class FishingService {
  constructor(
    private readonly store: ProfessionStore,
    private readonly clock: Clock = () => new Date(),
    private readonly random: Random = Math.random,
  ) {}

  async level(guildId: string, memberId: string): Promise<number | null> {
    const xp = (await this.store.state(guildId, memberId)).memberships.get(FISHING_ID);

    return xp === undefined ? null : levelOf(xp);
  }

  /** Lecture seule de la pêche d'un membre ; `null` si le métier n'est pas débloqué. */
  async status(guildId: string, memberId: string): Promise<FishingStatus | null> {
    const state = await this.store.state(guildId, memberId);
    const xp = state.memberships.get(FISHING_ID);

    return xp === undefined ? null : { level: levelOf(xp), xp, bait: state.inventory.get(BAIT_ID) ?? 0, cast: state.cast };
  }

  /** Lance la ligne : consomme un appât et programme la touche. */
  async cast(guildId: string, memberId: string): Promise<CastResult> {
    const now = this.clock();

    return await this.store.act(guildId, memberId, now, planCast(now, this.random));
  }

  /** Retient le message de la pêche. `false` si la ligne n'est plus à l'eau. */
  attach(guildId: string, memberId: string, channelId: string, messageId: string): Promise<boolean> {
    return this.store.act(guildId, memberId, this.clock(), planAttach(channelId, messageId));
  }

  /** La touche. Renvoie la fin de la fenêtre, ou `null` si la ligne n'est plus à l'eau. */
  bite(guildId: string, memberId: string): Promise<Date | null> {
    const now = this.clock();

    return this.store.act(guildId, memberId, now, planBite(now));
  }

  /** Le joueur remonte la ligne. */
  reel(guildId: string, memberId: string): Promise<ReelOutcome> {
    const now = this.clock();

    return this.store.act(guildId, memberId, now, planReel(now, this.random));
  }

  /** La fenêtre est écoulée : le poisson s'échappe. `false` si le joueur a déjà remonté la ligne. */
  expire(guildId: string, memberId: string): Promise<boolean> {
    const now = this.clock();

    return this.store.act(guildId, memberId, now, planExpire(now));
  }

  /** Abandonne une ligne (redémarrage, minuteur perdu) et rend l'appât. */
  abandon(guildId: string, memberId: string): Promise<boolean> {
    const now = this.clock();

    return this.store.act(guildId, memberId, now, planAbandon(now));
  }

  /** Au démarrage : toute ligne encore à l'eau est abandonnée (les minuteurs ont disparu avec le processus). */
  async recover(): Promise<readonly SettledCast[]> {
    const settled: SettledCast[] = [];

    for (const ref of await this.store.casts(["waiting", "biting"])) {
      if (await this.abandon(ref.guildId, ref.memberId)) {
        settled.push(settledOf(ref, "abandoned"));
      }
    }

    return settled;
  }

  /** Balayage : reprend les lignes dont le minuteur a été perdu. */
  async sweep(): Promise<readonly SettledCast[]> {
    const now = this.clock();
    const settled: SettledCast[] = [];

    for (const ref of await this.store.casts(["waiting", "biting"])) {
      const kind = staleKind(ref.cast, now);

      if (kind === "abandon" && (await this.abandon(ref.guildId, ref.memberId))) {
        settled.push(settledOf(ref, "abandoned"));
      } else if (kind === "expire" && (await this.expire(ref.guildId, ref.memberId))) {
        settled.push(settledOf(ref, "escaped"));
      }
    }

    return settled;
  }
}

const settledOf = (ref: CastRef, kind: SettledCast["kind"]): SettledCast => ({
  guildId: ref.guildId,
  memberId: ref.memberId,
  channelId: ref.cast.channelId,
  messageId: ref.cast.messageId,
  kind,
});
