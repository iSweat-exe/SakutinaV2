import type { Drain } from "@/shared/drain.ts";
import type { AppConfig } from "@sakutina/config";

import type { ActivityService } from "@/domain/activity/activity-service.ts";
import type { ActivityTracker } from "@/domain/activity/activity-tracker.ts";
import type { VoiceSessionTracker } from "@/domain/activity/voice-session-tracker.ts";
import type { AuditLog } from "@/domain/audit/audit-event.ts";
import type { QuoteService } from "@/domain/market/quote-service.ts";
import type { EventBoard } from "@/domain/community/event-board.ts";
import type { MessageCache } from "@/domain/community/message-cache.ts";
import type { CommunityService } from "@/domain/community/community-service.ts";
import type { EngagementService } from "@/domain/engagement/engagement-service.ts";
import type { ProfessionService } from "@/domain/professions/profession-service.ts";
import type { FarmingService } from "@/domain/professions/farming-service.ts";
import type { FishingService } from "@/domain/professions/fishing-service.ts";
import type { FishingBoard } from "@/discord/professions/fishing-board.ts";
import type { BugService } from "@/domain/bugs/bug-service.ts";
import type { ProgressService } from "@/domain/progress/progress-service.ts";
import type { FontLoader } from "@/domain/images/font-loader.ts";
import type { SceneRenderer } from "@/domain/images/scene-renderer.ts";
import type { EmbedLibrary } from "@/domain/images/embed-library.ts";
import type { ItemDraftStore } from "@/discord/shop-admin/item-draft.ts";
import type { ShopService } from "@/domain/shop/shop-service.ts";
import type { SocialService } from "@/domain/social/social-service.ts";
import type { EconomyService } from "@/domain/economy/economy-service.ts";
import type { Account, LedgerEntry } from "@/domain/economy/economy-types.ts";
import type { RoleGrantService } from "@/domain/roles/role-grant-service.ts";
import type { RoleMenuService } from "@/domain/roles/role-menu-service.ts";
import type { RoleJobService } from "@/domain/roles/role-job-service.ts";
import type { ModerationService } from "@/domain/moderation/moderation-service.ts";
import type { DraftStore } from "@/discord/drafts.ts";
import type { SearchCriteria } from "@/domain/phaethon/phaethon-types.ts";
import type { PhaethonService } from "@/domain/phaethon/phaethon-service.ts";
import type { PhaethonTracker } from "@/domain/phaethon/phaethon-tracker.ts";
import type { PresenceSessions } from "@/domain/phaethon/presence-sessions.ts";
import type { VoiceCoPresence } from "@/domain/phaethon/voice-copresence.ts";
import type { AlertPoster } from "@/discord/alerts/alert-poster.ts";
import type { HealthService } from "@/domain/health/health-service.ts";
import type { MemberFootprint } from "@/domain/members/member-footprint.ts";
import type { MemberService } from "@/domain/members/member-service.ts";
import type { InviteTracker } from "@/discord/invites/invite-tracker.ts";
import type { InviteService } from "@/domain/invites/invite-service.ts";
import type { TelemetryService } from "@/domain/telemetry/telemetry-service.ts";
import type { CosmeticService } from "@/domain/casino/cosmetic-service.ts";
import type { DeveloperService } from "@/domain/developers/developer-service.ts";
import type { GuildSync } from "@/discord/guilds/guild-sync.ts";
import type { GuildService } from "@/domain/guilds/guild-service.ts";
import type { ToolsService } from "@/domain/tools/tools-service.ts";
import type { AutomationService } from "@/domain/automation/automation-service.ts";
import type { SpamWindow } from "@/domain/moderation/automod.ts";
import type { CasinoService } from "@/domain/casino/casino-service.ts";
import type { SanctionService } from "@/domain/moderation/sanction-service.ts";
import type { NsfwImageProvider } from "@/shared/nsfw-images.ts";
import type { AntiNukeGuard } from "@/discord/anti-nuke/guard.ts";
import type { RaidGuard } from "@/discord/anti-raid/raid-guard.ts";
import type { VerificationService } from "@/domain/verification/verification-service.ts";
import type { AutomodService } from "@/domain/moderation/automod-service.ts";

/** Ce que tout le monde utilise : configuration, serveurs, journal d'audit, santé, alertes. */
export type CoreContext = Readonly<{
  config: AppConfig;
  /** Publie les alertes de Phaéthon dans le salon des administrateurs. */
  alerts: AlertPoster;
  auditLog: AuditLog;
  /** Closed at shutdown: no new command or control is accepted, so no stake arrives after the settlement. */
  drain: Drain;
  /** Custom image engine: `scene(...)` templates from `domain/images`; `null` without the native addon. */
  sceneRenderer: SceneRenderer | null;
  /** Designs made in the panel's /dev/embeds editor; put one in a message with `renderEmbed` (`discord/embeds/render-embed.ts`). */
  embedLibrary: EmbedLibrary;
  /** Google Fonts used by designs, downloaded on demand and cached on disk; a font that cannot be had falls back to the bundled one. */
  fontLoader: FontLoader;
  healthService: HealthService;
  inviteTracker: InviteTracker;
  /** Compteur d'invitations par membre. */
  inviteService: InviteService;
  /** Qui est développeur du bot (équipe de l'application Discord + `DEVELOPER_IDS`) ; indépendant du rôle dans un serveur. */
  developers: DeveloperService;
  /** Erreurs, usage des commandes et tâches de fond, pour la page /dev du panneau. */
  telemetry: TelemetryService;
  /** Serveurs du bot et réglages propres à chacun. */
  guildService: GuildService;
  /** Tient la fiche et les gestionnaires de chaque serveur à jour pour le panneau. */
  guildSync: GuildSync;
  /** Tickets, accueil, panneaux de rôles et messages personnalisés (réglés depuis le panneau). */
  toolsService: ToolsService;
  /** Images de `/nsfw`, tirées d'API publiques. */
  nsfwImages: NsfwImageProvider;
}>;

/** Suivi de l'activité : compteurs, fiches des membres, vocal. */
export type ActivityContext = Readonly<{
  activityTracker: ActivityTracker;
  activityService: ActivityService;
  memberService: MemberService;
  memberFootprint: MemberFootprint;
  voiceSessionTracker: VoiceSessionTracker;
}>;

/** Phaéthon : profilage, présence, vocal commun. */
export type PhaethonContext = Readonly<{
  /** Critères de la recherche en cours de chaque administrateur (`/phaethon search`) : en mémoire, 30 minutes. */
  searchDrafts: DraftStore<SearchCriteria>;
  phaethonTracker: PhaethonTracker;
  phaethonService: PhaethonService;
  presenceSessions: PresenceSessions;
  voiceCoPresence: VoiceCoPresence;
}>;

/** Modération, filtre de spam, anti-raid et anti-nuke. */
export type ModerationContext = Readonly<{
  moderationService: ModerationService;
  /** Mutes et bannissements actifs (ce que le panneau affiche et peut lever). */
  sanctionService: SanctionService;
  /** Mémoire à court terme du filtre de spam. */
  spamWindow: SpamWindow;
  automodService: AutomodService;
  /** Anti-raid : détection des rafales d'arrivées, verrouillage et restauration du serveur. */
  raidGuard: RaidGuard;
  /** Anti-nuke : arrête un compte qui détruit le serveur, le photographie et le remet en état. */
  antiNuke: AntiNukeGuard;
  /** Vérification anti-bot : portails, liens à usage unique, score de risque entre serveurs. */
  verificationService: VerificationService;
}>;

/** Rôles temporaires (`/role`, menus, boutique) et attributions de masse. */
export type RoleContext = Readonly<{
  roleGrantService: RoleGrantService;
  roleJobService: RoleJobService;
  /** Members picking from self-role menus. */
  roleMenuService: RoleMenuService;
}>;

/** Argent : économie, bourse, boutique, social (mariage), jeux d'argent. */
export type EconomyContext = Readonly<{
  economyService: EconomyService;
  /** Cosmétiques de l'Activity achetés avec les pièces du serveur. */
  cosmeticService: CosmeticService;
  /** Écoute chaque écriture réussie du grand livre (la progression y compte ses métriques). */
  observeEconomy: (listener: (entry: LedgerEntry, account: Account) => void) => void;
  /** Cours de l'action Nasdaq : lu sur plusieurs sources gratuites, dernier cours gardé. */
  quoteService: QuoteService;
  /** La boutique : catalogue, achats, inventaire des membres. */
  shopService: ShopService;
  /** Brouillons de l'éditeur d'article (`/shop-admin add` et `edit`) : en mémoire, 30 minutes. */
  itemDrafts: ItemDraftStore;
  /** Interactions (`/interact`), mariage (`/marry`) et GIF. */
  socialService: SocialService;
  /** Les jeux d'argent (machine à sous, blackjack, roulette, pile ou face…). */
  casinoService: CasinoService;
}>;

/** Communauté : suggestions, vocaux temporaires, journal du serveur, événements aléatoires. */
export type CommunityContext = Readonly<{
  /** Suggestions, vocaux temporaires et journal de messages : réglages (écrits par le panneau) et suivi. */
  communityService: CommunityService;
  /** Événements aléatoires en cours (un par serveur), en mémoire. */
  eventBoard: EventBoard;
  /** Copie en mémoire des messages récents, pour le journal de messages : jamais écrite en base. */
  messageCache: MessageCache;
  /** Messages épinglés (sticky), anniversaires, starboard et giveaways. */
  engagementService: EngagementService;
}>;

/** Progression : XP, niveaux, récompenses (payées par la réserve). */
export type ProgressContext = Readonly<{
  progressService: ProgressService;
}>;

/** Métiers interactifs (ferme, pêche) et rapports de bug des utilisateurs. */
export type ProfessionContext = Readonly<{
  /** Accès, inventaire, intrants, ventes au marché du serveur : commun à tous les métiers. */
  professionService: ProfessionService;
  farmingService: FarmingService;
  fishingService: FishingService;
  /** Lignes de pêche à l'eau dans ce processus (minuteurs et messages) ; l'état durable est en base. */
  fishingBoard: FishingBoard;
  /** `/bug report` : rapports lus dans la page /dev du panneau. */
  bugService: BugService;
}>;

/** Automatisations des serveurs (composées dans le panneau, exécutées par le bot). */
export type AutomationContext = Readonly<{
  automationService: AutomationService;
}>;

/**
 * Dépendances que `app/start-application.ts` fournit aux commandes et aux événements Discord, par domaine : chaque
 * groupe est assemblé dans son fichier de `app/composition/`. Un nouveau service s'ajoute à son groupe.
 */
export type HandlerContext = CoreContext &
  ActivityContext &
  RoleContext &
  PhaethonContext &
  ModerationContext &
  EconomyContext &
  CommunityContext &
  ProgressContext &
  ProfessionContext &
  AutomationContext;
