import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type ChatInputCommandInteraction,
  type GuildMember,
  type MessageActionRowComponentBuilder,
  type Role,
  type SlashCommandSubcommandBuilder,
} from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { formatNumber } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { roleDurationText } from "@/discord/roles/role-job-panels.ts";
import { roleRefusal } from "@/discord/roles/role-safety.ts";
import { errorPanel, warningPanel, type Panel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { parseRoleDuration } from "@/domain/roles/role-rules.ts";

const text = messages.roles;

export const refusal = (description: string): Panel => errorPanel({ category: "admin", title: text.refusalTitle, description });

export const durationOption = (builder: SlashCommandSubcommandBuilder) =>
  builder.addStringOption((option) => option.setName("duration").setDescription(text.option.duration).setMaxLength(10));

/** The duration typed, `null` for none (permanent), `"invalid"` for something unreadable. */
export function readDuration(interaction: ChatInputCommandInteraction): number | null | "invalid" {
  const input = interaction.options.getString("duration");

  return input === null || input.trim() === "" ? null : (parseRoleDuration(input) ?? "invalid");
}

export const invalidDuration = (): Panel => errorPanel({ category: "admin", title: text.durationTitle, description: text.duration });

/** The role of an option, as the server holds it, and the member asking. */
export async function readRole(
  interaction: ChatInputCommandInteraction,
  name: string,
): Promise<Readonly<{ role: Role; caller: GuildMember }> | null> {
  const guild = interaction.guild;
  const picked = interaction.options.getRole(name, true);
  const role = guild?.roles.cache.get(picked.id);
  const caller = guild ? await guild.members.fetch(interaction.user.id).catch(() => null) : null;

  return role && caller ? { role, caller } : null;
}

/** `/role all` and `/role members`: the checks, then the confirmation. Nothing changes until the button is pressed. */
export async function askMassRole(
  interaction: ChatInputCommandInteraction,
  { roleJobService }: HandlerContext,
  sourceOption: string | null,
): Promise<void> {
  const target = await readRole(interaction, "role");
  const source = sourceOption ? interaction.options.getRole(sourceOption, true) : null;

  if (!target || !interaction.guild) {
    return;
  }

  const refused = roleRefusal(target.role, target.caller);
  const duration = readDuration(interaction);

  if (refused) {
    await respondPrivately(interaction, refusal(text.refusals[refused]));
    return;
  }

  if (duration === "invalid") {
    await respondPrivately(interaction, invalidDuration());
    return;
  }

  if (source?.id === target.role.id) {
    await respondPrivately(interaction, refusal(text.sameRole));
    return;
  }

  if (await roleJobService.running(interaction.guild.id)) {
    await respondPrivately(interaction, warningPanel({ category: "admin", title: text.busyTitle, description: text.busy }));
    return;
  }

  const bots = interaction.options.getBoolean("bots") === true;
  // « @everyone » as a source means everyone.
  const sourceId = source && source.id !== interaction.guild.id ? source.id : null;
  const members = interaction.guild.members.cache.filter(
    (member) => (bots || !member.user.bot) && (sourceId === null || member.roles.cache.has(sourceId)),
  ).size;

  if (members === 0) {
    await respondPrivately(interaction, warningPanel({ category: "admin", title: text.nobodyTitle, description: text.nobody }));
    return;
  }

  const rows = [
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(encodeId("rl", "run", interaction.user.id, target.role.id, sourceId ?? "0", bots ? 1 : 0, duration ?? 0))
        .setLabel(text.confirmButton)
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(encodeId("rl", "abort", interaction.user.id))
        .setLabel(text.abortButton)
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
  const mention = `<@&${target.role.id}>`;
  const count = formatNumber(members);

  await respondPrivately(
    interaction,
    warningPanel({
      category: "admin",
      title: text.confirmTitle,
      description: [
        sourceId ? text.confirmMembers(mention, `<@&${sourceId}>`, count) : text.confirmAll(mention, count),
        text.confirmBots(bots),
        text.confirmDuration(duration ? roleDurationText(duration) : null),
        text.confirmHint,
      ].join("\n"),
      rows,
    }),
  );
}
