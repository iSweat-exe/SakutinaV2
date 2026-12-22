import type { PGlite } from "@electric-sql/pglite";

import { DEV_USERS, memberId } from "./seed/shared.ts";
import { seedExtremes } from "./seed/extremes.ts";
import { seedAutomod } from "./seed/automod.ts";
import { seedTools } from "./seed/tools.ts";
import { seedVerification } from "./seed/verification.ts";
import { seedCommunity } from "./seed/community.ts";
import { seedActivityRooms } from "./seed/activity-room.ts";
import { seedChangelog } from "./seed/changelog.ts";
import { seedProgress } from "./seed/progress.ts";
import { seedAntiNuke } from "./seed/anti-nuke.ts";
import { seedAntiRaid } from "./seed/anti-raid.ts";
import { seedPhaethon } from "./seed/phaethon.ts";
import { seedShop } from "./seed/shop.ts";
import { seedSocial } from "./seed/social.ts";
import { seedDeveloperProfile } from "./seed/developer-profile.ts";

export { DEV_USERS, type DevUserKey } from "./seed/shared.ts";

/** Rôles de démonstration (Profiling), du plus haut au plus bas. */
const DEMO_ROLES: ReadonlyArray<ReadonlyArray<string>> = [
  ["Moderator", "Regular"],
  ["Regular"],
  ["Booster", "Member"],
  ["Member"],
  [],
  ["Admin", "Developer"],
];

/** Second serveur de démonstration, où seule Aiko (admin) a accès. */
export const SECOND_GUILD_ID = "1400000000000000001";

/** Générateur pseudo-aléatoire reproductible : mêmes données à chaque démarrage. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Noms de démonstration ; un membre sur trois reste sans nom, comme un membre que le bot n'a pas encore vu. */
const DEMO_NAMES = ["Aiko", "Ren", "Sora", "Hana", "Yuki", "Kaito", "Mika", "Nami", "Rin", "Daichi", "Emi", "Haru"];

/** Imite ce que Supabase fournit à la base : le schéma `auth`, `auth.uid()` et les identités Discord. */
export async function installAuth(client: PGlite): Promise<void> {
  await client.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.identities (user_id uuid NOT NULL, provider text NOT NULL, provider_id text NOT NULL);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('dev.uid', true), '')::uuid $$;
  `);
}

/**
 * Peuple la base comme le bot l'aurait fait en quelques semaines d'activité sur un serveur
 * d'environ 80 membres : compteurs horaires et quotidiens, économie, sanctions, administrateurs.
 */
export async function seed(client: PGlite, guildId: string): Promise<void> {
  const random = rng(42);
  const now = Date.now();
  const hour = 3_600_000;

  for (const user of Object.values(DEV_USERS)) {
    await client.query("INSERT INTO auth.identities VALUES ($1, 'discord', $2)", [user.id, user.discordId]);

    if (user.role) {
      await client.query("INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ($1, $2, $3)", [guildId, user.discordId, user.role]);
    }
  }

  // Mika et Reika (l'administratrice suprême) sont développeuses du bot : /dev s'ouvre pour elles, et reste introuvable pour Aiko et le Visiteur.
  // Le bot recopie leur nom (et leur photo, absente ici : les initiales s'affichent) à chaque synchronisation.
  await client.query(
    "INSERT INTO bot_developer (discord_id, source, display_name) VALUES ($1, 'application', 'Mika'), ($2, 'application', 'Reika')",
    [DEV_USERS.owner.discordId, DEV_USERS.supreme.discordId],
  );

  // Télémétrie de démonstration pour /dev : un mois de croissance, d'usage et de battements, quelques erreurs, des tâches.
  await client.exec(`
    INSERT INTO bot_growth_daily (day, guilds, members, unique_users, db_bytes)
    SELECT current_date - g, 2 + (30 - g) / 10, 300 + (30 - g) * 7, 200 + (30 - g) * 5, (120 + (30 - g) * 2.5)::bigint * 1048576
    FROM generate_series(0, 29) g;
    INSERT INTO bot_command_stat (day, command, ok, failed, total_ms)
    SELECT current_date - g, c.name, c.ok + g % 3, CASE WHEN c.name = 'casino blackjack' THEN 2 + g % 2 ELSE 0 END, (c.ok + g % 3) * c.ms
    FROM generate_series(0, 29) g, (VALUES ('economy balance', 40, 90), ('casino blackjack', 25, 260), ('bot ping', 6, 30), ('interact hug', 12, 70), ('shop buy', 0, 0)) AS c(name, ok, ms);
    INSERT INTO bot_heartbeat (minute, ping_ms, memory_mb)
    SELECT date_trunc('minute', now()) - (m || ' minutes')::interval, 40 + m % 15, 180
    FROM generate_series(0, 4000) m WHERE m NOT BETWEEN 900 AND 1000 AND m NOT BETWEEN 2500 AND 2560;
    INSERT INTO bot_shard (shard_id, status, ping_ms, guilds, members, disconnects, ready_at) VALUES
      (0, 'ready', 42, 1840, 61200, 0, now() - interval '6 hours'),
      (1, 'ready', 55, 2120, 70500, 1, now() - interval '40 minutes'),
      (2, 'reconnecting', NULL, 310, 9800, 3, NULL);
    INSERT INTO bot_job_run (job, interval_seconds, last_started_at, last_finished_at, last_duration_ms, last_ok, runs, failures) VALUES
      ('activity flush', 60, now() - interval '20 seconds', now() - interval '19 seconds', 85, true, 4000, 0),
      ('bank interest', 1800, now() - interval '12 minutes', now() - interval '12 minutes', 420, true, 130, 0),
      ('market quote', 600, now() - interval '5 hours', now() - interval '5 hours', 900, false, 300, 12),
      ('changelog', 300, now() - interval '2 minutes', now() - interval '2 minutes', 30, true, 500, 0);
    INSERT INTO bot_error (occurred_at, source, name, guild_id, message)
    SELECT now() - (g * 37 || ' minutes')::interval, CASE WHEN g % 4 = 0 THEN 'job' ELSE 'command' END,
           CASE WHEN g % 4 = 0 THEN 'market quote' ELSE 'casino blackjack' END, CASE WHEN g % 4 = 0 THEN NULL ELSE '${guildId}' END,
           CASE WHEN g % 4 = 0 THEN 'Quote source timed out' ELSE 'Unknown interaction' END
    FROM generate_series(1, 14) g;
  `);

  // Page /dev « Bug reports » et « TODO » : quelques rapports (ouverts et résolus, sur les deux serveurs) et des tâches.
  await client.exec(`
    INSERT INTO bug_report (id, guild_id, user_id, area, title, description, steps, app_version, status, created_at, resolved_at, resolved_by) VALUES
      (gen_random_uuid(), '${guildId}', '${memberId(3)}', 'professions', 'La canne à pêche ne mord jamais', 'Après /job play fishing, le message reste sur « Rien ne mord » pendant plusieurs minutes.', '1. /job choose fishing' || E'\n' || '2. /job play', '0.6.0', 'open', now() - interval '3 hours', NULL, NULL),
      (gen_random_uuid(), '${SECOND_GUILD_ID}', '${memberId(9)}', 'casino', 'Mise refusée au blackjack', 'Le bot répond que la mise est trop haute alors que mon solde est de 5 000.', NULL, '0.6.0', 'open', now() - interval '1 day', NULL, NULL),
      (gen_random_uuid(), '${guildId}', '${memberId(14)}', 'economy', 'Solde affiché en double', 'Dans l''Activity, le solde saute à deux valeurs successives après une partie.', '1. Lancer une machine à sous' || E'\n' || '2. Regarder le solde', '0.5.2', 'resolved', now() - interval '4 days', now() - interval '2 days', '${DEV_USERS.owner.discordId}'),
      (gen_random_uuid(), '${guildId}', '${memberId(21)}', 'other', 'Faute dans le message d''accueil', 'Il manque un accent dans le texte de bienvenue.', NULL, NULL, 'open', now() - interval '6 days', NULL, NULL);
    INSERT INTO dev_todo (id, title, description, status, priority, size, deadline, assignee_discord_id, created_by, updated_by, updated_at) VALUES
      (gen_random_uuid(), 'Vérifier les prix de marché des récoltes', 'L''offre et la demande doivent remonter le prix quand personne ne vend.', 'doing', 'high', 'xl', now() + interval '20 hours', '${DEV_USERS.owner.discordId}', '${DEV_USERS.owner.discordId}', '${DEV_USERS.owner.discordId}', now() - interval '2 hours'),
      (gen_random_uuid(), 'Purger les rapports de bug résolus', NULL, 'todo', 'normal', 'small', now() + interval '6 days', NULL, '${DEV_USERS.owner.discordId}', '${DEV_USERS.owner.discordId}', now() - interval '1 day'),
      (gen_random_uuid(), 'Corriger le décalage du solde en temps réel', 'Voir le rapport « Solde affiché en double ».', 'todo', 'urgent', 'xxl', now() - interval '3 hours', '${DEV_USERS.supreme.discordId}', '${DEV_USERS.supreme.discordId}', '${DEV_USERS.supreme.discordId}', now() - interval '3 hours'),
      (gen_random_uuid(), 'Mettre à jour le guide des commandes', NULL, 'done', 'low', 'medium', now() - interval '4 days', '${DEV_USERS.owner.discordId}', '${DEV_USERS.owner.discordId}', '${DEV_USERS.owner.discordId}', now() - interval '5 days');
  `);

  // Multi-serveur : le bot est sur le serveur de démonstration (Mika propriétaire) et sur un second
  // qu'Aiko gère par ses rôles. Le Visiteur ne gère aucun des deux.
  await client.query(
    "INSERT INTO bot_guild (guild_id, name, owner_id, member_count) VALUES ($1, 'Uwu Server', $2, 80), ($3, 'Lantern Café', '900000000000000099', 318)",
    [guildId, DEV_USERS.owner.discordId, SECOND_GUILD_ID],
  );
  await client.query("INSERT INTO guild_manager (guild_id, member_id) VALUES ($1, $3), ($2, $3)", [
    guildId,
    SECOND_GUILD_ID,
    DEV_USERS.admin.discordId,
  ]);

  // Membres : 80 présents ou partis, la moitié environ actifs récemment.
  for (let i = 0; i < 80; i++) {
    const left = i >= 72;
    const lastActive = left ? null : new Date(now - Math.floor(random() * (i < 40 ? 20 : 90)) * hour);
    await client.query(
      "INSERT INTO member_profile (guild_id, member_id, first_seen_at, joined_at, left_at, last_active_at, display_name, avatar, username, role_names) VALUES ($1, $2, $3, $3, $4, $5, $6, NULL, $7, $8)",
      [
        guildId,
        memberId(i),
        new Date(now - (10 + i * 4) * 24 * hour),
        left ? new Date(now - 3 * 24 * hour) : null,
        lastActive,
        i % 3 === 2 ? null : DEMO_NAMES[i % DEMO_NAMES.length],
        i % 3 === 2 ? null : `${DEMO_NAMES[i % DEMO_NAMES.length]!.toLowerCase()}${i}`,
        DEMO_ROLES[i % DEMO_ROLES.length],
      ],
    );
  }

  // Messages par heure UTC sur 30 jours (de quoi comparer deux périodes) : creux la nuit, pic en soirée.
  for (let h = 30 * 24; h >= 0; h--) {
    const at = new Date(now - h * hour);
    const hourOfDay = at.getUTCHours();
    const evening = Math.exp(-Math.pow(hourOfDay - 20, 2) / 18);
    const noon = 0.45 * Math.exp(-Math.pow(hourOfDay - 12, 2) / 14);
    const messages = Math.round(20 + 140 * (evening + noon) * (0.8 + 0.4 * random()));

    await client.query(
      "INSERT INTO activity_hourly (guild_id, day, hour, messages, voice_seconds) VALUES ($1, $2::date, $3, $4, $5) ON CONFLICT DO NOTHING",
      [guildId, at.toISOString().slice(0, 10), hourOfDay, messages, Math.round(messages * 0.6 * 60 * (0.7 + 0.6 * random()))],
    );
  }

  // Activité quotidienne des 30 derniers jours pour les membres les plus actifs.
  for (let d = 0; d < 30; d++) {
    const day = new Date(now - d * 24 * hour).toISOString().slice(0, 10);
    for (let i = 0; i < 25; i++) {
      await client.query(
        "INSERT INTO activity_daily (guild_id, member_id, day, messages, voice_seconds, characters) VALUES ($1, $2, $3::date, $4, $5, $6)",
        [guildId, memberId(i), day, Math.round(random() * (60 - i)), Math.round(random() * 3600), Math.round(random() * 4000)],
      );
    }
  }

  // Économie : un compte par membre présent, avec un petit grand livre.
  for (let i = 0; i < 72; i++) {
    const wallet = Math.round(random() * 5000);
    const bank = Math.round(random() * 40000 * (1 - i / 80));
    await client.query("INSERT INTO economy_account (guild_id, member_id, wallet, bank) VALUES ($1, $2, $3, $4)", [
      guildId,
      memberId(i),
      wallet,
      bank,
    ]);
  }

  // Grand livre des 7 derniers jours : gains (travail, récompense quotidienne) et dépenses, pour que la
  // circulation reconstituée par `panel_economy` varie d'un jour à l'autre.
  for (let n = 0; n < 220; n++) {
    const spend = random() < 0.3;
    const amount = spend ? 50 + Math.round(random() * 400) : 50 + Math.round(random() * 250);
    await client.query(
      `INSERT INTO economy_ledger (id, guild_id, member_id, kind, amount, wallet_after, bank_after, reason, idempotency_key, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $4, 0, $5, $6, $7)`,
      [
        guildId,
        memberId(Math.floor(random() * 72)),
        spend ? "spend" : "earn",
        amount,
        spend ? "démo : achat" : random() < 0.5 ? "work" : "daily",
        `demo-${n}`,
        new Date(now - Math.round(random() * 7 * 24 * hour)),
      ],
    );
  }

  // Trésor : la taxe et les mises du casino que le serveur a gardées, pour voir la carte du panneau.
  const treasuryEntries: Array<[number, string, number]> = [
    [30, "tax", 150],
    [14, "casino:slots:loss", 100],
    [9, "casino:roulette:loss", 250],
    [5, "casino:slots:win", -400],
    [2, "tax", 60],
  ];
  let treasuryBalance = 0;
  for (const [hoursAgo, reason, amount] of treasuryEntries) {
    treasuryBalance += amount;
    await client.query(
      "INSERT INTO treasury_entry (id, guild_id, amount, reason, member_id, created_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)",
      [guildId, amount, reason, memberId(Math.floor(random() * 40)), new Date(now - hoursAgo * hour)],
    );
  }
  // La réserve naît avec sa dotation de lancement (le déclencheur ouvre aussi le casino), puis garde ces mouvements.
  await client.query("INSERT INTO guild_treasury (guild_id) VALUES ($1)", [guildId]);
  await client.query("UPDATE guild_treasury SET balance = balance + $2 WHERE guild_id = $1", [guildId, treasuryBalance]);

  // Bourse : 30 jours de cours de l'action Casino (bougies de 15 min et du jour), une marche au hasard autour de
  // 100 pièces, et quelques actionnaires. Le compte du casino finit au dernier cours.
  const quarter = 15 * 60_000;
  const firstQuarter = Math.floor((now - 30 * 24 * hour) / quarter) * quarter;
  let priceCents = 10_000;
  const days = new Map<number, { o: number; h: number; l: number; c: number; v: number }>();
  for (let t = firstQuarter; t <= now; t += quarter) {
    const open = priceCents;
    priceCents = Math.max(1_000, Math.round(open * (1 + (random() - 0.48) * 0.012)));
    const high = Math.round(Math.max(open, priceCents) * (1 + random() * 0.004));
    const low = Math.round(Math.min(open, priceCents) * (1 - random() * 0.004));
    const volume = random() < 0.35 ? Math.round(random() * 12) : 0;
    await client.query(
      "INSERT INTO market_candle (guild_id, period, bucket, open, high, low, close, volume) VALUES ($1, '15m', $2, $3, $4, $5, $6, $7)",
      [guildId, new Date(t), open, high, low, priceCents, volume],
    );
    const dayStart = Math.floor(t / (24 * hour)) * 24 * hour;
    const day = days.get(dayStart);
    days.set(
      dayStart,
      day
        ? { ...day, h: Math.max(day.h, high), l: Math.min(day.l, low), c: priceCents, v: day.v + volume }
        : { o: open, h: high, l: low, c: priceCents, v: volume },
    );
  }
  for (const [dayStart, day] of days) {
    await client.query(
      "INSERT INTO market_candle (guild_id, period, bucket, open, high, low, close, volume) VALUES ($1, '1d', $2, $3, $4, $5, $6, $7)",
      [guildId, new Date(dayStart), day.o, day.h, day.l, day.c, day.v],
    );
  }
  const holdings = [180, 95, 60, 40, 25];
  for (const [i, shares] of holdings.entries()) {
    await client.query("UPDATE economy_account SET casino_shares = $3 WHERE guild_id = $1 AND member_id = $2", [
      guildId,
      memberId(i * 3),
      shares,
    ]);
  }
  await client.query(
    "UPDATE casino_fund SET balance = $2, jackpot = 1840, server_shares = shares - $3, week_net = 3260 WHERE guild_id = $1",
    [guildId, Math.round((priceCents * 1000) / 100), holdings.reduce((sum, shares) => sum + shares, 0)],
  );

  // Action Nasdaq : le cours de l'ETF QQQ (public, commun aux serveurs) et trois semaines de bougies de 15 min et du jour,
  // comme le bot les écrit à chaque lecture.
  let qqq = 43_800;
  const qqqDays = new Map<number, { o: number; h: number; l: number; c: number }>();
  const qqqFirst = Math.floor((now - 21 * 24 * hour) / quarter) * quarter;
  for (let t = qqqFirst; t <= now; t += quarter) {
    const open = qqq;
    qqq = Math.round(open * (1 + (random() - 0.49) * 0.003));
    const high = Math.max(open, qqq) + Math.round(random() * 25);
    const low = Math.min(open, qqq) - Math.round(random() * 25);
    await client.query(
      "INSERT INTO market_quote_candle (symbol, period, bucket, open, high, low, close) VALUES ('QQQ', '15m', $1, $2, $3, $4, $5)",
      [new Date(t), open, high, low, qqq],
    );
    const dayStart = Math.floor(t / (24 * hour)) * 24 * hour;
    const day = qqqDays.get(dayStart);
    qqqDays.set(
      dayStart,
      day ? { ...day, h: Math.max(day.h, high), l: Math.min(day.l, low), c: qqq } : { o: open, h: high, l: low, c: qqq },
    );
  }
  for (const [dayStart, day] of qqqDays) {
    await client.query(
      "INSERT INTO market_quote_candle (symbol, period, bucket, open, high, low, close) VALUES ('QQQ', '1d', $1, $2, $3, $4, $5)",
      [new Date(dayStart), day.o, day.h, day.l, day.c],
    );
  }
  await client.query(
    "INSERT INTO market_quote (symbol, price_cents, previous_close_cents, source, fetched_at) VALUES ('QQQ', $1, $2, 'yahoo', now() - interval '4 minutes')",
    [qqq, Math.round(qqq * 0.992)],
  );

  // Modération : sanctions réussies et une tentative refusée, étalées sur trois jours.
  const actions: Array<[string, Record<string, string | number>]> = [
    ["moderation.timeout", { durationMinutes: 10, reason: "spam de mentions", result: "ok" }],
    ["moderation.warn", { reason: "hors sujet dans les annonces", result: "ok" }],
    ["moderation.ban", { reason: "contournement de bannissement", result: "refused:hierarchy" }],
    ["moderation.kick", { reason: "raid", result: "ok" }],
    ["moderation.timeout", { durationMinutes: 60, reason: "liens suspects", result: "ok" }],
    ["moderation.warn", { reason: "insultes", result: "ok" }],
    ["moderation.untimeout", { reason: "erreur", result: "ok" }],
    ["moderation.purge", { count: 25, result: "ok" }],
  ];

  for (const [index, [action, metadata]] of actions.entries()) {
    await client.query(
      "INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)",
      [
        action,
        guildId,
        new Date(now - (index * 7 + 2) * 60_000 * 6),
        DEV_USERS.owner.discordId,
        action === "moderation.purge" ? null : memberId(10 + index),
        JSON.stringify(metadata),
      ],
    );
  }

  for (let i = 0; i < 5; i++) {
    await client.query(
      "INSERT INTO moderation_warning (guild_id, member_id, moderator_id, reason, created_at) VALUES ($1, $2, $3, $4, $5)",
      [guildId, memberId(20 + i), DEV_USERS.admin.discordId, "avertissement de démonstration", new Date(now - i * 24 * hour)],
    );
  }

  // Sanctions actives : deux mutes (un du modérateur, un de l'auto-modération), un bannissement posé dans Discord
  // et un bannissement d'un administrateur. Les actions de modération d'aujourd'hui sont déjà dans l'audit ci-dessus.
  const minute = 60_000;
  const sanctions: Array<[number, "mute" | "ban", string | null, string, number, number | null]> = [
    [0, "mute", DEV_USERS.admin.discordId, "Spam de liens dans trois salons", -12, 48],
    [1, "mute", "sakutina", "Trop de personnes mentionnées d'un coup", -6, 54],
    [2, "ban", DEV_USERS.owner.discordId, "Contournement de bannissement", -60 * 30, null],
    [3, "ban", null, "Participation à un raid", -60 * 50, null],
    [4, "ban", DEV_USERS.admin.discordId, "Liens frauduleux", -60 * 24, 60 * 24 * 6],
  ];

  for (const [index, kind, moderator, reason, startMinutes, endMinutes] of sanctions) {
    await client.query(
      "INSERT INTO moderation_sanction (guild_id, member_id, kind, moderator_id, reason, created_at, ends_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
      [
        guildId,
        memberId(30 + index),
        kind,
        moderator,
        reason,
        new Date(now + startMinutes * minute),
        endMinutes === null ? null : new Date(now + endMinutes * minute),
      ],
    );
  }

  // Une sanction programmée pour demain 20 h (UTC) et un bannissement temporaire dans trois jours.
  const tonight = new Date(now);
  tonight.setUTCHours(20, 0, 0, 0);
  const scheduled: Array<[number, "mute" | "ban", string, number, number]> = [
    [5, "mute", "Flood", 24 * hour, 24 * hour],
    [6, "ban", "Comptes multiples", 72 * hour, 7 * 24 * hour],
  ];

  for (const [index, kind, reason, delay, duration] of scheduled) {
    const startsAt = new Date(tonight.getTime() + delay);

    await client.query(
      "INSERT INTO moderation_scheduled (guild_id, member_id, kind, reason, requested_by, source, starts_at, ends_at, next_attempt_at) VALUES ($1, $2, $3, $4, $5, 'panel', $6, $7, $6)",
      [guildId, memberId(30 + index), kind, reason, DEV_USERS.owner.discordId, startsAt, new Date(startsAt.getTime() + duration)],
    );
  }

  await seedPhaethon(client, guildId, now);

  // Auto-modération : le filtre de spam et la limite de mentions et les mots interdits sont allumés, avec deux mots.
  await client.query(
    "INSERT INTO guild_settings (guild_id, automod_spam, automod_mentions, automod_words, banned_words) VALUES ($1, true, true, true, ARRAY['arnaque', 'gratuit'])",
    [guildId],
  );
  await seedShop(client, guildId);
  await seedSocial(client, guildId);
  await seedChangelog(client);
  await seedProgress(client, guildId);
  await seedDeveloperProfile(client, guildId, SECOND_GUILD_ID);
  await seedAntiRaid(client, guildId, now);
  await seedAntiNuke(client, guildId, now);
  await seedActivityRooms(client, guildId, now);
  await seedTools(client, guildId);
  await seedCommunity(client, guildId);
  await seedAutomod(client, guildId, now);
  await seedVerification(client, guildId, now);

  if (process.env.DEV_LOCAL_EXTREMES === "1") {
    await seedExtremes(client, guildId);
  }
}
