import { expect, test } from "bun:test";

import { addItemCommand } from "@/discord/commands/shop-admin/add.ts";
import { editItemCommand } from "@/discord/commands/shop-admin/edit.ts";
import { encodeId } from "@/discord/components/custom-id.ts";
import { itemEditorComponents } from "@/discord/components/item-editor.ts";
import { messages } from "@/discord/messages.ts";
import {
  GUILD,
  ME,
  OTHER,
  buttonInteraction,
  commandInteraction,
  createContext,
  formInteraction,
  isEphemeral,
  roleSelectInteraction,
  selectInteraction,
} from "../../support/fakes.ts";
import { textOf } from "../../support/panel-text.ts";

const ROLE = "123456789012345678";
const admin = { role: "admin" } as const;
const id = (action: string, ...args: string[]) => encodeId("ie", action, ME, ...args);
const parsed = (raw: string) => {
  const [namespace, action, ownerId, ...args] = raw.split(":");

  return { namespace: namespace!, action: action!, ownerId: ownerId!, args };
};

type Setup = ReturnType<typeof createContext>;

/** Joue une interaction sur l'éditeur et rend ce que le message est devenu. */
async function press(
  setup: Setup,
  interaction: { fake: unknown; calls: { updates: unknown[]; replies: unknown[]; modals: unknown[] } },
  raw: string,
  role: "admin" | "member" = "admin",
) {
  await itemEditorComponents.handle(interaction.fake as never, setup.context, parsed(raw), { role });

  return interaction.calls;
}

const open = async (setup: Setup) => addItemCommand.execute(commandInteraction({}).fake, setup.context, admin);

test("/shop-admin add n'a plus d'options : il ouvre l'éditeur, en privé, avec des menus et des boutons", async () => {
  const setup = createContext();
  const command = commandInteraction({});

  await addItemCommand.execute(command.fake, setup.context, admin);

  expect(addItemCommand.definition.options ?? []).toEqual([]);
  expect(command.replies).toHaveLength(1);
  expect(isEphemeral(command.replies[0])).toBe(true);
  expect(textOf(command.replies[0])).toContain(messages.shopAdmin.editor.titleAdd);
  // Rien à publier tant que le nom et le prix manquent.
  expect(textOf(command.replies[0])).toContain(messages.shopAdmin.editor.problems.name);
});

test("créer un coffre : formulaire, type, effet, puis publier — un seul message modifié, article enregistré et journalisé", async () => {
  const setup = createContext();
  await open(setup);

  const info = formInteraction({ fields: { name: "Coffre", description: "Un coffre", price: "40", category: "Butin", icon: "" } });
  expect((await press(setup, info, id("infoForm"))).updates).toHaveLength(1);

  await press(setup, selectInteraction({ values: ["consumable"] }), id("kind"));
  const effect = await press(setup, selectInteraction({ values: ["money"] }), id("effect"));
  expect(textOf(effect.updates.at(-1) as never)).toContain(messages.shopAdmin.errors.missing("money-min"));

  await press(setup, formInteraction({ fields: { min: "10", max: "30" } }), id("paramsForm"));
  const limits = await press(setup, formInteraction({ fields: { stock: "5", limit: "2", imageUrl: "" } }), id("limitsForm"));
  expect(textOf(limits.updates.at(-1) as never)).not.toContain(messages.shopAdmin.editor.problems.name);

  await press(setup, buttonInteraction({}), id("flag", "sellable"));
  const published = await press(setup, buttonInteraction({}), id("save"));

  expect(textOf(published.updates.at(-1) as never)).toContain(messages.shopAdmin.editor.saved("Coffre"));
  const { items, categories } = await setup.shopService.catalog(GUILD);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({
    name: "Coffre",
    price: 40,
    stock: 5,
    maxPerMember: 2,
    sellable: true,
    kind: "consumable",
    effect: { type: "money", min: 10, max: 30 },
  });
  expect(categories.map((category) => category.name)).toEqual(["Butin"]);
  expect((await setup.auditLog.listForGuild(GUILD, 10)).map((event) => String(event.action))).toEqual(["shop.item.created"]);

  // Le brouillon est fermé : un autre clic dit que l'éditeur a expiré.
  const late = await press(setup, buttonInteraction({}), id("save"));
  expect(textOf(late.updates.at(-1) as never)).toContain(messages.shopAdmin.editor.expiredTitle);
});

test("un boost demande pourcentage et durée ; un rôle se choisit dans un menu de rôles", async () => {
  const setup = createContext();
  await open(setup);
  await press(setup, formInteraction({ fields: { name: "Turbo", description: "", price: "5", category: "", icon: "" } }), id("infoForm"));
  await press(setup, selectInteraction({ values: ["boost"] }), id("kind"));
  await press(setup, selectInteraction({ values: ["work"] }), id("target"));

  const blocked = await press(setup, buttonInteraction({}), id("save"));
  expect((await setup.shopService.catalog(GUILD)).items).toHaveLength(0);
  expect(textOf(blocked.updates.at(-1) as never)).toContain(messages.shopAdmin.errors.missing("boost-percent"));

  const bad = await press(setup, formInteraction({ fields: { percent: "150", duration: "bientôt" } }), id("paramsForm"));
  expect(textOf(bad.updates.at(-1) as never)).toContain(messages.shopAdmin.errors.badDuration);
  await press(setup, formInteraction({ fields: { percent: "150", duration: "1d12h" } }), id("paramsForm"));
  await press(setup, buttonInteraction({}), id("save"));
  expect((await setup.shopService.catalog(GUILD)).items[0]?.effect).toEqual({
    type: "boost",
    targets: ["work"],
    percent: 150,
    durationSeconds: 129_600,
  });

  await open(setup);
  await press(setup, formInteraction({ fields: { name: "VIP", description: "", price: "9", category: "", icon: "" } }), id("infoForm"));
  await press(setup, selectInteraction({ values: ["role"] }), id("kind"));
  await press(setup, roleSelectInteraction({ values: [ROLE] }), id("role"));
  await press(setup, buttonInteraction({}), id("save"));
  expect((await setup.shopService.catalog(GUILD)).items.find((item) => item.name === "VIP")?.effect).toEqual({
    type: "role",
    roleId: ROLE,
    durationSeconds: null,
  });
});

test("un nombre invalide dans un formulaire est refusé sans toucher au brouillon", async () => {
  const setup = createContext();
  await open(setup);

  const bad = await press(
    setup,
    formInteraction({ fields: { name: "Épée", description: "", price: "beaucoup", category: "", icon: "" } }),
    id("infoForm"),
  );

  expect(bad.updates).toHaveLength(0);
  expect(textOf(bad.replies[0] as never)).toContain(messages.shopAdmin.editor.invalidTitle);
});

test("un membre sans le rôle d'administrateur ne peut rien faire dans l'éditeur", async () => {
  const setup = createContext();
  await open(setup);

  const result = await press(setup, buttonInteraction({}), id("save"), "member");

  expect(result.updates).toHaveLength(0);
  expect(result.replies).toHaveLength(0);
});

test("/shop-admin edit : l'éditeur s'ouvre rempli ; enregistrer garde l'effet et le stock, bascule « en vente », journalise", async () => {
  const setup = createContext();
  const item = await setup.shopService.saveItem(GUILD, { name: "Épée", kind: "object", price: 100, stock: 3 });
  const command = commandInteraction({ strings: { item: item.id } });

  await editItemCommand.execute(command.fake, setup.context, admin);
  expect(textOf(command.replies[0])).toContain(messages.shopAdmin.editor.titleEdit("Épée"));

  await press(
    setup,
    formInteraction({ fields: { name: "Épée +1", description: "", price: "150", category: "", icon: "" } }),
    id("infoForm"),
  );
  await press(setup, buttonInteraction({}), id("flag", "active"));
  await press(setup, buttonInteraction({}), id("save"));

  expect(await setup.shopService.item(GUILD, item.id)).toMatchObject({
    name: "Épée +1",
    price: 150,
    stock: 3,
    active: false,
    effect: { type: "none" },
  });
  expect((await setup.auditLog.listForGuild(GUILD, 10)).map((event) => String(event.action))).toEqual(["shop.item.updated"]);
});

test("annuler ferme l'éditeur sans rien enregistrer ; le brouillon d'un autre administrateur n'est pas touché", async () => {
  const setup = createContext();
  await open(setup);

  const cancelled = await press(setup, buttonInteraction({}), id("cancel"));

  expect(textOf(cancelled.updates.at(-1) as never)).toContain(messages.shopAdmin.editor.cancelled);
  expect(setup.context.itemDrafts.get(GUILD, ME)).toBeNull();
  expect(setup.context.itemDrafts.get(GUILD, OTHER)).toBeNull();
  expect((await setup.shopService.catalog(GUILD)).items).toHaveLength(0);
});
