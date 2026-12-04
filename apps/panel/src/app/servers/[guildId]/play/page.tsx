import type { Metadata } from "next";
import { PageMain } from "@/components/shell/page-main";
import { PageHeader } from "@/components/ui/page-header";
import { WalletPreview } from "@/components/play/play-preview";

export const metadata: Metadata = { title: "Wallet" };

export default function WalletPage() {
  return (
    <PageMain>
      <PageHeader title="Wallet" description="Your coins on this server, and what happened to them. Coming soon: members will use this side of the panel." />
      <WalletPreview />
    </PageMain>
  );
}
