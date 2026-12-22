import { and, asc, eq, inArray, lt, sql, isNotNull } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import {
  customMessage,
  guildCategory,
  guildRole,
  onboardingSettings,
  rolePanel,
  rolePanelItem,
  rolePickDaily,
  ticket,
  ticketSettings,
} from "@/database/postgres/schema/index.ts";
import type { ToolsStore } from "@/domain/tools/tools-store.ts";
import {
  defaultOnboardingSettings,
  defaultTicketSettings,
  type CustomMessage,
  type GuildCategoryEntry,
  type GuildRoleEntry,
  type OnboardingSettings,
  type RolePanel,
  type RolePanelSync,
  type Ticket,
  type TicketSettings,
} from "@/domain/tools/tools-types.ts";

const toTicket = (row: typeof ticket.$inferSelect): Ticket => ({
  id: row.id,
  guildId: row.guildId,
  number: row.number,
  channelId: row.channelId,
  openerId: row.openerId,
  status: row.status,
  createdAt: row.createdAt,
  closedAt: row.closedAt,
  closedBy: row.closedBy,
});

/** Outils de serveur sur PostgreSQL. Les réglages sont écrits par le panneau (fonctions `panel_set_*`). */
export class PostgresToolsStore implements ToolsStore {
  constructor(private readonly db: Database) {}

  async replaceRoles(guildId: string, roles: readonly GuildRoleEntry[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(guildRole).where(eq(guildRole.guildId, guildId));

      if (roles.length > 0) {
        await tx.insert(guildRole).values(roles.map((role) => ({ guildId, ...role })));
      }
    });
  }

  async replaceCategories(guildId: string, categories: readonly GuildCategoryEntry[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(guildCategory).where(eq(guildCategory.guildId, guildId));

      if (categories.length > 0) {
        await tx.insert(guildCategory).values(categories.map((category) => ({ guildId, ...category })));
      }
    });
  }

  async ticketSettings(guildId: string): Promise<TicketSettings | null> {
    const [row] = await this.db.select().from(ticketSettings).where(eq(ticketSettings.guildId, guildId));

    return row ? { ...defaultTicketSettings(guildId), ...row, categoryId: row.categoryId, supportRoleIds: row.supportRoleIds } : null;
  }

  async openTicketsOf(guildId: string, openerId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(ticket)
      .where(and(eq(ticket.guildId, guildId), eq(ticket.openerId, openerId), eq(ticket.status, "open")));

    return row?.count ?? 0;
  }

  async createTicket(input: Readonly<{ guildId: string; channelId: string; openerId: string; at: Date }>): Promise<Ticket> {
    // Le prochain numéro se calcule dans l'insertion ; l'index unique (serveur, numéro) départage deux ouvertures simultanées.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const [row] = await this.db
          .insert(ticket)
          .values({
            id: crypto.randomUUID(),
            guildId: input.guildId,
            number: sql`(SELECT coalesce(max(number), 0) + 1 FROM ticket WHERE guild_id = ${input.guildId})`,
            channelId: input.channelId,
            openerId: input.openerId,
            createdAt: input.at,
          })
          .returning();

        return toTicket(row!);
      } catch (error) {
        const code = (error as { cause?: { code?: string }; code?: string }).cause?.code ?? (error as { code?: string }).code;

        if (code !== "23505" || attempt === 4) {
          throw error;
        }
      }
    }

    throw new Error("unreachable");
  }

  async ticketByChannel(channelId: string): Promise<Ticket | null> {
    const [row] = await this.db.select().from(ticket).where(eq(ticket.channelId, channelId));

    return row ? toTicket(row) : null;
  }

  async closeTicket(channelId: string, closedBy: string, at: Date): Promise<Ticket | null> {
    const [row] = await this.db
      .update(ticket)
      .set({ status: "closed", closedAt: at, closedBy })
      .where(and(eq(ticket.channelId, channelId), eq(ticket.status, "open")))
      .returning();

    return row ? toTicket(row) : null;
  }

  async purgeClosedTickets(before: Date): Promise<number> {
    const rows = await this.db
      .delete(ticket)
      .where(and(eq(ticket.status, "closed"), lt(ticket.closedAt, before)))
      .returning({ id: ticket.id });

    return rows.length;
  }

  async forgetTickets(guildId: string, memberId: string): Promise<number> {
    const rows = await this.db
      .delete(ticket)
      .where(and(eq(ticket.guildId, guildId), eq(ticket.openerId, memberId)))
      .returning({ id: ticket.id });

    return rows.length;
  }

  async onboardingSettings(guildId: string): Promise<OnboardingSettings | null> {
    const [row] = await this.db.select().from(onboardingSettings).where(eq(onboardingSettings.guildId, guildId));

    return row ? { ...defaultOnboardingSettings(guildId), ...row } : null;
  }

  async rolePanelsToSync(limit = 20): Promise<readonly RolePanel[]> {
    const rows = await this.db
      .select()
      .from(rolePanel)
      .where(inArray(rolePanel.status, ["pending", "removing"]))
      .orderBy(asc(rolePanel.updatedAt))
      .limit(limit);

    return this.withItems(rows);
  }

  async rolePanel(id: string): Promise<RolePanel | null> {
    const rows = await this.db.select().from(rolePanel).where(eq(rolePanel.id, id));

    return (await this.withItems(rows))[0] ?? null;
  }

  async recordRolePanelSync(id: string, revision: number, { status, message }: RolePanelSync): Promise<void> {
    if (message) {
      await this.db.update(rolePanel).set({ messageId: message.messageId, postedChannelId: message.channelId }).where(eq(rolePanel.id, id));
    }

    await this.db
      .update(rolePanel)
      .set({ status, repost: false })
      // A change made while publishing bumped the revision: the menu stays `pending`.
      .where(and(eq(rolePanel.id, id), eq(rolePanel.revision, revision), eq(rolePanel.status, "pending")));
  }

  async reactionMenus(guildId: string): Promise<readonly RolePanel[]> {
    const rows = await this.db
      .select()
      .from(rolePanel)
      .where(and(eq(rolePanel.guildId, guildId), eq(rolePanel.kind, "reaction"), isNotNull(rolePanel.messageId)));

    return this.withItems(rows);
  }

  async countRolePicks(guildId: string, day: string, picks: number): Promise<void> {
    await this.db
      .insert(rolePickDaily)
      .values({ guildId, day, picks })
      .onConflictDoUpdate({
        target: [rolePickDaily.guildId, rolePickDaily.day],
        set: { picks: sql`${rolePickDaily.picks} + ${picks}` },
      });
  }

  async purgeRolePicks(before: string): Promise<number> {
    const rows = await this.db.delete(rolePickDaily).where(lt(rolePickDaily.day, before)).returning({ day: rolePickDaily.day });

    return rows.length;
  }

  async deleteRolePanel(id: string): Promise<void> {
    await this.db.delete(rolePanel).where(eq(rolePanel.id, id));
  }

  async customMessages(guildId: string): Promise<readonly CustomMessage[]> {
    const rows = await this.db
      .select()
      .from(customMessage)
      .where(and(eq(customMessage.guildId, guildId), eq(customMessage.enabled, true)))
      .orderBy(asc(customMessage.name));

    return rows;
  }

  private async withItems(rows: readonly (typeof rolePanel.$inferSelect)[]): Promise<RolePanel[]> {
    if (rows.length === 0) {
      return [];
    }

    const items = await this.db
      .select()
      .from(rolePanelItem)
      .where(
        inArray(
          rolePanelItem.panelId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(asc(rolePanelItem.position));

    return rows.map((row) => ({
      id: row.id,
      guildId: row.guildId,
      title: row.title,
      description: row.description,
      channelId: row.channelId,
      messageId: row.messageId,
      mode: row.mode,
      kind: row.kind,
      maxRoles: row.maxRoles,
      status: row.status,
      postedChannelId: row.postedChannelId,
      repost: row.repost,
      revision: row.revision,
      items: items
        .filter((item) => item.panelId === row.id)
        .map(({ roleId, label, durationSeconds, emoji }) => ({ roleId, label, durationSeconds, emoji })),
    }));
  }
}
