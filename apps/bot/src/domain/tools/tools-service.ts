import { TtlCache } from "@/shared/ttl-cache.ts";
import type { ToolsStore } from "./tools-store.ts";
import {
  defaultOnboardingSettings,
  defaultTicketSettings,
  type CustomMessage,
  type GuildCategoryEntry,
  type GuildRoleEntry,
  type OnboardingSettings,
  type RolePanel,
  type TicketSettings,
} from "./tools-types.ts";
import { ROLE_PICK_RETENTION_DAYS, TICKET_RETENTION_DAYS, matchesCustomMessage } from "./tools-rules.ts";

/** Comme les réglages du serveur : lus à chaque message ou arrivée, donc gardés quelques secondes seulement. */
export const TOOLS_TTL_MS = 10_000;
/** Reaction events are frequent: menus are read once a minute, and at once after the bot published a change. */
export const MENUS_TTL_MS = 60_000;

/** Tickets, accueil, panneaux de rôles et messages personnalisés : lecture des réglages et règles de décision. */
export class ToolsService {
  private readonly tickets: TtlCache<TicketSettings>;
  private readonly onboarding: TtlCache<OnboardingSettings>;
  private readonly messages: TtlCache<readonly CustomMessage[]>;
  private readonly menus: TtlCache<readonly RolePanel[]>;
  private readonly lastReply = new Map<string, number>();

  constructor(
    readonly store: ToolsStore,
    private readonly now: () => number = Date.now,
  ) {
    this.tickets = new TtlCache(TOOLS_TTL_MS, now);
    this.onboarding = new TtlCache(TOOLS_TTL_MS, now);
    this.messages = new TtlCache(TOOLS_TTL_MS, now);
    this.menus = new TtlCache(MENUS_TTL_MS, now);
  }

  async syncDirectory(guildId: string, roles: readonly GuildRoleEntry[], categories: readonly GuildCategoryEntry[]): Promise<void> {
    await this.store.replaceRoles(guildId, roles);
    await this.store.replaceCategories(guildId, categories);
  }

  async ticketSettings(guildId: string): Promise<TicketSettings> {
    return (
      this.tickets.peek(guildId) ??
      this.tickets.get(guildId, async () => (await this.store.ticketSettings(guildId)) ?? defaultTicketSettings(guildId))
    );
  }

  async onboardingSettings(guildId: string): Promise<OnboardingSettings> {
    return (
      this.onboarding.peek(guildId) ??
      this.onboarding.get(guildId, async () => (await this.store.onboardingSettings(guildId)) ?? defaultOnboardingSettings(guildId))
    );
  }

  /**
   * La réponse automatique que ce message déclenche, ou `null`. Une même réponse ne repart pas avant la fin de son délai
   * dans le serveur, pour qu'un mot courant ne noie pas le salon.
   */
  async matchCustomMessage(guildId: string, content: string): Promise<CustomMessage | null> {
    const list = this.messages.peek(guildId) ?? (await this.messages.get(guildId, () => this.store.customMessages(guildId)));
    const found = list.find((message) => matchesCustomMessage(message, content));

    if (!found) {
      return null;
    }

    const key = found.id;
    const last = this.lastReply.get(key) ?? 0;
    const at = this.now();

    if (at - last < found.cooldownSeconds * 1000) {
      return null;
    }

    this.lastReply.set(key, at);

    return found;
  }

  /** The posted reaction menu carried by this message, if any. */
  async reactionMenu(guildId: string, messageId: string): Promise<RolePanel | null> {
    const list = this.menus.peek(guildId) ?? (await this.menus.get(guildId, () => this.store.reactionMenus(guildId)));

    return list.find((menu) => menu.messageId === messageId) ?? null;
  }

  invalidateRoleMenus(guildId: string): void {
    this.menus.delete(guildId);
  }

  purgeRolePicks(now: Date): Promise<number> {
    return this.store.purgeRolePicks(new Date(now.getTime() - ROLE_PICK_RETENTION_DAYS * 86_400_000).toISOString().slice(0, 10));
  }

  /** Purge de rétention : les tickets fermés depuis plus de 30 jours. */
  purgeTickets(now: Date): Promise<number> {
    return this.store.purgeClosedTickets(new Date(now.getTime() - TICKET_RETENTION_DAYS * 86_400_000));
  }

  /** `/me forget` : les tickets que ce membre a ouverts sur ce serveur. */
  async forget(guildId: string, memberId: string): Promise<void> {
    await this.store.forgetTickets(guildId, memberId);
  }
}
