import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { RolesData } from "./roles-data";

export const metadata: Metadata = { title: "Roles" };

export default function RolesPage({ params }: PageProps<"/v2/servers/[guildId]/roles">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <RolesData params={params} />
    </Suspense>
  );
}
