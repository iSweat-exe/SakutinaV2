import type { Metadata } from "next";
import { Suspense } from "react";
import { BalanceData, BalanceFallback } from "./balance-data";

export const metadata: Metadata = { title: "Balance" };

export default function BalancePage({ params }: PageProps<"/servers/[guildId]/balance">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Balance</h1>
      <Suspense fallback={<BalanceFallback />}>
        <BalanceData params={params} />
      </Suspense>
    </div>
  );
}
