import { encodeId } from "@/discord/components/custom-id.ts";
import { formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { itemLabel, roleMention, targetsText, untilText, usableStacks } from "@/discord/commands/shop/shared.ts";
import { messages } from "@/discord/messages.ts";
import { selectRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import type { MemberEffect } from "@/domain/shop/shop-types.ts";

const MAX_LINES = 15;

/** Les boosts actifs : un par cible, regroupés quand ils ont la même échéance et le même multiplicateur. */
function boostLines(effects: readonly MemberEffect[]): string[] {
  const groups = new Map<string, { targets: string[]; effect: MemberEffect }>();

  for (const effect of effects.filter((entry) => entry.kind !== "tax_shield")) {
    const key = `${effect.percent}:${effect.expiresAt.getTime()}`;
    const group = groups.get(key) ?? { targets: [], effect };

    group.targets.push(effect.kind.replace("boost_", ""));
    groups.set(key, group);
  }

  return [...groups.values()].map(({ targets, effect }) =>
    messages.player.inventory.boost(targetsText(targets), String(effect.percent / 100).replace(".", ","), untilText(effect.expiresAt)),
  );
}

/**
 * L'inventaire d'un membre : objets, boosts, protection d'impôt, rôles temporaires, et un menu pour utiliser un objet.
 * `readOnly` (un administrateur qui regarde l'inventaire d'un autre) : le même contenu, sans menu et sans pied d'usage.
 */
export async function buildInventoryPanel(context: HandlerContext, guildId: string, ownerId: string, readOnly = false): Promise<Panel> {
  const text = messages.player.inventory;
  const [{ stacks, effects, roleGrants }, { currencyName: currency }, account] = await Promise.all([
    context.shopService.inventory(guildId, ownerId),
    context.guildService.settings(guildId),
    context.economyService.getAccount(guildId, ownerId),
  ]);
  const shield = effects.find((effect) => effect.kind === "tax_shield");
  const boosts = boostLines(effects);
  const fields: ({ name: string; value: string } | null)[] = [
    stacks.length > 0
      ? {
          name: text.objects,
          value: [
            ...stacks.slice(0, MAX_LINES).map((stack) => `**${itemLabel(stack.item)}** ×${stack.quantity}`),
            ...(stacks.length > MAX_LINES ? [text.more(stacks.length - MAX_LINES)] : []),
          ].join("\n"),
        }
      : null,
    boosts.length > 0 ? { name: text.boosts, value: boosts.join("\n") } : null,
    shield ? { name: text.shield, value: text.shieldUntil(untilText(shield.expiresAt)) } : null,
    roleGrants.length > 0
      ? { name: text.roles, value: roleGrants.map((grant) => text.role(roleMention(grant.roleId), untilText(grant.expiresAt))).join("\n") }
      : null,
  ];
  const present = fields.filter((field): field is { name: string; value: string } => field !== null);
  const usable = readOnly ? [] : usableStacks(stacks).slice(0, 25);
  const description = [
    readOnly ? text.ofMember(`<@${ownerId}>`) : null,
    present.length === 0 ? (readOnly ? text.emptyOther : text.empty) : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  return createPanel({
    category: "economy",
    title: text.title,
    ...(description ? { description } : {}),
    fields: present,
    footer: `${formatCoins(account.wallet, currency)} · ${readOnly ? text.footerOther : text.footer}`,
    rows:
      usable.length > 0
        ? [
            selectRow({
              id: encodeId("iv", "use", ownerId),
              placeholder: text.usePlaceholder,
              options: usable.map((stack) => ({
                label: `${itemLabel(stack.item)} ×${stack.quantity}`.slice(0, 100),
                value: stack.item.id,
              })),
            }),
          ]
        : [],
  });
}
