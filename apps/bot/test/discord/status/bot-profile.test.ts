import { expect, test } from "bun:test";
import type { Client } from "discord.js";

import { BIO_LIMIT, bioWithVersion, keepBotBioInSync, syncBotBio, versionLine } from "@/discord/status/bot-profile.ts";

test("la ligne de version : numéro seul, ou avec les 7 premiers caractères du commit", () => {
  expect(versionLine("0.1.0")).toBe("Version 0.1.0");
  expect(versionLine("0.1.0", null)).toBe("Version 0.1.0");
  expect(versionLine("0.1.0", "a1b2c3d4e5f6")).toBe("Version 0.1.0 (a1b2c3d)");
});

test("la bio : le texte existant est gardé, la version est ajoutée en dernière ligne", () => {
  expect(bioWithVersion("Un bot pour la communauté.", "Version 0.1.0")).toBe("Un bot pour la communauté.\n\nVersion 0.1.0");
  expect(bioWithVersion("Ligne 1\nLigne 2", "Version 0.1.0")).toBe("Ligne 1\nLigne 2\n\nVersion 0.1.0");
  expect(bioWithVersion(null, "Version 0.1.0")).toBe("Version 0.1.0");
  expect(bioWithVersion("", "Version 0.1.0")).toBe("Version 0.1.0");
});

test("la bio : l'ancienne ligne de version est remplacée, jamais empilée", () => {
  const first = bioWithVersion("Un bot.", "Version 0.1.0 (a1b2c3d)");

  expect(bioWithVersion(first, "Version 0.2.0 (e5f6a7b)")).toBe("Un bot.\n\nVersion 0.2.0 (e5f6a7b)");
  expect(bioWithVersion("Version 0.1.0", "Version 0.2.0")).toBe("Version 0.2.0");
  // Une phrase qui parle de version au milieu du texte n'est pas touchée.
  expect(bioWithVersion("Version française du bot.\nMerci.", "Version 0.1.0")).toBe("Version française du bot.\nMerci.\n\nVersion 0.1.0");
});

test("la bio : trop longue, le texte est raccourci mais la version reste entière", () => {
  const line = "Version 0.1.0 (a1b2c3d)";
  const result = bioWithVersion("x".repeat(500), line);

  expect(result.length).toBeLessThanOrEqual(BIO_LIMIT);
  expect(result.endsWith(`…\n\n${line}`)).toBe(true);
  expect(bioWithVersion(result, line)).toBe(result);
});

function fakeClient(description: string | null, failing = false) {
  const edits: { description: string }[] = [];
  const application = {
    description,
    edit: async (options: { description: string }) => {
      if (failing) throw new Error("rate limited");
      edits.push(options);
    },
  };
  const client = { application: { fetch: async () => application } } as unknown as Client<true>;

  return { client, edits };
}

test("syncBotBio écrit la version, puis ne fait plus rien tant qu'elle ne change pas", async () => {
  const { client, edits } = fakeClient("Un bot.");

  expect(await syncBotBio(client, "0.1.0", null)).toBe(true);
  expect(edits).toEqual([{ description: "Un bot.\n\nVersion 0.1.0" }]);

  const uptodate = fakeClient("Un bot.\n\nVersion 0.1.0");
  expect(await syncBotBio(uptodate.client, "0.1.0", null)).toBe(false);
  expect(uptodate.edits).toEqual([]);

  const newer = fakeClient("Un bot.\n\nVersion 0.1.0");
  expect(await syncBotBio(newer.client, "0.2.0", null)).toBe(true);
  expect(newer.edits).toEqual([{ description: "Un bot.\n\nVersion 0.2.0" }]);
});

test("un refus de Discord est journalisé sans faire échouer le démarrage", async () => {
  const { client } = fakeClient("Un bot.", true);

  expect(await syncBotBio(client, "0.1.0", null)).toBe(false);
});

test("un refus passager de Discord : la bio est réessayée plus tard jusqu'à réussir", async () => {
  const edits: { description: string }[] = [];
  let failures = 2;
  const application = {
    description: "Un bot.",
    edit: async (options: { description: string }) => {
      if (failures-- > 0) throw new Error("rate limited");
      edits.push(options);
    },
  };
  const client = { application: { fetch: async () => application } } as unknown as Client<true>;
  const waits: number[] = [];

  expect(await keepBotBioInSync(client, "0.1.0", null, async (ms) => void waits.push(ms), [10, 20, 30])).toBe("updated");
  expect(waits).toEqual([10, 20]);
  expect(edits).toEqual([{ description: "Un bot.\n\nVersion 0.1.0" }]);
});

test("la bio déjà à jour n'est pas réécrite, un refus définitif s'arrête après les essais prévus", async () => {
  const current = fakeClient("Un bot.\n\nVersion 0.1.0");
  expect(await keepBotBioInSync(current.client, "0.1.0", null, async () => {}, [1])).toBe("current");

  const broken = fakeClient("Un bot.", true);
  const waits: number[] = [];
  expect(await keepBotBioInSync(broken.client, "0.1.0", null, async (ms) => void waits.push(ms), [1, 2])).toBe("failed");
  expect(waits).toEqual([1, 2]);
});
