-- Métiers (lot 4 de la progression).
--
-- Un métier actif à la fois, 20 niveaux ; chaque niveau est un défi chiffré (un compteur à faire monter pendant que le
-- métier est actif : heures de vocal, travaux, messages, parties…). Chaque niveau terminé rapporte de l'XP et des pièces
-- de la RÉSERVE dans le budget du jour. Le niveau d'un métier est indépendant de l'XP du serveur. La progression est
-- gardée par métier : changer de métier (au plus tous les `job_switch_hours`) ne perd rien.

ALTER TABLE progress_features
  ADD COLUMN IF NOT EXISTS jobs_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS job_switch_hours integer NOT NULL DEFAULT 72;
--> statement-breakpoint
ALTER TABLE progress_features ADD CONSTRAINT progress_features_switch_hours CHECK (job_switch_hours BETWEEN 0 AND 720);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS member_job (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  job_id text NOT NULL,
  level integer NOT NULL DEFAULT 0,
  progress bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id, job_id),
  CONSTRAINT member_job_range CHECK (level BETWEEN 0 AND 20 AND progress >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS member_job_choice (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  job_id text NOT NULL,
  chosen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id)
);
--> statement-breakpoint
ALTER TABLE member_job ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE member_job_choice ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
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
    'jobs_enabled', coalesce(v.jobs_enabled, false),
    'job_switch_hours', coalesce(v.job_switch_hours, 72),
    'text_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_channel c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_progress_features(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_channel text;
  v_tz text;
  v_bp integer;
  v_quests boolean;
  v_jobs boolean;
  v_hours integer;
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

  IF p_settings ? 'jobs_enabled' THEN
    IF jsonb_typeof(p_settings->'jobs_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
    END IF;

    v_jobs := (p_settings->>'jobs_enabled')::boolean;
    UPDATE progress_features SET jobs_enabled = v_jobs, updated_at = now() WHERE guild_id = p_guild_id;
  END IF;

  IF p_settings ? 'job_switch_hours' THEN
    IF jsonb_typeof(p_settings->'job_switch_hours') <> 'number' OR (p_settings->>'job_switch_hours') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
    END IF;

    v_hours := (p_settings->>'job_switch_hours')::integer;

    IF v_hours NOT BETWEEN 0 AND 720 THEN
      RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
    END IF;

    UPDATE progress_features SET job_switch_hours = v_hours, updated_at = now() WHERE guild_id = p_guild_id;
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.progress_features', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_build_object('settings', p_settings, 'source', 'panel'));

  RETURN panel_progress_features(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Les métiers vus par les administrateurs : le catalogue et, par métier, combien de membres l'exercent et leur niveau.
CREATE OR REPLACE FUNCTION panel_jobs(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.data->>'name', 'description', c.data->>'description', 'metric', c.data->>'metric',
        'levels', c.data->'levels',
        'active', (SELECT count(*) FROM member_job_choice x WHERE x.guild_id = p_guild_id AND x.job_id = c.id),
        'masters', (SELECT count(*) FROM member_job j WHERE j.guild_id = p_guild_id AND j.job_id = c.id AND j.level >= 20),
        'average_level', coalesce((SELECT round(avg(j.level), 1) FROM member_job j WHERE j.guild_id = p_guild_id AND j.job_id = c.id), 0)
      ) ORDER BY c.sort, c.id)
      FROM catalog_entry c WHERE c.kind = 'job'
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Les métiers d'un membre (côté Utilisateur) : celui qu'il exerce, son niveau et son avancement dans chacun, et quand il pourra en changer.
CREATE OR REPLACE FUNCTION panel_my_jobs(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_member text;
  v_hours integer;
BEGIN
  PERFORM panel_assert_member(p_guild_id);
  v_member := panel_caller_discord_id();

  SELECT coalesce(f.job_switch_hours, 72) INTO v_hours FROM (SELECT 1) one LEFT JOIN progress_features f ON f.guild_id = p_guild_id;

  RETURN jsonb_build_object(
    'enabled', coalesce((SELECT f.jobs_enabled FROM progress_features f WHERE f.guild_id = p_guild_id), false),
    'active', (SELECT m.job_id FROM member_job_choice m WHERE m.guild_id = p_guild_id AND m.member_id = v_member),
    'can_switch_at', (SELECT m.chosen_at + make_interval(hours => v_hours) FROM member_job_choice m WHERE m.guild_id = p_guild_id AND m.member_id = v_member),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.data->>'name', 'description', c.data->>'description', 'metric', c.data->>'metric',
        'levels', c.data->'levels',
        'level', coalesce(j.level, 0), 'progress', coalesce(j.progress, 0)
      ) ORDER BY c.sort, c.id)
      FROM catalog_entry c
      LEFT JOIN member_job j ON j.guild_id = p_guild_id AND j.member_id = v_member AND j.job_id = c.id
      WHERE c.kind = 'job'
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_jobs(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_my_jobs(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_jobs(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_my_jobs(text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_jobs(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_my_jobs(text) TO authenticated;
  END IF;
END
$$;
