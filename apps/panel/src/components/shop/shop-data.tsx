import { AccessNotice } from "@/components/shell/access-notice";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getShop, getShopSales, searchShopMembers } from "@/lib/panel-db/shop/shop";
import { ShopView } from "./shop-view";

/**
 * Loads one server's shop, its last 30 days of sales and its biggest holders with the signed-in user's session, then
 * hands plain props to the client view. Reads cookies and the route: render it in <Suspense>.
 */
export async function ShopData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return <AccessNotice state={access.state} />;
  }

  const loaded = await Promise.all([getShop(guildId), getShopSales(guildId, 30), searchShopMembers(guildId, "")]).catch(() => null);

  if (!loaded) {
    return <AccessNotice state="unavailable" />;
  }

  const [shop, sales, holders] = loaded;

  return <ShopView guildId={guildId} shop={shop} sales={sales} holders={holders} />;
}

export function ShopDataFallback() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[104px] rounded-2xl border border-line bg-card" />
        ))}
      </div>
      <div className="h-[420px] rounded-2xl border border-line bg-card" />
    </div>
  );
}
