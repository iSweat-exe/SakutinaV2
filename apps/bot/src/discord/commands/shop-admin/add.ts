import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { itemLabel, replyOnShopError } from "@/discord/commands/shop/shared.ts";
import { recordAudit } from "@/discord/audit.ts";
import { readEffect, refuse } from "@/discord/commands/shop-admin/shared.ts";
import { formatCoins } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";
import { ITEM_KINDS, type ItemKind } from "@/domain/shop/shop-types.ts";

const text = messages.shopAdmin;

/** `/shop-admin add` : crée un article. Conditions de vente et dates : depuis le panneau. */
export const addItemCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("add")
    .setDescription(text.add.description)
    .addStringOption((option) => option.setName("name").setDescription(text.options.name).setMaxLength(60).setRequired(true))
    .addIntegerOption((option) => option.setName("price").setDescription(text.options.price).setMinValue(1).setMaxValue(1_000_000_000).setRequired(true))
    .addStringOption((option) =>
      option
        .setName("kind")
        .setDescription(text.kindOption)
        .setRequired(true)
        .addChoices(ITEM_KINDS.map((kind) => ({ name: messages.shop.kinds[kind], value: kind }))),
    )
    .addStringOption((option) => option.setName("description").setDescription(text.options.description).setMaxLength(300))
    .addStringOption((option) => option.setName("category").setDescription(text.options.category).setMaxLength(40))
    .addIntegerOption((option) => option.setName("stock").setDescription(text.options.stock).setMinValue(0).setMaxValue(1_000_000))
    .addIntegerOption((option) => option.setName("limit").setDescription(text.options.limit).setMinValue(1).setMaxValue(1_000_000))
    .addStringOption((option) =>
      option
        .setName("effect")
        .setDescription(text.options.effect)
        .addChoices(
          { name: text.choices.money, value: "money" },
          { name: text.choices.workReset, value: "work_reset" },
          { name: text.choices.taxShield, value: "tax_shield" },
          { name: messages.shop.kinds.role, value: "role" },
          { name: messages.shop.kinds.boost, value: "boost" },
        ),
    )
    .addRoleOption((option) => option.setName("role").setDescription(text.options.role))
    .addStringOption((option) => option.setName("duration").setDescription(text.options.duration).setMaxLength(12))
    .addStringOption((option) =>
      option
        .setName("boost-target")
        .setDescription(text.options.boostTarget)
        .addChoices(
          { name: text.choices.all, value: "all" },
          { name: text.choices.work, value: "work" },
          { name: text.choices.daily, value: "daily" },
          { name: text.choices.interest, value: "interest" },
        ),
    )
    .addIntegerOption((option) => option.setName("boost-percent").setDescription(text.options.boostPercent).setMinValue(101).setMaxValue(1000))
    .addIntegerOption((option) => option.setName("money-min").setDescription(text.options.moneyMin).setMinValue(1).setMaxValue(1_000_000_000))
    .addIntegerOption((option) => option.setName("money-max").setDescription(text.options.moneyMax).setMinValue(1).setMaxValue(1_000_000_000))
    .addBooleanOption((option) => option.setName("transferable").setDescription(text.options.transferable))
    .addBooleanOption((option) => option.setName("sellable").setDescription(text.options.sellable))
    .addStringOption((option) => option.setName("icon").setDescription(text.options.icon).setMaxLength(16))
    .addStringOption((option) => option.setName("image-url").setDescription(text.options.imageUrl).setMaxLength(300))
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, context) {
    const { shopService, guildService } = context;
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);
    const kind = interaction.options.getString("kind", true) as ItemKind;
    const read = readEffect(interaction, kind);

    if ("problem" in read) {
      await refuse(interaction, messages.shop.errors.invalidItemTitle, read.problem);
      return;
    }

    await replyOnShopError(interaction, currencyName, async () => {
      const category = interaction.options.getString("category");
      const item = await shopService.saveItem(guildId, {
        name: interaction.options.getString("name", true),
        description: interaction.options.getString("description"),
        icon: interaction.options.getString("icon"),
        imageUrl: interaction.options.getString("image-url"),
        categoryId: category ? (await shopService.categoryNamed(guildId, category)).id : null,
        kind,
        price: interaction.options.getInteger("price", true),
        effect: read.effect,
        stock: interaction.options.getInteger("stock"),
        maxPerMember: interaction.options.getInteger("limit"),
        transferable: interaction.options.getBoolean("transferable") ?? false,
        sellable: interaction.options.getBoolean("sellable") ?? false,
      });

      await recordAudit(context, guildId, "shop.item.created", interaction.user.id, null, { item: item.name, itemId: item.id, kind: item.kind, price: item.price });
      await respond(
        interaction,
        successPanel({
          category: "admin",
          title: text.add.title,
          description: text.add.text(itemLabel(item), formatCoins(item.price, currencyName), messages.shop.kinds[item.kind]),
        }),
        { ephemeral: true },
      );
    });
  },
};
