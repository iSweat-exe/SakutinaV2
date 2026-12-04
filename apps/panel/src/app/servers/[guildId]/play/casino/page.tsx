import type { Metadata } from "next";
import { PageMain } from "@/components/shell/page-main";
import { PageHeader } from "@/components/ui/page-header";
import { CasinoPreview } from "@/components/play/play-preview";

export const metadata: Metadata = { title: "Casino" };

export default function PlayCasinoPage() {
  return (
    <PageMain>
      <PageHeader title="Casino" description="The same four games as /casino, played in the browser. Coming soon." />
      <CasinoPreview />
    </PageMain>
  );
}
