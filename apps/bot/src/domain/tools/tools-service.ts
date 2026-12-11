import type { ToolsStore } from "./tools-store.ts";
import {
  defaultOnboardingSettings,
  defaultTicketSettings,
  type CustomMessage,
  type GuildCategoryEntry,
  type GuildRoleEntry,
  type OnboardingSettings,
  type TicketSettings,
} from "./tools-types.ts";
import { TICKET_RETENTION_DAYS, matchesCustomMessage } from "./tools-rules.ts";

/** Comme les réglages du serveur : lus à chaque message ou arrivée, donc gardés quelques secondes seulement. */
export const TOOLS_TTL_MS = 10_000;

type Cached<T> = Readonly<{ value: T; expiresAt: number }>;

/** Tickets, accueil, panneaux de rôles et messages personnalisés : lecture des réglages et règles de décision. */
export class ToolsService {
  private readonly tickets = new Map<string, Cached<TicketSettings>>();
  private readonly onboarding = new Map<string, Cached<OnboardingSettings>>();
  private readonly messages = new Map<string, Cached<readonly CustomMessage[]>>();
  private readonly lastReply = new Map<string, number>();

  constructor(
    readonly store: ToolsStore,
    private readonly now: () => number = Date.now,
  ) {}

  async syncDirectory(guildId: string, roles: readonly GuildRoleEntry[], categories: readonly GuildCategoryEntry[]): Promise<void> {
    await this.store.replaceRoles(guildId, roles);
    await this.store.replaceCategories(guildId, categories);
  }

  async ticketSettings(guildId: string): Promise<TicketSettings> {
    return this.cached(this.tickets, guildId, async () => (await this.store.ticketSettings(guildId)) ?? defaultTicketSettings(guildId));
  }

  async onboardingSettings(guildId: string): Promise<OnboardingSettings> {
    return this.cached(
      this.onboarding,
      guildId,
      async () => (await this.store.onboardingSettings(guildId)) ?? defaultOnboardingSettings(guildId),
    );
  }

  /**
   * La réponse automatique que ce message déclenche, ou `null`. Une même réponse ne repart pas avant la fin de son délai
   * dans le serveur, pour qu'un mot courant ne noie pas le salon.
   */
  async matchCustomMessage(guildId: string, content: string): Promise<CustomMessage | null> {
    const list = await this.cached(this.messages, guildId, () => this.store.customMessages(guildId));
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

  /** Purge de rétention : les tickets fermés depuis plus de 30 jours. */
  purgeTickets(now: Date): Promise<number> {
    return this.store.purgeClosedTickets(new Date(now.getTime() - TICKET_RETENTION_DAYS * 86_400_000));
  }

  /** `/me forget` : les tickets que ce membre a ouverts sur ce serveur. */
  async forget(guildId: string, memberId: string): Promise<void> {
    await this.store.forgetTickets(guildId, memberId);
  }

  private async cached<T>(map: Map<string, Cached<T>>, guildId: string, load: () => Promise<T>): Promise<T> {
    const hit = map.get(guildId);

    if (hit && hit.expiresAt > this.now()) {
      return hit.value;
    }

    const value = await load();
    map.set(guildId, { value, expiresAt: this.now() + TOOLS_TTL_MS });

    return value;
  }
}
