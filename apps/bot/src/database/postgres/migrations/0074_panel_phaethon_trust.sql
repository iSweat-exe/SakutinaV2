-- Phaéthon : score de fiabilité (0 à 100, bas = peu fiable) et profil type de chaque membre, plus l'historique long
-- d'identité (pseudos conservés un an) et les photos de profil réduites (miniatures WebP, 90 jours).
--
-- `phaethon_trust` : calculé par le bot (jamais par le panneau) à partir de métadonnées déjà conservées : âge du compte,
--   ancienneté, changements d'identité, régularité, avertissements. `factors` liste chaque facteur et ses points : un
--   score reste explicable. Remplacé à chaque calcul ; effacé par `/me forget` et au départ du membre.
-- `phaethon_avatar` : une miniature par photo de profil vue (clé = empreinte Discord), pour retrouver d'anciennes photos.
--   Aucune photo n'est lue ailleurs que dans cette table ; purgée à 90 jours, effacée par `/me forget`.

CREATE TABLE IF NOT EXISTS phaethon_trust (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  score integer NOT NULL,
  profile text NOT NULL,
  factors jsonb NOT NULL DEFAULT '[]'::jsonb,
  computed_at timestamptz NOT NULL,
  PRIMARY KEY (guild_id, member_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS phaethon_trust_score_idx ON phaethon_trust (guild_id, score);
--> statement-breakpoint
ALTER TABLE phaethon_trust ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS phaethon_avatar (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  hash text NOT NULL,
  image bytea NOT NULL,
  captured_at timestamptz NOT NULL,
  PRIMARY KEY (guild_id, member_id, hash)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS phaethon_avatar_time_idx ON phaethon_avatar (captured_at);
--> statement-breakpoint
ALTER TABLE phaethon_avatar ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_phaethon_trust(p_guild_id text, p_below integer DEFAULT 25, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_below integer := least(greatest(coalesce(p_below, 25), 1), 101);
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_total integer;
  v_members jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT count(*) INTO v_total
  FROM phaethon_trust t
  JOIN member_profile p ON p.guild_id = t.guild_id AND p.member_id = t.member_id AND p.left_at IS NULL
  WHERE t.guild_id = p_guild_id AND t.score < v_below;

  SELECT coalesce(jsonb_agg(row ORDER BY (row ->> 'score')::integer, row ->> 'member_id'), '[]'::jsonb) INTO v_members
  FROM (
    SELECT jsonb_build_object(
      'member_id', t.member_id,
      'name', p.display_name,
      'avatar', p.avatar,
      'score', t.score,
      'profile', t.profile,
      'factors', t.factors,
      'joined_at', p.joined_at,
      'last_active_at', p.last_active_at
    ) AS row
    FROM phaethon_trust t
    JOIN member_profile p ON p.guild_id = t.guild_id AND p.member_id = t.member_id AND p.left_at IS NULL
    WHERE t.guild_id = p_guild_id AND t.score < v_below
    ORDER BY t.score, t.member_id
    LIMIT v_limit
  ) shown;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'below', v_below,
    'total', v_total,
    'members', v_members
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_phaethon_trust(text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_phaethon_trust(text, integer, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_phaethon_trust(text, integer, integer) TO authenticated;
  END IF;
END;
$$;
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES ('panel_phaethon_trust', 'moderation', false)
ON CONFLICT (function_name) DO NOTHING;
