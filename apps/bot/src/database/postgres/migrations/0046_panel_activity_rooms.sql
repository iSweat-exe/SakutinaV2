-- Panneau : salons de l'Activity ouverts en ce moment (jeu, phase, présents). Lecture seule, réservée aux administrateurs du serveur.
-- Le panneau n'a aucun accès direct aux tables : cette fonction est sa seule porte d'entrée.
-- Garde-fous vérifiés par test/database/postgres/panel-functions.test.ts : SECURITY DEFINER avec search_path
-- fixé, première instruction = PERFORM panel_assert_admin, EXECUTE retiré à PUBLIC.

CREATE OR REPLACE FUNCTION panel_activity_rooms(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'generated_at', now(),
    'rooms', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'channel_id', r.channel_id,
        'game', r.game,
        'phase', r.phase,
        'members', r.members,
        'players', r.players,
        'spectators', r.spectators,
        'opened_at', r.opened_at
      ) ORDER BY r.opened_at)
      FROM activity_room r
      -- The bot refreshes its rows every few seconds: an older row belongs to a bot that is gone.
      WHERE r.guild_id = p_guild_id AND r.updated_at > now() - interval '90 seconds'
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_activity_rooms(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_activity_rooms(text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_activity_rooms(text) TO authenticated;
  END IF;
END;
$$;
