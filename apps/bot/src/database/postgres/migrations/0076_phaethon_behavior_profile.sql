-- Phaéthon : profil comportemental. `profile` devient le profil principal (douze archétypes mesurés sur huit traits,
-- voir `domain/phaethon/behavior-profile.ts`) ; `secondary` est un second profil quand il est presque aussi marqué,
-- `confidence` (0 à 100) la fiabilité du profil (quantité de données, écart entre les deux premiers) et `traits`
-- les traits mesurés (0 à 1), pour que le panneau montre pourquoi. Écrits par le bot, lus par le panneau.

ALTER TABLE phaethon_trust ADD COLUMN IF NOT EXISTS secondary text;
--> statement-breakpoint
ALTER TABLE phaethon_trust ADD COLUMN IF NOT EXISTS confidence integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE phaethon_trust ADD COLUMN IF NOT EXISTS traits jsonb NOT NULL DEFAULT '{}'::jsonb;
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
      'secondary', t.secondary,
      'confidence', t.confidence,
      'traits', t.traits,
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

  RETURN jsonb_build_object('generated_at', now(), 'below', v_below, 'total', v_total, 'members', v_members);
END;
$$;
--> statement-breakpoint
-- Les profils du serveur : combien de membres par profil principal, et pour chacun les six dont le profil est le plus sûr.
CREATE OR REPLACE FUNCTION panel_phaethon_profiles(p_guild_id text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_counts jsonb;
  v_members jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT coalesce(jsonb_agg(jsonb_build_object('profile', profile, 'count', n) ORDER BY n DESC, profile), '[]'::jsonb) INTO v_counts
  FROM (
    SELECT t.profile, count(*) AS n
    FROM phaethon_trust t
    JOIN member_profile p ON p.guild_id = t.guild_id AND p.member_id = t.member_id AND p.left_at IS NULL
    WHERE t.guild_id = p_guild_id
    GROUP BY t.profile
  ) c;

  SELECT coalesce(jsonb_agg(row), '[]'::jsonb) INTO v_members
  FROM (
    SELECT jsonb_build_object(
      'member_id', member_id,
      'name', display_name,
      'avatar', avatar,
      'score', score,
      'profile', profile,
      'secondary', secondary,
      'confidence', confidence,
      'traits', traits,
      'factors', factors,
      'joined_at', joined_at,
      'last_active_at', last_active_at
    ) AS row
    FROM (
      SELECT t.*, p.display_name, p.avatar, p.joined_at, p.last_active_at,
        row_number() OVER (PARTITION BY t.profile ORDER BY t.confidence DESC, t.member_id) AS rn
      FROM phaethon_trust t
      JOIN member_profile p ON p.guild_id = t.guild_id AND p.member_id = t.member_id AND p.left_at IS NULL
      WHERE t.guild_id = p_guild_id
    ) ranked
    WHERE rn <= 6
    ORDER BY profile, rn
  ) top;

  RETURN jsonb_build_object('generated_at', now(), 'counts', v_counts, 'members', v_members);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_phaethon_profiles(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_phaethon_profiles(text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_phaethon_profiles(text) TO authenticated;
  END IF;
END;
$$;
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES ('panel_phaethon_profiles', 'moderation', false)
ON CONFLICT (function_name) DO NOTHING;
