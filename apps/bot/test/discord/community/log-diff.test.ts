import { PermissionFlagsBits } from "discord.js";
import { expect, test } from "bun:test";

import { overwriteChanges, permissionChanges, permissionLabel } from "@/discord/community/log-diff.ts";

const { AddReactions, SendMessages, ManageRoles } = PermissionFlagsBits;

test("les permissions ont un libellé français, et une inconnue garde son nom découpé", () => {
  expect(permissionLabel("AddReactions")).toBe("Ajouter des réactions");
  expect(permissionLabel("SomethingNewFromDiscord")).toBe("Something New From Discord");
});

test("permissions gagnées et perdues par un rôle", () => {
  expect(permissionChanges(SendMessages, SendMessages | AddReactions)).toEqual({ added: ["Ajouter des réactions"], removed: [] });
  expect(permissionChanges(SendMessages | ManageRoles, SendMessages)).toEqual({ added: [], removed: ["Gérer les rôles"] });
  expect(permissionChanges(SendMessages, SendMessages)).toEqual({ added: [], removed: [] });
});

test("règles d'un salon : une ligne par permission changée, neutre / autorisé / refusé", () => {
  const before = new Map([
    ["role-1", { type: 0, allow: SendMessages, deny: 0n }],
    ["role-2", { type: 0, allow: 0n, deny: AddReactions }],
  ]);
  const after = new Map([
    ["role-1", { type: 0, allow: SendMessages | AddReactions, deny: 0n }],
    ["role-2", { type: 0, allow: 0n, deny: AddReactions }],
    ["membre-3", { type: 1, allow: 0n, deny: SendMessages }],
  ]);

  expect(overwriteChanges(before, after)).toEqual([
    { id: "role-1", type: 0, lines: ["Ajouter des réactions : neutre → autorisé"] },
    { id: "membre-3", type: 1, lines: ["Envoyer des messages : neutre → refusé"] },
  ]);
  // Une règle supprimée redevient neutre.
  expect(overwriteChanges(after, new Map())).toHaveLength(3);
  expect(overwriteChanges(before, before)).toEqual([]);
});
