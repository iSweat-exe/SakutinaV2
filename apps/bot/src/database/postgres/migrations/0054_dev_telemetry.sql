-- Télémétrie du bot pour la page /dev du panneau : erreurs, usage des commandes, tâches de fond, battement de cœur (un par
-- minute) et instantané quotidien de la croissance. Tout est écrit par le bot ; le panneau ne lit que des agrégats, par les
-- fonctions `panel_dev_*` (réservées aux développeurs). Aucune de ces tables ne contient de contenu de message ni
-- d'identifiant de membre : seulement des noms de commandes, des identifiants de serveur et des totaux.
-- Conservation : erreurs et battements 30 jours, usage des commandes 90 jours, croissance sans limite (une ligne par jour).
CREATE TABLE IF NOT EXISTS bot_error (
  id bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL,
  name text NOT NULL,
  guild_id text,
  message text NOT NULL,
  CONSTRAINT bot_error_source CHECK (source IN ('command', 'component', 'event', 'job'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS bot_error_occurred_idx ON bot_error (occurred_at);
--> statement-breakpoint
ALTER TABLE bot_error ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bot_command_stat (
  day date NOT NULL,
  command text NOT NULL,
  ok integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  total_ms bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, command)
);
--> statement-breakpoint
ALTER TABLE bot_command_stat ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bot_job_run (
  job text PRIMARY KEY,
  interval_seconds integer NOT NULL,
  last_started_at timestamptz NOT NULL,
  last_finished_at timestamptz NOT NULL,
  last_duration_ms integer NOT NULL,
  last_ok boolean NOT NULL,
  last_error text,
  runs bigint NOT NULL DEFAULT 0,
  failures bigint NOT NULL DEFAULT 0
);
--> statement-breakpoint
ALTER TABLE bot_job_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bot_heartbeat (
  minute timestamptz PRIMARY KEY,
  ping_ms integer,
  memory_mb integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE bot_heartbeat ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS bot_growth_daily (
  day date PRIMARY KEY,
  guilds integer NOT NULL,
  members integer NOT NULL,
  unique_users integer NOT NULL,
  db_bytes bigint
);
--> statement-breakpoint
ALTER TABLE bot_growth_daily ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_dev_errors() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'total_24h', (SELECT count(*) FROM bot_error WHERE occurred_at >= now() - interval '24 hours'),
    'total_7d', (SELECT count(*) FROM bot_error WHERE occurred_at >= now() - interval '7 days'),
    'groups', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(g) ORDER BY g.count DESC, g.last_at DESC)
        FROM (
          SELECT source, name, message, count(*)::int AS count, max(occurred_at) AS last_at, count(DISTINCT guild_id)::int AS guilds
          FROM bot_error
          WHERE occurred_at >= now() - interval '7 days'
          GROUP BY source, name, message
          ORDER BY count(*) DESC, max(occurred_at) DESC
          LIMIT 20
        ) g
      ),
      '[]'::jsonb
    ),
    'recent', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.occurred_at DESC)
        FROM (SELECT occurred_at, source, name, guild_id, message FROM bot_error ORDER BY occurred_at DESC LIMIT 20) r
      ),
      '[]'::jsonb
    ),
    'per_day', (
      SELECT jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(c.n, 0)) ORDER BY d.day)
      FROM (
        SELECT g::date AS day
        FROM generate_series((now() AT TIME ZONE 'utc')::date - 13, (now() AT TIME ZONE 'utc')::date, interval '1 day') g
      ) d
      LEFT JOIN (
        SELECT (occurred_at AT TIME ZONE 'utc')::date AS day, count(*)::int AS n
        FROM bot_error
        WHERE occurred_at >= now() - interval '15 days'
        GROUP BY 1
      ) c ON c.day = d.day
    )
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_dev_commands() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'commands', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(c) ORDER BY c.ok + c.failed DESC, c.command)
        FROM (
          SELECT
            command,
            sum(ok)::int AS ok,
            sum(failed)::int AS failed,
            CASE WHEN sum(ok + failed) > 0 THEN round(sum(total_ms)::numeric / sum(ok + failed))::int END AS avg_ms,
            max(day) FILTER (WHERE ok + failed > 0) AS last_used
          FROM bot_command_stat
          WHERE day >= (now() AT TIME ZONE 'utc')::date - 29
          GROUP BY command
        ) c
      ),
      '[]'::jsonb
    ),
    'per_day', (
      SELECT jsonb_agg(jsonb_build_object('day', d.day, 'ok', coalesce(s.ok, 0), 'failed', coalesce(s.failed, 0)) ORDER BY d.day)
      FROM (
        SELECT g::date AS day
        FROM generate_series((now() AT TIME ZONE 'utc')::date - 29, (now() AT TIME ZONE 'utc')::date, interval '1 day') g
      ) d
      LEFT JOIN (
        SELECT day, sum(ok)::int AS ok, sum(failed)::int AS failed
        FROM bot_command_stat
        WHERE day >= (now() AT TIME ZONE 'utc')::date - 29
        GROUP BY day
      ) s ON s.day = d.day
    )
  );
END;
$$;
--> statement-breakpoint
-- En retard : la tâche n'a pas fini depuis plus de trois fois son rythme (au moins deux minutes), ou jamais.
CREATE OR REPLACE FUNCTION panel_dev_jobs() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'jobs', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'job', j.job,
            'interval_seconds', j.interval_seconds,
            'last_started_at', j.last_started_at,
            'last_finished_at', j.last_finished_at,
            'last_duration_ms', j.last_duration_ms,
            'last_ok', j.last_ok,
            'last_error', j.last_error,
            'runs', j.runs,
            'failures', j.failures,
            'late', now() - j.last_finished_at > greatest(j.interval_seconds * 3, 120) * interval '1 second'
          )
          ORDER BY j.job
        )
        FROM bot_job_run j
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
-- Disponibilité par jour (UTC) : minutes avec battement / minutes attendues. Une minute sans battement est une minute où le
-- bot ne tournait pas (arrêt, veille de l'offre gratuite, panne). Avant le premier battement, rien n'est attendu.
CREATE OR REPLACE FUNCTION panel_dev_uptime() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_first timestamptz;
  v_last timestamptz;
  v_window_start timestamptz;
  v_beats bigint;
  v_overall numeric;
BEGIN
  PERFORM panel_assert_developer();

  SELECT min(minute), max(minute) INTO v_first, v_last FROM bot_heartbeat;
  v_window_start := greatest(coalesce(v_first, now()), now() - interval '30 days');
  SELECT count(*) INTO v_beats FROM bot_heartbeat WHERE minute >= v_window_start;
  v_overall := CASE
    WHEN v_first IS NULL THEN NULL
    ELSE least(100, round(100.0 * v_beats / greatest(1, floor(extract(epoch FROM now() - v_window_start) / 60) + 1), 2))
  END;

  RETURN jsonb_build_object(
    'first_heartbeat_at', v_first,
    'last_heartbeat_at', v_last,
    'down_now', v_last IS NULL OR now() - v_last > interval '3 minutes',
    'uptime_30d', v_overall,
    'days', (
      SELECT jsonb_agg(
        jsonb_build_object(
          'day', d.day,
          'uptime',
          CASE
            WHEN v_first IS NULL OR (d.day + 1)::timestamp AT TIME ZONE 'utc' <= v_first THEN NULL
            ELSE least(
              100,
              round(
                100.0 * coalesce(b.n, 0)
                / greatest(
                  1,
                  floor(
                    extract(
                      epoch FROM least((d.day + 1)::timestamp AT TIME ZONE 'utc', now()) - greatest(d.day::timestamp AT TIME ZONE 'utc', v_first)
                    ) / 60
                  ) + 1
                ),
                1
              )
            )
          END
        )
        ORDER BY d.day
      )
      FROM (
        SELECT g::date AS day
        FROM generate_series((now() AT TIME ZONE 'utc')::date - 29, (now() AT TIME ZONE 'utc')::date, interval '1 day') g
      ) d
      LEFT JOIN (
        SELECT (minute AT TIME ZONE 'utc')::date AS day, count(*) AS n
        FROM bot_heartbeat
        WHERE minute >= now() - interval '31 days'
        GROUP BY 1
      ) b ON b.day = d.day
    ),
    'gaps', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object('from', t.previous, 'to', t.minute, 'minutes', round(extract(epoch FROM t.minute - t.previous) / 60))
          ORDER BY t.minute DESC
        )
        FROM (
          SELECT minute, lag(minute) OVER (ORDER BY minute) AS previous
          FROM bot_heartbeat
          WHERE minute >= now() - interval '30 days'
        ) t
        WHERE t.previous IS NOT NULL AND t.minute - t.previous > interval '3 minutes'
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_dev_database() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    -- Plan gratuit de Supabase : 500 Mo.
    'limit_bytes', 524288000,
    'last_heartbeat_at', (SELECT max(minute) FROM bot_heartbeat),
    'tables', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(t) ORDER BY t.bytes DESC)
        FROM (
          SELECT c.relname AS name, pg_total_relation_size(c.oid)::bigint AS bytes, greatest(c.reltuples, coalesce(st.n_live_tup, 0), 0)::bigint AS rows
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          LEFT JOIN pg_stat_user_tables st ON st.relid = c.oid
          WHERE n.nspname = 'public' AND c.relkind = 'r'
          ORDER BY pg_total_relation_size(c.oid) DESC
          LIMIT 15
        ) t
      ),
      '[]'::jsonb
    ),
    'history', coalesce(
      (
        SELECT jsonb_agg(jsonb_build_object('day', h.day, 'bytes', h.db_bytes) ORDER BY h.day)
        FROM (SELECT day, db_bytes FROM bot_growth_daily WHERE db_bytes IS NOT NULL ORDER BY day DESC LIMIT 60) h
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_dev_growth() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'days', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object('day', h.day, 'guilds', h.guilds, 'members', h.members, 'unique_users', h.unique_users)
          ORDER BY h.day
        )
        FROM (SELECT * FROM bot_growth_daily ORDER BY day DESC LIMIT 180) h
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
-- Taille des serveurs (petit : moins de 100 membres ; moyen : 100 à 999 ; grand : 1 000 et plus) et serveurs sans activité
-- depuis 14 jours. L'activité n'est gardée que 30 jours : « jamais » veut dire « rien dans les 30 derniers jours ».
CREATE OR REPLACE FUNCTION panel_dev_guilds() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN (
    WITH last_activity AS (
      SELECT guild_id, max(day) AS day FROM activity_daily GROUP BY guild_id
    ),
    listed AS (
      SELECT g.guild_id, g.name, g.icon, g.member_count, g.joined_at, a.day AS last_active
      FROM bot_guild g
      LEFT JOIN last_activity a ON a.guild_id = g.guild_id
    )
    SELECT jsonb_build_object(
      'small', jsonb_build_object(
        'guilds', count(*) FILTER (WHERE member_count < 100),
        'members', coalesce(sum(member_count) FILTER (WHERE member_count < 100), 0)
      ),
      'medium', jsonb_build_object(
        'guilds', count(*) FILTER (WHERE member_count >= 100 AND member_count < 1000),
        'members', coalesce(sum(member_count) FILTER (WHERE member_count >= 100 AND member_count < 1000), 0)
      ),
      'large', jsonb_build_object(
        'guilds', count(*) FILTER (WHERE member_count >= 1000),
        'members', coalesce(sum(member_count) FILTER (WHERE member_count >= 1000), 0)
      ),
      'inactive_count', count(*) FILTER (WHERE last_active IS NULL OR last_active < (now() AT TIME ZONE 'utc')::date - 14),
      'largest', coalesce(
        (
          SELECT jsonb_agg(
            jsonb_build_object('id', l.guild_id, 'name', l.name, 'icon', l.icon, 'member_count', l.member_count, 'last_active', l.last_active)
            ORDER BY l.member_count DESC
          )
          FROM (SELECT * FROM listed ORDER BY member_count DESC LIMIT 10) l
        ),
        '[]'::jsonb
      ),
      'inactive', coalesce(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', i.guild_id, 'name', i.name, 'icon', i.icon, 'member_count', i.member_count,
              'joined_at', i.joined_at, 'last_active', i.last_active
            )
            ORDER BY i.last_active ASC NULLS FIRST, i.member_count DESC
          )
          FROM (
            SELECT * FROM listed
            WHERE last_active IS NULL OR last_active < (now() AT TIME ZONE 'utc')::date - 14
            ORDER BY last_active ASC NULLS FIRST, member_count DESC
            LIMIT 15
          ) i
        ),
        '[]'::jsonb
      )
    )
    FROM listed
  );
END;
$$;
--> statement-breakpoint
-- La vue d'ensemble signale aussi ce qui demande attention : erreurs des dernières 24 h, tâches en retard, taille de la base.
CREATE OR REPLACE FUNCTION panel_dev_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'guilds', (SELECT count(*) FROM bot_guild),
    'guilds_joined_7d', (SELECT count(*) FROM bot_guild WHERE joined_at >= now() - interval '7 days'),
    'members', (SELECT coalesce(sum(member_count), 0) FROM bot_guild),
    'humans', (SELECT coalesce(sum(human_count), 0) FROM bot_guild),
    'unique_users', (SELECT count(DISTINCT member_id) FROM member_profile WHERE left_at IS NULL),
    'developers', (SELECT count(*) FROM bot_developer),
    'developers_synced_at', (SELECT max(synced_at) FROM bot_developer),
    'latest_version', (SELECT version FROM changelog_entry ORDER BY released_on DESC, sort ASC LIMIT 1),
    'errors_24h', (SELECT count(*) FROM bot_error WHERE occurred_at >= now() - interval '24 hours'),
    'jobs_late', (
      SELECT count(*) FROM bot_job_run WHERE now() - last_finished_at > greatest(interval_seconds * 3, 120) * interval '1 second'
    ),
    'db_bytes', pg_database_size(current_database()),
    'last_heartbeat_at', (SELECT max(minute) FROM bot_heartbeat),
    'recent_guilds', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object('id', g.guild_id, 'name', g.name, 'icon', g.icon, 'member_count', g.member_count, 'joined_at', g.joined_at)
          ORDER BY g.joined_at DESC
        )
        FROM (SELECT * FROM bot_guild ORDER BY joined_at DESC LIMIT 10) g
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_errors() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_commands() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_jobs() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_uptime() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_database() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_growth() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_guilds() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_dev_errors() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_commands() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_jobs() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_uptime() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_database() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_growth() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_guilds() FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_errors() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_commands() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_jobs() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_uptime() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_database() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_growth() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_guilds() TO authenticated;
  END IF;
END;
$$;
