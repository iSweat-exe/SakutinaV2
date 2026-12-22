import type { ComponentHandler } from "@/discord/components/handler.ts";
import { discordTime } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { pickReaders } from "@/discord/tools/role-menu-pick.ts";
import { renderRolePanel } from "@/discord/tools/role-panels.ts";
import { errorPanel, successPanel, type Panel } from "@/discord/ui/panels.ts";
import { acknowledge, acknowledgePrivately, editOriginal, followUpPrivately, respond } from "@/discord/ui/replies.ts";
import type { PickResult } from "@/domain/roles/role-menu-service.ts";

const text = messages.rolePanel;

const unknown = (): Panel => errorPanel({ category: "community", title: text.unknownTitle, description: text.unknown });

function summary(result: PickResult | null): Panel {
  const mention = (roleId: string) => `<@&${roleId}>`;
  const lines = result
    ? [
        ...result.added.map(({ roleId, expiresAt }) =>
          expiresAt ? text.gainedUntil(mention(roleId), discordTime(expiresAt, "f")) : text.gained(mention(roleId)),
        ),
        ...result.removed.map((roleId) => text.lost(mention(roleId))),
        ...result.refused.map(({ roleId, reason }) => text.refused[reason](mention(roleId))),
        ...result.failed.map((roleId) => text.failedRole(mention(roleId))),
      ]
    : [];
  const changed = result !== null && result.added.length + result.removed.length > 0;

  if (lines.length === 0) {
    return errorPanel({ category: "community", title: text.failedTitle, description: text.failed });
  }

  return (changed ? successPanel : errorPanel)({
    category: "community",
    title: changed ? text.okTitle : text.errorTitle,
    description: lines.join("\n"),
  });
}

/**
 * Buttons (`rp:toggle:0:menu:role`) and dropdowns (`rp:pick:0:menu`) of self-role menus. Acknowledged before anything
 * else: reading the member and changing roles can take more than the three seconds Discord allows.
 */
export const rolePanelComponents: ComponentHandler = {
  namespace: "rp",
  anyone: true,
  async handle(interaction, { toolsService, roleMenuService }, id) {
    const guild = interaction.guild;
    const [panelId, buttonRoleId] = id.args;
    const select = interaction.isStringSelectMenu();

    if (!guild || !panelId || (!select && (!interaction.isButton() || !buttonRoleId))) {
      return;
    }

    if (select) {
      await acknowledge(interaction);
    } else {
      await acknowledgePrivately(interaction);
    }

    const panel = await toolsService.store.rolePanel(panelId);
    const known = panel !== null && panel.guildId === guild.id;
    const roleIds = select ? interaction.values : [buttonRoleId!];
    const answer = (result: Panel) => (select ? followUpPrivately(interaction, result) : respond(interaction, result));

    if (!known || !roleIds.some((roleId) => panel.items.some((item) => item.roleId === roleId))) {
      await answer(unknown());
      return;
    }

    if (select) {
      // Redrawn as it was, so the dropdown does not keep the selection and the same role can be picked again.
      await editOriginal(interaction, renderRolePanel(panel)).catch(() => undefined);
    }

    const userId = interaction.user.id;
    const result = await roleMenuService.pick({ menu: panel, memberId: userId, roleIds, action: "press", ...pickReaders(guild, userId) });

    await answer(summary(result));
  },
};
