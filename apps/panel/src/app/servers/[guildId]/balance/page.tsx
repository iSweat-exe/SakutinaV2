import type { Metadata } from "next";
import { PageHeading } from "@/components/shell/page-heading";
import { Suspense } from "react";
import { BalanceData, BalanceFallback } from "./balance-data";

export const metadata: Metadata = { title: "Balance" };

export default function BalancePage({ params }: PageProps<"/servers/[guildId]/balance">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title="Balance" />
      <Suspense fallback={<BalanceFallback />}>
        <BalanceData params={params} />
      </Suspense>
    </div>
  );
}
