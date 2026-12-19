-- Automatisations par serveur : le personnel d'un serveur compose, depuis le panneau, des flux « quand ceci, si cela, alors
-- fais ceci » (déclencheur, conditions, actions, délai). Le panneau n'a aucun accès à Discord : il écrit le graphe, le bot le lit
-- et l'exécute.
--
-- - `automation`     : une automatisation = un déclencheur + un graphe de nœuds (JSON, nettoyé et validé ici, jamais ailleurs).
--                      Plafonds par serveur : 25 automatisations, 20 nœuds, profondeur 12, 3 délais et 6 h de délai au total.
-- - `automation_run` : les exécutions en attente d'un délai (jamais de minuteur en mémoire) : le bot relève les échues. Elles
--                      ne contiennent que des identifiants et des nombres, jamais le contenu d'un message ; 200 au plus par
--                      serveur ; supprimées quand l'automatisation change ou est coupée, effacées par `/me forget`, et
--                      purgées 24 h après leur échéance (`app/background-jobs.ts`).
--
-- V1 : aucune action économique ni sanction ; les actions sont « envoyer un message », « donner un rôle », « retirer un rôle »
-- et « écrire dans le journal » (`audit_event`, action `automation.log`).

CREATE TABLE IF NOT EXISTS automation (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  name text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  trigger_kind text NOT NULL,
  graph jsonb NOT NULL,
  node_count integer NOT NULL DEFAULT 0,
  schedule_minutes integer,
  next_run_at timestamptz,
  run_count integer NOT NULL DEFAULT 0,
  last_run_at timestamptz,
  created_by text NOT NULL,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT automation_name CHECK (char_length(name) BETWEEN 1 AND 60),
  CONSTRAINT automation_trigger CHECK (trigger_kind IN ('member_join', 'message_keyword', 'member_role_added', 'schedule')),
  CONSTRAINT automation_nodes CHECK (node_count BETWEEN 0 AND 20),
  CONSTRAINT automation_schedule CHECK ((trigger_kind = 'schedule') = (schedule_minutes IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE automation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS automation_name_idx ON automation (guild_id, lower(name));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_trigger_idx ON automation (guild_id, trigger_kind) WHERE enabled;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_schedule_idx ON automation (next_run_at) WHERE enabled AND trigger_kind = 'schedule';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS automation_run (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  automation_id uuid NOT NULL REFERENCES automation (id) ON DELETE CASCADE,
  node_id text NOT NULL,
  member_id text,
  context jsonb NOT NULL,
  depth integer NOT NULL DEFAULT 0,
  run_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE automation_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_run_due_idx ON automation_run (run_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_run_guild_idx ON automation_run (guild_id, member_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS automation_run_automation_idx ON automation_run (automation_id);
--> statement-breakpoint
-- Type d'un champ de l'événement d'un déclencheur : `number`, `text`, `id` (un identifiant) ou `ids` (une liste d'identifiants) ;
-- NULL si le champ n'existe pas pour ce déclencheur. Le même catalogue est dans `domain/automation/automation-types.ts` (un test
-- vérifie qu'ils concordent) et dans le panneau.
CREATE OR REPLACE FUNCTION automation_field_kind(p_trigger text, p_field text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE p_trigger
    WHEN 'member_join' THEN CASE p_field WHEN 'account_age_days' THEN 'number' WHEN 'member_count' THEN 'number' END
    WHEN 'message_keyword' THEN CASE p_field
      WHEN 'channel_id' THEN 'id' WHEN 'message_length' THEN 'number' WHEN 'mention_count' THEN 'number'
      WHEN 'attachment_count' THEN 'number' WHEN 'keyword' THEN 'text' WHEN 'author_role_ids' THEN 'ids' END
    WHEN 'member_role_added' THEN CASE p_field WHEN 'role_id' THEN 'id' WHEN 'member_role_ids' THEN 'ids' END
    WHEN 'schedule' THEN CASE p_field WHEN 'hour_utc' THEN 'number' WHEN 'weekday' THEN 'number' END
  END;
$$;
--> statement-breakpoint
-- Un lien vers un autre nœud : NULL, ou l'identifiant d'un nœud du graphe qui n'est pas le nœud lui-même.
CREATE OR REPLACE FUNCTION automation_ref(p_value jsonb, p_ids text[], p_self text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_ref text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    RETURN NULL;
  END IF;

  IF jsonb_typeof(p_value) IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
  END IF;

  v_ref := p_value #>> '{}';

  IF v_ref = p_self OR NOT (v_ref = ANY (p_ids)) THEN
    RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
  END IF;

  RETURN v_ref;
END;
$$;
--> statement-breakpoint
-- Nettoie une condition (`and`, `or`, `not`, comparaison) : 3 niveaux au plus, 2 à 4 branches par `and`/`or`, champ connu du
-- déclencheur, comparaison et valeur du bon type. Ne garde que les clés connues.
CREATE OR REPLACE FUNCTION automation_clean_expr(p_trigger text, p_expr jsonb, p_depth integer) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_op text;
  v_args jsonb := '[]'::jsonb;
  v_arg jsonb;
  v_field text;
  v_kind text;
  v_cmp text;
  v_value jsonb;
BEGIN
  IF p_depth > 3 OR p_expr IS NULL OR jsonb_typeof(p_expr) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid condition' USING ERRCODE = '22023';
  END IF;

  v_op := p_expr ->> 'op';

  IF v_op IN ('and', 'or') THEN
    IF jsonb_typeof(p_expr -> 'args') IS DISTINCT FROM 'array' OR jsonb_array_length(p_expr -> 'args') NOT BETWEEN 2 AND 4 THEN
      RAISE EXCEPTION 'invalid condition' USING ERRCODE = '22023';
    END IF;

    FOR v_arg IN SELECT value FROM jsonb_array_elements(p_expr -> 'args') LOOP
      v_args := v_args || jsonb_build_array(automation_clean_expr(p_trigger, v_arg, p_depth + 1));
    END LOOP;

    RETURN jsonb_build_object('op', v_op, 'args', v_args);
  END IF;

  IF v_op = 'not' THEN
    RETURN jsonb_build_object('op', 'not', 'arg', automation_clean_expr(p_trigger, p_expr -> 'arg', p_depth + 1));
  END IF;

  IF v_op IS DISTINCT FROM 'cmp' OR jsonb_typeof(p_expr -> 'field') IS DISTINCT FROM 'string' OR jsonb_typeof(p_expr -> 'cmp') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'invalid condition' USING ERRCODE = '22023';
  END IF;

  v_field := p_expr ->> 'field';
  v_kind := automation_field_kind(p_trigger, v_field);
  v_cmp := p_expr ->> 'cmp';
  v_value := p_expr -> 'value';

  IF v_kind = 'number' AND v_cmp IN ('eq', 'neq', 'gt', 'gte', 'lt', 'lte') THEN
    v_value := to_jsonb(tools_int(v_value, -1000000000, 1000000000));
  ELSIF v_kind = 'text' AND v_cmp IN ('eq', 'neq', 'contains') THEN
    v_value := to_jsonb(tools_text(v_value, 1, 100));
  ELSIF (v_kind = 'id' AND v_cmp IN ('eq', 'neq')) OR (v_kind = 'ids' AND v_cmp IN ('has', 'not_has')) THEN
    IF jsonb_typeof(v_value) IS DISTINCT FROM 'string' OR (v_value #>> '{}') !~ '^[0-9A-Za-z_-]{1,32}$' THEN
      RAISE EXCEPTION 'invalid condition' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'invalid condition' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('op', 'cmp', 'field', v_field, 'cmp', v_cmp, 'value', v_value);
END;
$$;
--> statement-breakpoint
-- Valide et nettoie tout un graphe. Rien n'est rogné en silence : une valeur hors limites, un lien cassé, un cycle, un nœud
-- inaccessible, un salon ou un rôle inconnu du bot (ou que le bot ne peut pas donner) lèvent 22023. Renvoie le graphe
-- canonique, seule forme écrite en base : `{ trigger, start, nodes }`.
CREATE OR REPLACE FUNCTION automation_clean_graph(p_guild_id text, p_graph jsonb) RETURNS jsonb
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
  ELSE
    RAISE EXCEPTION 'invalid trigger' USING ERRCODE = '22023';
  END IF;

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
          IF v_kind <> 'message_keyword' THEN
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
        IF v_kind = 'schedule' OR jsonb_typeof(v_node -> 'role_id') IS DISTINCT FROM 'string' THEN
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
-- Lecture : les automatisations du serveur, leurs plafonds, les exécutions en attente et les dix derniers messages du journal.
CREATE OR REPLACE FUNCTION panel_automations(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'limits', jsonb_build_object('max_automations', 25, 'max_nodes', 20, 'max_depth', 12, 'max_delays', 3, 'min_delay_seconds', 10,
                                 'max_delay_seconds', 21600, 'max_pending_runs', 200),
    'pending_runs', (SELECT count(*) FROM automation_run r WHERE r.guild_id = p_guild_id),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'enabled', a.enabled, 'trigger_kind', a.trigger_kind,
                                          'graph', a.graph, 'run_count', a.run_count, 'last_run_at', a.last_run_at,
                                          'updated_at', a.updated_at) ORDER BY a.created_at, a.id)
      FROM automation a WHERE a.guild_id = p_guild_id
    ), '[]'::jsonb),
    'recent_logs', coalesce((
      SELECT jsonb_agg(jsonb_build_object('at', l.occurred_at, 'automation', l.metadata ->> 'automation', 'text', l.metadata ->> 'text')
                       ORDER BY l.occurred_at DESC)
      FROM (
        SELECT e.occurred_at, e.metadata FROM audit_event e
        WHERE e.guild_id = p_guild_id AND e.action = 'automation.log' ORDER BY e.occurred_at DESC LIMIT 10
      ) l
    ), '[]'::jsonb)
  ) || tools_directory(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Crée (sans `id`) ou remplace une automatisation `{ id?, name, enabled, graph }`. Le graphe est validé en entier ; une
-- automatisation active a au moins une action. Remplacer un graphe efface ses exécutions en attente (les nœuds ont changé).
CREATE OR REPLACE FUNCTION panel_set_automation(p_guild_id text, p_item jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id uuid;
  v_name text;
  v_enabled boolean;
  v_graph jsonb;
  v_kind text;
  v_minutes integer;
  v_nodes integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_item IS NULL OR jsonb_typeof(p_item) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid automation' USING ERRCODE = '22023';
  END IF;

  v_name := tools_text(p_item -> 'name', 1, 60);
  v_enabled := tools_bool(p_item -> 'enabled');
  v_graph := automation_clean_graph(p_guild_id, p_item -> 'graph');
  v_kind := v_graph -> 'trigger' ->> 'kind';
  v_minutes := (v_graph -> 'trigger' ->> 'every_minutes')::integer;
  v_nodes := jsonb_array_length(v_graph -> 'nodes');

  IF v_enabled AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_graph -> 'nodes') AS n WHERE n ->> 'type' = 'action') THEN
    RAISE EXCEPTION 'action required' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_item ->> 'id', '') = '' THEN
    IF (SELECT count(*) FROM automation WHERE guild_id = p_guild_id) >= 25 THEN
      RAISE EXCEPTION 'too many automations' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (SELECT 1 FROM automation WHERE guild_id = p_guild_id AND lower(name) = lower(v_name)) THEN
      RAISE EXCEPTION 'duplicate name' USING ERRCODE = '22023';
    END IF;

    v_id := gen_random_uuid();

    INSERT INTO automation (id, guild_id, name, enabled, trigger_kind, graph, node_count, schedule_minutes, next_run_at, created_by, updated_by)
    VALUES (v_id, p_guild_id, v_name, v_enabled, v_kind, v_graph, v_nodes, v_minutes,
            CASE WHEN v_enabled AND v_minutes IS NOT NULL THEN now() + make_interval(mins => v_minutes) END,
            panel_caller_discord_id(), panel_caller_discord_id());
  ELSE
    v_id := (p_item ->> 'id')::uuid;

    IF EXISTS (SELECT 1 FROM automation WHERE guild_id = p_guild_id AND lower(name) = lower(v_name) AND id <> v_id) THEN
      RAISE EXCEPTION 'duplicate name' USING ERRCODE = '22023';
    END IF;

    UPDATE automation SET name = v_name, enabled = v_enabled, trigger_kind = v_kind, graph = v_graph, node_count = v_nodes,
      schedule_minutes = v_minutes,
      next_run_at = CASE WHEN v_enabled AND v_minutes IS NOT NULL THEN now() + make_interval(mins => v_minutes) END,
      updated_by = panel_caller_discord_id(), updated_at = now()
    WHERE id = v_id AND guild_id = p_guild_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown automation' USING ERRCODE = '22023';
    END IF;

    DELETE FROM automation_run WHERE automation_id = v_id;
  END IF;

  PERFORM tools_audit(p_guild_id, 'automation.saved',
    jsonb_build_object('automation_id', v_id, 'name', v_name, 'enabled', v_enabled, 'trigger', v_kind, 'nodes', v_nodes));

  RETURN panel_automations(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Active ou coupe une automatisation sans toucher à son graphe. Couper efface ses exécutions en attente.
CREATE OR REPLACE FUNCTION panel_toggle_automation(p_guild_id text, p_id uuid DEFAULT NULL, p_enabled boolean DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_id IS NULL OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid automation' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND NOT EXISTS (
    SELECT 1 FROM automation a, jsonb_array_elements(a.graph -> 'nodes') AS n
    WHERE a.id = p_id AND a.guild_id = p_guild_id AND n ->> 'type' = 'action'
  ) THEN
    RAISE EXCEPTION 'action required' USING ERRCODE = '22023';
  END IF;

  UPDATE automation SET enabled = p_enabled,
    next_run_at = CASE WHEN p_enabled AND schedule_minutes IS NOT NULL THEN now() + make_interval(mins => schedule_minutes) END,
    updated_by = panel_caller_discord_id(), updated_at = now()
  WHERE id = p_id AND guild_id = p_guild_id RETURNING name INTO v_name;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown automation' USING ERRCODE = '22023';
  END IF;

  IF NOT p_enabled THEN
    DELETE FROM automation_run WHERE automation_id = p_id;
  END IF;

  PERFORM tools_audit(p_guild_id, 'automation.toggled', jsonb_build_object('automation_id', p_id, 'name', v_name, 'enabled', p_enabled));

  RETURN panel_automations(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_delete_automation(p_guild_id text, p_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  DELETE FROM automation WHERE id = p_id AND guild_id = p_guild_id RETURNING name INTO v_name;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown automation' USING ERRCODE = '22023';
  END IF;

  PERFORM tools_audit(p_guild_id, 'automation.removed', jsonb_build_object('automation_id', p_id, 'name', v_name));

  RETURN panel_automations(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Zone du panneau de chaque fonction (voir 0063) : sans ligne, un administrateur restreint est refusé.
INSERT INTO panel_function_area (function_name, area, manage) VALUES
  ('panel_automations', 'community', false),
  ('panel_set_automation', 'community', true),
  ('panel_toggle_automation', 'community', true),
  ('panel_delete_automation', 'community', true)
ON CONFLICT (function_name) DO NOTHING;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_field_kind(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_ref(jsonb, text[], text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_clean_expr(text, jsonb, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_clean_graph(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_automations(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_automation(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_toggle_automation(text, uuid, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_delete_automation(text, uuid) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_automations(text), panel_set_automation(text, jsonb), panel_toggle_automation(text, uuid, boolean),
      panel_delete_automation(text, uuid) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_automations(text), panel_set_automation(text, jsonb), panel_toggle_automation(text, uuid, boolean),
      panel_delete_automation(text, uuid) TO authenticated;
  END IF;
END;
$$;
