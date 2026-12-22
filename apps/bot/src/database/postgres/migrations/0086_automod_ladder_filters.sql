-- Auto-moderation: per-rule settings, custom regex filters, sanction ladder and offences.
--
-- guild_settings.automod_rules: per rule, action ("delete" or "ladder"), threshold, exempt roles and channels; a missing
--   rule keeps its defaults. automod_ladder NULL = default ladder (warn, then mute; never a ban).
-- automod_filter: the server's own patterns. Only the Rust `regex` engine (linear time) ever evaluates them; `error` is
--   written by the bot when it cannot compile a pattern.
-- automod_offence: one row per handled message, without its content; purged after 30 days and by /me forget.
-- automod_daily: messages checked per day, written in batches.

ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_rules jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_ladder jsonb;
--> statement-breakpoint
ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_window_hours integer NOT NULL DEFAULT 168;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS automod_filter (
  id serial PRIMARY KEY,
  guild_id text NOT NULL,
  name text NOT NULL,
  pattern text NOT NULL,
  channel_mode text NOT NULL DEFAULT 'all',
  channel_ids text[] NOT NULL DEFAULT '{}',
  role_mode text NOT NULL DEFAULT 'all',
  role_ids text[] NOT NULL DEFAULT '{}',
  action text NOT NULL DEFAULT 'ladder',
  enabled boolean NOT NULL DEFAULT true,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT automod_filter_channel_mode CHECK (channel_mode IN ('all', 'only', 'except')),
  CONSTRAINT automod_filter_role_mode CHECK (role_mode IN ('all', 'only', 'except')),
  CONSTRAINT automod_filter_action CHECK (action IN ('delete', 'ladder'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automod_filter_guild_idx ON automod_filter (guild_id);
--> statement-breakpoint
ALTER TABLE automod_filter ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS automod_offence (
  id serial PRIMARY KEY,
  guild_id text NOT NULL,
  member_id text NOT NULL,
  rule text NOT NULL,
  filter_id integer,
  channel_id text NOT NULL,
  outcome text NOT NULL,
  minutes integer,
  ladder boolean NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT automod_offence_outcome CHECK (outcome IN ('deleted', 'warned', 'muted', 'banned'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automod_offence_member_idx ON automod_offence (guild_id, member_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automod_offence_guild_idx ON automod_offence (guild_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automod_offence_age_idx ON automod_offence (created_at);
--> statement-breakpoint
ALTER TABLE automod_offence ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS automod_daily (
  guild_id text NOT NULL,
  day date NOT NULL,
  checked integer NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day)
);
--> statement-breakpoint
ALTER TABLE automod_daily ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The ladder in force. Unset: 1 offence warns, 3 mute for the server's mute length, 5 mute for 24 h. No ban step unless
-- an administrator adds one.
CREATE OR REPLACE FUNCTION automod_ladder_of(p_guild_id text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(
    (SELECT s.automod_ladder FROM guild_settings s WHERE s.guild_id = p_guild_id),
    jsonb_build_array(
      jsonb_build_object('at', 1, 'action', 'warn', 'minutes', NULL),
      jsonb_build_object('at', 3, 'action', 'mute', 'minutes',
        coalesce((SELECT s.default_mute_minutes FROM guild_settings s WHERE s.guild_id = p_guild_id), 60)),
      jsonb_build_object('at', 5, 'action', 'mute', 'minutes', 1440)
    )
  );
$$;
--> statement-breakpoint
-- "Mute length" on the Moderation page is the duration of the ladder's first mute step.
CREATE OR REPLACE FUNCTION panel_automod_json(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'spam', coalesce(s.automod_spam, false),
    'links', coalesce(s.automod_links, false),
    'words', coalesce(s.automod_words, false),
    'mentions', coalesce(s.automod_mentions, false),
    'banned_words', to_jsonb(coalesce(s.banned_words, '{}'::text[])),
    'mute_minutes', coalesce(
      (SELECT (e.step ->> 'minutes')::integer FROM jsonb_array_elements(s.automod_ladder) WITH ORDINALITY AS e(step, n)
       WHERE e.step ->> 'action' = 'mute' ORDER BY e.n LIMIT 1),
      s.default_mute_minutes, 60)
  )
  INTO v_result
  FROM (SELECT 1) AS one
  LEFT JOIN guild_settings s ON s.guild_id = p_guild_id;

  RETURN v_result;
END;
$$;
--> statement-breakpoint
-- As in 0012, and the mute length is also written to the first mute step of a stored ladder.
CREATE OR REPLACE FUNCTION panel_set_automod(
  p_guild_id text,
  p_spam boolean DEFAULT NULL,
  p_links boolean DEFAULT NULL,
  p_words boolean DEFAULT NULL,
  p_mentions boolean DEFAULT NULL,
  p_banned_words text[] DEFAULT NULL,
  p_mute_minutes integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_words text[];
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_mute_minutes IS NOT NULL AND p_mute_minutes NOT BETWEEN 1 AND 40320 THEN
    RAISE EXCEPTION 'invalid mute duration' USING ERRCODE = '22023';
  END IF;

  IF p_banned_words IS NOT NULL THEN
    SELECT coalesce(array_agg(DISTINCT w ORDER BY w), '{}'::text[])
    INTO v_words
    FROM (SELECT lower(btrim(x)) AS w FROM unnest(p_banned_words) AS x) t
    WHERE w <> '';

    IF cardinality(v_words) > 100 OR EXISTS (SELECT 1 FROM unnest(v_words) AS w WHERE char_length(w) > 32) THEN
      RAISE EXCEPTION 'invalid banned words' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_spam IS NOT NULL OR p_links IS NOT NULL OR p_words IS NOT NULL OR p_mentions IS NOT NULL
     OR v_words IS NOT NULL OR p_mute_minutes IS NOT NULL THEN
    INSERT INTO guild_settings (guild_id, automod_spam, automod_links, automod_words, automod_mentions, banned_words, default_mute_minutes)
    VALUES (
      p_guild_id,
      coalesce(p_spam, false),
      coalesce(p_links, false),
      coalesce(p_words, false),
      coalesce(p_mentions, false),
      coalesce(v_words, '{}'::text[]),
      coalesce(p_mute_minutes, 60)
    )
    ON CONFLICT (guild_id) DO UPDATE SET
      automod_spam = coalesce(p_spam, guild_settings.automod_spam),
      automod_links = coalesce(p_links, guild_settings.automod_links),
      automod_words = coalesce(p_words, guild_settings.automod_words),
      automod_mentions = coalesce(p_mentions, guild_settings.automod_mentions),
      banned_words = coalesce(v_words, guild_settings.banned_words),
      default_mute_minutes = coalesce(p_mute_minutes, guild_settings.default_mute_minutes),
      updated_at = now();

    IF p_mute_minutes IS NOT NULL THEN
      UPDATE guild_settings s SET automod_ladder = (
        SELECT jsonb_agg(
          CASE WHEN e.n = f.n THEN jsonb_set(e.step, '{minutes}', to_jsonb(p_mute_minutes)) ELSE e.step END ORDER BY e.n)
        FROM jsonb_array_elements(s.automod_ladder) WITH ORDINALITY AS e(step, n)
        CROSS JOIN (
          SELECT min(x.n) AS n FROM jsonb_array_elements(s.automod_ladder) WITH ORDINALITY AS x(step, n) WHERE x.step ->> 'action' = 'mute'
        ) f
      )
      WHERE s.guild_id = p_guild_id AND jsonb_array_length(coalesce(s.automod_ladder, '[]'::jsonb)) > 0;
    END IF;

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (
      gen_random_uuid(),
      'settings.automod',
      p_guild_id,
      now(),
      panel_caller_discord_id(),
      NULL,
      jsonb_strip_nulls(jsonb_build_object(
        'spam', p_spam,
        'links', p_links,
        'words', p_words,
        'mentions', p_mentions,
        'banned_words_count', cardinality(v_words),
        'mute_minutes', p_mute_minutes,
        'source', 'panel'
      ))
    );
  END IF;

  RETURN panel_automod_json(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Everything the Auto-Mod page shows.
CREATE OR REPLACE FUNCTION panel_automod(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s guild_settings;
  v_rules jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO s FROM guild_settings WHERE guild_id = p_guild_id;

  SELECT jsonb_object_agg(r.key, jsonb_build_object(
    'enabled', coalesce(r.enabled, false),
    'action', coalesce(s.automod_rules -> r.key ->> 'action', r.action),
    'threshold', coalesce((s.automod_rules -> r.key ->> 'threshold')::integer, r.threshold),
    'exempt_role_ids', coalesce(s.automod_rules -> r.key -> 'exempt_role_ids', '[]'::jsonb),
    'exempt_channel_ids', coalesce(s.automod_rules -> r.key -> 'exempt_channel_ids', '[]'::jsonb),
    'hits', (SELECT count(*) FROM automod_offence o
             WHERE o.guild_id = p_guild_id AND o.rule = r.key AND o.created_at > now() - interval '7 days')
  ))
  INTO v_rules
  FROM (VALUES
    ('spam', s.automod_spam, 'ladder', 5),
    ('invites', s.automod_invites, 'delete', NULL::integer),
    ('links', s.automod_links, 'delete', NULL),
    ('caps', s.automod_caps, 'delete', 70),
    ('mentions', s.automod_mentions, 'ladder', 5),
    ('words', s.automod_words, 'delete', NULL)
  ) AS r(key, enabled, action, threshold);

  RETURN jsonb_build_object(
    'generated_at', now(),
    'rules', v_rules,
    'filters', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', f.id, 'name', f.name, 'pattern', f.pattern, 'channel_mode', f.channel_mode, 'channel_ids', to_jsonb(f.channel_ids),
        'role_mode', f.role_mode, 'role_ids', to_jsonb(f.role_ids), 'action', f.action, 'enabled', f.enabled, 'error', f.error,
        'hits', (SELECT count(*) FROM automod_offence o
                 WHERE o.guild_id = p_guild_id AND o.filter_id = f.id AND o.created_at > now() - interval '7 days')
      ) ORDER BY f.id)
      FROM automod_filter f WHERE f.guild_id = p_guild_id
    ), '[]'::jsonb),
    'ladder', automod_ladder_of(p_guild_id),
    'window_hours', coalesce(s.automod_window_hours, 168),
    'actions_7d', (SELECT count(*) FROM automod_offence o WHERE o.guild_id = p_guild_id AND o.created_at > now() - interval '7 days'),
    'checked_7d', (SELECT coalesce(sum(d.checked), 0) FROM automod_daily d
                   WHERE d.guild_id = p_guild_id AND d.day > (now() AT TIME ZONE 'utc')::date - 7),
    'recent', coalesce((
      SELECT jsonb_agg(x.item ORDER BY x.created_at DESC, x.id DESC)
      FROM (
        SELECT o.id, o.created_at, jsonb_build_object(
          'member_id', o.member_id, 'name', p.display_name, 'avatar', p.avatar, 'rule', o.rule, 'filter_name', f.name,
          'channel_name', c.name, 'outcome', o.outcome, 'minutes', o.minutes, 'created_at', o.created_at
        ) AS item
        FROM automod_offence o
        LEFT JOIN member_profile p ON p.guild_id = o.guild_id AND p.member_id = o.member_id
        LEFT JOIN automod_filter f ON f.id = o.filter_id AND f.guild_id = o.guild_id
        LEFT JOIN guild_channel c ON c.guild_id = o.guild_id AND c.channel_id = o.channel_id
        WHERE o.guild_id = p_guild_id
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT 5
      ) x
    ), '[]'::jsonb),
    'exempt_role_ids', to_jsonb(coalesce(s.automod_exempt_role_ids, '{}'::text[])),
    'log_channel_id', s.automod_log_channel_id
  ) || tools_directory(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Ids of the list that still exist. A deleted role or channel is dropped so that it never blocks saving the rest.
CREATE OR REPLACE FUNCTION automod_known_ids(p_guild_id text, p_value jsonb, p_kind text) RETURNS text[]
LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_ids text[];
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'array' OR jsonb_array_length(p_value) > 50 THEN
    RAISE EXCEPTION 'invalid list' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(array_agg(DISTINCT x.id), '{}'::text[]) INTO v_ids
  FROM jsonb_array_elements_text(p_value) AS x(id)
  WHERE (p_kind = 'role' AND EXISTS (SELECT 1 FROM guild_role r WHERE r.guild_id = p_guild_id AND r.role_id = x.id))
     OR (p_kind = 'channel' AND EXISTS (SELECT 1 FROM guild_channel c WHERE c.guild_id = p_guild_id AND c.channel_id = x.id));

  RETURN v_ids;
END;
$$;
--> statement-breakpoint
-- Partial change of one rule: enabled, action, threshold, exempt_role_ids, exempt_channel_ids.
CREATE OR REPLACE FUNCTION panel_set_automod_rule(p_guild_id text, p_rule text DEFAULT NULL, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_patch jsonb := '{}'::jsonb;
  v_enabled boolean;
  v_threshold integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_rule IS NULL OR p_rule NOT IN ('spam', 'invites', 'links', 'caps', 'mentions', 'words')
     OR p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid rule' USING ERRCODE = '22023';
  END IF;

  IF p_settings ? 'enabled' THEN
    v_enabled := tools_bool(p_settings -> 'enabled');
  END IF;

  IF p_settings ? 'action' THEN
    IF coalesce(p_settings ->> 'action', '') NOT IN ('delete', 'ladder') THEN
      RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
    END IF;

    v_patch := v_patch || jsonb_build_object('action', p_settings ->> 'action');
  END IF;

  IF p_settings ? 'threshold' THEN
    IF p_rule = 'spam' THEN
      v_threshold := tools_int(p_settings -> 'threshold', 2, 15);
    ELSIF p_rule = 'caps' THEN
      v_threshold := tools_int(p_settings -> 'threshold', 30, 100);
    ELSIF p_rule = 'mentions' THEN
      v_threshold := tools_int(p_settings -> 'threshold', 2, 20);
    ELSE
      RAISE EXCEPTION 'invalid threshold' USING ERRCODE = '22023';
    END IF;

    v_patch := v_patch || jsonb_build_object('threshold', v_threshold);
  END IF;

  IF p_settings ? 'exempt_role_ids' THEN
    v_patch := v_patch || jsonb_build_object('exempt_role_ids', to_jsonb(automod_known_ids(p_guild_id, p_settings -> 'exempt_role_ids', 'role')));
  END IF;

  IF p_settings ? 'exempt_channel_ids' THEN
    v_patch := v_patch || jsonb_build_object('exempt_channel_ids', to_jsonb(automod_known_ids(p_guild_id, p_settings -> 'exempt_channel_ids', 'channel')));
  END IF;

  INSERT INTO guild_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

  UPDATE guild_settings SET
    automod_spam = CASE WHEN p_rule = 'spam' THEN coalesce(v_enabled, automod_spam) ELSE automod_spam END,
    automod_invites = CASE WHEN p_rule = 'invites' THEN coalesce(v_enabled, automod_invites) ELSE automod_invites END,
    automod_links = CASE WHEN p_rule = 'links' THEN coalesce(v_enabled, automod_links) ELSE automod_links END,
    automod_caps = CASE WHEN p_rule = 'caps' THEN coalesce(v_enabled, automod_caps) ELSE automod_caps END,
    automod_mentions = CASE WHEN p_rule = 'mentions' THEN coalesce(v_enabled, automod_mentions) ELSE automod_mentions END,
    automod_words = CASE WHEN p_rule = 'words' THEN coalesce(v_enabled, automod_words) ELSE automod_words END,
    automod_rules = CASE WHEN v_patch = '{}'::jsonb THEN automod_rules
      ELSE jsonb_set(automod_rules, ARRAY[p_rule], coalesce(automod_rules -> p_rule, '{}'::jsonb) || v_patch) END,
    updated_at = now()
  WHERE guild_id = p_guild_id;

  PERFORM tools_audit(p_guild_id, 'settings.automod', jsonb_build_object('rule', p_rule, 'enabled', v_enabled) || (v_patch - 'exempt_role_ids' - 'exempt_channel_ids'));

  RETURN panel_automod(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Replaces the ladder (up to 10 steps, strictly increasing thresholds) and its window (24 h, 7 d or 30 d).
CREATE OR REPLACE FUNCTION panel_set_automod_ladder(p_guild_id text, p_steps jsonb DEFAULT NULL, p_window_hours integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_step jsonb;
  v_steps jsonb := '[]'::jsonb;
  v_at integer;
  v_previous integer := 0;
  v_action text;
  v_minutes integer;
  v_first_mute integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_steps IS NULL OR jsonb_typeof(p_steps) <> 'array' OR jsonb_array_length(p_steps) > 10
     OR p_window_hours IS NULL OR p_window_hours NOT IN (24, 168, 720) THEN
    RAISE EXCEPTION 'invalid ladder' USING ERRCODE = '22023';
  END IF;

  FOR v_step IN SELECT value FROM jsonb_array_elements(p_steps) LOOP
    v_at := tools_int(v_step -> 'at', 1, 50);
    v_action := v_step ->> 'action';
    v_minutes := NULL;

    IF v_at <= v_previous OR v_action IS NULL OR v_action NOT IN ('warn', 'mute', 'ban') THEN
      RAISE EXCEPTION 'invalid step' USING ERRCODE = '22023';
    END IF;

    IF v_action = 'mute' THEN
      v_minutes := tools_int(v_step -> 'minutes', 1, 40320);
      v_first_mute := coalesce(v_first_mute, v_minutes);
    ELSIF v_action = 'ban' AND jsonb_typeof(v_step -> 'minutes') IS DISTINCT FROM 'null' THEN
      v_minutes := tools_int(v_step -> 'minutes', 1, 525600);
    END IF;

    v_previous := v_at;
    v_steps := v_steps || jsonb_build_array(jsonb_build_object('at', v_at, 'action', v_action, 'minutes', v_minutes));
  END LOOP;

  INSERT INTO guild_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

  UPDATE guild_settings SET
    automod_ladder = v_steps,
    automod_window_hours = p_window_hours,
    default_mute_minutes = coalesce(v_first_mute, default_mute_minutes),
    updated_at = now()
  WHERE guild_id = p_guild_id;

  PERFORM tools_audit(p_guild_id, 'settings.automod', jsonb_build_object('ladder_steps', jsonb_array_length(v_steps), 'window_hours', p_window_hours));

  RETURN panel_automod(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Creates (no `id`) or replaces a filter, at most 25 per server. The bot checks the pattern and writes `error`.
CREATE OR REPLACE FUNCTION panel_save_automod_filter(p_guild_id text, p_filter jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id integer;
  v_name text;
  v_pattern text;
  v_channel_mode text;
  v_role_mode text;
  v_action text;
  v_enabled boolean;
  v_channels text[];
  v_roles text[];
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_filter IS NULL OR jsonb_typeof(p_filter) <> 'object' THEN
    RAISE EXCEPTION 'invalid filter' USING ERRCODE = '22023';
  END IF;

  v_name := btrim(coalesce(p_filter ->> 'name', ''));
  v_pattern := coalesce(p_filter ->> 'pattern', '');
  v_channel_mode := p_filter ->> 'channel_mode';
  v_role_mode := p_filter ->> 'role_mode';
  v_action := p_filter ->> 'action';
  v_enabled := tools_bool(p_filter -> 'enabled');

  IF char_length(v_name) NOT BETWEEN 1 AND 40 OR v_name ~ '[[:cntrl:]]'
     OR char_length(v_pattern) NOT BETWEEN 1 AND 500 OR v_pattern ~ '[[:cntrl:]]'
     OR v_channel_mode IS NULL OR v_channel_mode NOT IN ('all', 'only', 'except')
     OR v_role_mode IS NULL OR v_role_mode NOT IN ('all', 'only', 'except')
     OR v_action IS NULL OR v_action NOT IN ('delete', 'ladder') THEN
    RAISE EXCEPTION 'invalid filter' USING ERRCODE = '22023';
  END IF;

  v_channels := automod_known_ids(p_guild_id, p_filter -> 'channel_ids', 'channel');
  v_roles := automod_known_ids(p_guild_id, p_filter -> 'role_ids', 'role');

  -- An "only" list whose entries are all gone must not be saved as if it still targeted something.
  IF (v_channel_mode = 'only' AND cardinality(v_channels) = 0) OR (v_role_mode = 'only' AND cardinality(v_roles) = 0) THEN
    RAISE EXCEPTION 'invalid filter scope' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_filter -> 'id') = 'number' THEN
    UPDATE automod_filter SET
      name = v_name, pattern = v_pattern, channel_mode = v_channel_mode, channel_ids = v_channels, role_mode = v_role_mode,
      role_ids = v_roles, action = v_action, enabled = v_enabled,
      error = CASE WHEN pattern = v_pattern THEN error ELSE NULL END
    WHERE guild_id = p_guild_id AND id = tools_int(p_filter -> 'id', 1, 2147483647)
    RETURNING id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'invalid filter' USING ERRCODE = '22023';
    END IF;
  ELSE
    -- Serialises a server's creations so that the cap holds.
    PERFORM pg_advisory_xact_lock(hashtext('automod_filter:' || p_guild_id));

    IF (SELECT count(*) FROM automod_filter WHERE guild_id = p_guild_id) >= 25 THEN
      RAISE EXCEPTION 'invalid: too many filters' USING ERRCODE = '22023';
    END IF;

    INSERT INTO automod_filter (guild_id, name, pattern, channel_mode, channel_ids, role_mode, role_ids, action, enabled)
    VALUES (p_guild_id, v_name, v_pattern, v_channel_mode, v_channels, v_role_mode, v_roles, v_action, v_enabled)
    RETURNING id INTO v_id;
  END IF;

  PERFORM tools_audit(p_guild_id, 'settings.automod', jsonb_build_object('filter', v_name, 'enabled', v_enabled));

  RETURN panel_automod(p_guild_id) || jsonb_build_object('saved_id', v_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_delete_automod_filter(p_guild_id text, p_id integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  DELETE FROM automod_filter WHERE guild_id = p_guild_id AND id = p_id RETURNING name INTO v_name;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'invalid filter' USING ERRCODE = '22023';
  END IF;

  PERFORM tools_audit(p_guild_id, 'settings.automod', jsonb_build_object('filter_deleted', v_name));

  RETURN panel_automod(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Report channel and roles exempt from every rule.
CREATE OR REPLACE FUNCTION panel_set_automod_general(p_guild_id text, p_log_channel_id text DEFAULT NULL, p_exempt_role_ids text[] DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_roles text[];
  v_log text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  v_roles := automod_known_ids(p_guild_id, to_jsonb(coalesce(p_exempt_role_ids, '{}'::text[])), 'role');
  SELECT c.channel_id INTO v_log FROM guild_channel c WHERE c.guild_id = p_guild_id AND c.channel_id = p_log_channel_id;

  INSERT INTO guild_settings (guild_id, automod_log_channel_id, automod_exempt_role_ids)
  VALUES (p_guild_id, v_log, v_roles)
  ON CONFLICT (guild_id) DO UPDATE SET
    automod_log_channel_id = EXCLUDED.automod_log_channel_id,
    automod_exempt_role_ids = EXCLUDED.automod_exempt_role_ids,
    updated_at = now();

  PERFORM tools_audit(p_guild_id, 'settings.automod', jsonb_build_object('log_channel', v_log IS NOT NULL, 'exempt_roles', cardinality(v_roles)));

  RETURN panel_automod(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Replaced by the functions above: it overwrote everything at once and refused a deleted channel or role.
DROP FUNCTION IF EXISTS panel_set_automod_rules(text, jsonb);
--> statement-breakpoint
DELETE FROM panel_function_area WHERE function_name = 'panel_set_automod_rules';
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES
  ('panel_set_automod_rule', 'moderation', true),
  ('panel_set_automod_ladder', 'moderation', true),
  ('panel_save_automod_filter', 'moderation', true),
  ('panel_delete_automod_filter', 'moderation', true),
  ('panel_set_automod_general', 'moderation', true)
ON CONFLICT (function_name) DO NOTHING;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automod_ladder_of(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automod_known_ids(text, jsonb, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_automod_rule(text, text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_automod_ladder(text, jsonb, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_save_automod_filter(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_delete_automod_filter(text, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_automod_general(text, text, text[]) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION automod_ladder_of(text), automod_known_ids(text, jsonb, text), panel_set_automod_rule(text, text, jsonb),
      panel_set_automod_ladder(text, jsonb, integer), panel_save_automod_filter(text, jsonb),
      panel_delete_automod_filter(text, integer), panel_set_automod_general(text, text, text[]) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    -- Internal helpers, never called by the panel.
    REVOKE ALL ON FUNCTION automod_ladder_of(text), automod_known_ids(text, jsonb, text) FROM authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_automod_rule(text, text, jsonb), panel_set_automod_ladder(text, jsonb, integer),
      panel_save_automod_filter(text, jsonb), panel_delete_automod_filter(text, integer),
      panel_set_automod_general(text, text, text[]) TO authenticated;
  END IF;
END;
$$;
