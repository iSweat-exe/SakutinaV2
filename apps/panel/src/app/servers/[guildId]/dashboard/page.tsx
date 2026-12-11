import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardData, DashboardFallback } from "./dashboard-data";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ params, searchParams }: PageProps<"/servers/[guildId]/dashboard">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      <Suspense fallback={<DashboardFallback />}>
        <DashboardData params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
