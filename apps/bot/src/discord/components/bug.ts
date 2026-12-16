import {
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { BUG_DESCRIPTION_MAX, BUG_RATE_MAX, BUG_STEPS_MAX, BUG_TITLE_MAX } from "@/domain/bugs/bug-service.ts";
import { BUG_AREAS } from "@/domain/bugs/bug-store.ts";

const text = messages.bug.report;

/** Le formulaire : un texte d'explication, une zone, un résumé, la description et les étapes. */
export function buildBugModal(ownerId: string): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(encodeId("bg", "report", ownerId))
    .setTitle(text.modalTitle)
    .addTextDisplayComponents((display) => display.setContent(text.intro))
    .addLabelComponents(
      new LabelBuilder().setLabel(text.areaLabel).setStringSelectMenuComponent(
        new StringSelectMenuBuilder()
          .setCustomId("area")
          .setPlaceholder(text.areaPlaceholder)
          .setRequired(true)
          .addOptions(BUG_AREAS.map((area) => new StringSelectMenuOptionBuilder().setLabel(text.areas[area]).setValue(area))),
      ),
      new LabelBuilder()
        .setLabel(text.titleLabel)
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("title")
            .setStyle(TextInputStyle.Short)
            .setPlaceholder(text.titlePlaceholder)
            .setRequired(true)
            .setMaxLength(BUG_TITLE_MAX),
        ),
      new LabelBuilder()
        .setLabel(text.descriptionLabel)
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("description")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder(text.descriptionPlaceholder)
            .setRequired(true)
            .setMaxLength(BUG_DESCRIPTION_MAX),
        ),
      new LabelBuilder()
        .setLabel(text.stepsLabel)
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("steps")
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder(text.stepsPlaceholder)
            .setRequired(false)
            .setMaxLength(BUG_STEPS_MAX),
        ),
    );
}

/** Envoi du formulaire de `/bug report` : le rapport est stocké pour la page /dev du panneau. */
export const bugComponents: ComponentHandler = {
  namespace: "bg",
  async handle(interaction, { bugService }) {
    if (!interaction.isModalSubmit()) {
      return;
    }

    const result = await bugService.submit({
      guildId: guildIdOf(interaction),
      userId: interaction.user.id,
      area: interaction.fields.getStringSelectValues("area")[0] ?? "other",
      title: interaction.fields.getTextInputValue("title"),
      description: interaction.fields.getTextInputValue("description"),
      steps: interaction.fields.getTextInputValue("steps"),
    });

    if (result.ok) {
      await respondPrivately(interaction, successPanel({ category: "general", title: text.title, description: text.thanks }));

      return;
    }

    await respondPrivately(
      interaction,
      errorPanel({
        category: "general",
        title: text.errorTitle,
        description: result.reason === "rate_limited" ? text.rateLimited(BUG_RATE_MAX) : text.invalid,
      }),
    );
  },
};
