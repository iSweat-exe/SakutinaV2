-- Progression, lot 2 : compteurs de jeu par membre, succès (avec leur pourcentage d'acquisition) et annonces.
--
-- - `member_stat`        : compteurs cumulés d'un membre (messages, minutes de vocal, travaux, parties…) et meilleurs scores
--                          (niveau, série). Des nombres seulement. Effacé par `/me forget`.
-- - `catalog_entry`      : le catalogue (succès, plus tard quêtes et métiers) que le bot écrit à chaque démarrage depuis son code,
--                          avec les textes anglais du panneau. Le panneau le lit, ne l'écrit jamais.
-- - `achievement_unlock` : qui a débloqué quel succès, et quand. Effacé par `/me forget`.
-- - `progress_features`  : réglages communs des fonctions de progression d'un serveur (salon des annonces…).
-- - `panel_assert_member`: l'appelant est un membre présent du serveur (côté Utilisateur du panneau).

CREATE TABLE IF NOT EXISTS member_stat (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  metric text NOT NULL,
  value bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id, metric),
  CONSTRAINT member_stat_range CHECK (value >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS catalog_entry (
  kind text NOT NULL,
  id text NOT NULL,
  sort integer NOT NULL DEFAULT 0,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (kind, id),
  CONSTRAINT catalog_entry_kind CHECK (kind IN ('achievement', 'quest', 'job'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS achievement_unlock (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  achievement_id text NOT NULL,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id, achievement_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS achievement_unlock_id_idx ON achievement_unlock (guild_id, achievement_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS progress_features (
  guild_id text PRIMARY KEY,
  announce_channel_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE member_stat ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE catalog_entry ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE achievement_unlock ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE progress_features ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Le côté Utilisateur : l'appelant doit être un membre présent du serveur (sa fiche existe et il n'est pas parti).
CREATE OR REPLACE FUNCTION panel_assert_member(p_guild_id text) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_caller text := panel_caller_discord_id();
BEGIN
  IF v_caller IS NULL OR NOT EXISTS (
    SELECT 1 FROM member_profile p WHERE p.guild_id = p_guild_id AND p.member_id = v_caller AND p.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint
-- Les succès du serveur avec le nombre de membres qui les ont débloqués (le pourcentage se calcule sur `members`).
CREATE OR REPLACE FUNCTION panel_achievements(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'members', (SELECT count(*) FROM member_profile p WHERE p.guild_id = p_guild_id AND p.left_at IS NULL),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', c.data->>'name',
        'description', c.data->>'description',
        'metric', c.data->>'metric',
        'threshold', (c.data->>'threshold')::bigint,
        'xp', (c.data->>'xp')::integer,
        'coins', (c.data->>'coins')::integer,
        'secret', coalesce((c.data->>'secret')::boolean, false),
        'unlocked', coalesce(u.unlocked, 0)
      ) ORDER BY c.sort, c.id)
      FROM catalog_entry c
      LEFT JOIN (
        SELECT achievement_id, count(*) AS unlocked FROM achievement_unlock WHERE guild_id = p_guild_id GROUP BY achievement_id
      ) u ON u.achievement_id = c.id
      WHERE c.kind = 'achievement'
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Les succès vus par un membre : les siens (avec la date), les autres avec leur pourcentage d'acquisition ; un succès
-- secret non débloqué reste caché (ni nom, ni description, ni objectif).
CREATE OR REPLACE FUNCTION panel_my_achievements(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_member text;
BEGIN
  PERFORM panel_assert_member(p_guild_id);
  v_member := panel_caller_discord_id();

  RETURN jsonb_build_object(
    'members', (SELECT count(*) FROM member_profile p WHERE p.guild_id = p_guild_id AND p.left_at IS NULL),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', CASE WHEN hidden THEN '???' ELSE c.data->>'name' END,
        'description', CASE WHEN hidden THEN 'A secret achievement.' ELSE c.data->>'description' END,
        'metric', CASE WHEN hidden THEN NULL ELSE c.data->>'metric' END,
        'threshold', CASE WHEN hidden THEN NULL ELSE (c.data->>'threshold')::bigint END,
        'xp', (c.data->>'xp')::integer,
        'coins', (c.data->>'coins')::integer,
        'secret', coalesce((c.data->>'secret')::boolean, false),
        'unlocked', coalesce(u.unlocked, 0),
        'progress', CASE WHEN hidden THEN NULL ELSE coalesce(s.value, 0) END,
        'unlocked_at', mine.unlocked_at
      ) ORDER BY c.sort, c.id)
      FROM catalog_entry c
      LEFT JOIN achievement_unlock mine ON mine.guild_id = p_guild_id AND mine.member_id = v_member AND mine.achievement_id = c.id
      LEFT JOIN member_stat s ON s.guild_id = p_guild_id AND s.member_id = v_member AND s.metric = c.data->>'metric'
      LEFT JOIN (
        SELECT achievement_id, count(*) AS unlocked FROM achievement_unlock WHERE guild_id = p_guild_id GROUP BY achievement_id
      ) u ON u.achievement_id = c.id
      CROSS JOIN LATERAL (SELECT coalesce((c.data->>'secret')::boolean, false) AND mine.unlocked_at IS NULL AS hidden) h
      WHERE c.kind = 'achievement'
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Réglages communs de la progression : le salon où le bot annonce succès, quêtes et métiers terminés.
CREATE OR REPLACE FUNCTION panel_progress_features(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v progress_features%ROWTYPE;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO v FROM progress_features f WHERE f.guild_id = p_guild_id;

  RETURN jsonb_build_object(
    'announce_channel_id', v.announce_channel_id,
    'text_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_channel c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Règle ces réglages : un objet JSON dont seules les clés connues sont lues (`announce_channel_id`, texte ou null).
CREATE OR REPLACE FUNCTION panel_set_progress_features(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_channel text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  IF p_settings ? 'announce_channel_id' THEN
    IF jsonb_typeof(p_settings->'announce_channel_id') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
    END IF;

    v_channel := p_settings->>'announce_channel_id';

    IF v_channel IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = v_channel) THEN
      RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
    END IF;

    INSERT INTO progress_features (guild_id, announce_channel_id, updated_at) VALUES (p_guild_id, v_channel, now())
    ON CONFLICT (guild_id) DO UPDATE SET announce_channel_id = EXCLUDED.announce_channel_id, updated_at = now();
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.progress_features', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_build_object('announceChannel', v_channel, 'source', 'panel'));

  RETURN panel_progress_features(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_assert_member(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_achievements(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_my_achievements(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_progress_features(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_progress_features(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_assert_member(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_achievements(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_my_achievements(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_progress_features(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_progress_features(text, jsonb) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION panel_assert_member(text) FROM authenticated;
    GRANT EXECUTE ON FUNCTION panel_achievements(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_my_achievements(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_progress_features(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_progress_features(text, jsonb) TO authenticated;
  END IF;
END;
$$;
