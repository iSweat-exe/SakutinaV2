import { NIGHT_HOURS_UTC, VOICE_SECONDS_PER_INTERACTION } from "./phaethon-rules.ts";
import { type Contact, type EdgeSnapshot, type SearchCriteria, type SearchHit } from "./phaethon-types.ts";

const nightHours = new Set(NIGHT_HOURS_UTC);

/** Part des messages envoyés la nuit (0 à 1) à partir de 24 compteurs horaires. */
export function nightShareOf(hours: readonly number[]): number {
  const total = hours.reduce((sum, value) => sum + value, 0);

  if (total === 0) {
    return 0;
  }

  return hours.reduce((sum, value, hour) => (nightHours.has(hour) ? sum + value : sum), 0) / total;
}

/** Ressemblance (cosinus) de deux rythmes horaires : 1 = même profil, 0 = rien en commun. */
export function rhythmSimilarity(left: readonly number[], right: readonly number[]): number {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;

  for (let hour = 0; hour < 24; hour += 1) {
    const a = left[hour] ?? 0;
    const b = right[hour] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }

  return leftNorm === 0 || rightNorm === 0 ? 0 : dot / Math.sqrt(leftNorm * rightNorm);
}

type Direction = { replies: number; mentions: number; reactions: number };
const noDirection = (): Direction => ({ replies: 0, mentions: 0, reactions: 0 });

/** Regroupe les interactions dirigées en un contact par autre membre, du plus important au moins important. */
export function contactsOf(memberId: string, edges: readonly EdgeSnapshot[], limit: number): Contact[] {
  const contacts = new Map<string, { sent: Direction; received: Direction; voiceSeconds: number }>();
  const entry = (otherId: string) => {
    const existing = contacts.get(otherId);

    if (existing) {
      return existing;
    }

    const created = { sent: noDirection(), received: noDirection(), voiceSeconds: 0 };
    contacts.set(otherId, created);

    return created;
  };

  for (const edge of edges) {
    if (edge.memberId === memberId) {
      const contact = entry(edge.targetId);
      contact.sent.replies += edge.replies;
      contact.sent.mentions += edge.mentions;
      contact.sent.reactions += edge.reactions;
      // Le vocal est enregistré dans les deux sens : on ne compte que le sens sortant.
      contact.voiceSeconds += edge.voiceSeconds;
    } else if (edge.targetId === memberId) {
      const contact = entry(edge.memberId);
      contact.received.replies += edge.replies;
      contact.received.mentions += edge.mentions;
      contact.received.reactions += edge.reactions;
    }
  }

  return [...contacts.entries()]
    .map(([otherId, { sent, received, voiceSeconds }]): Contact => ({
      otherId,
      sent,
      received,
      voiceSeconds,
      score:
        sent.replies +
        sent.mentions +
        sent.reactions +
        received.replies +
        received.mentions +
        received.reactions +
        Math.floor(voiceSeconds / VOICE_SECONDS_PER_INTERACTION),
    }))
    .filter((contact) => contact.score > 0)
    .sort((a, b) => b.score - a.score || a.otherId.localeCompare(b.otherId))
    .slice(0, limit);
}

export function sumDirection(edges: readonly EdgeSnapshot[], from: string, to: string): Direction {
  const total = noDirection();

  for (const edge of edges) {
    if (edge.memberId === from && edge.targetId === to) {
      total.replies += edge.replies;
      total.mentions += edge.mentions;
      total.reactions += edge.reactions;
    }
  }

  return total;
}

export function sorter(sort: SearchCriteria["sort"]): (a: SearchHit, b: SearchHit) => number {
  const key = (hit: SearchHit): number => {
    switch (sort) {
      case "voice":
        return hit.totals.voiceSeconds;
      case "social":
        return hit.totals.reactionsGiven + hit.totals.replies + hit.totals.mentions;
      case "recent":
        return hit.lastActiveAt?.getTime() ?? 0;
      default:
        return hit.totals.messages;
    }
  };

  return (a, b) => key(b) - key(a) || a.memberId.localeCompare(b.memberId);
}
