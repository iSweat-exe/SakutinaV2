-- Panneau : activité par période (24 h, 7 j, 30 j) avec la période précédente, pour les tendances. Lecture seule,
-- réservée aux administrateurs du serveur. Le panneau n'a aucun accès direct aux tables : cette fonction est sa seule porte d'entrée.
-- 24 h : 24 points horaires ; 7 j et 30 j : un point par jour UTC (le jour en cours compris). `previous` somme la période
-- de même durée qui précède, de quoi afficher « +12 % ». L'activité est conservée 30 jours : au-delà, `previous` est partiel.
-- Garde-fous vérifiés par test/database/postgres/panel-functions.test.ts : SECURITY DEFINER avec search_path
-- fixé, première instruction = PERFORM panel_assert_admin, EXECUTE retiré à PUBLIC.

CREATE OR REPLACE FUNCTION panel_activity_trend(p_guild_id text, p_days integer DEFAULT 7) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_hour timestamp := date_trunc('hour', now() AT TIME ZONE 'utc');
  v_unit interval;
  v_count integer;
  v_end timestamp;
  v_start timestamp;
  v_buckets jsonb;
  v_prev_messages bigint;
  v_prev_voice bigint;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_days NOT IN (1, 7, 30) THEN
    RAISE EXCEPTION 'p_days must be 1, 7 or 30' USING ERRCODE = '22023';
  END IF;

  IF p_days = 1 THEN
    v_unit := interval '1 hour';
    v_count := 24;
    v_end := v_hour;
  ELSE
    v_unit := interval '1 day';
    v_count := p_days;
    v_end := date_trunc('day', v_hour);
  END IF;
  v_start := v_end - (v_count - 1) * v_unit;

  -- Une ligne d'activity_hourly vaut une heure UTC (jour + heure) ; on regroupe par pas de la période.
  SELECT jsonb_agg(
    jsonb_build_object(
      'at', to_char(s.slot, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'messages', coalesce(a.messages, 0),
      'voice_minutes', round(coalesce(a.voice_seconds, 0) / 60.0)::int
    ) ORDER BY s.slot
  )
  INTO v_buckets
  FROM generate_series(v_start, v_end, v_unit) AS s(slot)
  LEFT JOIN LATERAL (
    SELECT sum(h.messages)::bigint AS messages, sum(h.voice_seconds)::bigint AS voice_seconds
    FROM activity_hourly h
    WHERE h.guild_id = p_guild_id
      AND (h.day + make_interval(hours => h.hour::int)) >= s.slot
      AND (h.day + make_interval(hours => h.hour::int)) < s.slot + v_unit
  ) a ON true;

  SELECT coalesce(sum(h.messages), 0), coalesce(sum(h.voice_seconds), 0) / 60
  INTO v_prev_messages, v_prev_voice
  FROM activity_hourly h
  WHERE h.guild_id = p_guild_id
    AND (h.day + make_interval(hours => h.hour::int)) >= v_start - v_count * v_unit
    AND (h.day + make_interval(hours => h.hour::int)) < v_start;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'days', p_days,
    'buckets', v_buckets,
    'previous', jsonb_build_object('messages', v_prev_messages, 'voice_minutes', round(v_prev_voice)::bigint)
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_activity_trend(text, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_activity_trend(text, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_activity_trend(text, integer) TO authenticated;
  END IF;
END;
$$;
