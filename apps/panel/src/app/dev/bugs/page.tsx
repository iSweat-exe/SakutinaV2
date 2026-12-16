import type { Metadata } from "next";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { BugReportsView } from "@/components/dev/bug-reports-view";
import { getDevBugs } from "@/lib/panel-db/developer/developer";

export const metadata: Metadata = { title: "Bug reports · Developer" };

async function BugsData() {
  const bugs = await getDevBugs().catch(() => null);

  if (!bugs) {
    return <DataUnavailable />;
  }

  return <BugReportsView initial={bugs} />;
}

export default function BugsPage() {
  return (
    <DevPage title="Bug reports">
      <BugsData />
    </DevPage>
  );
}
