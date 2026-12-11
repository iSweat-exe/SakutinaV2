import type { Metric } from "@/domain/progress/metrics.ts";

/** Une entrée du catalogue telle que le panneau la lit (`catalog_entry`) : textes anglais compris. */
export type CatalogEntry = Readonly<{
  kind: "achievement" | "quest" | "job";
  id: string;
  sort: number;
  data: Readonly<Record<string, unknown>>;
}>;

export type AchievementDef = Readonly<{
  id: string;
  metric: Metric;
  threshold: number;
  xp: number;
  coins: number;
  secret: boolean;
  /** Textes affichés dans le panneau (en anglais) ; les textes de Discord sont dans `discord/messages/progress.ts`. */
  en: Readonly<{ name: string; description: string }>;
}>;

const a = (
  id: string,
  metric: Metric,
  threshold: number,
  xp: number,
  coins: number,
  name: string,
  description: string,
  secret = false,
): AchievementDef => ({
  id,
  metric,
  threshold,
  xp,
  coins,
  secret,
  en: { name, description },
});

/**
 * Les succès. Chacun se débloque quand un compteur atteint son seuil et rapporte un peu d'XP et un peu d'argent
 * (payé par la réserve, dans la limite du budget du jour). Les récompenses croissent avec la difficulté.
 */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  a("first_words", "messages", 1, 10, 20, "First words", "Send your first message."),
  a("chatterbox", "messages", 100, 40, 60, "Chatterbox", "Send 100 messages."),
  a("storyteller", "messages", 1000, 120, 200, "Storyteller", "Send 1,000 messages."),
  a("voice_of_the_server", "messages", 10000, 400, 800, "Voice of the server", "Send 10,000 messages.", true),
  a("first_hour", "voice_minutes", 60, 30, 40, "First hour", "Spend an hour in voice."),
  a("regular_caller", "voice_minutes", 600, 100, 150, "Regular caller", "Spend 10 hours in voice."),
  a("voice_pillar", "voice_minutes", 6000, 400, 700, "Voice pillar", "Spend 100 hours in voice."),
  a("applause", "reactions", 50, 30, 40, "Applause", "React to 50 messages."),
  a("crowd_pleaser", "reactions", 500, 120, 200, "Crowd pleaser", "React to 500 messages."),
  a("first_job", "work", 1, 10, 20, "First paycheck", "Work for the first time."),
  a("hard_worker", "work", 50, 60, 100, "Hard worker", "Work 50 times."),
  a("workaholic", "work", 500, 250, 500, "Workaholic", "Work 500 times."),
  a("daily_start", "daily", 1, 10, 20, "Good morning", "Claim your daily reward."),
  a("monthly", "daily", 30, 80, 150, "A month of mornings", "Claim your daily reward 30 times."),
  a("centurion", "daily", 100, 200, 400, "Centurion", "Claim your daily reward 100 times."),
  a("week_streak", "daily_streak", 7, 60, 100, "Seven in a row", "Reach a 7-day daily streak."),
  a("unbroken", "daily_streak", 30, 300, 600, "Unbroken", "Reach a 30-day daily streak.", true),
  a("generous", "pay_sent", 1, 10, 20, "Generous", "Pay another member."),
  a("patron", "pay_sent", 25, 80, 150, "Patron", "Pay other members 25 times."),
  a("first_bet", "casino_plays", 1, 10, 20, "First bet", "Play a casino game."),
  a("regular_gambler", "casino_plays", 100, 80, 150, "Regular gambler", "Play 100 casino games."),
  a("lucky", "casino_wins", 25, 80, 150, "Lucky", "Win 25 casino games."),
  a("high_roller", "casino_wins", 250, 300, 600, "High roller", "Win 250 casino games.", true),
  a("shopper", "shop_buys", 1, 10, 20, "Shopper", "Buy something in the shop."),
  a("collector", "shop_buys", 25, 100, 200, "Collector", "Buy 25 things in the shop."),
  a("investor", "market_trades", 1, 20, 40, "Investor", "Trade a share on the market."),
  a("trader", "market_trades", 50, 120, 250, "Trader", "Trade shares 50 times."),
  a("quick_hands", "events_won", 1, 20, 40, "Quick hands", "Win a random event."),
  a("event_hunter", "events_won", 20, 150, 300, "Event hunter", "Win 20 random events."),
  a("rich", "coins_earned", 10000, 100, 200, "Earner", "Earn 10,000 coins from work, dailies and events."),
  a("level_5", "level", 5, 50, 100, "Level 5", "Reach level 5."),
  a("level_10", "level", 10, 100, 200, "Level 10", "Reach level 10."),
  a("level_25", "level", 25, 300, 600, "Level 25", "Reach level 25."),
  a("level_50", "level", 50, 800, 1500, "Level 50", "Reach level 50.", true),
];

/** Le catalogue tel qu'il est écrit en base à chaque démarrage. */
export function catalogEntries(): readonly CatalogEntry[] {
  return ACHIEVEMENTS.map((achievement, index) => ({
    kind: "achievement",
    id: achievement.id,
    sort: index,
    data: {
      name: achievement.en.name,
      description: achievement.en.description,
      metric: achievement.metric,
      threshold: achievement.threshold,
      xp: achievement.xp,
      coins: achievement.coins,
      secret: achievement.secret,
    },
  }));
}
