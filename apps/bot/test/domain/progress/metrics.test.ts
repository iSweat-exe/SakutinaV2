import { describe, expect, test } from "bun:test";

import { isBestMetric, isMetric, metricsOfEntry } from "@/domain/progress/metrics.ts";

const entry = (reason: string, kind: "earn" | "spend" = "earn", amount = 100) =>
  ({ kind, reason, amount }) as Parameters<typeof metricsOfEntry>[0];

describe("compteurs tirés du grand livre", () => {
  test("le travail compte une fois et rapporte des pièces gagnées", () => {
    expect(metricsOfEntry(entry("work", "earn", 40), 0)).toEqual([
      { metric: "work", delta: 1 },
      { metric: "coins_earned", delta: 40 },
    ]);
  });

  test("le daily retient la série du compte après l'écriture", () => {
    expect(metricsOfEntry(entry("daily", "earn", 25), 7)).toEqual([
      { metric: "daily", delta: 1 },
      { metric: "daily_streak", best: 7 },
      { metric: "coins_earned", delta: 25 },
    ]);
  });

  test("un événement gagné compte comme gagné pour de bon", () => {
    expect(metricsOfEntry(entry("event", "earn", 60), 0)).toEqual([
      { metric: "events_won", delta: 1 },
      { metric: "coins_earned", delta: 60 },
    ]);
  });

  test("un virement envoyé, un achat et un échange comptent, sans pièces gagnées", () => {
    expect(metricsOfEntry(entry("pay:to:42", "spend"), 0)).toEqual([{ metric: "pay_sent", delta: 1 }]);
    expect(metricsOfEntry(entry("shop:buy:epee", "spend"), 0)).toEqual([{ metric: "shop_buys", delta: 1 }]);

    for (const reason of ["market:buy:x", "market:sell:x", "market:nasdaq:buy:QQQ", "market:nasdaq:sell:QQQ"]) {
      expect(metricsOfEntry(entry(reason), 0)).toEqual([{ metric: "market_trades", delta: 1 }]);
    }
  });

  test("le casino compte chaque partie, et une victoire seulement si elle rapporte", () => {
    expect(metricsOfEntry(entry("casino:slots:win"), 0)).toEqual([
      { metric: "casino_plays", delta: 1 },
      { metric: "casino_wins", delta: 1 },
    ]);
    expect(metricsOfEntry(entry("casino:slots:jackpot"), 0)).toEqual([
      { metric: "casino_plays", delta: 1 },
      { metric: "casino_wins", delta: 1 },
    ]);
    expect(metricsOfEntry(entry("casino:slots:loss", "spend"), 0)).toEqual([{ metric: "casino_plays", delta: 1 }]);
    expect(metricsOfEntry(entry("casino:roulette:win", "spend"), 0)).toEqual([{ metric: "casino_plays", delta: 1 }]);
  });

  test("les gains du casino ne comptent jamais comme de l'argent gagné (pas de boucle de récompenses)", () => {
    for (const change of metricsOfEntry(entry("casino:slots:win", "earn", 999), 0)) {
      expect(change.metric).not.toBe("coins_earned");
    }
  });

  test("les récompenses de progression et les raisons inconnues ne font rien avancer", () => {
    for (const reason of ["level:5", "achievement:first", "quest:daily", "bank:withdraw", "pay:from:42", "casino:slots:bet"]) {
      expect(metricsOfEntry(entry(reason), 3)).toEqual([]);
    }
  });

  test("une dépense de travail n'est pas un gain", () => {
    expect(metricsOfEntry(entry("work", "spend", 10), 0)).toEqual([{ metric: "work", delta: 1 }]);
  });
});

test("les gardes de type distinguent les compteurs cumulés des meilleurs scores", () => {
  expect(isMetric("work")).toBe(true);
  expect(isMetric("nimporte")).toBe(false);
  expect(isBestMetric("daily_streak")).toBe(true);
  expect(isBestMetric("work")).toBe(false);
});
