import type { Metadata } from "next";
import { Suspense } from "react";
import { getDevVerifications } from "@/lib/panel-db/developer/developer";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { VerificationsView } from "./verifications-view";

export const metadata: Metadata = { title: "Verifications · Developer" };

export default function VerificationsPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage
        title="Verifications"
        description="Every CAPTCHA pass on every server, with the signals behind its risk score"
        load={getDevVerifications}
      >
        {(data) => <VerificationsView data={data} />}
      </DevPage>
    </Suspense>
  );
}
