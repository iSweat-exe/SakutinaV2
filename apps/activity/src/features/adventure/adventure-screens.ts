import type { ComponentType } from "react";

import { HubScreen } from "./hub/hub-screen.tsx";
import { InventoryScreen } from "./inventory/inventory-screen.tsx";
import { JobsScreen } from "./jobs/jobs-screen.tsx";
import { MarketScreen } from "./market/market-screen.tsx";
import { QuestsScreen } from "./quests/quests-screen.tsx";
import { ShopScreen } from "./shop/shop-screen.tsx";

export type AdventureScreenDef = Readonly<{ id: string; label: string; Component: ComponentType }>;

/**
 * The screens of the Adventure mode, in the order of the side menu. Adding a feature is a folder in `features/adventure/`
 * with its screen, and one line here (its server side is an action in the protocol and a handler in `apps/bot/src/adventure/`).
 */
export const ADVENTURE_SCREENS: readonly AdventureScreenDef[] = [
  { id: "hub", label: "Accueil", Component: HubScreen },
  { id: "quests", label: "Quêtes", Component: QuestsScreen },
  { id: "jobs", label: "Métiers", Component: JobsScreen },
  { id: "shop", label: "Boutique", Component: ShopScreen },
  { id: "inventory", label: "Inventaire", Component: InventoryScreen },
  { id: "market", label: "Bourse", Component: MarketScreen },
];
