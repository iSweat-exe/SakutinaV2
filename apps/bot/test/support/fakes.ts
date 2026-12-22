import { Drain } from "@/shared/drain.ts";
import { unknownFootprint } from "@/domain/members/member-footprint.ts";
import { MemoryEngagementStore } from "@/database/in-memory/memory-engagement-store.ts";
import { EngagementService } from "@/domain/engagement/engagement-service.ts";
import { MemoryProfessionStore } from "@/database/in-memory/memory-profession-store.ts";
import { MemoryBugStore } from "@/database/in-memory/memory-bug-store.ts";
import { ProfessionService } from "@/domain/professions/profession-service.ts";
import { FarmingService } from "@/domain/professions/farming-service.ts";
import { FishingService } from "@/domain/professions/fishing-service.ts";
import { FishingBoard } from "@/discord/professions/fishing-board.ts";
import { BugService } from "@/domain/bugs/bug-service.ts";
import { MemoryTelemetryStore } from "@/database/in-memory/memory-telemetry-store.ts";
import { TelemetryService } from "@/domain/telemetry/telemetry-service.ts";
import { MemoryToolsStore } from "@/database/in-memory/memory-tools-store.ts";
import { MemoryInviteStore } from "@/database/in-memory/memory-invite-store.ts";
import { InviteService } from "@/domain/invites/invite-service.ts";
import { ToolsService } from "@/domain/tools/tools-service.ts";
import { MemoryAutomationStore } from "@/database/in-memory/memory-automation-store.ts";
import { AutomationService } from "@/domain/automation/automation-service.ts";
import type { ChatInputCommandInteraction, Client, MessageComponentInteraction, ModalSubmitInteraction } from "discord.js";

import { MemoryActivityStore } from "@/database/in-memory/memory-activity-store.ts";
import { MemoryWarningStore } from "@/database/in-memory/memory-warning-store.ts";
import { ModerationService } from "@/domain/moderation/moderation-service.ts";
import { MemoryAuditLog } from "@/database/in-memory/memory-audit-log.ts";
import { MemoryPhaethonStore } from "@/database/in-memory/memory-phaethon-store.ts";
import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { MemoryCosmeticStore } from "@/database/in-memory/memory-cosmetic-store.ts";
import { CosmeticService } from "@/domain/casino/cosmetic-service.ts";
import { MemoryShopStore } from "@/database/in-memory/memory-shop-store.ts";
import { MemorySocialStore } from "@/database/in-memory/memory-social-store.ts";
import { MemoryProgressStore } from "@/database/in-memory/memory-progress-store.ts";
import { ProgressService } from "@/domain/progress/progress-service.ts";
import { MemoryCommunityStore } from "@/database/in-memory/memory-community-store.ts";
import { MessageCache } from "@/domain/community/message-cache.ts";
import { CommunityService } from "@/domain/community/community-service.ts";
import { MemoryQuoteStore } from "@/database/in-memory/memory-quote-store.ts";
import { QuoteService } from "@/domain/market/quote-service.ts";
import type { SourceQuote } from "@/domain/market/nasdaq.ts";
import { EventBoard } from "@/domain/community/event-board.ts";
import { ShopService } from "@/domain/shop/shop-service.ts";
import { createShopRoles } from "@/domain/shop/shop-roles.ts";
import { RoleGrantService } from "@/domain/roles/role-grant-service.ts";
import { RoleMenuService } from "@/domain/roles/role-menu-service.ts";
import { RoleJobService } from "@/domain/roles/role-job-service.ts";
import { MemoryRoleGrantStore, MemoryRoleJobStore } from "@/database/in-memory/memory-role-store.ts";
import type { DirectoryMember, MemberRolePort, RoleDirectory } from "@/domain/roles/role-types.ts";
import { combineEffects } from "@/domain/economy/economy-effects.ts";
import { MarriageEffects } from "@/domain/social/marriage-effects.ts";
import { SocialService } from "@/domain/social/social-service.ts";
import type { Gif, GifProvider } from "@/domain/social/social-types.ts";
import { MemoryMemberStore } from "@/database/in-memory/memory-member-store.ts";
import { MemoryGuildStore } from "@/database/in-memory/memory-guild-store.ts";
import { CasinoService } from "@/domain/casino/casino-service.ts";
import { GuildService } from "@/domain/guilds/guild-service.ts";
import { MemorySanctionStore } from "@/database/in-memory/memory-sanction-store.ts";
import { MemoryAntiNukeStore } from "@/database/in-memory/memory-anti-nuke-store.ts";
import { AntiNukeService } from "@/domain/anti-nuke/anti-nuke-service.ts";
import { createAntiNukeGuard } from "@/discord/anti-nuke/guard.ts";
import { SpamWindow } from "@/domain/moderation/automod.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import { MemoryVerificationStore } from "@/database/in-memory/memory-verification-store.ts";
import { VerificationService } from "@/domain/verification/verification-service.ts";
import type { NsfwImage } from "@/shared/nsfw-images.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { ActivityService } from "@/domain/activity/activity-service.ts";
import { HealthService } from "@/domain/health/health-service.ts";
import { ActivityTracker } from "@/domain/activity/activity-tracker.ts";
import { DraftStore } from "@/discord/drafts.ts";
import { ItemDraftStore } from "@/discord/shop-admin/item-draft.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { PhaethonService } from "@/domain/phaethon/phaethon-service.ts";
import { PhaethonTracker } from "@/domain/phaethon/phaethon-tracker.ts";
import { MemberService } from "@/domain/members/member-service.ts";
import { MemoryAutomodStore } from "@/database/in-memory/memory-automod-store.ts";
import { AutomodService } from "@/domain/moderation/automod-service.ts";

export const GUILD = "guild";
export const ME = "111";
export const OTHER = "222";

export type FakeUser = {
  id: string;
  displayName: string;
  username: string;
  createdAt: Date;
  bot: boolean;
  displayAvatarURL: () => string;
};

export const user = (id: string, displayName: string): FakeUser => ({
  id,
  displayName,
  username: displayName.toLowerCase(),
  createdAt: new Date("2024-01-01T00:00:00Z"),
  bot: false,
  displayAvatarURL: () => `https://cdn.test/${id}.png`,
});

/** Contexte complet avec des stockages en mémoire : ME a 1 message, OTHER en a 2. */
/** A stand-in for the Rust engine, with the same contract (case-insensitive, throws on an invalid pattern). */
export const testPatternEngine = (pattern: string) => new RegExp(pattern, "i");

export function createContext() {
  const tracker = new ActivityTracker();
  const members = new MemoryMemberStore();
  const economyStore = new MemoryEconomyStore();
  /** Les rôles donnés et retirés par la boutique et `/role`, et ce que Discord en dit. */
  const roles = {
    state: "ok" as "ok" | "missing" | "too_high",
    addWorks: true,
    added: [] as string[],
    removed: [] as string[],
    held: new Set<string>(),
  };
  const port: MemberRolePort = {
    holds: async (_guild, member, role) => roles.held.has(`${member}:${role}`),
    add: async (_guild, member, role) => {
      if (!roles.addWorks) return "failed";

      roles.added.push(`${member}:${role}`);
      roles.held.add(`${member}:${role}`);

      return "ok";
    },
    remove: async (_guild, member, role) => {
      roles.removed.push(`${member}:${role}`);
      roles.held.delete(`${member}:${role}`);

      return "ok";
    },
  };
  const roleGrantService = new RoleGrantService(new MemoryRoleGrantStore(), port);
  /** What the mass operations see of the server: the tests fill `members`. */
  const directory = { members: [] as DirectoryMember[], problem: null as "missing_role" | "unsafe_role" | null };
  const roleDirectory: RoleDirectory = {
    problem: async () => directory.problem,
    roleExists: async () => true,
    page: async (_guild, after, limit) =>
      directory.members.filter((member) => after === null || BigInt(member.id) > BigInt(after)).slice(0, limit),
    count: async () => directory.members.length,
  };
  const roleJobService = new RoleJobService(new MemoryRoleJobStore(), roleGrantService, roleDirectory);
  const shopService = new ShopService(
    new MemoryShopStore(economyStore),
    createShopRoles(async () => roles.state, roleGrantService),
  );
  const communityStore = new MemoryCommunityStore();
  const communityService = new CommunityService(communityStore);
  const socialStore = new MemorySocialStore();
  /** Le fournisseur de GIF : les tests fixent `gifs.next` (`null` = nekos.best injoignable) et lisent `gifs.asked`. */
  const gifs = { next: { url: "https://nekos.example/hug.gif", animeName: "Test Anime" } as Gif | null, asked: [] as string[] };
  const gifProvider: GifProvider = {
    random: async (action) => {
      gifs.asked.push(action);

      return gifs.next;
    },
  };
  /** `random` fixe : 0 → les GIF du serveur d'abord, premier de la liste. */
  const socialService = new SocialService(socialStore, gifProvider, () => 0);
  const economyService = new EconomyService(
    economyStore,
    () => new Date(),
    Math.random,
    combineEffects(shopService, new MarriageEffects(socialStore)),
  );
  const progressStore = new MemoryProgressStore(communityStore.xp);
  const progressService = new ProgressService(progressStore, {
    reserve: async (guildId) => (await economyService.pools(guildId)).reserve,
    mint: (guildId, bp) => economyService.mintCommunity(guildId, bp),
    pay: (guildId, memberId, amount, key, reason) => economyService.payReward(guildId, memberId, amount, key, reason),
  });
  const engagementStore = new MemoryEngagementStore();
  const engagementService = new EngagementService(engagementStore, economyService);
  const toolsStore = new MemoryToolsStore();
  const toolsService = new ToolsService(toolsStore);
  const activityService = new ActivityService(tracker, new MemoryActivityStore(), members);
  const memberService = new MemberService(members);
  const phaethonTracker = new PhaethonTracker();
  const phaethonService = new PhaethonService(phaethonTracker, new MemoryPhaethonStore(), activityService, memberService);
  const auditLog = new MemoryAuditLog();
  const warningStore = new MemoryWarningStore();
  const moderationService = new ModerationService(warningStore);
  const guildStore = new MemoryGuildStore();
  /** Le tirage des jeux : les tests fixent `rng.next` pour choisir l'issue. */
  const rng = { next: () => 0.5 };
  const guildService = new GuildService(guildStore);
  const casinoService = new CasinoService(
    economyService,
    () => rng.next(),
    async (guildId) => (await guildService.settings(guildId)).casino,
  );
  const sanctionStore = new MemorySanctionStore();
  const sanctionService = new SanctionService(sanctionStore);
  const verificationService = new VerificationService(new MemoryVerificationStore(), "test-salt");
  const antiNukeStore = new MemoryAntiNukeStore();
  const automodStore = new MemoryAutomodStore();
  /** La bourse : les tests fixent `quotes.next` (`null` = toutes les sources en panne) ; 441,90 $ par défaut. */
  const quotes = { next: { priceCents: 44_190, previousCloseCents: 43_750, source: "test" } as SourceQuote | null, reads: 0 };
  const quoteService = new QuoteService([{ name: "test", fetch: async () => (quotes.reads++, quotes.next) }], new MemoryQuoteStore());
  const eventBoard = new EventBoard(() => 0.5);
  /** Les images de `/nsfw` : les tests fixent `nsfw.next` (`null` = aucune source ne répond) et lisent `nsfw.asked`. */
  const nsfw = { next: { url: "https://img.example/nsfw.png", source: "nekobot" } as NsfwImage | null, asked: [] as string[] };
  const professionStore = new MemoryProfessionStore(economyStore);
  const bugStore = new MemoryBugStore();
  const context = {
    drain: new Drain(),
    memberFootprint: unknownFootprint,
    config: { legacyGuildId: null, adminRoleIds: [], moderatorRoleIds: [] },
    guildService,
    nsfwImages: async (category: string) => {
      nsfw.asked.push(category);

      return nsfw.next;
    },
    sanctionService,
    verificationService,
    antiNuke: createAntiNukeGuard({
      client: {} as Client,
      service: new AntiNukeService(antiNukeStore),
      sanctionService,
      verificationService,
      auditLog,
      post: async () => false,
    }),
    antiNukeStore,
    casinoService,
    spamWindow: new SpamWindow(),
    automodService: new AutomodService(automodStore, testPatternEngine),
    activityTracker: tracker,
    activityService,
    memberService,
    economyService,
    cosmeticService: new CosmeticService(new MemoryCosmeticStore(), economyService),
    quoteService,
    shopService,
    roleGrantService,
    roleJobService,
    roleMenuService: new RoleMenuService(roleGrantService, toolsStore),
    itemDrafts: new ItemDraftStore(),
    searchDrafts: new DraftStore(),
    socialService,
    communityService,
    engagementService,
    progressService,
    toolsService,
    automationService: new AutomationService(new MemoryAutomationStore(), async () => undefined),
    inviteService: new InviteService(new MemoryInviteStore()),
    professionService: new ProfessionService(professionStore),
    farmingService: new FarmingService(professionStore),
    fishingService: new FishingService(professionStore),
    fishingBoard: new FishingBoard(),
    bugService: new BugService(bugStore, "0.0.0-test"),
    eventBoard,
    messageCache: new MessageCache(),
    phaethonTracker,
    phaethonService,
    moderationService,
    auditLog,
    telemetry: new TelemetryService(new MemoryTelemetryStore()),
    healthService: new HealthService({ environment: "test", isDiscordReady: () => true, discordPing: () => 1 }),
  } as unknown as HandlerContext;

  const facts = { characters: 5, isReply: false, attachments: 0, mentions: 0 };
  tracker.recordMessage(GUILD, ME, "c", new Date(), facts);
  tracker.recordMessage(GUILD, OTHER, "c", new Date(), facts);
  tracker.recordMessage(GUILD, OTHER, "c", new Date(), facts);

  return {
    context,
    rng,
    guildStore,
    sanctionStore,
    automodStore,
    warningStore,
    tracker,
    economyService,
    professionStore,
    bugStore,
    roleGrantService,
    roleJobService,
    shopService,
    socialService,
    socialStore,
    communityService,
    communityStore,
    engagementService,
    engagementStore,
    progressService,
    progressStore,
    toolsService,
    toolsStore,
    eventBoard,
    nsfw,
    quotes,
    quoteService,
    gifs,
    roles,
    directory,
    phaethonTracker,
    phaethonService,
    moderationService,
    auditLog,
  };
}

export type Sent = { components?: unknown[]; flags?: number; files?: unknown[] };

const EPHEMERAL = 64;

export const isEphemeral = (sent: Sent | undefined) => ((sent?.flags ?? 0) & EPHEMERAL) !== 0;

type Calls = { replies: Sent[]; updates: Sent[]; modals: unknown[]; edits: Sent[] };

/** Chaque interaction a son identifiant, comme chez Discord : il sert de clé d'idempotence. */
let interactionCounter = 0;

function base(options: { id?: string; as?: FakeUser; guildId?: string | null; channelId?: string }) {
  const calls: Calls = { replies: [], updates: [], modals: [], edits: [] };
  const common = {
    id: options.id ?? `interaction-${(interactionCounter += 1)}`,
    deferred: false,
    replied: false,
    user: options.as ?? user(ME, "Moi"),
    // `guildId: null` : un message privé (ou une conversation privée), sans serveur.
    guildId: options.guildId === undefined ? GUILD : options.guildId,
    channelId: options.channelId ?? "channel-1",
    client: {
      users: { fetch: async (id: string) => user(id, `Membre ${id}`) },
      guilds: { cache: new Map([[GUILD, { id: GUILD }]]) },
    },
    reply: async (payload: Sent) => {
      calls.replies.push(payload);
    },
    update: async (payload: Sent) => {
      calls.updates.push(payload);
    },
    editReply: async (payload: Sent) => {
      calls.edits.push(payload);
    },
    showModal: async (modal: unknown) => {
      calls.modals.push(modal);
    },
    /** Comme chez Discord : après `deferReply` ou `deferUpdate`, la réponse passe par `editReply`. */
    deferReply: async function (this: { deferred: boolean }) {
      this.deferred = true;
    },
    deferUpdate: async function (this: { deferred: boolean }) {
      this.deferred = true;
    },
  };

  return { calls, common };
}

export function commandInteraction(options: {
  strings?: Record<string, string>;
  integers?: Record<string, number>;
  booleans?: Record<string, boolean>;
  users?: Record<string, FakeUser>;
  roles?: Record<string, { id: string }>;
  id?: string;
  as?: FakeUser;
  guild?: unknown;
  channel?: unknown;
  guildId?: string | null;
  channelId?: string;
}) {
  const { calls, common } = base(options);
  const fake = {
    ...common,
    guild: options.guild,
    channel: options.channel,
    inCachedGuild: () => false,
    client: { ...common.client, user: { id: "bot" } },
    options: {
      getString: (name: string, required?: boolean) => {
        const value = options.strings?.[name] ?? null;

        if (value === null && required) throw new Error(`missing ${name}`);

        return value;
      },
      getInteger: (name: string, required?: boolean) => {
        const value = options.integers?.[name] ?? null;

        if (value === null && required) throw new Error(`missing ${name}`);

        return value;
      },
      getBoolean: (name: string) => options.booleans?.[name] ?? null,
      getUser: (name: string, required?: boolean) => {
        const value = options.users?.[name] ?? null;

        if (value === null && required) throw new Error(`missing ${name}`);

        return value;
      },
      getRole: (name: string) => options.roles?.[name] ?? null,
      /** Les options absentes valent `null`, comme chez Discord. */
      get: (name: string) => options.strings?.[name] ?? options.integers?.[name] ?? options.booleans?.[name] ?? null,
    },
  } as unknown as ChatInputCommandInteraction;

  return { fake, ...calls, calls };
}

export function buttonInteraction(options: {
  id?: string;
  as?: FakeUser;
  ephemeralMessage?: boolean;
  guildId?: string | null;
  channelId?: string;
}) {
  const { calls, common } = base(options);
  const fake = {
    ...common,
    isButton: () => true,
    isStringSelectMenu: () => false,
    isRoleSelectMenu: () => false,
    isUserSelectMenu: () => false,
    isModalSubmit: () => false,
    message: { flags: { has: () => options.ephemeralMessage ?? true } },
  } as unknown as MessageComponentInteraction;

  return { fake, calls };
}

export function selectInteraction(options: { values: string[]; id?: string; as?: FakeUser; ephemeralMessage?: boolean }) {
  const { calls, common } = base(options);
  const fake = {
    ...common,
    values: options.values,
    isButton: () => false,
    isStringSelectMenu: () => true,
    isRoleSelectMenu: () => false,
    isUserSelectMenu: () => false,
    isModalSubmit: () => false,
    message: { flags: { has: () => options.ephemeralMessage ?? true } },
  } as unknown as MessageComponentInteraction;

  return { fake, calls };
}

export function modalInteraction(options: { operation: string; amount: string; id?: string; as?: FakeUser }) {
  const { calls, common } = base(options);
  const fake = {
    ...common,
    isButton: () => false,
    isStringSelectMenu: () => false,
    isRoleSelectMenu: () => false,
    isUserSelectMenu: () => false,
    isModalSubmit: () => true,
    isFromMessage: () => true,
    fields: {
      getStringSelectValues: () => [options.operation],
      getTextInputValue: () => options.amount,
    },
  } as unknown as ModalSubmitInteraction;

  return { fake, calls };
}

/** Un menu de rôles : `values` est l'identifiant du rôle choisi. */
export function roleSelectInteraction(options: { values: string[]; id?: string; as?: FakeUser }) {
  const { calls, common } = base(options);
  const fake = {
    ...common,
    values: options.values,
    isButton: () => false,
    isStringSelectMenu: () => false,
    isRoleSelectMenu: () => true,
    isUserSelectMenu: () => false,
    isModalSubmit: () => false,
    message: { flags: { has: () => true } },
  } as unknown as MessageComponentInteraction;

  return { fake, calls };
}

/** Un formulaire (modale) ouvert depuis un message : `fields` donne la valeur de chaque champ texte. */
export function formInteraction(options: { fields: Record<string, string>; id?: string; as?: FakeUser }) {
  const { calls, common } = base(options);
  const fake = {
    ...common,
    isButton: () => false,
    isStringSelectMenu: () => false,
    isRoleSelectMenu: () => false,
    isUserSelectMenu: () => false,
    isModalSubmit: () => true,
    isFromMessage: () => true,
    fields: { getTextInputValue: (name: string) => options.fields[name] ?? "" },
  } as unknown as ModalSubmitInteraction;

  return { fake, calls };
}

/** Un menu de membres : `values` donne les identifiants choisis (vide : le choix est effacé). */
export function userSelectInteraction(options: { values: string[]; id?: string; as?: FakeUser }) {
  const { calls, common } = base(options);
  const fake = {
    ...common,
    values: options.values,
    isButton: () => false,
    isStringSelectMenu: () => false,
    isRoleSelectMenu: () => false,
    isUserSelectMenu: () => true,
    isModalSubmit: () => false,
    message: { flags: { has: () => true } },
  } as unknown as MessageComponentInteraction;

  return { fake, calls };
}
