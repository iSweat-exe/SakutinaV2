import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { button, buttonRow } from "@/discord/ui/controls.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { CHANGELOG, type ChangelogEntry } from "@/domain/changelog/entries.ts";

const text = messages.changelog;

/** Une version : son titre, sa date et ses nouveautés. `announce` : l'annonce dans le salon (sans boutons de page). */
export function changelogPanel(
  entry: ChangelogEntry,
  options: Readonly<{ announce: boolean; page?: number; pages?: number; ownerId?: string }>,
): Panel {
  const date = new Date(`${entry.date}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const pages = options.pages ?? 1;
  const page = options.page ?? 1;

  return createPanel({
    category: "general",
    title: options.announce ? text.announceTitle(entry.version) : text.title(entry.version, entry.title),
    description: [options.announce ? `**${entry.title}**` : null, date, entry.items.map((item) => `- ${item}`).join("\n")]
      .filter(Boolean)
      .join("\n\n"),
    ...(options.announce
      ? { footer: text.announceFooter }
      : {
          footer: text.page(page, pages),
          ...(pages > 1 && options.ownerId
            ? {
                rows: [
                  buttonRow(
                    button({ id: encodeId("cl", "page", options.ownerId, page + 1), label: text.older, disabled: page >= pages }),
                    button({ id: encodeId("cl", "page", options.ownerId, page - 1), label: text.newer, disabled: page <= 1 }),
                  ),
                ],
              }
            : {}),
        }),
  });
}

/** La page `page` (à partir de 1, la plus récente d'abord) du journal complet, une version par page. */
export function buildChangelogPage(ownerId: string, page: number): Panel {
  const pages = CHANGELOG.length;
  const current = Math.min(Math.max(1, Math.floor(page)), pages);

  return changelogPanel(CHANGELOG[current - 1]!, { announce: false, page: current, pages, ownerId });
}
