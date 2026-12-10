import { buildChangelogPage } from "@/discord/commands/bot/changelog-panel.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { update } from "@/discord/ui/replies.ts";

export const changelogComponents: ComponentHandler = {
  namespace: "cl",
  async handle(interaction, _context, id) {
    if (!interaction.isButton()) {
      return;
    }

    const page = Number(id.args[0]);

    if (!Number.isInteger(page) || page < 1) {
      return;
    }

    await update(interaction, buildChangelogPage(id.ownerId, page));
  },
};
