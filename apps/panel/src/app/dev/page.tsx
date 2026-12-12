import type { Metadata } from "next";
import { DevPage } from "@/components/dev/dev-page";
import { DevOverviewData } from "./dev-overview-data";

export const metadata: Metadata = { title: "Developer" };

export default function DevOverviewPage() {
  return (
    <DevPage title="Overview">
      <DevOverviewData />
    </DevPage>
  );
}
