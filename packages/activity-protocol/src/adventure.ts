import type { LevelView } from "./index.ts";

/**
 * Adventure mode: the account screens of the Activity (daily, work, quests, shop, inventory, market, professions).
 * One request/response endpoint (`POST /api/activity/adventure`, `Authorization: Bearer <session token>`): the player and
 * the server come from the signed token, never from the body, and every action runs through the same services as the
 * slash commands. Types only (see `index.ts`).
 *
 * Adding a profession screen: add its move to `JobAction`, its view to `JobView`, its result to `JobMoveResult`.
 */

/** Epoch milliseconds everywhere: the server's clock is not the browser's, so durations (`...Ms`) are sent when a countdown is shown. */
export type Millis = number;

export type AdventureBalance = Readonly<{ wallet: number; bank: number; currency: string }>;

/** Id the client picks for each action that moves money; replaying it (a retry after a network error) never pays twice. */
export type RequestId = string;

export type AdventureAction =
  | Readonly<{ type: "overview" }>
  | Readonly<{ type: "daily"; requestId: RequestId }>
  | Readonly<{ type: "work"; requestId: RequestId }>
  | Readonly<{ type: "quests" }>
  | Readonly<{ type: "shop" }>
  | Readonly<{ type: "shop_buy"; requestId: RequestId; itemId: string; quantity: number }>
  | Readonly<{ type: "inventory" }>
  | Readonly<{ type: "inventory_use"; requestId: RequestId; itemId: string }>
  | Readonly<{ type: "inventory_sell"; requestId: RequestId; itemId: string; quantity: number }>
  | Readonly<{ type: "market" }>
  | Readonly<{ type: "market_trade"; requestId: RequestId; asset: StockAsset; side: "buy" | "sell"; count: number }>
  | Readonly<{ type: "jobs" }>
  | Readonly<{ type: "job_unlock"; requestId: RequestId; professionId: string }>
  | Readonly<{ type: "job_buy"; requestId: RequestId; itemId: string; quantity: number }>
  | Readonly<{ type: "job_sell"; requestId: RequestId; itemId: string; quantity: number | "all" }>
  | Readonly<{ type: "job_sell_all"; requestId: RequestId }>
  | Readonly<{ type: "job_view"; professionId: string }>
  | Readonly<{ type: "job_move"; action: JobAction }>;

export type AdventureActionType = AdventureAction["type"];

/** The way a profession is played: one entry per move of each profession. */
export type JobAction =
  | Readonly<{ professionId: "farming"; move: "plant"; cropId: string }>
  | Readonly<{ professionId: "farming"; move: "harvest" }>
  | Readonly<{ professionId: "fishing"; move: "cast" }>
  | Readonly<{ professionId: "fishing"; move: "reel" }>;

export type StockAsset = "casino" | "nasdaq";

/* ---- Answers ---- */

export type ProfessionSummary = Readonly<{
  id: string;
  name: string;
  tagline: string;
  unlocked: boolean;
  level: number;
  xp: number;
  /** Experience at which the current level started and the next one starts (`null` at the top level). */
  levelXp: number;
  nextLevelXp: number | null;
  unlockPrice: number;
}>;

export type OverviewView = Readonly<{
  /** The server's clock when the answer was made: the interface measures its own offset from it for countdowns. */
  now: Millis;
  level: LevelView | null;
  daily: Readonly<{ readyAt: Millis; streak: number }>;
  work: Readonly<{ readyAt: Millis }>;
  professions: readonly ProfessionSummary[];
}>;

export type RewardView = Readonly<{
  amount: number;
  /** Daily streak; absent for `work`. */
  streak: number | null;
  /** When the next claim is possible. */
  nextAt: Millis;
  /** The answer to a retry of an action that already went through. */
  replayed: boolean;
}>;

export type QuestItem = Readonly<{
  id: string;
  name: string;
  description: string;
  progress: number;
  goal: number;
  done: boolean;
  xp: number;
  coins: number;
}>;

export type CommunityQuestItem = Readonly<{
  id: string;
  name: string;
  description: string;
  progress: number;
  goal: number;
  done: boolean;
  /** What the member brought to it. */
  mine: number;
}>;

export type QuestsView = Readonly<{
  enabled: boolean;
  daily: readonly QuestItem[];
  weekly: readonly QuestItem[];
  community: CommunityQuestItem | null;
}>;

export type ShopItemView = Readonly<{
  id: string;
  name: string;
  icon: string | null;
  description: string;
  kind: string;
  price: number;
  /** Copies left for the whole server; `null` is unlimited. */
  stock: number | null;
  maxPerMember: number | null;
  category: string | null;
}>;

export type ShopView = Readonly<{ open: boolean; items: readonly ShopItemView[] }>;

export type PurchaseView = Readonly<{ itemId: string; name: string; quantity: number; total: number; replayed: boolean }>;

export type InventoryItemView = Readonly<{
  id: string;
  name: string;
  icon: string | null;
  description: string;
  quantity: number;
  usable: boolean;
  sellable: boolean;
}>;

export type EffectView = Readonly<{ kind: string; percent: number; expiresAt: Millis }>;

export type InventoryView = Readonly<{
  items: readonly InventoryItemView[];
  effects: readonly EffectView[];
  /** Share of the price a sale gives back, in percent. */
  resalePercent: number;
}>;

export type UseView = Readonly<{ itemId: string; name: string; money: number; replayed: boolean }>;

export type SaleView = Readonly<{ itemId: string; name: string; quantity: number; total: number; replayed: boolean }>;

export type StockView = Readonly<{
  asset: StockAsset;
  name: string;
  priceCents: number;
  /** Change since a day ago, in percent; `null` when unknown. */
  changePercent: number | null;
  held: number;
  /** What the shares held would bring in (fees deducted). */
  holdingValue: number;
  /** `false` when the trade is refused for now (stale quote). */
  tradable: boolean;
  maxHeld: number | null;
  feePercent: number;
}>;

export type MarketView = Readonly<{ stocks: readonly StockView[] }>;

export type TradeView = Readonly<{
  asset: StockAsset;
  side: "buy" | "sell";
  shares: number;
  value: number;
  fee: number;
  replayed: boolean;
}>;

export type StockItemView = Readonly<{
  id: string;
  name: string;
  professionId: string;
  kind: "input" | "product";
  rarity: string;
  rarityName: string;
  quantity: number;
  /** What the stack would bring in now (products only). */
  value: number;
}>;

export type PriceView = Readonly<{
  itemId: string;
  name: string;
  professionId: string;
  rarity: string;
  rarityName: string;
  price: number;
  basePrice: number;
  /** The market price as a percentage of the base price. */
  percent: number;
}>;

export type JobsView = Readonly<{
  professions: readonly ProfessionSummary[];
  stock: readonly StockItemView[];
  stockValue: number;
  prices: readonly PriceView[];
}>;

export type SellAllView = Readonly<{
  total: number;
  sales: readonly Readonly<{ itemId: string; name: string; quantity: number; total: number }>[];
  replayed: boolean;
}>;

export type UnlockView = Readonly<{ professionId: string; price: number; replayed: boolean }>;

export type JobBuyView = Readonly<{ itemId: string; name: string; quantity: number; cost: number; replayed: boolean }>;

export type PlotView = Readonly<{
  slot: number;
  state: "empty" | "growing" | "ready" | "withered";
  cropId: string | null;
  cropName: string | null;
  /** Milliseconds before it is ready (growing) or before it withers (ready). */
  remainingMs: number | null;
}>;

export type CropView = Readonly<{
  id: string;
  name: string;
  seedId: string;
  seedName: string;
  seedPrice: number;
  growMs: number;
  yield: number;
  /** Market price of one unit of the harvest. */
  sellPrice: number;
  rarity: string;
  rarityName: string;
  minLevel: number;
  seeds: number;
}>;

export type FarmView = Readonly<{
  professionId: "farming";
  level: number;
  xp: number;
  plots: readonly PlotView[];
  crops: readonly CropView[];
}>;

export type FishView = Readonly<{
  id: string;
  name: string;
  rarity: string;
  rarityName: string;
  sellPrice: number;
  minLevel: number;
}>;

/** `elsewhere` is a line cast from Discord: it is finished there. */
export type CastPhase = "idle" | "waiting" | "biting" | "elsewhere";

export type FishingView = Readonly<{
  professionId: "fishing";
  level: number;
  xp: number;
  bait: number;
  baitPrice: number;
  phase: CastPhase;
  /** While biting: how long the player still has to reel in. */
  remainingMs: number | null;
  windowMs: number;
  /** Wait before the next cast is allowed. */
  cooldownMs: number;
  fish: readonly FishView[];
}>;

export type JobView = FarmView | FishingView;

export type FishCatch = Readonly<{ id: string; name: string; rarity: string; rarityName: string; sellPrice: number; xp: number }>;

export type JobMoveResult =
  | Readonly<{ professionId: "farming"; move: "plant"; cropName: string; planted: number; remainingMs: number; seedsLeft: number }>
  | Readonly<{
      professionId: "farming";
      move: "harvest";
      gathered: readonly Readonly<{ itemId: string; name: string; quantity: number }>[];
      withered: number;
      xp: number;
      levelUp: number | null;
    }>
  | Readonly<{ professionId: "fishing"; move: "cast"; baitLeft: number }>
  | Readonly<{
      professionId: "fishing";
      move: "reel";
      outcome: "caught" | "early" | "too_fast" | "late" | "none";
      fish: FishCatch | null;
      levelUp: number | null;
    }>;

export type JobMoveReply = Readonly<{ result: JobMoveResult; view: JobView }>;

/** What each action answers. */
export type AdventureResults = Readonly<{
  overview: OverviewView;
  daily: RewardView;
  work: RewardView;
  quests: QuestsView;
  shop: ShopView;
  shop_buy: PurchaseView;
  inventory: InventoryView;
  inventory_use: UseView;
  inventory_sell: SaleView;
  market: MarketView;
  market_trade: TradeView;
  jobs: JobsView;
  job_unlock: UnlockView;
  job_buy: JobBuyView;
  job_sell: SaleView;
  job_sell_all: SellAllView;
  job_view: JobView;
  job_move: JobMoveReply;
}>;

/** Refusals the interface turns into French sentences. */
export type AdventureErrorCode =
  // Request level
  | "bad_request"
  | "unauthorized"
  | "rate_limited"
  | "unavailable"
  | "internal"
  // Economy
  | "invalid_amount"
  | "insufficient_funds"
  | "cooldown"
  | "balance_limit"
  | "self_transfer"
  | "bet_limits"
  | "game_closed"
  | "salary_exhausted"
  | "reserve_short"
  | "casino_limit"
  | "shares_unavailable"
  | "market_closed"
  | "holding_limit"
  // Professions
  | "unknown_profession"
  | "unknown_item"
  | "not_unlocked"
  | "already_unlocked"
  | "level_required"
  | "not_enough_items"
  | "invalid_quantity"
  | "payout_limit"
  | "no_free_plot"
  | "no_seeds"
  | "nothing_ready"
  | "no_bait"
  | "cast_active"
  | "unknown_crop"
  | "cast_elsewhere"
  // Shop
  | "shop_closed"
  | "item_not_found"
  | "item_unavailable"
  | "sold_out"
  | "limit_reached"
  | "requirement_unmet"
  | "not_owned"
  | "not_sellable"
  | "not_transferable"
  | "self_gift"
  | "not_usable"
  | "nothing_to_reset"
  | "role_unavailable"
  | "role_failed"
  | "role_owned"
  | "invalid_item";

export type AdventureErrorDetails = Readonly<{
  remainingMs?: number;
  available?: number;
  min?: number;
  max?: number;
  level?: number;
  shares?: number;
}>;

export type AdventureFailure = Readonly<{ ok: false; error: AdventureErrorCode; details?: AdventureErrorDetails }>;

export type AdventureSuccess<T extends AdventureActionType> = Readonly<{
  ok: true;
  data: AdventureResults[T];
  /** Wallet after the action: the screens keep the balance pill current from it. */
  balance: AdventureBalance;
}>;

export type AdventureReply<T extends AdventureActionType = AdventureActionType> = AdventureSuccess<T> | AdventureFailure;
