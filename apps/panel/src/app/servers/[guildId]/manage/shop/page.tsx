import type { Metadata } from "next";
import { Suspense } from "react";
import { PageMain } from "@/components/shell/page-main";
import { ShopData, ShopDataFallback } from "@/components/shop/shop-data";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Shop" };

export default function ShopPage({ params }: PageProps<"/servers/[guildId]/manage/shop">) {
  return (
    <PageMain>
      <PageHeader title="Shop" description="Sell roles, boosts, objects and consumables for your server's currency. Members buy in Discord with /shop." />
      <Suspense fallback={<ShopDataFallback />}>
        <ShopData params={params} />
      </Suspense>
    </PageMain>
  );
}
