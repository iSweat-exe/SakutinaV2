import type { AdventureAction, AdventureActionType, AdventureResults, LevelView } from "@sakutina/activity-protocol";
import type { EconomyService } from "@/domain/economy/economy-service.ts";
import type { GuildService } from "@/domain/guilds/guild-service.ts";
import type { GuildSettings } from "@/domain/guilds/guild-types.ts";
import type { QuoteService } from "@/domain/market/quote-service.ts";
import type { FarmingService } from "@/domain/professions/farming-service.ts";
import type { FishingService } from "@/domain/professions/fishing-service.ts";
import type { ProfessionService } from "@/domain/professions/profession-service.ts";
import type { Rarity } from "@/domain/professions/profession-types.ts";
import type { ProgressService } from "@/domain/progress/progress-service.ts";
import type { ShopService } from "@/domain/shop/shop-service.ts";
import type { MemberContext } from "@/domain/shop/shop-types.ts";

/** French wording the services do not carry (profession, item and quest names): `app/` supplies the bot's own messages. */
export type AdventureTexts = Readonly<{
  profession: (id: string) => Readonly<{ name: string; tagline: string }>;
  item: (id: string) => string;
  rarity: (rarity: Rarity) => string;
  quest: (id: string) => Readonly<{ name: string; description: string }> | undefined;
}>;

/** The services Adventure runs through: the same instances as the slash commands, never copies of their rules. */
export type AdventureDeps = Readonly<{
  economy: EconomyService;
  shop: ShopService;
  progress: ProgressService;
  professions: ProfessionService;
  farming: FarmingService;
  fishing: FishingService;
  guilds: GuildService;
  quotes: QuoteService;
  texts: AdventureTexts;
  /** Roles and arrival date of the member on Discord (shop requirements). */
  memberContext: (guildId: string, memberId: string) => Promise<MemberContext>;
  level: (guildId: string, memberId: string) => Promise<LevelView | null>;
  now?: () => Date;
}>;

/** One request, as a handler sees it. */
export type Ctx = Readonly<{
  guildId: string;
  memberId: string;
  now: Date;
  deps: AdventureDeps;
  settings: GuildSettings;
  /** Ledger idempotency key of an action: unique per member, so another player's request id can never collide with it. */
  key: (type: string, requestId: string) => string;
}>;

type Of<T extends AdventureActionType> = Extract<AdventureAction, { type: T }>;

/** One handler per action: adding an action is a case in the protocol plus an entry in one of the feature files. */
export type Handlers = { readonly [T in AdventureActionType]: (ctx: Ctx, action: Of<T>) => Promise<AdventureResults[T]> };
