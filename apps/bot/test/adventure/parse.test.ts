import { describe, expect, test } from "bun:test";

import { parseAdventureAction } from "@/adventure/parse.ts";

const requestId = "abcdefgh-1234";

describe("parseAdventureAction", () => {
  test("accepte chaque action avec ses seuls champs, sans rien laisser passer d'autre", () => {
    expect(parseAdventureAction({ type: "overview", guildId: "1", extra: true })).toEqual({ type: "overview" });
    expect(parseAdventureAction({ type: "daily", requestId, memberId: "42" })).toEqual({ type: "daily", requestId });
    expect(parseAdventureAction({ type: "shop_buy", requestId, itemId: "abc", quantity: 2 })).toEqual({
      type: "shop_buy",
      requestId,
      itemId: "abc",
      quantity: 2,
    });
    expect(parseAdventureAction({ type: "job_sell", requestId, itemId: "wheat", quantity: "all" })).toMatchObject({ quantity: "all" });
    expect(parseAdventureAction({ type: "market_trade", requestId, asset: "nasdaq", side: "sell", count: 3 })).toEqual({
      type: "market_trade",
      requestId,
      asset: "nasdaq",
      side: "sell",
      count: 3,
    });
    expect(parseAdventureAction({ type: "job_move", action: { professionId: "farming", move: "plant", cropId: "wheat", x: 1 } })).toEqual({
      type: "job_move",
      action: { professionId: "farming", move: "plant", cropId: "wheat" },
    });
    expect(parseAdventureAction({ type: "job_move", action: { professionId: "fishing", move: "reel" } })).toEqual({
      type: "job_move",
      action: { professionId: "fishing", move: "reel" },
    });
  });

  test("refuse ce qui n'est pas une action valide", () => {
    const refused: unknown[] = [
      null,
      "daily",
      42,
      {},
      { type: "nope" },
      { type: "daily" },
      { type: "daily", requestId: "court" },
      { type: "daily", requestId: "a".repeat(65) },
      { type: "daily", requestId: "avec des espaces!" },
      { type: "shop_buy", requestId, itemId: "abc", quantity: 0 },
      { type: "shop_buy", requestId, itemId: "abc", quantity: 1.5 },
      { type: "shop_buy", requestId, itemId: "abc", quantity: 1_001 },
      { type: "shop_buy", requestId, itemId: "abc", quantity: "2" },
      { type: "shop_buy", requestId, itemId: "../etc", quantity: 1 },
      { type: "job_sell", requestId, itemId: "wheat", quantity: "tout" },
      { type: "market_trade", requestId, asset: "gold", side: "buy", count: 1 },
      { type: "market_trade", requestId, asset: "casino", side: "short", count: 1 },
      { type: "job_move", action: { professionId: "farming", move: "plant" } },
      { type: "job_move", action: { professionId: "mining", move: "dig" } },
      { type: "job_move", action: { professionId: "fishing", move: "harvest" } },
      { type: "job_move" },
    ];

    for (const value of refused) expect(parseAdventureAction(value)).toBeNull();
  });
});
