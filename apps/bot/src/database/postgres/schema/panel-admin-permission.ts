import { pgTable, primaryKey, text, timestamp, boolean } from "drizzle-orm/pg-core";

/**
 * Permissions d'un administrateur du panneau, posées par l'administrateur suprême. Doit rester identique à
 * `migrations/0063_panel_permissions.sql` (les migrations font foi). Sans ligne : accès complet (compatibilité).
 */
export const panelAdminPermission = pgTable(
  "panel_admin_permission",
  {
    guildId: text("guild_id").notNull(),
    discordId: text("discord_id").notNull(),
    /** `zone` (lecture) ou `zone.manage` (lecture et modification). */
    permissions: text("permissions").array().notNull().default([]),
    updatedBy: text("updated_by").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.discordId] })],
);

/** La zone du panneau de chaque fonction `panel_*` d'un serveur (voir la migration pour le principe). */
export const panelFunctionArea = pgTable("panel_function_area", {
  functionName: text("function_name").primaryKey(),
  area: text("area").notNull(),
  manage: boolean("manage").notNull().default(false),
});
