-- Panneau : l'historique conservé d'un membre (changements de pseudo, de nom, d'avatar, arrivées et départs, et les
-- miniatures de ses photos de profil), pour l'ouvrir depuis la liste des comptes peu fiables. Lecture seule.
-- Les miniatures sont rendues en base64 (au plus 8, les plus récentes) : quelques kilo-octets chacune.

CREATE OR REPLACE FUNCTION panel_phaethon_member_history(p_guild_id text, p_member_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_identity jsonb;
  v_avatars jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'kind', e.kind, 'old', e.old_value, 'new', e.new_value, 'at', e.occurred_at
  ) ORDER BY e.occurred_at DESC), '[]'::jsonb) INTO v_identity
  FROM (
    SELECT kind, old_value, new_value, occurred_at FROM identity_event
    WHERE guild_id = p_guild_id AND member_id = p_member_id AND kind <> 'roles'
    ORDER BY occurred_at DESC LIMIT 30
  ) e;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'hash', a.hash, 'at', a.captured_at, 'image', encode(a.image, 'base64')
  ) ORDER BY a.captured_at DESC), '[]'::jsonb) INTO v_avatars
  FROM (
    SELECT hash, captured_at, image FROM phaethon_avatar
    WHERE guild_id = p_guild_id AND member_id = p_member_id
    ORDER BY captured_at DESC LIMIT 8
  ) a;

  RETURN jsonb_build_object('identity', v_identity, 'avatars', v_avatars);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_phaethon_member_history(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_phaethon_member_history(text, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_phaethon_member_history(text, text) TO authenticated;
  END IF;
END;
$$;
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES ('panel_phaethon_member_history', 'moderation', false)
ON CONFLICT (function_name) DO NOTHING;
