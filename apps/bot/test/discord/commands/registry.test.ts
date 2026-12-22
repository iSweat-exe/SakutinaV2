import { expect, test } from "bun:test";

import { ROLES } from "@/domain/permissions/permissions.ts";
import { SOCIAL_ACTIONS } from "@/domain/social/social-types.ts";
import type { Command, CommandGroup } from "@/discord/commands/command.ts";
import {
  MAX_SUBCOMMANDS,
  allowsDirectMessages,
  applicationCommands,
  buildApplicationCommands,
  chunkName,
  commandPath,
  commands,
  findCommand,
  groups,
} from "@/discord/commands/index.ts";

const ApplicationCommandOptionSubcommand = 1;

test("les commandes sont rangées par section : 30 commandes de premier niveau au lieu de 144", () => {
  expect(groups.map((group) => [group.name, group.commands.map((command) => command.definition.name)])).toEqual([
    ["economy", ["balance", "work", "daily", "deposit", "withdraw", "history", "pay"]],
    ["casino", ["slots", "blackjack", "roulette", "coinflip", "dice", "wheel", "plinko", "des", "poker"]],
    ["market", ["view", "buy", "sell", "nasdaq", "nasdaq-buy", "nasdaq-sell"]],
    ["shop", ["view", "buy", "sell"]],
    ["player", ["inventory", "use", "gift"]],
    ["interact", [...SOCIAL_ACTIONS]],
    ["marry", ["propose", "divorce", "status"]],
    ["social", ["stats", "top", "privacy", "block", "unblock", "blocked"]],
    ["bot", ["help", "changelog"]],
    ["suggestion", ["send"]],
    ["nsfw", ["neko", "waifu"]],
    ["shop-admin", ["add", "edit", "remove", "stock", "give", "take"]],
    ["me", ["stats", "xp", "achievements", "quests", "job", "card", "forget"]],
    ["info", ["user", "avatar", "ping"]],
    ["server", ["info", "leaderboard", "channels", "stats", "inactive", "health", "treasury", "lockdown", "unlock", "alerts"]],
    ["mod", ["warn", "warnings", "unwarn", "timeout", "untimeout", "kick", "ban", "unban", "purge", "tempmute", "tempban", "scheduled"]],
    ["role", ["all", "members", "give", "cancel", "list"]],
    ["ticket", ["panel", "close", "add", "remove"]],
    ["verification", ["create"]],
    ["poll", ["create"]],
    ["invites", ["show", "top"]],
    ["counting", ["set", "off"]],
    ["sticky", ["set", "remove"]],
    ["birthday", ["set", "remove", "view", "config"]],
    ["starboard", ["set", "off"]],
    ["giveaway", ["start", "end", "reroll", "cancel"]],
    ["job", ["list", "choose", "play", "inventory", "market", "sell"]],
    ["bug", ["report"]],
    ["config", ["start"]],
    ["phaethon", ["profile", "search", "compare", "activity", "watchlist"]],
  ]);
  expect(applicationCommands().map((command) => command.name)).toEqual([
    "economy",
    "casino",
    "market",
    "shop",
    "player",
    "interact",
    "marry",
    "social",
    "bot",
    "suggestion",
    "nsfw",
    "shop-admin",
    "me",
    "info",
    "server",
    "mod",
    "role",
    "ticket",
    "verification",
    "poll",
    "invites",
    "counting",
    "sticky",
    "birthday",
    "starboard",
    "giveaway",
    "job",
    "bug",
    "config",
    "phaethon",
  ]);
  expect(commands).toHaveLength(144);
});

test("chaque commande publiée est un groupe de sous-commandes dans les limites de Discord", () => {
  for (const published of applicationCommands()) {
    expect(published.name).toMatch(/^[a-z0-9_-]{1,32}$/);
    expect(published.description.length).toBeGreaterThan(0);
    expect(published.description.length).toBeLessThanOrEqual(100);
    expect(published.options?.length).toBeGreaterThan(0);
    expect(published.options!.length).toBeLessThanOrEqual(MAX_SUBCOMMANDS);

    const names = published.options!.map((option) => option.name);

    expect(new Set(names).size).toBe(names.length);

    for (const option of published.options!) {
      expect(option.type).toBe(ApplicationCommandOptionSubcommand);
    }
  }
});

test("les sections et leurs sous-commandes sont résolues par le registre", () => {
  for (const group of groups) {
    for (const command of group.commands) {
      expect(findCommand(group.name, command.definition.name)).toBe(command);
    }
  }

  expect(findCommand("economy", "inconnue")).toBeUndefined();
  expect(findCommand("inconnue", "balance")).toBeUndefined();
  expect(findCommand("economy", null)).toBeUndefined();
  expect(commandPath("economy", "balance")).toBe("economy balance");
  expect(commandPath("economy", null)).toBe("economy");
});

test("chaque commande a un rôle valide et une description Discord valide", () => {
  for (const command of commands) {
    expect(ROLES).toContain(command.requiredRole);
    expect(command.definition.description.length).toBeGreaterThan(0);
    expect(command.definition.description.length).toBeLessThanOrEqual(100);
  }
});

test("la boutique : les membres achètent et revendent, seuls les administrateurs gèrent le catalogue et l'inventaire des autres", () => {
  for (const [section, name] of [
    ["shop", "view"],
    ["shop", "buy"],
    ["shop", "sell"],
    ["player", "inventory"],
    ["player", "use"],
    ["player", "gift"],
  ] as const) {
    expect(findCommand(section, name)!.requiredRole).toBe("member");
  }

  for (const command of groups.find((group) => group.name === "shop-admin")!.commands) {
    expect(["admin", "owner"]).toContain(command.requiredRole);
  }
});

test("chaque option à complétion automatique a un gestionnaire, et inversement", () => {
  for (const command of commands) {
    const autocompleted = (command.definition.options ?? []).some((option) => (option as { autocomplete?: boolean }).autocomplete === true);

    expect(typeof command.autocomplete === "function", command.definition.name).toBe(autocompleted);
  }
});

const role = (section: string, name: string) => findCommand(section, name)!.requiredRole;

test("le rôle se règle par sous-commande : une même section mêle membres et administrateurs", () => {
  expect(role("server", "info")).toBe("member");
  expect(role("server", "leaderboard")).toBe("member");

  for (const [section, name] of [
    ["server", "health"],
    ["server", "inactive"],
    ["server", "channels"],
    ["server", "stats"],
    ["phaethon", "profile"],
    ["phaethon", "search"],
    ["phaethon", "compare"],
    ["phaethon", "activity"],
  ] as const) {
    expect(["admin", "owner"]).toContain(role(section, name));
  }
});

test("la modération exige au moins modérateur, et les actions lourdes ou irréversibles administrateur", () => {
  for (const name of ["warn", "warnings", "timeout", "untimeout", "kick", "purge", "tempmute", "scheduled"]) {
    expect(["moderator", "admin", "owner"]).toContain(role("mod", name));
    expect(role("mod", name)).not.toBe("member");
  }

  for (const name of ["ban", "unban", "unwarn", "tempban"]) {
    expect(["admin", "owner"]).toContain(role("mod", name));
  }
});

test("chaque motif de sanction est obligatoire et borné", () => {
  for (const name of ["warn", "timeout", "kick", "ban", "tempmute", "tempban"]) {
    const reason = (findCommand("mod", name)!.definition.options ?? []).find((option) => option.name === "reason") as
      { required?: boolean; max_length?: number } | undefined;

    expect(reason?.required).toBe(true);
    expect(reason?.max_length).toBe(300);
  }
});

test("les commandes personnelles sont ouvertes à tous les membres", () => {
  for (const [section, name] of [
    ["me", "stats"],
    ["me", "xp"],
    ["me", "forget"],
    ["me", "card"],
    ["economy", "daily"],
    ["economy", "work"],
    ["info", "user"],
    ["info", "avatar"],
    ["info", "ping"],
  ] as const) {
    expect(role(section, name)).toBe("member");
  }
});

test("les options de période sont bornées à la durée de conservation", () => {
  for (const [section, name] of [
    ["me", "stats"],
    ["server", "leaderboard"],
    ["server", "channels"],
    ["server", "stats"],
  ] as const) {
    const days = (findCommand(section, name)!.definition.options ?? []).find((option) => option.name === "days") as
      { min_value?: number; max_value?: number } | undefined;

    expect(days?.min_value).toBe(1);
    expect(days?.max_value).toBe(30);
  }
});

test("un groupe de plus de 25 sous-commandes est scindé en /casino, /casino2…", () => {
  const sub = (name: string): Command => ({
    definition: { type: 1, name, description: name },
    requiredRole: "member",
    execute: async () => undefined,
  });
  const casino: CommandGroup = {
    name: "casino",
    description: "Jeux d'argent",
    commands: Array.from({ length: 27 }, (_, index) => sub(`jeu${index}`)),
  };

  const published = buildApplicationCommands([casino]);

  expect(published.map((command) => command.name)).toEqual(["casino", "casino2"]);
  expect(published.map((command) => command.options?.length)).toEqual([25, 2]);
  expect(published[1]?.options?.[0]).toMatchObject({ name: "jeu25" });
  expect(published[1]?.description).toBe("Jeux d'argent");
  expect(chunkName("casino", 0)).toBe("casino");
  expect(chunkName("casino", 2)).toBe("casino3");
});

test("le poids d'une commande publiée reste sous la limite de 8000 caractères de Discord", () => {
  for (const published of applicationCommands()) {
    expect(JSON.stringify(published).length).toBeLessThan(8_000);
  }
});

test("seuls /interact, /marry, /social et /bot sortent des serveurs, et leurs commandes sont toutes ouvertes à tous", () => {
  expect(groups.filter((group) => group.directMessages).map((group) => group.name)).toEqual(["interact", "marry", "social", "bot"]);
  expect(allowsDirectMessages("interact")).toBe(true);
  expect(allowsDirectMessages("marry")).toBe(true);
  expect(allowsDirectMessages("me")).toBe(false);
  expect(allowsDirectMessages("economy")).toBe(false);
  expect(allowsDirectMessages("inconnue")).toBe(false);

  // Sans serveur, personne n'a de rôle du bot : une commande réservée à un rôle plus élevé n'y serait jamais exécutable.
  for (const group of groups.filter((candidate) => candidate.directMessages)) {
    for (const command of group.commands) {
      expect(command.requiredRole, `${group.name} ${command.definition.name}`).toBe("member");
    }
  }
});
