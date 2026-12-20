import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getIsSupreme, getSupremePermissions } from "@/lib/panel-db/permissions/permissions";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { PermissionsView } from "./permissions-view";

export const metadata: Metadata = { title: "Permissions · Developer" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function PermissionsData({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  // Only the supreme administrator sees this page; to anyone else it does not exist (the database refuses them too).
  if (!(await getIsSupreme())) notFound();

  const requested = (await searchParams).guild;
  const guildId = typeof requested === "string" && /^\d{5,25}$/.test(requested) ? requested : null;

  return (
    <DevPage
      title="Permissions"
      description="Which part of the panel each administrator can reach"
      load={() => getSupremePermissions(guildId)}
    >
      {/* Remounted when the server changes: the view keeps its own copy of the rows it shows. */}
      {(data) => <PermissionsView key={data.guildId ?? "none"} initial={data} />}
    </DevPage>
  );
}

export default function PermissionsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <PermissionsData searchParams={searchParams} />
    </Suspense>
  );
}
