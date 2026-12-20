import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardData, DashboardFallback } from "./dashboard-data";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ params, searchParams }: PageProps<"/v2/servers/[guildId]/dashboard">) {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <DashboardData params={params} searchParams={searchParams} />
    </Suspense>
  );
}
