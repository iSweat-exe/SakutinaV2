import { expect, test } from "bun:test";

import { DEFAULT_COMMUNITY_SETTINGS } from "@/domain/community/community-types.ts";
import { enteredHub, tempVoiceName } from "@/domain/community/temp-voice.ts";

test("le nom : {user} devient le nom du membre, sans caractère de contrôle, jamais vide, au plus 100 caractères", () => {
  expect(tempVoiceName("Salon de {user}", "Aiko")).toBe("Salon de Aiko");
  expect(tempVoiceName("{user}", "Aiko")).toBe("Aiko");
  expect(tempVoiceName("{user} & {user}", "Zed")).toBe("Zed & Zed");
  expect(tempVoiceName("Détente", "Aiko")).toBe("Détente");
  expect(tempVoiceName("a\n\tb", "Aiko")).toBe("a b");
  expect(tempVoiceName("{user}", "")).toBe("Vocal");
  expect(tempVoiceName("{user}", "x".repeat(150))).toHaveLength(100);
});

test("entrer dans le salon d'origine : seulement ouvert, configuré, et en y arrivant", () => {
  const open = { ...DEFAULT_COMMUNITY_SETTINGS.voice, enabled: true, hubChannelId: "hub" };

  expect(enteredHub(open, null, "hub")).toBe(true);
  expect(enteredHub(open, "autre", "hub")).toBe(true);
  expect(enteredHub(open, "hub", "hub")).toBe(false);
  expect(enteredHub(open, "hub", null)).toBe(false);
  expect(enteredHub(open, null, "autre")).toBe(false);
  expect(enteredHub({ ...open, enabled: false }, null, "hub")).toBe(false);
  expect(enteredHub({ ...open, hubChannelId: null }, null, null)).toBe(false);
});
