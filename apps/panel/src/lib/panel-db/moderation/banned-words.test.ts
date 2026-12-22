import { expect, test } from "bun:test";
import { addWords, matchParts } from "./banned-words";

test("ajouter des mots : nettoyés, sans doublon, bornés, et dit ce qui s'est passé", () => {
  expect(addWords(["censure"], "  Abus   de pouvoir, CENSURE\n\nx".concat("y".repeat(40)))).toEqual({
    list: ["censure", "abus de pouvoir"],
    note: "1 word added · 1 already in the list · 1 left out: longer than 32 characters",
  });

  const full = Array.from({ length: 100 }, (_, index) => `mot${index}`);
  expect(addWords(full, "encore").note).toBe("1 left out: the list is full");
});

test("essayer un message : mots entiers seulement, la casse ne compte pas", () => {
  expect(matchParts("Stop la CENSURE ici", ["censure"])).toEqual({
    parts: [
      { text: "Stop la ", hit: false },
      { text: "CENSURE", hit: true },
      { text: " ici", hit: false },
    ],
    caught: true,
  });
  expect(matchParts("censurer", ["censure"]).caught).toBe(false);
  expect(matchParts("rien", []).caught).toBe(false);
});
