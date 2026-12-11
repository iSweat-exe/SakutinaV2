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

  test("vote, retour et réaction : seuls les jeux et les emojis connus passent", () => {
    expect(parseClientMessage('{"type":"vote","game":"blackjack"}')).toEqual({ type: "vote", game: "blackjack" });
    expect(parseClientMessage('{"type":"vote","game":"poker"}')).toBeNull();
    expect(parseClientMessage('{"type":"solo","game":"slots"}')).toEqual({ type: "solo", game: "slots" });
    expect(parseClientMessage('{"type":"solo","game":"poker"}')).toBeNull();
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
    expect(parseClientMessage('{"type":"roulette_ready","bets":{"red":20,"n5":10}}')).toEqual({ type: "roulette_ready", bets: { red: 20, n5: 10 } });
    expect(parseClientMessage('{"type":"roulette_ready","bets":{"red":"20"}}')).toBeNull();
    expect(parseClientMessage('{"type":"roulette_ready","bets":[1]}')).toBeNull();
    expect(parseClientMessage('{"type":"roulette_ready"}')).toBeNull();
    expect(parseClientMessage('{"type":"vote","game":"roulette"}')).toEqual({ type: "vote", game: "roulette" });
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
