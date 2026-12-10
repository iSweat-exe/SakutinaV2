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
    expect(parseClientMessage('{"type":"unvote"}')).toEqual({ type: "unvote" });
    expect(parseClientMessage('{"type":"enter"}')).toEqual({ type: "enter" });
    expect(parseClientMessage('{"type":"back"}')).toEqual({ type: "back" });
    expect(parseClientMessage('{"type":"react","emoji":"🔥"}')).toEqual({ type: "react", emoji: "🔥" });
    expect(parseClientMessage('{"type":"react","emoji":"<script>"}')).toBeNull();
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
