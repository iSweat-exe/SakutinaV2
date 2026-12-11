import { LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, type ModalSubmitInteraction } from "discord.js";

import { recordAudit } from "@/discord/audit.ts";
import { encodeId } from "@/discord/components/custom-id.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { CONSUMABLE_EFFECTS, effectKindOf, effectOf, type ConsumableEffect, type ItemDraft } from "@/discord/shop-admin/item-draft.ts";
import { itemEditorPanel, problemsOf } from "@/discord/shop-admin/item-editor-panel.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately, update } from "@/discord/ui/replies.ts";
import { hasRole } from "@/domain/permissions/permissions.ts";
import { ITEM_KINDS, type BoostTarget, type ItemKind } from "@/domain/shop/shop-types.ts";

const text = messages.shopAdmin.editor;

/** Entier positif saisi dans un formulaire : vide = `null`, sinon `"invalid"` s'il n'est pas un entier. */
function count(raw: string): number | null | "invalid" {
  const value = raw.trim();

  if (value === "") return null;

  return /^\d{1,10}$/.test(value) ? Number(value) : "invalid";
}

function input(
  id: string,
  label: string,
  value: string,
  options: { style?: TextInputStyle; required?: boolean; max?: number } = {},
): LabelBuilder {
  const field = new TextInputBuilder()
    .setCustomId(id)
    .setStyle(options.style ?? TextInputStyle.Short)
    .setRequired(options.required ?? false)
    .setMaxLength(options.max ?? 100);

  if (value !== "") field.setValue(value);

  return new LabelBuilder().setLabel(label).setTextInputComponent(field);
}

function modalFor(action: "info" | "limits" | "params", draft: ItemDraft, ownerId: string): ModalBuilder {
  const m = text.modals;
  const modal = new ModalBuilder().setCustomId(encodeId("ie", `${action}Form`, ownerId));

  if (action === "info") {
    return modal
      .setTitle(m.infoTitle)
      .addLabelComponents(
        input("name", m.name, draft.name, { required: true, max: 60 }),
        input("description", m.description, draft.description, { style: TextInputStyle.Paragraph, max: 300 }),
        input("price", m.price, draft.price === null ? "" : String(draft.price), { required: true, max: 10 }),
        input("category", m.category, draft.category, { max: 40 }),
        input("icon", m.icon, draft.icon, { max: 16 }),
      );
  }

  if (action === "limits") {
    return modal
      .setTitle(m.limitsTitle)
      .addLabelComponents(
        ...(draft.itemId === null ? [input("stock", m.stock, draft.stock === null ? "" : String(draft.stock), { max: 10 })] : []),
        input("limit", m.limit, draft.maxPerMember === null ? "" : String(draft.maxPerMember), { max: 10 }),
        input("imageUrl", m.imageUrl, draft.imageUrl, { max: 300 }),
      );
  }

  const kind = effectKindOf(draft);
  const fields =
    kind === "boost"
      ? [
          input("percent", m.percent, draft.boostPercent === null ? "" : String(draft.boostPercent), { max: 4 }),
          input("duration", m.duration, draft.duration, { max: 12 }),
        ]
      : kind === "money"
        ? [
            input("min", m.min, draft.moneyMin === null ? "" : String(draft.moneyMin), { max: 10 }),
            input("max", m.max, draft.moneyMax === null ? "" : String(draft.moneyMax), { max: 10 }),
          ]
        : [input("duration", kind === "role" ? m.durationRole : m.duration, draft.duration, { max: 12 })];

  return modal.setTitle(m.paramsTitle).addLabelComponents(...fields);
}

/** Applique un formulaire au brouillon ; renvoie ce qui est invalide, ou `null`. */
function applyForm(action: string, draft: ItemDraft, form: ModalSubmitInteraction["fields"]): string | null {
  const read = (name: string) => form.getTextInputValue(name);
  const number = (name: string, label: string) => {
    const value = count(read(name));

    return value === "invalid" ? text.problems.number(label) : value;
  };

  if (action === "infoForm") {
    const price = count(read("price"));

    if (price === "invalid") return text.problems.number(messages.shopAdmin.editor.fields.price);

    draft.name = read("name").trim();
    draft.description = read("description").trim();
    draft.price = price;
    draft.category = read("category").trim();
    draft.icon = read("icon").trim();

    return null;
  }

  if (action === "limitsForm") {
    const stock = draft.itemId === null ? number("stock", text.fields.stock) : draft.stock;
    const limit = number("limit", text.fields.limit);

    if (typeof stock === "string") return stock;
    if (typeof limit === "string") return limit;

    draft.stock = stock;
    draft.maxPerMember = limit;
    draft.imageUrl = read("imageUrl").trim();

    return null;
  }

  const kind = effectKindOf(draft);

  if (kind === "boost") {
    const percent = number("percent", text.modals.percent);

    if (typeof percent === "string") return percent;

    draft.boostPercent = percent;
    draft.duration = read("duration").trim();
  } else if (kind === "money") {
    const min = number("min", text.modals.min);
    const max = number("max", text.modals.max);

    if (typeof min === "string") return min;
    if (typeof max === "string") return max;

    draft.moneyMin = min;
    draft.moneyMax = max;
  } else {
    draft.duration = read("duration").trim();
  }

  return null;
}

async function save(context: HandlerContext, interaction: Parameters<typeof update>[0], draft: ItemDraft, ownerId: string): Promise<void> {
  const { shopService, guildService } = context;
  const guildId = guildIdOf(interaction);
  const { currencyName } = await guildService.settings(guildId);
  const read = effectOf(draft);

  if ("problem" in read || draft.price === null) {
    await update(interaction, itemEditorPanel(draft, ownerId, currencyName));
    return;
  }

  const { effect } = read;
  const price = draft.price;

  await replyOnShopError(interaction, currencyName, async () => {
    const categoryId = draft.category === "" ? null : (await shopService.categoryNamed(guildId, draft.category)).id;
    const editing = draft.itemId !== null;
    const previous = editing ? await shopService.item(guildId, draft.itemId!) : null;
    const saved = await shopService.saveItem(
      guildId,
      {
        ...(previous ?? {}),
        name: draft.name,
        description: draft.description || null,
        icon: draft.icon || null,
        imageUrl: draft.imageUrl || null,
        categoryId,
        kind: draft.kind,
        price,
        effect,
        stock: draft.stock,
        maxPerMember: draft.maxPerMember,
        transferable: draft.transferable,
        sellable: draft.sellable,
        active: draft.active,
      },
      draft.itemId ?? undefined,
    );

    await recordAudit(context, guildId, editing ? "shop.item.updated" : "shop.item.created", interaction.user.id, null, {
      item: saved.name,
      itemId: saved.id,
      kind: saved.kind,
      price: saved.price,
      active: saved.active,
    });
    context.itemDrafts.close(guildId, interaction.user.id);
    await update(
      interaction,
      successPanel({
        category: "admin",
        title: editing ? messages.shopAdmin.edit.title : messages.shopAdmin.add.title,
        description: text.saved(saved.name),
      }),
    );
  });
}

/**
 * L'éditeur d'article (`/shop-admin add` et `edit`) : menus pour choisir, boutons pour basculer, formulaires pour saisir
 * du texte. Le brouillon est gardé en mémoire (30 min) ; le message est modifié à chaque réglage au lieu d'en envoyer un autre.
 */
export const itemEditorComponents: ComponentHandler = {
  namespace: "ie",
  async handle(interaction, context, id, invoker) {
    const guildId = guildIdOf(interaction);
    const ownerId = id.ownerId;

    if (!hasRole(invoker.role, "admin")) {
      return;
    }

    const draft = context.itemDrafts.get(guildId, ownerId);
    const { currencyName } = await context.guildService.settings(guildId);

    if (!draft) {
      await update(interaction, errorPanel({ category: "admin", title: text.expiredTitle, description: text.expired }));
      return;
    }

    const show = (notice?: string) => update(interaction, itemEditorPanel(draft, ownerId, currencyName, notice));

    if (interaction.isStringSelectMenu()) {
      const value = interaction.values[0] ?? "";

      if (id.action === "kind" && (ITEM_KINDS as readonly string[]).includes(value)) {
        draft.kind = value as ItemKind;
        draft.consumable = null;
      } else if (id.action === "effect" && (CONSUMABLE_EFFECTS as readonly string[]).includes(value)) {
        draft.consumable = value as ConsumableEffect;
      } else if (id.action === "target") {
        draft.boostTarget = value as "all" | BoostTarget;
      }

      await show();
      return;
    }

    if (interaction.isRoleSelectMenu()) {
      draft.roleId = interaction.values[0] ?? null;
      await show();
      return;
    }

    if (interaction.isButton()) {
      switch (id.action) {
        case "info":
        case "limits":
        case "params":
          await interaction.showModal(modalFor(id.action, draft, ownerId));
          return;
        case "flag": {
          const flag = id.args[0];

          if (flag === "transferable" || flag === "sellable" || flag === "active") {
            draft[flag] = !draft[flag];
          }

          await show();
          return;
        }
        case "save":
          if (problemsOf(draft).length > 0) {
            await show();
          } else {
            await save(context, interaction, draft, ownerId);
          }

          return;
        case "cancel":
          context.itemDrafts.close(guildId, ownerId);
          await update(
            interaction,
            errorPanel({
              category: "admin",
              title: draft.itemId ? messages.shopAdmin.edit.title : messages.shopAdmin.add.title,
              description: text.cancelled,
            }),
          );
          return;
        default:
          return;
      }
    }

    if (interaction.isModalSubmit()) {
      const problem = applyForm(id.action, draft, interaction.fields);

      if (problem) {
        await respondPrivately(interaction, errorPanel({ category: "admin", title: text.invalidTitle, description: problem }));
        return;
      }

      await show();
    }
  },
};
