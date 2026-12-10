import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardData, DashboardFallback } from "./dashboard-data";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ params, searchParams }: PageProps<"/servers/[guildId]/dashboard">) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      <Suspense fallback={<DashboardFallback />}>
        <DashboardData params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
