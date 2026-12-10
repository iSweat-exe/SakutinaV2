import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardData, DashboardFallback } from "./dashboard-data";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage({ params }: PageProps<"/servers/[guildId]/dashboard">) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Activity, protection and moderation of the last 24 hours.</p>
      </div>
      <Suspense fallback={<DashboardFallback />}>
        <DashboardData params={params} />
      </Suspense>
    </div>
  );
}
