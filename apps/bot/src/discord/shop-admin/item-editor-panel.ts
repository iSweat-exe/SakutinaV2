import { RoleSelectMenuBuilder, ActionRowBuilder, type MessageActionRowComponentBuilder } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow, selectRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { CONSUMABLE_EFFECTS, effectKindOf, effectOf, type ItemDraft } from "@/discord/shop-admin/item-draft.ts";
import { ITEM_KINDS } from "@/domain/shop/shop-types.ts";

const text = messages.shopAdmin.editor;

/** Ce qui empêche de publier l'article, dans l'ordre où on le règle. */
export function problemsOf(draft: ItemDraft): string[] {
  const problems: string[] = [];

  if (draft.name.trim() === "") problems.push(text.problems.name);
  if (draft.price === null) problems.push(text.problems.price);

  const read = effectOf(draft);

  if ("problem" in read) {
    problems.push(
      read.problem === "duration" ? messages.shopAdmin.errors.badDuration : messages.shopAdmin.errors.missing(read.field ?? "effect"),
    );
  }

  return problems;
}

/** L'effet en une ligne, tel que l'administrateur l'a réglé jusqu'ici. */
function effectLine(draft: ItemDraft): string {
  const kind = effectKindOf(draft);
  const s = text.summary;

  switch (kind) {
    case "role":
      return s.role(draft.roleId, draft.duration);
    case "boost":
      return s.boost(text.targets[draft.boostTarget], draft.boostPercent, draft.duration);
    case "money":
      return `${text.effects.money} · ${s.money(draft.moneyMin, draft.moneyMax)}`;
    case "tax_shield":
      return `${text.effects.tax_shield} · ${s.shield(draft.duration)}`;
    case "work_reset":
      return text.effects.work_reset;
    case "object":
      return text.none;
    default:
      return text.unset;
  }
}

/** Le type d'effet a-t-il des réglages à saisir (durée, pourcentage, somme) ? */
export const hasParams = (draft: ItemDraft): boolean => {
  const kind = effectKindOf(draft);

  return kind === "role" || kind === "boost" || kind === "money" || kind === "tax_shield";
};

/**
 * L'éditeur d'article : un seul message, mis à jour à chaque réglage. Le récapitulatif est dans le conteneur ;
 * les menus et les boutons sont dessous (les menus choisissent, les formulaires saisissent du texte).
 */
export function itemEditorPanel(draft: ItemDraft, ownerId: string, currency: string, notice?: string): Panel {
  const editing = draft.itemId !== null;
  const id = (action: string, ...args: readonly string[]) => encodeId("ie", action, ownerId, ...args);
  const problems = problemsOf(draft);
  const kind = effectKindOf(draft);
  const f = text.fields;

  const fields = [
    { name: f.name, value: draft.name || text.unset },
    { name: f.description, value: draft.description || text.none },
    { name: f.price, value: draft.price === null ? text.unset : formatCoins(draft.price, currency) },
    { name: f.kind, value: messages.shop.kinds[draft.kind] },
    { name: f.effect, value: effectLine(draft) },
    { name: f.category, value: draft.category || text.none },
    { name: f.stock, value: draft.stock === null ? text.unlimited : String(draft.stock) },
    { name: f.limit, value: draft.maxPerMember === null ? text.unlimited : String(draft.maxPerMember) },
    {
      name: f.options,
      value: [
        draft.transferable && text.flags.transferable,
        draft.sellable && text.flags.sellable,
        draft.active ? text.flags.active : text.flags.inactive,
      ]
        .filter(Boolean)
        .join(" · "),
    },
  ];

  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

  if (!editing) {
    rows.push(
      selectRow({
        id: id("kind"),
        placeholder: text.placeholders.kind,
        options: ITEM_KINDS.map((value) => ({ label: messages.shop.kinds[value], value, selected: draft.kind === value })),
      }),
    );

    if (draft.kind === "consumable") {
      rows.push(
        selectRow({
          id: id("effect"),
          placeholder: text.placeholders.effect,
          options: CONSUMABLE_EFFECTS.map((value) => ({ label: text.effects[value], value, selected: draft.consumable === value })),
        }),
      );
    }

    if (kind === "role") {
      const menu = new RoleSelectMenuBuilder()
        .setCustomId(id("role"))
        .setPlaceholder(text.placeholders.role)
        .setMinValues(1)
        .setMaxValues(1);

      if (draft.roleId) menu.setDefaultRoles(draft.roleId);

      rows.push(new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(menu));
    } else if (kind === "boost") {
      rows.push(
        selectRow({
          id: id("target"),
          placeholder: text.placeholders.target,
          options: (["all", "work", "daily", "interest"] as const).map((value) => ({
            label: text.targets[value],
            value,
            selected: draft.boostTarget === value,
          })),
        }),
      );
    }
  }

  const b = text.buttons;

  rows.push(
    buttonRow(
      button({ id: id("info"), label: b.info }),
      button({ id: id("limits"), label: b.limits }),
      ...(!editing && hasParams(draft) ? [button({ id: id("params"), label: b.params })] : []),
    ),
    buttonRow(
      button({ id: id("flag", "transferable"), label: b.transferable, intent: draft.transferable ? "primary" : "neutral" }),
      button({ id: id("flag", "sellable"), label: b.sellable, intent: draft.sellable ? "primary" : "neutral" }),
      ...(editing ? [button({ id: id("flag", "active"), label: b.active, intent: draft.active ? "primary" : "neutral" })] : []),
      button({ id: id("save"), label: editing ? b.saveEdit : b.publish, intent: "success", disabled: problems.length > 0 }),
      button({ id: id("cancel"), label: b.cancel, intent: "danger" }),
    ),
  );

  return createPanel({
    category: "admin",
    tone: notice ? "warning" : undefined,
    title: editing ? text.titleEdit(draft.name || "…") : text.titleAdd,
    description: [text.hint, notice, ...problems.map((problem) => `- ${problem}`)].filter(Boolean).join("\n"),
    fields,
    rows,
  });
}
