import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevDatabase } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { DatabaseView } from "./database-view";

export const metadata: Metadata = { title: "Database · Developer" };

export default function DatabasePage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Database" description="How much room is used, and what takes it" load={getDevDatabase}>
        {(data, now) => <DatabaseView data={data} now={now} />}
      </DevPage>
    </Suspense>
  );
}
