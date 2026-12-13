import { describe, expect, test } from "bun:test";

import { parseClientMessage } from "@/tables/messages.ts";
import { SESSION_TTL_MS, issueToken, verifyToken } from "@/tables/session-token.ts";

describe("messages du client", () => {
  test("les intentions valides sont lues, le reste est ignoré", () => {
    expect(parseClientMessage('{"type":"hit"}')).toEqual({ type: "hit" });
    expect(parseClientMessage('{"type":"bet","amount":50}')).toEqual({ type: "bet", amount: 50 });
    expect(parseClientMessage('{"type":"bet","amount":"50"}')).toBeNull();
    expect(parseClientMessage('{"type":"bet","amount":1.5}')).toBeNull();
    expect(parseClientMessage('{"type":"cheat"}')).toBeNull();
    expect(parseClientMessage("pas du json")).toBeNull();
    expect(parseClientMessage("null")).toBeNull();
  });

  test("achat d'un cosmétique : un emplacement et un identifiant texte, rien d'autre", () => {
    expect(parseClientMessage('{"type":"buy_cosmetic","slot":"backs","id":"damier"}')).toEqual({
      type: "buy_cosmetic",
      slot: "backs",
      id: "damier",
    });
    expect(parseClientMessage('{"type":"buy_cosmetic","slot":"backs"}')).toBeNull();
    expect(parseClientMessage('{"type":"equip","look":{"frames":"or"}}')).toEqual({ type: "equip", look: { frames: "or" } });
    expect(parseClientMessage('{"type":"equip","look":{"frames":3}}')).toBeNull();
    expect(parseClientMessage('{"type":"equip"}')).toBeNull();
    expect(parseClientMessage('{"type":"buy_cosmetic","slot":1,"id":"x"}')).toBeNull();
  });

  test("vote, retour et réaction : seuls les jeux et les emojis connus passent", () => {
    expect(parseClientMessage('{"type":"vote","game":"blackjack"}')).toEqual({ type: "vote", game: "blackjack" });
    expect(parseClientMessage('{"type":"vote","game":"pong"}')).toBeNull();
    expect(parseClientMessage('{"type":"vote","game":"poker"}')).toEqual({ type: "vote", game: "poker" });
    expect(parseClientMessage('{"type":"vote","game":"dice"}')).toEqual({ type: "vote", game: "dice" });
    expect(parseClientMessage('{"type":"solo","game":"slots"}')).toEqual({ type: "solo", game: "slots" });
    expect(parseClientMessage('{"type":"solo","game":"pong"}')).toBeNull();
    expect(parseClientMessage('{"type":"watch"}')).toEqual({ type: "watch" });
    expect(parseClientMessage('{"type":"watch","memberId":"123"}')).toEqual({ type: "watch", memberId: "123" });
    expect(parseClientMessage('{"type":"watch","memberId":12}')).toBeNull();
    expect(parseClientMessage('{"type":"unvote"}')).toEqual({ type: "unvote" });
    expect(parseClientMessage('{"type":"enter"}')).toEqual({ type: "enter" });
    expect(parseClientMessage('{"type":"back"}')).toEqual({ type: "back" });
    expect(parseClientMessage('{"type":"react","emoji":"🔥"}')).toEqual({ type: "react", emoji: "🔥" });
    expect(parseClientMessage('{"type":"react","emoji":"<script>"}')).toBeNull();
  });

  test("la machine à sous : un tour avec une mise entière, et le vote du jeu", () => {
    expect(parseClientMessage('{"type":"slots_spin","bet":50}')).toEqual({ type: "slots_spin", bet: 50 });
    expect(parseClientMessage('{"type":"slots_spin","bet":"50"}')).toBeNull();
    expect(parseClientMessage('{"type":"slots_spin","bet":1.5}')).toBeNull();
    expect(parseClientMessage('{"type":"vote","game":"snake"}')).toEqual({ type: "vote", game: "snake" });
    expect(parseClientMessage('{"type":"snake_ready","bet":25}')).toEqual({ type: "snake_ready", bet: 25 });
    expect(parseClientMessage('{"type":"snake_ready","bet":"25"}')).toBeNull();
    expect(parseClientMessage('{"type":"snake_dir","dir":3}')).toEqual({ type: "snake_dir", dir: 3 });
    expect(parseClientMessage('{"type":"snake_dir","dir":4}')).toBeNull();
    expect(parseClientMessage('{"type":"snake_use"}')).toEqual({ type: "snake_use" });
    expect(parseClientMessage('{"type":"vote","game":"slots"}')).toEqual({ type: "vote", game: "slots" });
  });

  test("la grille de roulette : un objet de nombres, rien d'autre", () => {
    expect(parseClientMessage('{"type":"roulette_ready","bets":{"red":20,"n5":10}}')).toEqual({
      type: "roulette_ready",
      bets: { red: 20, n5: 10 },
    });
    expect(parseClientMessage('{"type":"roulette_ready","bets":{"red":"20"}}')).toBeNull();
    expect(parseClientMessage('{"type":"roulette_ready","bets":[1]}')).toBeNull();
    expect(parseClientMessage('{"type":"roulette_ready"}')).toBeNull();
    expect(parseClientMessage('{"type":"vote","game":"roulette"}')).toEqual({ type: "vote", game: "roulette" });
  });

  test("les dés et le poker : un bulletin, un montant ou une relance entière, rien d'autre", () => {
    expect(parseClientMessage('{"type":"dice_ready","bets":{"under":20,"t2":10}}')).toEqual({
      type: "dice_ready",
      bets: { under: 20, t2: 10 },
    });
    expect(parseClientMessage('{"type":"dice_ready","bets":{"under":"20"}}')).toBeNull();
    expect(parseClientMessage('{"type":"dice_ready","bets":[1]}')).toBeNull();
    expect(parseClientMessage('{"type":"dice_unready"}')).toEqual({ type: "dice_unready" });
    expect(parseClientMessage('{"type":"poker_sit","amount":500}')).toEqual({ type: "poker_sit", amount: 500 });
    expect(parseClientMessage('{"type":"poker_sit","amount":"500"}')).toBeNull();
    expect(parseClientMessage('{"type":"poker_sit","amount":1.5}')).toBeNull();
    expect(parseClientMessage('{"type":"poker_raise","to":40}')).toEqual({ type: "poker_raise", to: 40 });
    expect(parseClientMessage('{"type":"poker_raise","to":null}')).toBeNull();
    expect(parseClientMessage('{"type":"poker_raise"}')).toBeNull();
    for (const type of ["poker_fold", "poker_call", "poker_leave"] as const)
      expect(parseClientMessage(`{"type":"${type}","to":9}`)).toEqual({ type });
  });

  test("un champ en trop ne passe pas dans le message", () => {
    expect(parseClientMessage('{"type":"stand","memberId":"autre"}')).toEqual({ type: "stand" });
  });
});

describe("jeton de session", () => {
  const claims = { userId: "1", name: "Ana", guildId: "2", channelId: "3", expiresAt: 1_000 + SESSION_TTL_MS };

  test("un jeton valide est relu à l'identique", () => {
    expect(verifyToken(issueToken(claims, "secret"), "secret", 1_000)).toEqual(claims);
  });

  test("mauvais secret, jeton modifié, expiré ou mal formé : refusé", () => {
    const token = issueToken(claims, "secret");
    const [payload, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...claims, userId: "9" })).toString("base64url");

    expect(verifyToken(token, "autre", 1_000)).toBeNull();
    expect(verifyToken(`${forged}.${signature}`, "secret", 1_000)).toBeNull();
    expect(verifyToken(token, "secret", claims.expiresAt + 1)).toBeNull();
    expect(verifyToken(`${payload}`, "secret", 1_000)).toBeNull();
    expect(verifyToken("a.b.c", "secret", 1_000)).toBeNull();
    expect(verifyToken("", "secret", 1_000)).toBeNull();
  });
});
