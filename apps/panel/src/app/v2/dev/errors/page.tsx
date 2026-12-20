import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevErrors } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { ErrorsView } from "./errors-view";

export const metadata: Metadata = { title: "Errors · Developer" };

export default function ErrorsPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage title="Errors" description="Everything the bot threw, with repeats counted once" load={getDevErrors}>
        {(errors) => <ErrorsView errors={errors} />}
      </DevPage>
    </Suspense>
  );
}
