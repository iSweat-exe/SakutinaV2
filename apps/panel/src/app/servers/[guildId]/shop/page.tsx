import type { Metadata } from "next";
import { PageShell } from "@/components/shell/page-shell";
import { ShopView } from "@/components/shop/shop-view";
import { getShop, getShopSales, searchShopMembers } from "@/lib/panel-db/shop/shop";

export const metadata: Metadata = { title: "Shop" };

export default function ShopPage({ params }: PageProps<"/servers/[guildId]/shop">) {
  return (
    <PageShell title="Shop" params={params}>
      {async (guildId) => {
        const [shop, sales, holders] = await Promise.all([getShop(guildId), getShopSales(guildId, 30), searchShopMembers(guildId, "")]);

        return <ShopView guildId={guildId} shop={shop} sales={sales} holders={holders} />;
      }}
    </PageShell>
  );
}
