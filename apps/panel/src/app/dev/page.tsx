import type { Metadata } from "next";
import { Suspense } from "react";
import { Code } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { Skeleton } from "@/components/ui/skeleton";
import { DevOverviewData } from "./dev-overview-data";

export const metadata: Metadata = { title: "Developer" };

export default function DevPage() {
  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex items-center gap-3">
        <IconTile icon={Code} tint="violet" size="lg" />
        <h1 className="font-display text-2xl font-semibold tracking-tight">Developer</h1>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <DevOverviewData />
      </Suspense>
    </div>
  );
}
