import type { PGlite } from "@electric-sql/pglite";

import { DEV_USERS } from "./shared.ts";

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

  await seedRoleMenus(client, guildId);
  await client.query(
    "INSERT INTO custom_message (id, guild_id, name, trigger, match_kind, response, cooldown_seconds) VALUES (gen_random_uuid(), $1, 'regles', '!règles', 'exact', 'Les règles sont dans #règlement.', 60)",
    [guildId],
  );

  await seedAutomations(client, guildId);
}

/** Three self-role menus, as posted, and a week of picks. */
async function seedRoleMenus(client: PGlite, guildId: string): Promise<void> {
  const roles = [
    ["1600000000000000011", "Gamer", 0x6b77d9],
    ["1600000000000000012", "Artist", 0xd6584b],
    ["1600000000000000013", "Music", 0x3e8fa0],
    ["1600000000000000014", "News ping", 0x3ba56f],
    ["1600000000000000015", "Event ping", 0x8b6fc9],
    ["1600000000000000016", "VIP", 0xc9922e],
  ] as const;

  for (const [index, [id, name, color]] of roles.entries()) {
    await client.query("INSERT INTO guild_role (guild_id, role_id, name, color, position, assignable) VALUES ($1, $2, $3, $4, $5, true)", [
      guildId,
      id,
      name,
      color,
      index,
    ]);
  }

  const menus = [
    ["a1", "Games", "1500000000000000001", "toggle", ["1600000000000000011", "1600000000000000012", "1600000000000000013"]],
    ["a2", "Pings", "1500000000000000002", "toggle", ["1600000000000000014", "1600000000000000015"]],
    ["a3", "Supporter perks", "1500000000000000001", "single", ["1600000000000000016"]],
  ] as const;

  for (const [index, [suffix, title, channel, mode, items]] of menus.entries()) {
    const id = `00000000-0000-4000-8000-0000000000${suffix}`;
    await client.query(
      `INSERT INTO role_panel (id, guild_id, title, channel_id, posted_channel_id, message_id, mode, status, created_at)
       VALUES ($1, $2, $3, $4, $4, $5, $6, 'posted', now() - make_interval(days => $7))`,
      [id, guildId, title, channel, `19000000000000000${index + 1}`, mode, 10 - index],
    );

    for (const [position, roleId] of items.entries()) {
      const label = roles.find(([role]) => role === roleId)![1];
      await client.query("INSERT INTO role_panel_item (panel_id, role_id, label, position) VALUES ($1, $2, $3, $4)", [
        id,
        roleId,
        label,
        position,
      ]);
    }
  }

  await client.query(
    `INSERT INTO role_pick_daily (guild_id, day, picks)
     SELECT $1, (now() AT TIME ZONE 'UTC')::date - n, (ARRAY[12, 9, 11, 8, 10, 7, 7])[n + 1] FROM generate_series(0, 6) AS n`,
    [guildId],
  );
}

/** Two flows for the automation canvas: a welcome with a True/False branch that rejoins, and a keyword reply (turned off). Written through the real graph validation. */
async function seedAutomations(client: PGlite, guildId: string): Promise<void> {
  const welcome = {
    trigger: { kind: "member_join" },
    start: "n1",
    trigger_pos: { x: 0, y: 160 },
    nodes: [
      {
        id: "n1",
        type: "condition",
        expr: { op: "cmp", field: "account_age_days", cmp: "lt", value: 7 },
        then: "n2",
        else: "n3",
        x: 340,
        y: 160,
      },
      { id: "n2", type: "action", action: "log", text: "Recent account joined", next: "n4", x: 700, y: 60 },
      { id: "n3", type: "action", action: "add_role", role_id: "1600000000000000004", next: "n4", x: 700, y: 260 },
      {
        id: "n4",
        type: "action",
        action: "send_message",
        channel_id: "1500000000000000001",
        text: "Welcome {user} to {server}!",
        next: "n5",
        x: 1060,
        y: 160,
      },
      { id: "n5", type: "delay", seconds: 600, next: "n6", x: 1420, y: 160 },
      { id: "n6", type: "action", action: "log", text: "Welcome flow finished", next: null, x: 1780, y: 160 },
    ],
  };
  const faq = {
    trigger: { kind: "message_keyword", keywords: ["faq", "rules"], match: "contains", channel_id: null },
    start: "n1",
    nodes: [
      {
        id: "n1",
        type: "action",
        action: "send_message",
        channel_id: "event",
        text: "Have a look at #annonces for the rules.",
        next: null,
      },
    ],
  };
  const author = DEV_USERS.owner.discordId;

  for (const [name, enabled, graph] of [
    ["Welcome new members", true, welcome],
    ["Answer the FAQ", false, faq],
  ] as const) {
    await client.query(
      `INSERT INTO automation (id, guild_id, name, enabled, trigger_kind, graph, node_count, created_by, updated_by)
       SELECT gen_random_uuid(), $1, $2, $3, g -> 'trigger' ->> 'kind', g, jsonb_array_length(g -> 'nodes'), $5, $5
       FROM (SELECT automation_clean_graph($1, $4::jsonb) AS g) AS cleaned`,
      [guildId, name, enabled, JSON.stringify(graph), author],
    );
  }
}
