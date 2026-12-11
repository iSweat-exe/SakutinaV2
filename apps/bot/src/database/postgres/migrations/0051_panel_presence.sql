-- Panneau : Présence. Combien de temps les membres sont en ligne, absents, ne pas déranger ou hors ligne, jour par jour, et
-- à quoi ils jouent. Lecture seule, réservée aux administrateurs du serveur.
--
-- Les données viennent de `presence_status_daily` et `presence_game_daily` (des secondes cumulées par membre et par jour,
-- jamais le texte d'un statut) : elles n'existent que si le bot tourne avec `TRACK_PRESENCE`. Le panneau n'affiche aucun
-- membre en particulier, seulement des totaux du serveur.

CREATE OR REPLACE FUNCTION panel_presence(p_guild_id text, p_days integer DEFAULT 14) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_days integer := least(greatest(coalesce(p_days, 14), 1), 30);
  v_since date := current_date - (least(greatest(coalesce(p_days, 14), 1), 30) - 1);
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'generated_at', now(),
    'days', v_days,
    'members', (SELECT count(DISTINCT s.member_id) FROM presence_status_daily s WHERE s.guild_id = p_guild_id AND s.day >= v_since),
    'totals', jsonb_build_object(
      'online', coalesce((SELECT sum(s.seconds) FROM presence_status_daily s WHERE s.guild_id = p_guild_id AND s.day >= v_since AND s.status = 'online'), 0),
      'idle', coalesce((SELECT sum(s.seconds) FROM presence_status_daily s WHERE s.guild_id = p_guild_id AND s.day >= v_since AND s.status = 'idle'), 0),
      'dnd', coalesce((SELECT sum(s.seconds) FROM presence_status_daily s WHERE s.guild_id = p_guild_id AND s.day >= v_since AND s.status = 'dnd'), 0),
      'offline', coalesce((SELECT sum(s.seconds) FROM presence_status_daily s WHERE s.guild_id = p_guild_id AND s.day >= v_since AND s.status = 'offline'), 0)
    ),
    'daily', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object('day', r.day, 'online', r.online, 'idle', r.idle, 'dnd', r.dnd, 'offline', r.offline)
        ORDER BY r.day
      )
      FROM (
        SELECT d.day::date AS day,
          coalesce(sum(s.seconds) FILTER (WHERE s.status = 'online'), 0) AS online,
          coalesce(sum(s.seconds) FILTER (WHERE s.status = 'idle'), 0) AS idle,
          coalesce(sum(s.seconds) FILTER (WHERE s.status = 'dnd'), 0) AS dnd,
          coalesce(sum(s.seconds) FILTER (WHERE s.status = 'offline'), 0) AS offline
        FROM generate_series(v_since::timestamp, current_date::timestamp, interval '1 day') AS d(day)
        LEFT JOIN presence_status_daily s ON s.guild_id = p_guild_id AND s.day = d.day::date
        GROUP BY d.day
      ) r
    ), '[]'::jsonb),
    'games', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object('name', g.name, 'kind', g.kind, 'seconds', g.seconds, 'players', g.players)
        ORDER BY g.seconds DESC, g.name
      )
      FROM (
        SELECT p.name, p.kind, sum(p.seconds) AS seconds, count(DISTINCT p.member_id) AS players
        FROM presence_game_daily p
        WHERE p.guild_id = p_guild_id AND p.day >= v_since
        GROUP BY p.name, p.kind
        ORDER BY sum(p.seconds) DESC, p.name
        LIMIT 10
      ) g
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_presence(text, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_presence(text, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_presence(text, integer) TO authenticated;
  END IF;
END;
$$;
