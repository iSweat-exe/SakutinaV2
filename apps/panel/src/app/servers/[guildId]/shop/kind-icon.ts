import type { ShopItem } from "@/lib/panel-db/shop/shop-schema";
import type { IconName } from "@/v2";

export const KIND_ICON: Record<ShopItem["kind"], IconName> = { role: "users", boost: "bolt", object: "box", consumable: "gift" };
