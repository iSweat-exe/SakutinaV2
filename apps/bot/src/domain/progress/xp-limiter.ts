import { baseXp, decayedGain } from "@/domain/progress/xp-rules.ts";
import type { AutoXpSource, ProgressSettings } from "@/domain/progress/progress-types.ts";

type Counters = { day: string; counts: Record<AutoXpSource, number>; total: number; lastMessageAt: number; lastReactionAt: number };

/** Délai minimal entre deux gains d'XP par réaction : réagir en rafale ne rapporte pas plus. */
const REACTION_COOLDOWN_MS = 30_000;

/**
 * Anti-farm de l'XP automatique : délai entre deux messages, gain dégressif au fil de la journée, plafond journalier.
 * Tenu en mémoire (jamais écrit) : un redémarrage remet les compteurs du jour à zéro, ce qui ne donne qu'un léger sursis.
 */
export class XpLimiter {
  private readonly members = new Map<string, Counters>();

  /** XP à donner pour ce gain (0 si le délai ou le plafond l'interdit). Réserve le gain : à n'appeler qu'une fois par événement. */
  take(guildId: string, memberId: string, source: AutoXpSource, settings: ProgressSettings, now: Date): number {
    const day = now.toISOString().slice(0, 10);
    const key = `${guildId}:${memberId}`;
    let entry = this.members.get(key);

    if (!entry || entry.day !== day) {
      entry = { day, counts: { message: 0, voice: 0, reaction: 0 }, total: 0, lastMessageAt: 0, lastReactionAt: 0 };
      this.members.set(key, entry);
    }

    const at = now.getTime();

    if (source === "message" && at - entry.lastMessageAt < settings.messageCooldownSeconds * 1000) {
      return 0;
    }

    if (source === "reaction" && at - entry.lastReactionAt < REACTION_COOLDOWN_MS) {
      return 0;
    }

    let gain = decayedGain(baseXp(settings, source), entry.counts[source], settings.decayPercent);

    if (settings.dailyXpCap > 0) {
      gain = Math.min(gain, settings.dailyXpCap - entry.total);
    }

    if (gain <= 0) {
      return 0;
    }

    entry.counts[source] += 1;
    entry.total += gain;

    if (source === "message") {
      entry.lastMessageAt = at;
    } else if (source === "reaction") {
      entry.lastReactionAt = at;
    }

    return gain;
  }

  /** Oublie ce membre (`/me forget`). */
  forget(guildId: string, memberId: string): void {
    this.members.delete(`${guildId}:${memberId}`);
  }

  /** Efface les compteurs des jours passés (appelé chaque minute). */
  sweep(now: Date): void {
    const day = now.toISOString().slice(0, 10);

    for (const [key, entry] of this.members) {
      if (entry.day !== day) {
        this.members.delete(key);
      }
    }
  }
}
