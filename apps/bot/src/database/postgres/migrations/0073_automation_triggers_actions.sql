-- Automatisations : plus de déclencheurs, plus d'actions, des textes à variables.
--
-- Déclencheurs ajoutés : `member_leave`, `member_ban`, `voice_join`, `voice_leave`, `reaction_add`, `level_up`,
-- `quest_completed`, `job_level_up`, `casino_win`, `shop_purchase`. Actions ajoutées : `send_embed`, `send_dm`, `add_reaction`,
-- `pin_message`, `create_thread`, `rename_channel`, `webhook_post`, `set_nickname`, `give_coins`.
--
-- Le contenu d'un message n'est toujours jamais lu ni écrit : une réaction ne porte que son salon, son émoji et l'identifiant du
-- message. La seule action économique, `give_coins`, verse depuis la réserve du serveur dans la limite du budget quotidien de
-- récompenses (réglage existant de la progression) : aucune pièce n'est créée ; une seule fois par membre, automatisation et heure.
--
-- 0067 et 0068 ne se modifient pas : le nettoyeur (`automation_clean_graph_core`, que `automation_clean_graph` rappelle depuis
-- 0068) et le catalogue des champs sont redéfinis ici, et la contrainte sur `trigger_kind` est élargie.
ALTER TABLE automation DROP CONSTRAINT IF EXISTS automation_trigger;
--> statement-breakpoint
ALTER TABLE automation ADD CONSTRAINT automation_trigger CHECK (trigger_kind IN (
  'member_join', 'message_keyword', 'member_role_added', 'schedule', 'member_leave', 'member_ban', 'voice_join', 'voice_leave',
  'reaction_add', 'level_up', 'quest_completed', 'job_level_up', 'casino_win', 'shop_purchase'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION automation_field_kind(p_trigger text, p_field text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE p_trigger
    WHEN 'member_join' THEN CASE p_field WHEN 'account_age_days' THEN 'number' WHEN 'member_count' THEN 'number' END
    WHEN 'message_keyword' THEN CASE p_field
      WHEN 'channel_id' THEN 'id' WHEN 'message_length' THEN 'number' WHEN 'mention_count' THEN 'number'
      WHEN 'attachment_count' THEN 'number' WHEN 'keyword' THEN 'text' WHEN 'author_role_ids' THEN 'ids' END
    WHEN 'member_role_added' THEN CASE p_field WHEN 'role_id' THEN 'id' WHEN 'member_role_ids' THEN 'ids' END
    WHEN 'schedule' THEN CASE p_field WHEN 'hour_utc' THEN 'number' WHEN 'weekday' THEN 'number' END
    WHEN 'member_leave' THEN CASE p_field WHEN 'member_count' THEN 'number' WHEN 'days_in_server' THEN 'number' END
    WHEN 'member_ban' THEN CASE p_field WHEN 'member_count' THEN 'number' END
    WHEN 'voice_join' THEN CASE p_field WHEN 'channel_id' THEN 'id' WHEN 'members_in_channel' THEN 'number' END
    WHEN 'voice_leave' THEN CASE p_field WHEN 'channel_id' THEN 'id' WHEN 'minutes' THEN 'number' END
    WHEN 'reaction_add' THEN CASE p_field WHEN 'channel_id' THEN 'id' WHEN 'emoji' THEN 'text' WHEN 'author_role_ids' THEN 'ids' END
    WHEN 'level_up' THEN CASE p_field WHEN 'level' THEN 'number' WHEN 'previous_level' THEN 'number' END
    WHEN 'quest_completed' THEN CASE p_field WHEN 'quest_id' THEN 'text' WHEN 'period' THEN 'text' END
    WHEN 'job_level_up' THEN CASE p_field WHEN 'job' THEN 'text' WHEN 'level' THEN 'number' END
    WHEN 'casino_win' THEN CASE p_field WHEN 'amount' THEN 'number' WHEN 'balance' THEN 'number' END
    WHEN 'shop_purchase' THEN CASE p_field WHEN 'amount' THEN 'number' WHEN 'balance' THEN 'number' END
  END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION automation_clean_graph_core(p_guild_id text, p_graph jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_raw jsonb;
  v_source jsonb;
  v_kind text;
  v_trigger jsonb;
  v_keywords text[];
  v_match text;
  v_role text;
  v_trigger_role text;
  v_ids text[] := '{}';
  v_node jsonb;
  v_clean jsonb;
  v_nodes jsonb := '[]'::jsonb;
  v_id text;
  v_type text;
  v_action text;
  v_target text;
  v_seconds integer;
  v_delays integer := 0;
  v_delay_total integer := 0;
  v_start text;
  v_cyclic boolean;
  v_depth integer;
  v_reached integer;
  v_emoji jsonb;
  v_text text;
  v_member_kind boolean;
  v_event_channel boolean;
  v_message_kind boolean;
BEGIN
  IF p_graph IS NULL OR jsonb_typeof(p_graph) IS DISTINCT FROM 'object' OR octet_length(p_graph::text) > 24000 THEN
    RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
  END IF;

  v_source := p_graph -> 'trigger';

  IF jsonb_typeof(v_source) IS DISTINCT FROM 'object' OR jsonb_typeof(v_source -> 'kind') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'invalid trigger' USING ERRCODE = '22023';
  END IF;

  v_kind := v_source ->> 'kind';

  IF v_kind = 'member_join' THEN
    v_trigger := jsonb_build_object('kind', v_kind);
  ELSIF v_kind = 'message_keyword' THEN
    IF jsonb_typeof(v_source -> 'keywords') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'invalid trigger' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(array_agg(DISTINCT w ORDER BY w), '{}'::text[]) INTO v_keywords
    FROM (SELECT lower(btrim(x)) AS w FROM jsonb_array_elements_text(v_source -> 'keywords') AS x) t WHERE w <> '';

    v_match := v_source ->> 'match';

    IF cardinality(v_keywords) NOT BETWEEN 1 AND 10
       OR EXISTS (SELECT 1 FROM unnest(v_keywords) AS w WHERE char_length(w) > 32 OR w ~ '[[:cntrl:]]')
       OR v_match IS NULL OR v_match NOT IN ('contains', 'exact', 'starts') THEN
      RAISE EXCEPTION 'invalid trigger' USING ERRCODE = '22023';
    END IF;

    v_trigger := jsonb_build_object('kind', v_kind, 'keywords', to_jsonb(v_keywords), 'match', v_match,
                                    'channel_id', tools_channel(p_guild_id, v_source -> 'channel_id'));
  ELSIF v_kind = 'member_role_added' THEN
    IF jsonb_typeof(v_source -> 'role_id') IS DISTINCT FROM 'string'
       OR NOT EXISTS (SELECT 1 FROM guild_role WHERE guild_id = p_guild_id AND role_id = v_source ->> 'role_id') THEN
      RAISE EXCEPTION 'invalid trigger' USING ERRCODE = '22023';
    END IF;

    v_trigger_role := v_source ->> 'role_id';
    v_trigger := jsonb_build_object('kind', v_kind, 'role_id', v_trigger_role);
  ELSIF v_kind = 'schedule' THEN
    v_trigger := jsonb_build_object('kind', v_kind, 'every_minutes', tools_int(v_source -> 'every_minutes', 15, 10080));
  ELSIF v_kind IN ('member_leave', 'member_ban', 'level_up', 'quest_completed', 'job_level_up', 'casino_win', 'shop_purchase') THEN
    v_trigger := jsonb_build_object('kind', v_kind);
  ELSIF v_kind IN ('voice_join', 'voice_leave') THEN
    v_trigger := jsonb_build_object('kind', v_kind, 'channel_id', tools_channel(p_guild_id, v_source -> 'channel_id'));
  ELSIF v_kind = 'reaction_add' THEN
    v_emoji := v_source -> 'emoji';

    IF v_emoji IS NOT NULL AND jsonb_typeof(v_emoji) <> 'null'
       AND (jsonb_typeof(v_emoji) <> 'string' OR (v_emoji #>> '{}') !~ '^[^\s[:cntrl:]]{1,64}$') THEN
      RAISE EXCEPTION 'invalid trigger' USING ERRCODE = '22023';
    END IF;

    v_trigger := jsonb_build_object('kind', v_kind,
      'emoji', CASE WHEN v_emoji IS NULL OR jsonb_typeof(v_emoji) = 'null' THEN NULL ELSE v_emoji END,
      'channel_id', tools_channel(p_guild_id, v_source -> 'channel_id'));
  ELSE
    RAISE EXCEPTION 'invalid trigger' USING ERRCODE = '22023';
  END IF;

  -- A trigger has a member an action can reach (a role, a nickname, direct messages, coins) unless it is a schedule or a departure.
  v_member_kind := v_kind NOT IN ('schedule', 'member_leave', 'member_ban');
  -- A trigger with a channel of its own: `event` then means that channel.
  v_event_channel := v_kind IN ('message_keyword', 'reaction_add', 'voice_join', 'voice_leave');
  v_message_kind := v_kind IN ('message_keyword', 'reaction_add');

  v_raw := p_graph -> 'nodes';

  IF jsonb_typeof(v_raw) IS DISTINCT FROM 'array' OR jsonb_array_length(v_raw) > 20 THEN
    RAISE EXCEPTION 'too many nodes' USING ERRCODE = '22023';
  END IF;

  FOR v_node IN SELECT value FROM jsonb_array_elements(v_raw) LOOP
    IF jsonb_typeof(v_node) IS DISTINCT FROM 'object' OR jsonb_typeof(v_node -> 'id') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
    END IF;

    v_id := v_node ->> 'id';

    IF v_id !~ '^[a-z][a-z0-9_]{0,15}$' OR v_id = ANY (v_ids) THEN
      RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
    END IF;

    v_ids := v_ids || v_id;
  END LOOP;

  FOR v_node IN SELECT value FROM jsonb_array_elements(v_raw) LOOP
    v_id := v_node ->> 'id';
    v_type := v_node ->> 'type';

    IF v_type = 'condition' THEN
      v_clean := jsonb_build_object('id', v_id, 'type', 'condition',
        'expr', automation_clean_expr(v_kind, v_node -> 'expr', 1),
        'then', automation_ref(v_node -> 'then', v_ids, v_id),
        'else', automation_ref(v_node -> 'else', v_ids, v_id));
    ELSIF v_type = 'delay' THEN
      v_seconds := tools_int(v_node -> 'seconds', 10, 21600);
      v_delays := v_delays + 1;
      v_delay_total := v_delay_total + v_seconds;

      IF v_delays > 3 OR v_delay_total > 21600 THEN
        RAISE EXCEPTION 'invalid delay' USING ERRCODE = '22023';
      END IF;

      v_clean := jsonb_build_object('id', v_id, 'type', 'delay', 'seconds', v_seconds,
        'next', automation_ref(v_node -> 'next', v_ids, v_id));
    ELSIF v_type = 'action' THEN
      v_action := v_node ->> 'action';
      v_clean := jsonb_build_object('id', v_id, 'type', 'action', 'action', v_action,
        'next', automation_ref(v_node -> 'next', v_ids, v_id));

      IF v_action = 'send_message' THEN
        IF jsonb_typeof(v_node -> 'channel_id') = 'string' AND v_node ->> 'channel_id' = 'event' THEN
          IF NOT v_event_channel THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;

          v_target := 'event';
        ELSE
          v_target := tools_channel(p_guild_id, v_node -> 'channel_id');

          IF v_target IS NULL THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;
        END IF;

        v_clean := v_clean || jsonb_build_object('channel_id', v_target, 'text', tools_text(v_node -> 'text', 1, 500, true));
      ELSIF v_action IN ('add_role', 'remove_role') THEN
        IF NOT v_member_kind OR jsonb_typeof(v_node -> 'role_id') IS DISTINCT FROM 'string' THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        v_role := (tools_roles(p_guild_id, jsonb_build_array(v_node -> 'role_id'), 1, true))[1];

        -- Giving the very role that fires the automation would loop on itself.
        IF v_action = 'add_role' AND v_kind = 'member_role_added' AND v_role = v_trigger_role THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        v_clean := v_clean || jsonb_build_object('role_id', v_role);
      ELSIF v_action = 'log' THEN
        v_clean := v_clean || jsonb_build_object('text', tools_text(v_node -> 'text', 1, 200));
      ELSIF v_action = 'send_embed' THEN
        IF jsonb_typeof(v_node -> 'channel_id') = 'string' AND v_node ->> 'channel_id' = 'event' THEN
          IF NOT v_event_channel THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;

          v_target := 'event';
        ELSIF jsonb_typeof(v_node -> 'channel_id') = 'string' AND v_node ->> 'channel_id' = 'dm' THEN
          IF NOT v_member_kind THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;

          v_target := 'dm';
        ELSE
          v_target := tools_channel(p_guild_id, v_node -> 'channel_id');

          IF v_target IS NULL THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;
        END IF;

        IF coalesce(v_node ->> 'category', '') NOT IN ('general', 'economy', 'casino', 'tracking', 'profile', 'admin', 'social', 'community')
           OR coalesce(v_node ->> 'tone', 'none') NOT IN ('none', 'success', 'warning', 'danger', 'info')
           OR coalesce(v_node ->> 'thumbnail', 'none') NOT IN ('none', 'avatar', 'server_icon') THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        v_clean := v_clean || jsonb_build_object(
          'channel_id', v_target,
          'title', CASE WHEN coalesce(v_node ->> 'title', '') = '' THEN NULL ELSE to_jsonb(tools_text(v_node -> 'title', 1, 100)) END,
          'text', tools_text(v_node -> 'text', 1, 500, true),
          'footer', CASE WHEN coalesce(v_node ->> 'footer', '') = '' THEN NULL ELSE to_jsonb(tools_text(v_node -> 'footer', 1, 100)) END,
          'category', v_node ->> 'category',
          'tone', CASE WHEN coalesce(v_node ->> 'tone', 'none') = 'none' THEN NULL ELSE to_jsonb(v_node ->> 'tone') END,
          'thumbnail', CASE WHEN coalesce(v_node ->> 'thumbnail', 'none') = 'none' THEN NULL ELSE to_jsonb(v_node ->> 'thumbnail') END);
      ELSIF v_action = 'send_dm' THEN
        IF NOT v_member_kind THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        v_clean := v_clean || jsonb_build_object('text', tools_text(v_node -> 'text', 1, 500, true));
      ELSIF v_action IN ('add_reaction', 'pin_message', 'create_thread') THEN
        IF NOT v_message_kind THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        IF v_action = 'add_reaction' THEN
          IF jsonb_typeof(v_node -> 'emoji') IS DISTINCT FROM 'string' OR (v_node ->> 'emoji') !~ '^[^\s[:cntrl:]]{1,64}$' THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;

          v_clean := v_clean || jsonb_build_object('emoji', v_node ->> 'emoji');
        ELSIF v_action = 'create_thread' THEN
          v_clean := v_clean || jsonb_build_object('name', tools_text(v_node -> 'name', 1, 100));
        END IF;
      ELSIF v_action = 'rename_channel' THEN
        v_target := tools_channel(p_guild_id, v_node -> 'channel_id');

        IF v_target IS NULL THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        v_clean := v_clean || jsonb_build_object('channel_id', v_target, 'name', tools_text(v_node -> 'name', 1, 100));
      ELSIF v_action = 'webhook_post' THEN
        IF jsonb_typeof(v_node -> 'channel_id') = 'string' AND v_node ->> 'channel_id' = 'event' THEN
          IF NOT v_event_channel THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;

          v_target := 'event';
        ELSE
          v_target := tools_channel(p_guild_id, v_node -> 'channel_id');

          IF v_target IS NULL THEN
            RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
          END IF;
        END IF;

        v_clean := v_clean || jsonb_build_object('channel_id', v_target, 'username', tools_text(v_node -> 'username', 1, 80),
                                                 'text', tools_text(v_node -> 'text', 1, 500, true));
      ELSIF v_action = 'set_nickname' THEN
        IF NOT v_member_kind THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        v_clean := v_clean || jsonb_build_object('nickname', tools_text(v_node -> 'nickname', 1, 32));
      ELSIF v_action = 'give_coins' THEN
        IF NOT v_member_kind THEN
          RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
        END IF;

        -- Paid from the server's reserve within its daily reward budget; once per member, automation and hour.
        v_clean := v_clean || jsonb_build_object('amount', tools_int(v_node -> 'amount', 1, 1000), 'reason', tools_text(v_node -> 'reason', 1, 100));
      ELSE
        RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
      END IF;
    ELSE
      RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
    END IF;

    v_nodes := v_nodes || jsonb_build_array(v_clean);
  END LOOP;

  IF jsonb_array_length(v_nodes) = 0 THEN
    RETURN jsonb_build_object('trigger', v_trigger, 'start', NULL, 'nodes', v_nodes);
  END IF;

  v_start := automation_ref(p_graph -> 'start', v_ids, '');

  IF v_start IS NULL THEN
    RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
  END IF;

  -- Every node must be reachable from the start, with no cycle and no path longer than 12 nodes.
  WITH RECURSIVE edges AS (
    SELECT n ->> 'id' AS src, t.dst
    FROM jsonb_array_elements(v_nodes) AS n, LATERAL (VALUES (n ->> 'next'), (n ->> 'then'), (n ->> 'else')) AS t (dst)
    WHERE t.dst IS NOT NULL
  ), walk AS (
    SELECT v_start AS id, 1 AS depth, ARRAY[v_start] AS path, false AS cyc
    UNION ALL
    SELECT e.dst, w.depth + 1, w.path || e.dst, e.dst = ANY (w.path)
    FROM walk w JOIN edges e ON e.src = w.id
    WHERE NOT w.cyc AND w.depth < 14
  )
  SELECT coalesce(bool_or(cyc), false), coalesce(max(depth) FILTER (WHERE NOT cyc), 0), count(DISTINCT id)
  INTO v_cyclic, v_depth, v_reached FROM walk;

  IF v_cyclic OR v_depth > 12 OR v_reached <> jsonb_array_length(v_nodes) THEN
    RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('trigger', v_trigger, 'start', v_start, 'nodes', v_nodes);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_clean_graph_core(text, jsonb) FROM PUBLIC;
