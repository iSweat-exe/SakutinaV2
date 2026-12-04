-- Événements aléatoires du bot (pluie de pièces, pluie d'XP, défi de calcul, pendu) et points d'expérience.
-- Réglés depuis le panneau (`panel_set_random_events`), lus par le bot ; COUPÉS par défaut.
--
-- - `random_event_settings` : interrupteur, salon, délai moyen entre deux événements, genres autorisés, gains. Les pièces
--                             d'un gain viennent du budget des salaires du jour (réserve) : aucune pièce n'est créée.
-- - `member_xp`             : le score d'expérience d'un membre sur un serveur. Aucun contenu de message ; effacé par
--                             `/me forget`. Un événement en cours n'est jamais écrit en base (mémoire du bot).

CREATE TABLE IF NOT EXISTS random_event_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  channel_id text,
  interval_minutes integer NOT NULL DEFAULT 60,
  kinds text[] NOT NULL DEFAULT ARRAY['money_drop', 'xp_drop', 'math', 'hangman']::text[],
  money_reward integer NOT NULL DEFAULT 100,
  xp_reward integer NOT NULL DEFAULT 50,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT random_event_interval CHECK (interval_minutes BETWEEN 15 AND 1440),
  CONSTRAINT random_event_money CHECK (money_reward BETWEEN 10 AND 5000),
  CONSTRAINT random_event_xp CHECK (xp_reward BETWEEN 10 AND 500),
  CONSTRAINT random_event_kinds CHECK (kinds <@ ARRAY['hangman', 'math', 'money_drop', 'xp_drop']::text[])
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS member_xp (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  xp integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id),
  CONSTRAINT member_xp_range CHECK (xp BETWEEN 0 AND 1000000000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS member_xp_rank_idx ON member_xp (guild_id, xp DESC);
--> statement-breakpoint
ALTER TABLE random_event_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE member_xp ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Réglages des événements d'un serveur, les salons où le bot écrit (pour choisir le salon) et le nombre de membres qui
-- ont de l'XP. Sans réglage : tout coupé, valeurs par défaut.
CREATE OR REPLACE FUNCTION panel_random_events(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v random_event_settings%ROWTYPE;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO v FROM random_event_settings s WHERE s.guild_id = p_guild_id;

  RETURN jsonb_build_object(
    'enabled', coalesce(v.enabled, false),
    'channel_id', v.channel_id,
    'interval_minutes', coalesce(v.interval_minutes, 60),
    'kinds', coalesce(to_jsonb(ARRAY(SELECT k FROM unnest(coalesce(v.kinds, ARRAY['hangman', 'math', 'money_drop', 'xp_drop']::text[])) AS k ORDER BY k)), '[]'::jsonb),
    'money_reward', coalesce(v.money_reward, 100),
    'xp_reward', coalesce(v.xp_reward, 50),
    'xp_members', (SELECT count(*) FROM member_xp x WHERE x.guild_id = p_guild_id AND x.xp > 0),
    'text_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_channel c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Règle les événements : salon (parmi ceux où le bot écrit), délai moyen (15 à 1 440 minutes), genres autorisés, gains
-- (10 à 5 000 pièces, 10 à 500 XP). Ouverts, ils exigent un salon et au moins un genre. Journalisé avec son auteur.
CREATE OR REPLACE FUNCTION panel_set_random_events(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_channel_id text DEFAULT NULL,
  p_interval_minutes integer DEFAULT NULL,
  p_kinds text[] DEFAULT NULL,
  p_money_reward integer DEFAULT NULL,
  p_xp_reward integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_kinds text[];
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NULL OR p_kinds IS NULL OR array_position(p_kinds, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  IF NOT (p_kinds <@ ARRAY['hangman', 'math', 'money_drop', 'xp_drop']::text[]) THEN
    RAISE EXCEPTION 'invalid kind' USING ERRCODE = '22023';
  END IF;

  IF p_interval_minutes IS NULL OR p_interval_minutes NOT BETWEEN 15 AND 1440 THEN
    RAISE EXCEPTION 'invalid interval' USING ERRCODE = '22023';
  END IF;

  IF p_money_reward IS NULL OR p_money_reward NOT BETWEEN 10 AND 5000 THEN
    RAISE EXCEPTION 'invalid money reward' USING ERRCODE = '22023';
  END IF;

  IF p_xp_reward IS NULL OR p_xp_reward NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'invalid xp reward' USING ERRCODE = '22023';
  END IF;

  IF p_channel_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = p_channel_id) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND p_channel_id IS NULL THEN
    RAISE EXCEPTION 'channel required' USING ERRCODE = '22023';
  END IF;

  v_kinds := ARRAY(SELECT DISTINCT k FROM unnest(p_kinds) AS k ORDER BY k);

  IF p_enabled AND cardinality(v_kinds) = 0 THEN
    RAISE EXCEPTION 'nothing to run' USING ERRCODE = '22023';
  END IF;

  INSERT INTO random_event_settings (guild_id, enabled, channel_id, interval_minutes, kinds, money_reward, xp_reward, updated_at)
  VALUES (p_guild_id, p_enabled, p_channel_id, p_interval_minutes, v_kinds, p_money_reward, p_xp_reward, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    channel_id = EXCLUDED.channel_id,
    interval_minutes = EXCLUDED.interval_minutes,
    kinds = EXCLUDED.kinds,
    money_reward = EXCLUDED.money_reward,
    xp_reward = EXCLUDED.xp_reward,
    updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.random_events', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_strip_nulls(jsonb_build_object('enabled', p_enabled, 'channel', p_channel_id, 'intervalMinutes', p_interval_minutes,
                                               'kinds', to_jsonb(v_kinds), 'moneyReward', p_money_reward, 'xpReward', p_xp_reward, 'source', 'panel')));

  RETURN panel_random_events(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_random_events(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_random_events(text, boolean, text, integer, text[], integer, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_random_events(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_random_events(text, boolean, text, integer, text[], integer, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_random_events(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_random_events(text, boolean, text, integer, text[], integer, integer) TO authenticated;
  END IF;
END;
$$;
