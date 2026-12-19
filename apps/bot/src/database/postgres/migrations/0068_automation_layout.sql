-- Éditeur d'automatisations en canvas libre : chaque nœud garde sa position (`x`, `y`) et le déclencheur la sienne
-- (`trigger_pos`) pour que le graphe se rouvre tel qu'il a été disposé. Les positions ne servent qu'au panneau : le bot les
-- ignore et la validation du graphe (limites, liens, cycles) reste celle de 0067, inchangée.
--
-- 0067 ne se modifie pas : son nettoyeur devient `automation_clean_graph_core` et `automation_clean_graph` le rappelle, puis
-- recopie les positions par identifiant de nœud. Une position absente ou invalide est simplement ignorée (jamais un refus : elle
-- n'a aucun effet sur l'exécution) ; une valide est arrondie et bornée à ±20000.
ALTER FUNCTION automation_clean_graph(text, jsonb) RENAME TO automation_clean_graph_core;
--> statement-breakpoint
-- Une coordonnée : un nombre JSON arrondi à l'entier et borné à ±20000, sinon NULL.
CREATE OR REPLACE FUNCTION automation_coordinate(p_value jsonb) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(p_value) = 'number'
    THEN greatest(-20000, least(20000, round((p_value #>> '{}')::numeric)))::integer
  END;
$$;
--> statement-breakpoint
-- Une position `{ x, y }` valide (les deux coordonnées présentes), sinon NULL.
CREATE OR REPLACE FUNCTION automation_position(p_value jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN jsonb_typeof(p_value) = 'object'
      AND automation_coordinate(p_value -> 'x') IS NOT NULL AND automation_coordinate(p_value -> 'y') IS NOT NULL
    THEN jsonb_build_object('x', automation_coordinate(p_value -> 'x'), 'y', automation_coordinate(p_value -> 'y'))
  END;
$$;
--> statement-breakpoint
-- Valide le graphe comme avant (`automation_clean_graph_core`), puis y remet les positions : `x` et `y` de chaque nœud (par
-- identifiant) et `trigger_pos` au niveau du graphe. La taille totale (24000 octets) est revérifiée avec les positions.
CREATE OR REPLACE FUNCTION automation_clean_graph(p_guild_id text, p_graph jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_clean jsonb := automation_clean_graph_core(p_guild_id, p_graph);
  v_nodes jsonb;
  v_trigger_pos jsonb := automation_position(p_graph -> 'trigger_pos');
BEGIN
  SELECT coalesce(jsonb_agg(
    c.node || coalesce(
      (SELECT jsonb_build_object('x', automation_coordinate(r.node -> 'x'), 'y', automation_coordinate(r.node -> 'y'))
       FROM jsonb_array_elements(p_graph -> 'nodes') AS r (node)
       WHERE r.node ->> 'id' = c.node ->> 'id'
         AND automation_coordinate(r.node -> 'x') IS NOT NULL AND automation_coordinate(r.node -> 'y') IS NOT NULL),
      '{}'::jsonb)
    ORDER BY c.position), '[]'::jsonb)
  INTO v_nodes
  FROM jsonb_array_elements(v_clean -> 'nodes') WITH ORDINALITY AS c (node, position);

  v_clean := jsonb_set(v_clean, '{nodes}', v_nodes);

  IF v_trigger_pos IS NOT NULL THEN
    v_clean := v_clean || jsonb_build_object('trigger_pos', v_trigger_pos);
  END IF;

  IF octet_length(v_clean::text) > 24000 THEN
    RAISE EXCEPTION 'invalid graph' USING ERRCODE = '22023';
  END IF;

  RETURN v_clean;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_clean_graph_core(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_clean_graph(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_coordinate(jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION automation_position(jsonb) FROM PUBLIC;
--> statement-breakpoint
-- Supabase accorde EXECUTE à `anon` et `authenticated` sur toute nouvelle fonction : ces nettoyeurs ne sont appelés que par
-- `panel_set_automation` (SECURITY DEFINER), jamais directement.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION automation_clean_graph_core(text, jsonb), automation_clean_graph(text, jsonb), automation_coordinate(jsonb),
      automation_position(jsonb) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION automation_clean_graph_core(text, jsonb), automation_clean_graph(text, jsonb), automation_coordinate(jsonb),
      automation_position(jsonb) FROM authenticated;
  END IF;
END;
$$;
