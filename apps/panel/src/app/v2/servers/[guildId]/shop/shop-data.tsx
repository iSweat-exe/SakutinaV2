import { GuildPage } from "@/v2/guild-page";
import { getShop, getShopSales, searchShopMembers } from "@/lib/panel-db/shop/shop";
import { ShopView } from "./shop-view";

/** What members can buy with server coins. Reads cookies: render it inside <Suspense>. */
export function ShopData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Shop"
      header={false}
      description={() => ""}
      load={async (guildId) => {
        const [shop, sales, holders] = await Promise.all([getShop(guildId), getShopSales(guildId, 30), searchShopMembers(guildId, "")]);
        return { shop, sales, holders };
      }}
    >
      {({ shop, sales, holders }, { guildId, serverName }) => (
        <ShopView guildId={guildId} serverName={serverName} shop={shop} sales={sales} holders={holders} />
      )}
    </GuildPage>
  );
}
