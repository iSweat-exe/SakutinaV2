import type { CatalogEntry } from "@/domain/progress/catalog.ts";
import type { CounterMetric } from "@/domain/progress/metrics.ts";

export type QuestPeriod = "daily" | "weekly";

/** Une quête solo : un compteur à faire avancer pendant la période (jour ou semaine du serveur). */
export type QuestDef = Readonly<{
  id: string;
  period: QuestPeriod;
  metric: CounterMetric;
  goal: number;
  xp: number;
  coins: number;
  en: Readonly<{ name: string; description: string }>;
}>;

const q = (
  id: string,
  period: QuestPeriod,
  metric: CounterMetric,
  goal: number,
  xp: number,
  coins: number,
  name: string,
  description: string,
): QuestDef => ({
  id,
  period,
  metric,
  goal,
  xp,
  coins,
  en: { name, description },
});

/** Les quêtes du jour tirées parmi celles-ci (3 par membre) : petites, faites en une soirée. */
export const DAILY_QUESTS: readonly QuestDef[] = [
  q("d_chat", "daily", "messages", 20, 15, 15, "Chat a bit", "Send 20 messages today."),
  q("d_voice", "daily", "voice_minutes", 20, 15, 15, "Say hello", "Spend 20 minutes in voice today."),
  q("d_react", "daily", "reactions", 10, 10, 10, "Show some love", "React to 10 messages today."),
  q("d_work", "daily", "work", 1, 10, 15, "Do the job", "Work once today."),
  q("d_daily", "daily", "daily", 1, 10, 10, "Morning ritual", "Claim your daily reward."),
  q("d_casino", "daily", "casino_plays", 3, 15, 15, "A little flutter", "Play 3 casino games today."),
  q("d_pay", "daily", "pay_sent", 1, 15, 15, "Share the wealth", "Pay another member today."),
  q("d_market", "daily", "market_trades", 1, 15, 15, "Market watcher", "Trade one share today."),
];

/** Les quêtes de la semaine (3 par membre) : plus longues, étalées sur plusieurs jours. */
export const WEEKLY_QUESTS: readonly QuestDef[] = [
  q("w_chat", "weekly", "messages", 150, 60, 80, "Regular voice", "Send 150 messages this week."),
  q("w_voice", "weekly", "voice_minutes", 180, 60, 80, "Long conversations", "Spend 3 hours in voice this week."),
  q("w_react", "weekly", "reactions", 60, 40, 50, "Supporter", "React to 60 messages this week."),
  q("w_work", "weekly", "work", 7, 50, 70, "Honest living", "Work 7 times this week."),
  q("w_daily", "weekly", "daily", 5, 40, 50, "Five mornings", "Claim your daily reward 5 times this week."),
  q("w_casino", "weekly", "casino_plays", 20, 50, 60, "High spirits", "Play 20 casino games this week."),
  q("w_shop", "weekly", "shop_buys", 2, 40, 50, "Retail therapy", "Buy 2 items from the shop this week."),
  q("w_events", "weekly", "events_won", 1, 60, 80, "Quick on the draw", "Win a random event this week."),
];

export const QUESTS: readonly QuestDef[] = [...DAILY_QUESTS, ...WEEKLY_QUESTS];

/** Combien de quêtes de chaque période un membre reçoit. */
export const QUESTS_PER_PERIOD = 3;

/** Une quête de tout le serveur : la communauté la fait ensemble, et l'économie s'enrichit (jamais un membre directement). */
export type CommunityQuestDef = Readonly<{
  id: string;
  metric: CounterMetric;
  /** Objectif par membre ; l'objectif de la semaine est cette valeur fois la taille du serveur sans les bots (voir `goalMembers`). */
  perMember: number;
  en: Readonly<{ name: string; description: string }>;
}>;

export const COMMUNITY_QUESTS: readonly CommunityQuestDef[] = [
  { id: "c_chat", metric: "messages", perMember: 40, en: { name: "A lively week", description: "Together, send enough messages." } },
  {
    id: "c_voice",
    metric: "voice_minutes",
    perMember: 60,
    en: { name: "Voices carry", description: "Together, spend enough time in voice." },
  },
  { id: "c_react", metric: "reactions", perMember: 20, en: { name: "Warm reactions", description: "Together, react to enough messages." } },
  { id: "c_work", metric: "work", perMember: 3, en: { name: "Everyone to work", description: "Together, work enough shifts." } },
  {
    id: "c_casino",
    metric: "casino_plays",
    perMember: 8,
    en: { name: "A busy casino", description: "Together, play enough casino games." },
  },
];

/** Jusqu'à ce nombre de membres, chacun compte en entier ; au-delà, la moitié ; au-delà de `GOAL_MEMBERS_CAP`, plus rien. */
const GOAL_FULL_MEMBERS = 50;
const GOAL_MEMBERS_CAP = 500;

/**
 * Nombre de membres que l'objectif de la semaine prend en compte : ceux du serveur, bots exclus. Un grand serveur compte
 * moins que proportionnellement (tous ses membres ne sont pas actifs), avec un plancher pour un très petit serveur.
 */
export function goalMembers(humans: number): number {
  const counted = Math.min(Math.max(humans, 0), GOAL_MEMBERS_CAP);

  return Math.max(5, Math.min(counted, GOAL_FULL_MEMBERS) + Math.floor(Math.max(counted - GOAL_FULL_MEMBERS, 0) / 2));
}

/** Objectif de la semaine : l'objectif par membre fois la taille du serveur (membres humains, voir `goalMembers`). */
export const communityGoal = (def: CommunityQuestDef, humans: number): number => def.perMember * goalMembers(humans);

/** XP donnée à chaque participant quand la quête communautaire est faite, et part minimale (de l'objectif) pour compter comme participant. */
export const COMMUNITY_XP = 60;
export const COMMUNITY_MIN_SHARE_PERMILLE = 20;

/** Une période de quêtes : le jour (`AAAA-MM-JJ`) ou le lundi (`AAAA-MM-JJ`) de la semaine, dans le fuseau du serveur. */
export function periodStart(now: Date, timeZone: string, period: QuestPeriod): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [year, month, day] = parts.split("-").map(Number) as [number, number, number];

  if (period === "daily") {
    return parts;
  }

  const local = new Date(Date.UTC(year, month - 1, day));
  const sinceMonday = (local.getUTCDay() + 6) % 7;

  return new Date(local.getTime() - sinceMonday * 86_400_000).toISOString().slice(0, 10);
}

/** Petit générateur déterministe (mulberry32) : le même tirage pour le même membre et la même période. */
function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;

  for (let index = 0; index < seed.length; index += 1) {
    h = Math.imul(h ^ seed.charCodeAt(index), 3432918353);
    h = (h << 13) | (h >>> 19);
  }

  let state = h >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tire `QUESTS_PER_PERIOD` quêtes, toutes différentes, pour ce membre et cette période (le tirage ne change pas si on le refait). */
export function drawQuests(guildId: string, memberId: string, period: QuestPeriod, start: string): readonly QuestDef[] {
  const pool = [...(period === "daily" ? DAILY_QUESTS : WEEKLY_QUESTS)];
  const random = seeded(`${guildId}:${memberId}:${period}:${start}`);
  const picked: QuestDef[] = [];

  while (picked.length < QUESTS_PER_PERIOD && pool.length > 0) {
    picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
  }

  return picked;
}

/** La quête de la semaine pour un serveur : la même pour tous, choisie par la semaine. */
export function drawCommunityQuest(guildId: string, start: string): CommunityQuestDef {
  return COMMUNITY_QUESTS[Math.floor(seeded(`${guildId}:community:${start}`)() * COMMUNITY_QUESTS.length)]!;
}

/** Le catalogue des quêtes tel que le panneau le lit (`catalog_entry`, kind `quest`). */
export function questCatalogEntries(): readonly CatalogEntry[] {
  return [
    ...QUESTS.map((def, index): CatalogEntry => ({
      kind: "quest",
      id: def.id,
      sort: index,
      data: {
        name: def.en.name,
        description: def.en.description,
        period: def.period,
        metric: def.metric,
        goal: def.goal,
        xp: def.xp,
        coins: def.coins,
      },
    })),
    ...COMMUNITY_QUESTS.map((def, index): CatalogEntry => ({
      kind: "quest",
      id: def.id,
      sort: 1000 + index,
      data: { name: def.en.name, description: def.en.description, period: "community", metric: def.metric, per_member: def.perMember },
    })),
  ];
}
