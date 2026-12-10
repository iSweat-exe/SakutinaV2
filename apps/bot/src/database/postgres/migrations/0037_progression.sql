-- Progression, lot 1 : XP gagnée en parlant, en vocal et en réagissant ; niveaux qui rapportent une part de la réserve ;
-- historique détaillé d'un membre pour les administrateurs.
--
-- - `progress_settings` : réglages par serveur (écrits par le panneau, lus par le bot). COUPÉ par défaut.
-- - `xp_hourly`         : XP gagnée par source et par heure (jamais un message : des nombres seulement). Conservée 30 jours.
-- - `reward_budget`     : budget du jour des récompenses (niveaux, succès, quêtes, métiers) : une part de la réserve,
--                         fixée à la première récompense du jour. Aucune pièce n'est créée : tout sort de la réserve.
-- - `progress_event`    : événements marquants d'un membre (niveau gagné, succès, quête…), pour la chronologie. Effacé par `/me forget`.
-- - `member_xp.rewarded_level` : dernier niveau déjà récompensé, pour qu'un niveau ne paie qu'une fois.

CREATE TABLE IF NOT EXISTS progress_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  message_xp integer NOT NULL DEFAULT 5,
  message_cooldown_seconds integer NOT NULL DEFAULT 60,
  voice_xp integer NOT NULL DEFAULT 2,
  reaction_xp integer NOT NULL DEFAULT 1,
  decay_percent integer NOT NULL DEFAULT 3,
  daily_xp_cap integer NOT NULL DEFAULT 600,
  level_reward_bp integer NOT NULL DEFAULT 2,
  level_reward_min integer NOT NULL DEFAULT 20,
  level_reward_max integer NOT NULL DEFAULT 5000,
  reward_budget_permille integer NOT NULL DEFAULT 20,
  announce_level_up boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT progress_message_xp CHECK (message_xp BETWEEN 0 AND 50),
  CONSTRAINT progress_message_cooldown CHECK (message_cooldown_seconds BETWEEN 10 AND 3600),
  CONSTRAINT progress_voice_xp CHECK (voice_xp BETWEEN 0 AND 50),
  CONSTRAINT progress_reaction_xp CHECK (reaction_xp BETWEEN 0 AND 20),
  CONSTRAINT progress_decay CHECK (decay_percent BETWEEN 0 AND 30),
  CONSTRAINT progress_daily_cap CHECK (daily_xp_cap BETWEEN 0 AND 100000),
  CONSTRAINT progress_level_bp CHECK (level_reward_bp BETWEEN 0 AND 100),
  CONSTRAINT progress_level_range CHECK (level_reward_min BETWEEN 0 AND 1000000 AND level_reward_max BETWEEN level_reward_min AND 1000000000),
  CONSTRAINT progress_budget CHECK (reward_budget_permille BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS xp_hourly (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  hour timestamptz NOT NULL,
  source text NOT NULL,
  xp integer NOT NULL DEFAULT 0,
  gains integer NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, member_id, hour, source),
  CONSTRAINT xp_hourly_source CHECK (source IN ('message', 'voice', 'reaction', 'event', 'achievement', 'quest', 'job', 'community'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS xp_hourly_hour_idx ON xp_hourly (hour);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS reward_budget (
  guild_id text NOT NULL,
  day date NOT NULL,
  budget bigint NOT NULL,
  paid bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day),
  CONSTRAINT reward_budget_range CHECK (budget >= 0 AND paid >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS progress_event (
  seq bigserial NOT NULL,
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  member_id text NOT NULL,
  kind text NOT NULL,
  ref text,
  xp integer NOT NULL DEFAULT 0,
  coins bigint NOT NULL DEFAULT 0,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS progress_event_member_idx ON progress_event (guild_id, member_id, occurred_at DESC);
--> statement-breakpoint
ALTER TABLE member_xp ADD COLUMN IF NOT EXISTS rewarded_level integer NOT NULL DEFAULT 0;
--> statement-breakpoint
-- Les niveaux déjà atteints avant cette migration ne sont pas payés après coup.
UPDATE member_xp SET rewarded_level = floor(sqrt(xp / 100.0))::integer WHERE xp > 0;
--> statement-breakpoint
ALTER TABLE progress_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE xp_hourly ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE reward_budget ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE progress_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Réglages de la progression, ce que rapporte un niveau en pièces aujourd'hui, budget du jour et meilleurs membres.
CREATE OR REPLACE FUNCTION panel_progress(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v progress_settings%ROWTYPE;
  v_reserve bigint;
  v_budget reward_budget%ROWTYPE;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO v FROM progress_settings s WHERE s.guild_id = p_guild_id;
  SELECT t.balance INTO v_reserve FROM guild_treasury t WHERE t.guild_id = p_guild_id;
  SELECT * INTO v_budget FROM reward_budget b WHERE b.guild_id = p_guild_id AND b.day = (now() AT TIME ZONE 'UTC')::date;

  RETURN jsonb_build_object(
    'enabled', coalesce(v.enabled, false),
    'message_xp', coalesce(v.message_xp, 5),
    'message_cooldown_seconds', coalesce(v.message_cooldown_seconds, 60),
    'voice_xp', coalesce(v.voice_xp, 2),
    'reaction_xp', coalesce(v.reaction_xp, 1),
    'decay_percent', coalesce(v.decay_percent, 3),
    'daily_xp_cap', coalesce(v.daily_xp_cap, 600),
    'level_reward_bp', coalesce(v.level_reward_bp, 2),
    'level_reward_min', coalesce(v.level_reward_min, 20),
    'level_reward_max', coalesce(v.level_reward_max, 5000),
    'reward_budget_permille', coalesce(v.reward_budget_permille, 20),
    'announce_level_up', coalesce(v.announce_level_up, true),
    'reserve', coalesce(v_reserve, 0),
    'budget_today', v_budget.budget,
    'paid_today', coalesce(v_budget.paid, 0),
    'xp_members', (SELECT count(*) FROM member_xp x WHERE x.guild_id = p_guild_id AND x.xp > 0),
    'top', coalesce((
      SELECT jsonb_agg(jsonb_build_object('member_id', r.member_id, 'name', r.display_name, 'avatar', r.avatar, 'xp', r.xp,
                                          'level', floor(sqrt(r.xp / 100.0))::integer) ORDER BY r.xp DESC)
      FROM (
        SELECT x.member_id, x.xp, p.display_name, p.avatar
        FROM member_xp x
        LEFT JOIN member_profile p ON p.guild_id = x.guild_id AND p.member_id = x.member_id
        WHERE x.guild_id = p_guild_id AND x.xp > 0
        ORDER BY x.xp DESC
        LIMIT 10
      ) r
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Règle la progression. Chaque valeur est vérifiée en base (mêmes bornes que les contraintes de la table) ; journalisé avec son auteur.
CREATE OR REPLACE FUNCTION panel_set_progress(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_message_xp integer DEFAULT NULL,
  p_message_cooldown_seconds integer DEFAULT NULL,
  p_voice_xp integer DEFAULT NULL,
  p_reaction_xp integer DEFAULT NULL,
  p_decay_percent integer DEFAULT NULL,
  p_daily_xp_cap integer DEFAULT NULL,
  p_level_reward_bp integer DEFAULT NULL,
  p_level_reward_min integer DEFAULT NULL,
  p_level_reward_max integer DEFAULT NULL,
  p_reward_budget_permille integer DEFAULT NULL,
  p_announce_level_up boolean DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NULL OR p_announce_level_up IS NULL
     OR p_message_xp IS NULL OR p_message_xp NOT BETWEEN 0 AND 50
     OR p_message_cooldown_seconds IS NULL OR p_message_cooldown_seconds NOT BETWEEN 10 AND 3600
     OR p_voice_xp IS NULL OR p_voice_xp NOT BETWEEN 0 AND 50
     OR p_reaction_xp IS NULL OR p_reaction_xp NOT BETWEEN 0 AND 20
     OR p_decay_percent IS NULL OR p_decay_percent NOT BETWEEN 0 AND 30
     OR p_daily_xp_cap IS NULL OR p_daily_xp_cap NOT BETWEEN 0 AND 100000
     OR p_level_reward_bp IS NULL OR p_level_reward_bp NOT BETWEEN 0 AND 100
     OR p_level_reward_min IS NULL OR p_level_reward_min NOT BETWEEN 0 AND 1000000
     OR p_level_reward_max IS NULL OR p_level_reward_max NOT BETWEEN 0 AND 1000000000
     OR p_reward_budget_permille IS NULL OR p_reward_budget_permille NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  IF p_level_reward_max < p_level_reward_min THEN
    RAISE EXCEPTION 'invalid reward range' USING ERRCODE = '22023';
  END IF;

  INSERT INTO progress_settings (guild_id, enabled, message_xp, message_cooldown_seconds, voice_xp, reaction_xp, decay_percent,
                                 daily_xp_cap, level_reward_bp, level_reward_min, level_reward_max, reward_budget_permille,
                                 announce_level_up, updated_at)
  VALUES (p_guild_id, p_enabled, p_message_xp, p_message_cooldown_seconds, p_voice_xp, p_reaction_xp, p_decay_percent,
          p_daily_xp_cap, p_level_reward_bp, p_level_reward_min, p_level_reward_max, p_reward_budget_permille,
          p_announce_level_up, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    message_xp = EXCLUDED.message_xp,
    message_cooldown_seconds = EXCLUDED.message_cooldown_seconds,
    voice_xp = EXCLUDED.voice_xp,
    reaction_xp = EXCLUDED.reaction_xp,
    decay_percent = EXCLUDED.decay_percent,
    daily_xp_cap = EXCLUDED.daily_xp_cap,
    level_reward_bp = EXCLUDED.level_reward_bp,
    level_reward_min = EXCLUDED.level_reward_min,
    level_reward_max = EXCLUDED.level_reward_max,
    reward_budget_permille = EXCLUDED.reward_budget_permille,
    announce_level_up = EXCLUDED.announce_level_up,
    updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.progress', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_build_object('enabled', p_enabled, 'messageXp', p_message_xp, 'voiceXp', p_voice_xp, 'reactionXp', p_reaction_xp,
                             'dailyXpCap', p_daily_xp_cap, 'levelRewardBp', p_level_reward_bp,
                             'rewardBudgetPermille', p_reward_budget_permille, 'source', 'panel'));

  RETURN panel_progress(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Chronologie d'un membre, la plus récente d'abord : mouvements d'argent (avec la contrepartie d'un paiement et le solde
-- après), XP par source et par heure, événements de progression, actions de modération le concernant ou faites par lui.
-- `p_before` pagine (les entrées plus anciennes que cet instant). La première page est journalisée (qui a consulté qui).
CREATE OR REPLACE FUNCTION panel_member_timeline(
  p_guild_id text,
  p_member_id text DEFAULT NULL,
  p_before timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 50
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_rows jsonb;
  v_count integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_member_id IS NULL OR char_length(p_member_id) NOT BETWEEN 1 AND 32 THEN
    RAISE EXCEPTION 'invalid member' USING ERRCODE = '22023';
  END IF;

  IF p_before IS NULL THEN
    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (gen_random_uuid(), 'panel.member_timeline', p_guild_id, now(), panel_caller_discord_id(), p_member_id,
            jsonb_build_object('source', 'panel'));
  END IF;

  WITH events AS (
    SELECT l.created_at AS at, 'economy'::text AS category, l.reason AS action,
           CASE l.kind WHEN 'earn' THEN l.amount WHEN 'spend' THEN -l.amount ELSE 0 END AS coins,
           NULL::integer AS xp,
           CASE WHEN l.reason ~ '^pay:(to|from):' THEN split_part(l.reason, ':', 3) END AS counterpart_id,
           jsonb_build_object('kind', l.kind, 'amount', l.amount, 'wallet_after', l.wallet_after, 'bank_after', l.bank_after) AS detail
    FROM economy_ledger l
    WHERE l.guild_id = p_guild_id AND l.member_id = p_member_id AND (p_before IS NULL OR l.created_at < p_before)
    UNION ALL
    SELECT h.hour, 'xp', 'xp:' || h.source, NULL::bigint, h.xp, NULL::text, jsonb_build_object('gains', h.gains)
    FROM xp_hourly h
    WHERE h.guild_id = p_guild_id AND h.member_id = p_member_id AND (p_before IS NULL OR h.hour < p_before)
    UNION ALL
    SELECT e.occurred_at, 'progress', e.kind || coalesce(':' || e.ref, ''), nullif(e.coins, 0), nullif(e.xp, 0), NULL::text, e.detail
    FROM progress_event e
    WHERE e.guild_id = p_guild_id AND e.member_id = p_member_id AND (p_before IS NULL OR e.occurred_at < p_before)
    UNION ALL
    SELECT a.occurred_at, 'moderation', a.action, NULL::bigint, NULL::integer,
           CASE WHEN a.target_id = p_member_id THEN a.actor_id ELSE a.target_id END,
           coalesce(a.metadata, '{}'::jsonb) || jsonb_build_object('role', CASE WHEN a.target_id = p_member_id THEN 'target' ELSE 'actor' END)
    FROM audit_event a
    WHERE a.guild_id = p_guild_id AND (a.target_id = p_member_id OR a.actor_id = p_member_id)
      AND a.action <> 'panel.member_timeline' AND (p_before IS NULL OR a.occurred_at < p_before)
  ), page AS (
    SELECT q.*, row_number() OVER (ORDER BY q.at DESC) AS rn FROM (SELECT * FROM events ORDER BY at DESC LIMIT v_limit + 1) q
  )
  SELECT count(*), coalesce(jsonb_agg(jsonb_build_object(
           'at', r.at, 'category', r.category, 'action', r.action, 'coins', r.coins, 'xp', r.xp,
           'counterpart_id', r.counterpart_id, 'counterpart_name', p.display_name, 'detail', r.detail
         ) ORDER BY r.at DESC) FILTER (WHERE r.rn <= v_limit), '[]'::jsonb)
  INTO v_count, v_rows
  FROM page r
  LEFT JOIN member_profile p ON p.guild_id = p_guild_id AND p.member_id = r.counterpart_id;

  RETURN jsonb_build_object(
    'member_id', p_member_id,
    'member_name', (SELECT p.display_name FROM member_profile p WHERE p.guild_id = p_guild_id AND p.member_id = p_member_id),
    'member_avatar', (SELECT p.avatar FROM member_profile p WHERE p.guild_id = p_guild_id AND p.member_id = p_member_id),
    'entries', v_rows,
    'has_more', v_count > v_limit
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_progress(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_progress(text, boolean, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_member_timeline(text, text, timestamptz, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_progress(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_progress(text, boolean, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, boolean) FROM anon;
    REVOKE ALL ON FUNCTION panel_member_timeline(text, text, timestamptz, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_progress(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_progress(text, boolean, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, boolean) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_member_timeline(text, text, timestamptz, integer) TO authenticated;
  END IF;
END;
$$;
