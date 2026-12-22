import { notFound } from "next/navigation";
import { newAutomation, flowOf } from "@/lib/automation/graph";
import { getAutomations } from "@/lib/panel-db/automations/automations";
import { AutomationEditor } from "@/v2/automation/editor";
import { isTemplateId, templateDraft } from "@/v2/automation/templates";
import { GuildPage } from "@/v2/guild-page";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One automation on its canvas (`new` starts a blank one, or a template). Reads cookies: render it inside <Suspense>. */
export async function EditorData({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ guildId: string; automationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  const [{ guildId, automationId }, query] = await Promise.all([params, searchParams]);
  const creating = automationId === "new";

  if (!creating && !UUID.test(automationId)) notFound();

  const template = Array.isArray(query.template) ? query.template[0] : query.template;

  return (
    <GuildPage params={params} title="Automation" header={false} description={() => ""} load={getAutomations}>
      {(data) => {
        const item = creating ? null : data.items.find((entry) => entry.id === automationId);

        if (!creating && !item) notFound();

        const initial = item
          ? { id: item.id, name: item.name, enabled: item.enabled, ...flowOf(item.graph) }
          : isTemplateId(template)
            ? templateDraft(template)
            : { ...newAutomation(), nodes: [], edges: [] };
        const blank = creating && !isTemplateId(template);

        return (
          <AutomationEditor guildId={guildId} listHref={`/servers/${guildId}/automation`} data={data} initial={initial} blank={blank} />
        );
      }}
    </GuildPage>
  );
}
