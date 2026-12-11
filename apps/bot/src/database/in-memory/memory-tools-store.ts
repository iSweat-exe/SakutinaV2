import type { ToolsStore } from "@/domain/tools/tools-store.ts";
import type {
  CustomMessage,
  GuildCategoryEntry,
  GuildRoleEntry,
  OnboardingSettings,
  RolePanel,
  Ticket,
  TicketSettings,
} from "@/domain/tools/tools-types.ts";

/** Stockage de développement et de test : perdu au redémarrage. Les réglages s'y posent directement (le panneau n'y est pas). */
export class MemoryToolsStore implements ToolsStore {
  readonly roles = new Map<string, readonly GuildRoleEntry[]>();
  readonly categories = new Map<string, readonly GuildCategoryEntry[]>();
  readonly ticketConfig = new Map<string, TicketSettings>();
  readonly tickets: Ticket[] = [];
  readonly onboarding = new Map<string, OnboardingSettings>();
  readonly rolePanels = new Map<string, RolePanel>();
  readonly messages: CustomMessage[] = [];

  async replaceRoles(guildId: string, roles: readonly GuildRoleEntry[]): Promise<void> {
    this.roles.set(guildId, [...roles]);
  }

  async replaceCategories(guildId: string, categories: readonly GuildCategoryEntry[]): Promise<void> {
    this.categories.set(guildId, [...categories]);
  }

  async ticketSettings(guildId: string): Promise<TicketSettings | null> {
    return this.ticketConfig.get(guildId) ?? null;
  }

  async openTicketsOf(guildId: string, openerId: string): Promise<number> {
    return this.tickets.filter((t) => t.guildId === guildId && t.openerId === openerId && t.status === "open").length;
  }

  async createTicket(input: Readonly<{ guildId: string; channelId: string; openerId: string; at: Date }>): Promise<Ticket> {
    const number = Math.max(0, ...this.tickets.filter((t) => t.guildId === input.guildId).map((t) => t.number)) + 1;
    const ticket: Ticket = {
      id: crypto.randomUUID(),
      guildId: input.guildId,
      number,
      channelId: input.channelId,
      openerId: input.openerId,
      status: "open",
      createdAt: input.at,
      closedAt: null,
      closedBy: null,
    };

    this.tickets.push(ticket);

    return ticket;
  }

  async ticketByChannel(channelId: string): Promise<Ticket | null> {
    return this.tickets.find((t) => t.channelId === channelId) ?? null;
  }

  async closeTicket(channelId: string, closedBy: string, at: Date): Promise<Ticket | null> {
    const index = this.tickets.findIndex((t) => t.channelId === channelId && t.status === "open");

    if (index < 0) {
      return null;
    }

    const closed: Ticket = { ...this.tickets[index]!, status: "closed", closedAt: at, closedBy };
    this.tickets[index] = closed;

    return closed;
  }

  async purgeClosedTickets(before: Date): Promise<number> {
    const keep = this.tickets.filter((t) => t.status === "open" || (t.closedAt !== null && t.closedAt >= before));
    const removed = this.tickets.length - keep.length;
    this.tickets.splice(0, this.tickets.length, ...keep);

    return removed;
  }

  async forgetTickets(guildId: string, memberId: string): Promise<number> {
    const keep = this.tickets.filter((t) => !(t.guildId === guildId && t.openerId === memberId));
    const removed = this.tickets.length - keep.length;
    this.tickets.splice(0, this.tickets.length, ...keep);

    return removed;
  }

  async onboardingSettings(guildId: string): Promise<OnboardingSettings | null> {
    return this.onboarding.get(guildId) ?? null;
  }

  async rolePanelsToSync(): Promise<readonly RolePanel[]> {
    return [...this.rolePanels.values()].filter((p) => p.status !== "posted" && p.status !== "failed");
  }

  async rolePanel(id: string): Promise<RolePanel | null> {
    return this.rolePanels.get(id) ?? null;
  }

  async markRolePanel(id: string, status: "posted" | "failed", messageId: string | null): Promise<void> {
    const panel = this.rolePanels.get(id);

    if (panel) {
      this.rolePanels.set(id, { ...panel, status, messageId: messageId ?? panel.messageId });
    }
  }

  async deleteRolePanel(id: string): Promise<void> {
    this.rolePanels.delete(id);
  }

  async customMessages(guildId: string): Promise<readonly CustomMessage[]> {
    return this.messages.filter((m) => m.guildId === guildId && m.enabled);
  }
}
