import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { PermissionsView } from "@/components/dev/permissions-view";
import { getIsSupreme, getSupremePermissions } from "@/lib/panel-db/permissions/permissions";

export const metadata: Metadata = { title: "Permissions · Developer" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function PermissionsData({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  // Only the supreme administrator sees this page; to anyone else it does not exist (the database refuses them too).
  if (!(await getIsSupreme())) {
    notFound();
  }

  const requested = (await searchParams).guild;
  const guildId = typeof requested === "string" && /^\d{5,25}$/.test(requested) ? requested : null;
  const data = await getSupremePermissions(guildId).catch(() => null);

  if (!data) {
    return <DataUnavailable />;
  }

  // Remount when the server changes: the editor keeps its own copy of the rows it shows.
  return <PermissionsView key={data.guildId ?? "none"} initial={data} />;
}

export default function PermissionsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  return (
    <DevPage title="Permissions">
      <PermissionsData searchParams={searchParams} />
    </DevPage>
  );
}
