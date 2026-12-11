import { encodeId } from "@/discord/components/custom-id.ts";
import { discordTime } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { describeRewards } from "@/discord/progress/notices.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import type { AchievementView } from "@/domain/progress/progress-service.ts";

export const ACHIEVEMENTS_PAGE_SIZE = 5;

const text = messages.progress.achievements;

function describe(view: AchievementView, currency: string): string {
  const texts = messages.progress.achievementTexts[view.def.id as keyof typeof messages.progress.achievementTexts];
  const hidden = view.def.secret && !view.unlockedAt;
  const title = hidden ? text.secretName : (texts?.name ?? view.def.id);
  const body = hidden ? text.secretText : (texts?.description ?? "");
  const state = view.unlockedAt
    ? text.unlockedOn(discordTime(view.unlockedAt, "R"))
    : hidden
      ? null
      : text.progress(view.progress, view.def.threshold);
  const share = text.share(view.percent.toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 1 }));
  const reward = text.reward(describeRewards(view.def.xp, view.def.coins, currency));

  return [`**${title}**`, body, [state, share].filter(Boolean).join(" · "), reward].filter(Boolean).join("\n");
}

/** Une page des succès (numérotée à partir de 1) : avancement du membre et part du serveur qui les a, avec « Précédent » et « Suivant ». */
export async function buildAchievementsPanel(context: HandlerContext, guildId: string, memberId: string, page: number): Promise<Panel> {
  const [{ items }, { currencyName }, settings] = await Promise.all([
    context.progressService.achievementBoard(guildId, memberId),
    context.guildService.settings(guildId),
    context.progressService.settings(guildId),
  ]);
  const pages = Math.max(1, Math.ceil(items.length / ACHIEVEMENTS_PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.floor(page)), pages);
  const shown = items.slice((current - 1) * ACHIEVEMENTS_PAGE_SIZE, current * ACHIEVEMENTS_PAGE_SIZE);

  return createPanel({
    category: "profile",
    title: text.title,
    description: [
      settings.enabled ? null : text.off,
      shown.length ? shown.map((view) => describe(view, currencyName)).join("\n\n") : text.empty,
    ]
      .filter(Boolean)
      .join("\n\n"),
    footer: text.footer(current, pages, items.filter((view) => view.unlockedAt).length, items.length),
    ...(pages > 1
      ? {
          rows: [
            buttonRow(
              button({ id: encodeId("ach", "page", memberId, current - 1), label: messages.controls.previous, disabled: current <= 1 }),
              button({ id: encodeId("ach", "page", memberId, current + 1), label: messages.controls.next, disabled: current >= pages }),
            ),
          ],
        }
      : {}),
  });
}
