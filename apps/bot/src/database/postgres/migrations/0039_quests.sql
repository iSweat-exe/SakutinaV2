-- Quêtes (lot 3 de la progression).
--
-- - Quêtes solo : 3 par jour et 3 par semaine, tirées d'un catalogue (dans le code, recopié dans `catalog_entry`), qui
--   avancent avec les compteurs du membre. Le jour et la semaine suivent le fuseau du serveur (`progress_features.timezone`).
--   Récompense : de l'XP et des pièces de la RÉSERVE, dans le budget du jour (rien n'est créé).
-- - Quête communautaire : une par semaine et par serveur, que tous les membres font avancer ensemble. Faite, elle FAIT
--   ENTRER de l'argent dans la réserve (`treasury_entry`, raison `community`) : c'est le seul endroit où le jeu crée de
--   l'argent après la dotation d'arrivée. Plafond : `community_mint_bp` points de base de la masse monétaire par
--   semaine glissante. L'argent n'est pas versé aux joueurs : il passe ensuite par le circuit normal (salaires, niveaux…).
-- - La masse monétaire du panneau compte désormais aussi les entrées `community`.

ALTER TABLE progress_features
  ADD COLUMN IF NOT EXISTS quests_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Europe/Paris',
  ADD COLUMN IF NOT EXISTS community_mint_bp integer NOT NULL DEFAULT 20;
--> statement-breakpoint
ALTER TABLE progress_features ADD CONSTRAINT progress_features_mint_bp CHECK (community_mint_bp BETWEEN 0 AND 200);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS member_quest (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  period text NOT NULL,
  period_start date NOT NULL,
  quest_id text NOT NULL,
  goal bigint NOT NULL,
  progress bigint NOT NULL DEFAULT 0,
  done_at timestamptz,
  PRIMARY KEY (guild_id, member_id, period, period_start, quest_id),
  CONSTRAINT member_quest_period CHECK (period IN ('daily', 'weekly')),
  CONSTRAINT member_quest_range CHECK (goal > 0 AND progress >= 0 AND progress <= goal)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS member_quest_start_idx ON member_quest (period_start);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS community_quest (
  guild_id text NOT NULL,
  week_start date NOT NULL,
  quest_id text NOT NULL,
  goal bigint NOT NULL,
  progress bigint NOT NULL DEFAULT 0,
  done_at timestamptz,
  minted bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, week_start),
  CONSTRAINT community_quest_range CHECK (goal > 0 AND progress >= 0 AND minted >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS community_contribution (
  guild_id text NOT NULL,
  week_start date NOT NULL,
  member_id text NOT NULL,
  amount bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, week_start, member_id),
  CONSTRAINT community_contribution_range CHECK (amount >= 0)
);
--> statement-breakpoint
ALTER TABLE member_quest ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE community_quest ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE community_contribution ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Le panneau (administrateurs) lit les réglages communs, dont les quêtes et le fuseau.
CREATE OR REPLACE FUNCTION panel_progress_features(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v progress_features%ROWTYPE;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO v FROM progress_features f WHERE f.guild_id = p_guild_id;

  RETURN jsonb_build_object(
    'announce_channel_id', v.announce_channel_id,
    'quests_enabled', coalesce(v.quests_enabled, false),
    'timezone', coalesce(v.timezone, 'Europe/Paris'),
    'community_mint_bp', coalesce(v.community_mint_bp, 20),
    'text_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_channel c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Règle ces réglages : un objet JSON dont seules les clés connues sont lues, chacune validée ici.
CREATE OR REPLACE FUNCTION panel_set_progress_features(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_channel text;
  v_tz text;
  v_bp integer;
  v_quests boolean;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  INSERT INTO progress_features (guild_id) VALUES (p_guild_id) ON CONFLICT DO NOTHING;

  IF p_settings ? 'announce_channel_id' THEN
    IF jsonb_typeof(p_settings->'announce_channel_id') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
    END IF;

    v_channel := p_settings->>'announce_channel_id';

    IF v_channel IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = v_channel) THEN
      RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
    END IF;

    UPDATE progress_features SET announce_channel_id = v_channel, updated_at = now() WHERE guild_id = p_guild_id;
  END IF;

  IF p_settings ? 'quests_enabled' THEN
    IF jsonb_typeof(p_settings->'quests_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
    END IF;

    v_quests := (p_settings->>'quests_enabled')::boolean;
    UPDATE progress_features SET quests_enabled = v_quests, updated_at = now() WHERE guild_id = p_guild_id;
  END IF;

  IF p_settings ? 'timezone' THEN
    v_tz := p_settings->>'timezone';

    IF jsonb_typeof(p_settings->'timezone') <> 'string' OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_tz) THEN
      RAISE EXCEPTION 'invalid timezone' USING ERRCODE = '22023';
    END IF;

    UPDATE progress_features SET timezone = v_tz, updated_at = now() WHERE guild_id = p_guild_id;
  END IF;

  IF p_settings ? 'community_mint_bp' THEN
    IF jsonb_typeof(p_settings->'community_mint_bp') <> 'number' OR (p_settings->>'community_mint_bp') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
    END IF;

    v_bp := (p_settings->>'community_mint_bp')::integer;

    IF v_bp NOT BETWEEN 0 AND 200 THEN
      RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
    END IF;

    UPDATE progress_features SET community_mint_bp = v_bp, updated_at = now() WHERE guild_id = p_guild_id;
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.progress_features', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_build_object('settings', p_settings, 'source', 'panel'));

  RETURN panel_progress_features(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Vue d'ensemble des quêtes pour les administrateurs : la quête communautaire de la semaine, ce que le serveur a créé
-- et le plafond, puis les dernières semaines.
CREATE OR REPLACE FUNCTION panel_quests(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tz text;
  v_bp integer;
  v_week date;
  v_supply bigint;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT coalesce(f.timezone, 'Europe/Paris'), coalesce(f.community_mint_bp, 20) INTO v_tz, v_bp
  FROM (SELECT 1) one LEFT JOIN progress_features f ON f.guild_id = p_guild_id;

  v_week := date_trunc('week', (now() AT TIME ZONE v_tz))::date;
  v_supply := coalesce((SELECT sum(e.amount) FROM treasury_entry e WHERE e.guild_id = p_guild_id AND e.reason IN ('genesis', 'arrival', 'community')), 0);

  RETURN jsonb_build_object(
    'week_start', v_week,
    'money_supply', v_supply,
    'weekly_cap', (v_supply * v_bp) / 10000,
    'minted_7d', coalesce((SELECT sum(e.amount) FROM treasury_entry e WHERE e.guild_id = p_guild_id AND e.reason = 'community' AND e.created_at > now() - interval '7 days'), 0),
    'current', (
      SELECT jsonb_build_object(
        'quest_id', c.quest_id, 'name', k.data->>'name', 'description', k.data->>'description', 'metric', k.data->>'metric',
        'goal', c.goal, 'progress', c.progress, 'done_at', c.done_at, 'minted', c.minted,
        'contributors', (SELECT count(*) FROM community_contribution x WHERE x.guild_id = c.guild_id AND x.week_start = c.week_start)
      )
      FROM community_quest c LEFT JOIN catalog_entry k ON k.kind = 'quest' AND k.id = c.quest_id
      WHERE c.guild_id = p_guild_id AND c.week_start = v_week
    ),
    'history', coalesce((
      SELECT jsonb_agg(jsonb_build_object('week_start', h.week_start, 'quest_id', h.quest_id, 'name', k.data->>'name', 'goal', h.goal, 'progress', h.progress, 'done_at', h.done_at, 'minted', h.minted) ORDER BY h.week_start DESC)
      FROM (SELECT * FROM community_quest WHERE guild_id = p_guild_id AND week_start < v_week ORDER BY week_start DESC LIMIT 8) h
      LEFT JOIN catalog_entry k ON k.kind = 'quest' AND k.id = h.quest_id
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Les quêtes du jour et de la semaine d'un membre, et sa part dans la quête communautaire (côté Utilisateur du panneau).
CREATE OR REPLACE FUNCTION panel_my_quests(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_member text;
  v_tz text;
  v_week date;
  v_day date;
BEGIN
  PERFORM panel_assert_member(p_guild_id);
  v_member := panel_caller_discord_id();

  SELECT coalesce(f.timezone, 'Europe/Paris') INTO v_tz FROM (SELECT 1) one LEFT JOIN progress_features f ON f.guild_id = p_guild_id;
  v_day := (now() AT TIME ZONE v_tz)::date;
  v_week := date_trunc('week', (now() AT TIME ZONE v_tz))::date;

  RETURN jsonb_build_object(
    'enabled', coalesce((SELECT f.quests_enabled FROM progress_features f WHERE f.guild_id = p_guild_id), false),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'quest_id', m.quest_id, 'period', m.period, 'name', k.data->>'name', 'description', k.data->>'description',
        'goal', m.goal, 'progress', m.progress, 'done_at', m.done_at,
        'xp', (k.data->>'xp')::integer, 'coins', (k.data->>'coins')::integer
      ) ORDER BY m.period, m.quest_id)
      FROM member_quest m LEFT JOIN catalog_entry k ON k.kind = 'quest' AND k.id = m.quest_id
      WHERE m.guild_id = p_guild_id AND m.member_id = v_member
        AND ((m.period = 'daily' AND m.period_start = v_day) OR (m.period = 'weekly' AND m.period_start = v_week))
    ), '[]'::jsonb),
    'community', (
      SELECT jsonb_build_object(
        'quest_id', c.quest_id, 'name', k.data->>'name', 'description', k.data->>'description',
        'goal', c.goal, 'progress', c.progress, 'done_at', c.done_at,
        'mine', coalesce((SELECT x.amount FROM community_contribution x WHERE x.guild_id = c.guild_id AND x.week_start = c.week_start AND x.member_id = v_member), 0)
      )
      FROM community_quest c LEFT JOIN catalog_entry k ON k.kind = 'quest' AND k.id = c.quest_id
      WHERE c.guild_id = p_guild_id AND c.week_start = v_week
    )
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_economy(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_today timestamp := date_trunc('day', now() AT TIME ZONE 'utc');
  v_total numeric;
  v_holders bigint;
  v_earned numeric;
  v_spent numeric;
  v_circulation jsonb;
  v_top jsonb;
  v_rules jsonb;
  v_pools jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT coalesce(sum(wallet + bank), 0), count(*) FILTER (WHERE wallet + bank > 0)
  INTO v_total, v_holders
  FROM economy_account WHERE guild_id = p_guild_id;

  SELECT
    coalesce(sum(amount) FILTER (WHERE kind = 'earn'), 0),
    coalesce(sum(amount) FILTER (WHERE kind = 'spend'), 0)
  INTO v_earned, v_spent
  FROM economy_ledger
  WHERE guild_id = p_guild_id AND created_at > now() - interval '24 hours';

  SELECT jsonb_agg(
    jsonb_build_object(
      'day', to_char(d.day, 'YYYY-MM-DD'),
      'coins', v_total - coalesce(
        (
          SELECT sum(CASE l.kind WHEN 'earn' THEN l.amount WHEN 'spend' THEN -l.amount ELSE 0 END)
          FROM economy_ledger l
          WHERE l.guild_id = p_guild_id AND l.created_at >= ((d.day + interval '1 day') AT TIME ZONE 'utc')
        ),
        0
      )
    ) ORDER BY d.day
  )
  INTO v_circulation
  FROM generate_series(v_today - interval '6 days', v_today, interval '1 day') AS d(day);

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object('member_id', t.member_id, 'coins', t.coins, 'name', t.display_name, 'avatar', t.avatar)
      ORDER BY t.coins DESC, t.member_id
    ),
    '[]'::jsonb
  )
  INTO v_top
  FROM (
    SELECT a.member_id, a.wallet + a.bank AS coins, p.display_name, p.avatar
    FROM economy_account a
    LEFT JOIN member_profile p ON p.guild_id = a.guild_id AND p.member_id = a.member_id
    WHERE a.guild_id = p_guild_id AND a.wallet + a.bank > 0
    ORDER BY a.wallet + a.bank DESC, a.member_id
    LIMIT 5
  ) t;

  SELECT jsonb_build_object(
    'currency_name', coalesce(s.currency_name, 'pièces'),
    'salary_budget_permille', coalesce(s.salary_budget_permille, 10),
    'starting_balance', coalesce(s.starting_balance, 0),
    'transfer_tax_percent', coalesce(s.transfer_tax_percent, 0),
    'bank_interest_permille', coalesce(s.bank_interest_permille, 0),
    'wealth_tax_permille', coalesce(s.wealth_tax_permille, 5),
    'idle_tax_permille', coalesce(s.idle_tax_permille, 20)
  )
  INTO v_rules
  FROM (SELECT 1) AS one
  LEFT JOIN guild_settings s ON s.guild_id = p_guild_id;

  SELECT jsonb_build_object(
    'reserve', coalesce((SELECT t.balance FROM guild_treasury t WHERE t.guild_id = p_guild_id), 0),
    'casino', coalesce((SELECT f.balance FROM casino_fund f WHERE f.guild_id = p_guild_id), 0),
    'jackpot', coalesce((SELECT f.jackpot FROM casino_fund f WHERE f.guild_id = p_guild_id), 0),
    'money_supply', coalesce(
      (SELECT sum(e.amount) FROM treasury_entry e WHERE e.guild_id = p_guild_id AND e.reason IN ('genesis', 'arrival', 'community')),
      0
    )
  )
  INTO v_pools;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'coins_total', v_total,
    'holders', v_holders,
    'average', CASE WHEN v_holders > 0 THEN round(v_total / v_holders) ELSE 0 END,
    'earned_24h', v_earned,
    'spent_24h', v_spent,
    'circulation', v_circulation,
    'top', v_top,
    'rules', v_rules,
    'pools', v_pools
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_quests(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_my_quests(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_quests(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_my_quests(text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_quests(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_my_quests(text) TO authenticated;
  END IF;
END
$$;
