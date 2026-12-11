import type { PGlite } from "@electric-sql/pglite";

/** Rôles et catégories que le bot « voit », un ticket, un accueil, un panneau de rôles et une réponse automatique, pour les pages d'outils. */
export async function seedTools(client: PGlite, guildId: string): Promise<void> {
  const roles = [
    ["1600000000000000001", "Support", 0x5865f2, 5, false],
    ["1600000000000000002", "Joueur", 0x57c785, 3, true],
    ["1600000000000000003", "Streamer", 0xe58fb4, 2, true],
    ["1600000000000000004", "Membre", 0, 1, true],
  ] as const;

  for (const [id, name, color, position, assignable] of roles) {
    await client.query("INSERT INTO guild_role (guild_id, role_id, name, color, position, assignable) VALUES ($1, $2, $3, $4, $5, $6)", [
      guildId,
      id,
      name,
      color,
      position,
      assignable,
    ]);
  }

  await client.query(
    "INSERT INTO guild_category (guild_id, category_id, name, position) VALUES ($1, '1700000000000000001', 'Support', 0)",
    [guildId],
  );
  await client.query(
    `INSERT INTO ticket_settings (guild_id, enabled, category_id, support_role_ids, log_channel_id, max_open)
     VALUES ($1, true, '1700000000000000001', ARRAY['1600000000000000001'], '1500000000000000003', 2)`,
    [guildId],
  );
  await client.query(
    `INSERT INTO ticket (id, guild_id, number, channel_id, opener_id, status, created_at, closed_at, closed_by) VALUES
       (gen_random_uuid(), $1, 1, '1800000000000000001', '900000000000000001', 'closed', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', '900000000000000002'),
       (gen_random_uuid(), $1, 2, '1800000000000000002', '900000000000000003', 'open', now() - interval '2 hours', NULL, NULL)`,
    [guildId],
  );
  await client.query(
    `INSERT INTO onboarding_settings (guild_id, welcome_enabled, welcome_channel_id, welcome_message, auto_role_ids)
     VALUES ($1, true, '1500000000000000001', 'Bienvenue {user} sur {server} ! Vous êtes le membre n°{count}.', ARRAY['1600000000000000004'])`,
    [guildId],
  );

  const panel = "00000000-0000-4000-8000-0000000000a1";
  await client.query(
    "INSERT INTO role_panel (id, guild_id, title, description, channel_id, message_id, mode, status) VALUES ($1, $2, 'Choisissez vos rôles', 'Prenez ceux qui vous parlent.', '1500000000000000001', '1900000000000000001', 'toggle', 'posted')",
    [panel, guildId],
  );
  await client.query(
    "INSERT INTO role_panel_item (panel_id, role_id, label, position) VALUES ($1, '1600000000000000002', 'Joueur', 0), ($1, '1600000000000000003', 'Streamer', 1)",
    [panel],
  );
  await client.query(
    "INSERT INTO custom_message (id, guild_id, name, trigger, match_kind, response, cooldown_seconds) VALUES (gen_random_uuid(), $1, 'regles', '!règles', 'exact', 'Les règles sont dans #règlement.', 60)",
    [guildId],
  );
}
