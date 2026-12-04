import { expect, test } from "bun:test";
import type { AutocompleteInteraction } from "discord.js";

import { findCommand } from "@/discord/commands/index.ts";
import { shopBuyCommand } from "@/discord/commands/shop/buy.ts";
import { shopSellCommand } from "@/discord/commands/shop/sell.ts";
import { shopViewCommand } from "@/discord/commands/shop/view.ts";
import { inventoryCommand } from "@/discord/commands/player/inventory.ts";
import { useCommand } from "@/discord/commands/player/use.ts";
import { giftCommand } from "@/discord/commands/player/gift.ts";
import { addItemCommand } from "@/discord/commands/shop-admin/add.ts";
import { editItemCommand } from "@/discord/commands/shop-admin/edit.ts";
import { giveCommand, takeCommand } from "@/discord/commands/shop-admin/give.ts";
import { removeItemCommand } from "@/discord/commands/shop-admin/remove.ts";
import { stockCommand } from "@/discord/commands/shop-admin/stock.ts";
import { shopComponents, parseQuantity } from "@/discord/components/shop.ts";
import { inventoryComponents } from "@/discord/components/inventory.ts";
import { parseId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { GUILD, ME, OTHER, buttonInteraction, commandInteraction, createContext, isEphemeral, selectInteraction, user } from "../../../support/fakes.ts";
import { buttonsOf, textOf } from "../../../support/panel-text.ts";

const ROLE = "123456789012345678";

async function press(handler: ComponentHandler, fake: unknown, context: HandlerContext, customId: string) {
  const id = parseId(customId)!;

  await handler.handle(fake as never, context, id, { role: "member" });
}

/** Un article de boutique et un membre qui a de quoi l'acheter. */
async function stocked(price = 100) {
  const harness = createContext();
  const item = await harness.shopService.saveItem(GUILD, { name: "Épée", kind: "object", price, stock: 3, sellable: true, transferable: true });
  await harness.economyService.grantStartingBalance(GUILD, ME, 1_000);

  return { ...harness, item };
}

test("les commandes de boutique sont enregistrées avec le bon rôle", () => {
  expect(findCommand("shop", "buy")).toBe(shopBuyCommand);
  expect(findCommand("shop", "sell")).toBe(shopSellCommand);
  expect(findCommand("shop", "view")).toBe(shopViewCommand);
  expect(findCommand("player", "inventory")).toBe(inventoryCommand);
  expect(findCommand("player", "use")).toBe(useCommand);
  expect(findCommand("player", "gift")).toBe(giftCommand);
  expect(findCommand("shop-admin", "add")).toBe(addItemCommand);

  for (const command of [addItemCommand, editItemCommand, removeItemCommand, stockCommand, giveCommand, takeCommand]) {
    expect(command.requiredRole).toBe("admin");
  }
});

test("/shop view : le catalogue est privé, liste les articles en vente et propose le menu et la page", async () => {
  const { context } = await stocked();
  const command = commandInteraction({});

  await shopViewCommand.execute(command.fake, context, { role: "member" });

  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(textOf(command.replies[0])).toContain("Épée");
  expect(textOf(command.replies[0])).toContain(formatCoins(100));
});

test("/shop view : une boutique vide ou fermée le dit", async () => {
  const { context, shopService } = createContext();
  const empty = commandInteraction({});

  await shopViewCommand.execute(empty.fake, context, { role: "member" });
  expect(textOf(empty.replies[0])).toContain(messages.shop.view.empty);

  await shopService.saveSettings(GUILD, { enabled: false, resalePercent: 50, boostMaxPercent: 200 });
  const closed = commandInteraction({});

  await shopViewCommand.execute(closed.fake, context, { role: "member" });
  expect(textOf(closed.replies[0])).toContain(messages.shop.view.closed);
});

test("/shop buy : achète, répond en privé, le stock et le solde suivent", async () => {
  const { context, economyService, shopService, item } = await stocked();
  const command = commandInteraction({ strings: { item: item.id }, integers: { quantity: 2 } });

  await shopBuyCommand.execute(command.fake, context, { role: "member" });

  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(textOf(command.replies[0])).toContain(messages.shop.buy.title);
  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(800);
  expect((await shopService.item(GUILD, item.id))?.stock).toBe(1);
});

test("/shop buy : le même identifiant d'interaction ne paie pas deux fois", async () => {
  const { context, economyService, item } = await stocked();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await shopBuyCommand.execute(commandInteraction({ id: "same", strings: { item: item.id } }).fake, context, { role: "member" });
  }

  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(900);
});

test("/shop buy : fonds insuffisants, article inconnu, épuisé — refus clairs et rien n'est débité", async () => {
  const { context, economyService, item } = await stocked(5_000);
  const poor = commandInteraction({ strings: { item: item.id } });
  await shopBuyCommand.execute(poor.fake, context, { role: "member" });
  expect(textOf(poor.replies[0])).toContain(messages.economy.errors.insufficientTitle);

  const unknown = commandInteraction({ strings: { item: crypto.randomUUID() } });
  await shopBuyCommand.execute(unknown.fake, context, { role: "member" });
  expect(textOf(unknown.replies[0])).toContain(messages.shop.errors.notFoundTitle);

  const soldOut = await context.shopService.saveItem(GUILD, { name: "Rareté", kind: "object", price: 1, stock: 0 });
  const empty = commandInteraction({ strings: { item: soldOut.id } });
  await shopBuyCommand.execute(empty.fake, context, { role: "member" });
  expect(textOf(empty.replies[0])).toContain(messages.shop.errors.soldOutTitle);

  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(1_000);
});

test("l'autocomplétion de /shop buy ne propose que les articles en vente de ce serveur", async () => {
  const { context, shopService } = await stocked();
  await shopService.saveItem(GUILD, { name: "Caché", kind: "object", price: 1, active: false });
  await shopService.saveItem("autre-serveur", { name: "Étranger", kind: "object", price: 1 });
  let proposed: { name: string; value: string }[] = [];
  const interaction = {
    guildId: GUILD,
    options: { getFocused: () => "ép" },
    respond: async (choices: { name: string; value: string }[]) => {
      proposed = choices;
    },
  } as unknown as AutocompleteInteraction;

  await shopBuyCommand.autocomplete!(interaction, context, { role: "member" });

  expect(proposed.map((choice) => choice.name)).toEqual(["Épée"]);
});

test("le catalogue interactif : détail d'un article, puis achat par le bouton", async () => {
  const { context, economyService, item } = await stocked();
  const pick = selectInteraction({ values: [item.id] });

  await press(shopComponents, pick.fake, context, `sh:pick:${ME}`);

  const buy = buttonsOf(pick.calls.updates[0]).find((button) => String(button.custom_id).startsWith("sh:buy:"));
  expect(buy?.custom_id).toBe(`sh:buy:${ME}:${item.id}:1`);

  const click = buttonInteraction({});

  await press(shopComponents, click.fake, context, String(buy!.custom_id));

  expect(textOf(click.calls.updates[0])).toContain(messages.shop.buy.title);
  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(900);
});

test("la quantité saisie : un entier de 1 à 100", () => {
  expect(parseQuantity(" 5 ")).toBe(5);
  expect(parseQuantity("100")).toBe(100);

  for (const bad of ["0", "101", "-1", "2,5", "abc", ""]) {
    expect(parseQuantity(bad)).toBeNull();
  }
});

test("/shop sell : revend un objet vendable ; un objet non vendable est refusé", async () => {
  const { context, economyService, shopService, item } = await stocked();
  await shopService.buy(GUILD, ME, item.id, 2, { roleIds: [], joinedAt: null }, "setup");
  const sell = commandInteraction({ strings: { item: item.id }, integers: { quantity: 1 } });

  await shopSellCommand.execute(sell.fake, context, { role: "member" });

  expect(textOf(sell.replies[0])).toContain(messages.shop.sell.title);
  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(1_000 - 200 + 50);

  const fixed = await shopService.saveItem(GUILD, { name: "Fixe", kind: "object", price: 10 });
  await shopService.buy(GUILD, ME, fixed.id, 1, { roleIds: [], joinedAt: null }, "setup-2");
  const refused = commandInteraction({ strings: { item: fixed.id } });

  await shopSellCommand.execute(refused.fake, context, { role: "member" });
  expect(textOf(refused.replies[0])).toContain(messages.shop.errors.notSellableTitle);
});

test("/player inventory : objets, boosts actifs et menu pour utiliser un objet", async () => {
  const { context, shopService, item } = await stocked();
  const chest = await shopService.saveItem(GUILD, { name: "Coffre", kind: "consumable", price: 10, effect: { type: "money", min: 40, max: 40 } });
  const boost = await shopService.saveItem(GUILD, {
    name: "Turbo",
    kind: "boost",
    price: 10,
    effect: { type: "boost", targets: ["work"], percent: 150, durationSeconds: 3600 },
  });

  for (const [index, bought] of [item, chest, boost].entries()) {
    await shopService.buy(GUILD, ME, bought.id, 1, { roleIds: [], joinedAt: null }, `setup-${index}`);
  }

  const command = commandInteraction({});

  await inventoryCommand.execute(command.fake, context, { role: "member" });

  const text = textOf(command.replies[0]);
  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(text).toContain("Épée");
  expect(text).toContain("Coffre");
  expect(text.toLowerCase()).toContain(messages.player.inventory.boosts.toLowerCase());
  expect(JSON.stringify(command.replies[0])).toContain(`iv:use:${ME}`);
});

test("/player inventory member : un administrateur voit l'inventaire d'un autre en lecture seule, un membre est refusé", async () => {
  const { context, shopService, economyService, item } = await stocked();

  await economyService.grantStartingBalance(GUILD, OTHER, 1_000);
  await shopService.buy(GUILD, OTHER, item.id, 2, { roleIds: [], joinedAt: null }, "setup-other");

  const admin = commandInteraction({ users: { member: user(OTHER, "Autre") } });
  await inventoryCommand.execute(admin.fake, context, { role: "admin" });

  const seen = textOf(admin.replies[0]);
  expect(isEphemeral(admin.replies[0])).toBe(true);
  expect(seen).toContain(messages.player.inventory.ofMember(`<@${OTHER}>`));
  expect(seen).toContain("Épée");
  expect(seen).toContain("×2");
  // Rien ne s'utilise depuis la vue de l'administrateur : pas de menu.
  expect(JSON.stringify(admin.replies[0])).not.toContain("iv:use:");

  const empty = commandInteraction({ users: { member: user("999", "Inconnu") } });
  await inventoryCommand.execute(empty.fake, context, { role: "admin" });
  expect(textOf(empty.replies[0])).toContain(messages.player.inventory.emptyOther);

  const refused = commandInteraction({ users: { member: user(OTHER, "Autre") } });
  await inventoryCommand.execute(refused.fake, context, { role: "member" });
  expect(isEphemeral(refused.replies[0])).toBe(true);
  expect(textOf(refused.replies[0])).toContain(messages.errors.adminOnly);
  expect(textOf(refused.replies[0])).not.toContain("Épée");

  // Se viser soi-même reste permis à tous : c'est l'inventaire habituel, avec son menu.
  const own = commandInteraction({ users: { member: user(ME, "Moi") } });
  await inventoryCommand.execute(own.fake, context, { role: "member" });
  expect(textOf(own.replies[0])).not.toContain(messages.errors.adminOnly);
});

test("l'inventaire vide renvoie vers la boutique", async () => {
  const { context } = createContext();
  const command = commandInteraction({});

  await inventoryCommand.execute(command.fake, context, { role: "member" });

  expect(textOf(command.replies[0])).toContain(messages.player.inventory.empty);
});

test("/player use et le menu de l'inventaire : un coffre verse sa somme et quitte l'inventaire", async () => {
  const { context, economyService, shopService } = createContext();
  const chest = await shopService.saveItem(GUILD, { name: "Coffre", kind: "consumable", price: 10, effect: { type: "money", min: 40, max: 40 } });
  await economyService.grantStartingBalance(GUILD, ME, 100);
  await shopService.buy(GUILD, ME, chest.id, 2, { roleIds: [], joinedAt: null }, "setup");

  const viaCommand = commandInteraction({ strings: { item: chest.id } });
  await useCommand.execute(viaCommand.fake, context, { role: "member" });
  expect(textOf(viaCommand.replies[0])).toContain("40");
  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(80 + 40);

  const viaMenu = selectInteraction({ values: [chest.id] });
  await press(inventoryComponents, viaMenu.fake, context, `iv:use:${ME}`);
  expect(textOf(viaMenu.calls.updates[0])).toContain(messages.player.use.title);
  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(80 + 80);
  expect((await shopService.inventory(GUILD, ME)).stacks).toEqual([]);
});

test("/player use : un objet qu'on n'a pas, ou de collection, est refusé", async () => {
  const { context, shopService, item } = await stocked();
  const none = commandInteraction({ strings: { item: item.id } });

  await useCommand.execute(none.fake, context, { role: "member" });
  expect(textOf(none.replies[0])).toContain(messages.shop.errors.notOwnedTitle);

  await shopService.buy(GUILD, ME, item.id, 1, { roleIds: [], joinedAt: null }, "setup");
  const collectible = commandInteraction({ strings: { item: item.id } });

  await useCommand.execute(collectible.fake, context, { role: "member" });
  expect(textOf(collectible.replies[0])).toContain(messages.shop.errors.notUsableTitle);
});

test("un rôle acheté est donné par Discord ; refusé, il est remboursé", async () => {
  const { context, economyService, shopService, roles } = createContext();
  const role = await shopService.saveItem(GUILD, { name: "Couleur", kind: "role", price: 100, effect: { type: "role", roleId: ROLE, durationSeconds: 3600 } });
  await economyService.grantStartingBalance(GUILD, ME, 500);

  roles.addWorks = false;
  const failed = commandInteraction({ strings: { item: role.id } });
  await shopBuyCommand.execute(failed.fake, context, { role: "member" });
  expect(textOf(failed.replies[0])).toContain(messages.shop.errors.roleFailedTitle);
  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(500);

  roles.addWorks = true;
  const ok = commandInteraction({ strings: { item: role.id } });
  await shopBuyCommand.execute(ok.fake, context, { role: "member" });
  expect(textOf(ok.replies[0])).toContain(`<@&${ROLE}>`);
  expect(roles.added).toEqual([`${ME}:${ROLE}`]);
  expect((await economyService.getAccount(GUILD, ME)).wallet).toBe(400);
});

test("/player gift : offre un objet transférable ; refuse soi-même, un bot, un objet qu'on n'a pas", async () => {
  const { context, shopService, item } = await stocked();
  await shopService.buy(GUILD, ME, item.id, 2, { roleIds: [], joinedAt: null }, "setup");
  const gift = commandInteraction({ strings: { item: item.id }, integers: { quantity: 1 }, users: { member: user(OTHER, "Autre") } });

  await giftCommand.execute(gift.fake, context, { role: "member" });
  expect(textOf(gift.replies[0])).toContain(`<@${OTHER}>`);
  expect((await shopService.inventory(GUILD, OTHER)).stacks[0]?.quantity).toBe(1);

  const self = commandInteraction({ strings: { item: item.id }, users: { member: user(ME, "Moi") } });
  await giftCommand.execute(self.fake, context, { role: "member" });
  expect(textOf(self.replies[0])).toContain(messages.shop.errors.selfGiftTitle);

  const bot = commandInteraction({ strings: { item: item.id }, users: { member: { ...user("333", "Robot"), bot: true } } });
  await giftCommand.execute(bot.fake, context, { role: "member" });
  expect(textOf(bot.replies[0])).toContain(messages.player.gift.bot);

  const tooMany = commandInteraction({ strings: { item: item.id }, integers: { quantity: 9 }, users: { member: user(OTHER, "Autre") } });
  await giftCommand.execute(tooMany.fake, context, { role: "member" });
  expect(textOf(tooMany.replies[0])).toContain(messages.shop.errors.notOwnedTitle);
});

test("/shop-admin add : crée l'article, journalisé ; un consommable sans effet est refusé", async () => {
  const { context, shopService, auditLog } = createContext();
  const add = commandInteraction({ strings: { name: "Potion", kind: "consumable", effect: "work_reset", category: "Soins" }, integers: { price: 25, stock: 4 } });

  await addItemCommand.execute(add.fake, context, { role: "admin" });

  const [item] = (await shopService.catalog(GUILD)).items;
  expect(item).toMatchObject({ name: "Potion", price: 25, stock: 4, kind: "consumable", effect: { type: "work_reset" } });
  expect((await shopService.catalog(GUILD)).categories.map((category) => category.name)).toEqual(["Soins"]);
  expect((await auditLog.listForGuild(GUILD, 10)).map((event) => String(event.action))).toEqual(["shop.item.created"]);

  const missing = commandInteraction({ strings: { name: "Vide", kind: "consumable" }, integers: { price: 5 } });
  await addItemCommand.execute(missing.fake, context, { role: "admin" });
  expect(textOf(missing.replies[0])).toContain(messages.shop.errors.invalidItemTitle);
  expect((await shopService.catalog(GUILD)).items).toHaveLength(1);
});

test("/shop-admin add : un boost demande un multiplicateur et une durée ; un rôle, le rôle", async () => {
  const { context, shopService } = createContext();
  const noPercent = commandInteraction({ strings: { name: "Turbo", kind: "boost", duration: "1h" }, integers: { price: 5 } });
  await addItemCommand.execute(noPercent.fake, context, { role: "admin" });
  expect(textOf(noPercent.replies[0])).toContain("boost-percent");

  const badDuration = commandInteraction({ strings: { name: "Turbo", kind: "boost", duration: "bientôt" }, integers: { price: 5, "boost-percent": 150 } });
  await addItemCommand.execute(badDuration.fake, context, { role: "admin" });
  expect(textOf(badDuration.replies[0])).toContain(messages.shopAdmin.errors.badDuration);

  const boost = commandInteraction({
    strings: { name: "Turbo", kind: "boost", duration: "1d12h", "boost-target": "work" },
    integers: { price: 5, "boost-percent": 150 },
  });
  await addItemCommand.execute(boost.fake, context, { role: "admin" });
  expect((await shopService.catalog(GUILD)).items.find((item) => item.name === "Turbo")?.effect).toEqual({ type: "boost", targets: ["work"], percent: 150, durationSeconds: 129_600 });

  const role = commandInteraction({ strings: { name: "VIP", kind: "role" }, integers: { price: 5 }, roles: { role: { id: ROLE } } });
  await addItemCommand.execute(role.fake, context, { role: "admin" });
  expect((await shopService.catalog(GUILD)).items.find((item) => item.name === "VIP")?.effect).toEqual({ type: "role", roleId: ROLE, durationSeconds: null });
});

test("/shop-admin edit, stock et remove : modifient l'article, retirent de la vente, et journalisent", async () => {
  const { context, shopService, auditLog } = createContext();
  const item = await shopService.saveItem(GUILD, { name: "Épée", kind: "object", price: 100, stock: 3 });

  const nothing = commandInteraction({ strings: { item: item.id } });
  await editItemCommand.execute(nothing.fake, context, { role: "admin" });
  expect(textOf(nothing.replies[0])).toContain(messages.shopAdmin.edit.nothing);

  await editItemCommand.execute(commandInteraction({ strings: { item: item.id, name: "Épée +1" }, integers: { price: 150 } }).fake, context, { role: "admin" });
  expect(await shopService.item(GUILD, item.id)).toMatchObject({ name: "Épée +1", price: 150, stock: 3 });

  await stockCommand.execute(commandInteraction({ strings: { item: item.id }, integers: { count: 9 } }).fake, context, { role: "admin" });
  expect((await shopService.item(GUILD, item.id))?.stock).toBe(9);
  await stockCommand.execute(commandInteraction({ strings: { item: item.id } }).fake, context, { role: "admin" });
  expect((await shopService.item(GUILD, item.id))?.stock).toBeNull();

  await removeItemCommand.execute(commandInteraction({ strings: { item: item.id } }).fake, context, { role: "admin" });
  expect((await shopService.catalog(GUILD)).items).toEqual([]);
  expect((await auditLog.listForGuild(GUILD, 10)).map((event) => String(event.action)).sort()).toEqual(
    ["shop.item.archived", "shop.item.updated", "shop.stock", "shop.stock"].sort(),
  );
});

test("/shop-admin give et take : change l'inventaire d'un membre sans le faire payer, journalisé ; jamais sous zéro", async () => {
  const { context, shopService, economyService, auditLog } = createContext();
  const item = await shopService.saveItem(GUILD, { name: "Médaille", kind: "object", price: 1_000 });
  const target = { users: { member: user(OTHER, "Autre") }, strings: { item: item.id } };

  await giveCommand.execute(commandInteraction({ ...target, integers: { quantity: 3 } }).fake, context, { role: "admin" });
  expect((await shopService.inventory(GUILD, OTHER)).stacks[0]?.quantity).toBe(3);
  expect((await economyService.getAccount(GUILD, OTHER)).wallet).toBe(0);

  await takeCommand.execute(commandInteraction({ ...target, integers: { quantity: 2 } }).fake, context, { role: "admin" });
  expect((await shopService.inventory(GUILD, OTHER)).stacks[0]?.quantity).toBe(1);

  const tooMany = commandInteraction({ ...target, integers: { quantity: 5 } });
  await takeCommand.execute(tooMany.fake, context, { role: "admin" });
  expect(textOf(tooMany.replies[0])).toContain(messages.shop.errors.notOwnedTitle);
  expect((await shopService.inventory(GUILD, OTHER)).stacks[0]?.quantity).toBe(1);
  expect((await auditLog.listForGuild(GUILD, 10)).map((event) => String(event.action)).sort()).toEqual(["shop.give", "shop.take"]);
});
