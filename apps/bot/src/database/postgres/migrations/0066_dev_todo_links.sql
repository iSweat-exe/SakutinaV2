-- TODO des développeurs : dépendances entre tâches et développeur assigné (texte libre, facultatif). Notes internes : aucune
-- donnée de membre. `panel_dev_set_todo` change de signature : l'ancienne est supprimée.
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS depends_on uuid[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS assignee text;
--> statement-breakpoint
ALTER TABLE dev_todo ADD CONSTRAINT dev_todo_assignee CHECK (assignee IS NULL OR char_length(assignee) BETWEEN 1 AND 100);
--> statement-breakpoint
ALTER TABLE dev_todo ADD CONSTRAINT dev_todo_depends_on CHECK (cardinality(depends_on) <= 20);
--> statement-breakpoint
DROP FUNCTION IF EXISTS panel_dev_set_todo(uuid, text, text, text, text, text);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_dev_todos() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'todo', (SELECT count(*) FROM dev_todo WHERE status = 'todo'),
    'doing', (SELECT count(*) FROM dev_todo WHERE status = 'doing'),
    'done', (SELECT count(*) FROM dev_todo WHERE status = 'done'),
    'items', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(t))
        FROM (
          SELECT id, title, description, status, priority, assignee, depends_on, created_by, updated_by, created_at, updated_at
          FROM dev_todo
          ORDER BY
            status = 'done',
            CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
            updated_at DESC
          LIMIT 500
        ) t
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
-- Crée (`p_id` NULL), modifie ou supprime (`p_action = 'delete'`) une tâche. À la modification, un argument NULL ne change
-- rien ; `p_assignee` vide retire le développeur assigné, `p_depends_on` vide (`{}`) retire les dépendances. Dépendance
-- inconnue, sur soi-même ou formant un cycle : refusée avec 22023. Supprimer une tâche la retire des dépendances des autres.
CREATE OR REPLACE FUNCTION panel_dev_set_todo(
  p_id uuid DEFAULT NULL,
  p_action text DEFAULT 'save',
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_assignee text DEFAULT NULL,
  p_depends_on uuid[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_title text := nullif(btrim(p_title), '');
  v_description text := nullif(btrim(p_description), '');
  v_assignee text := nullif(btrim(p_assignee), '');
  v_depends uuid[];
  v_id uuid := p_id;
BEGIN
  PERFORM panel_assert_developer();

  IF p_action IS NULL OR p_action NOT IN ('save', 'delete') THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'delete' THEN
    DELETE FROM dev_todo WHERE id = p_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown task' USING ERRCODE = '22023';
    END IF;

    UPDATE dev_todo SET depends_on = array_remove(depends_on, p_id) WHERE p_id = ANY (depends_on);

    RETURN panel_dev_todos();
  END IF;

  IF (p_status IS NOT NULL AND p_status NOT IN ('todo', 'doing', 'done'))
    OR (p_priority IS NOT NULL AND p_priority NOT IN ('low', 'normal', 'high', 'urgent'))
    OR (v_title IS NOT NULL AND char_length(v_title) > 200)
    OR (v_description IS NOT NULL AND char_length(v_description) > 4000)
    OR (v_assignee IS NOT NULL AND char_length(v_assignee) > 100) THEN
    RAISE EXCEPTION 'invalid task' USING ERRCODE = '22023';
  END IF;

  IF p_depends_on IS NOT NULL THEN
    SELECT coalesce(array_agg(DISTINCT d), '{}') INTO v_depends FROM unnest(p_depends_on) AS d;

    IF cardinality(v_depends) > 20
      OR (p_id IS NOT NULL AND p_id = ANY (v_depends))
      OR (SELECT count(*) FROM dev_todo WHERE id = ANY (v_depends)) <> cardinality(v_depends) THEN
      RAISE EXCEPTION 'invalid dependency' USING ERRCODE = '22023';
    END IF;

    -- A cycle exists when one of the new dependencies already (transitively) depends on this task.
    IF p_id IS NOT NULL AND EXISTS (
      WITH RECURSIVE chain(id) AS (
        SELECT unnest(v_depends)
        UNION
        SELECT unnest(t.depends_on) FROM dev_todo t JOIN chain c ON t.id = c.id
      )
      SELECT 1 FROM chain WHERE id = p_id
    ) THEN
      RAISE EXCEPTION 'invalid dependency cycle' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_id IS NULL THEN
    IF v_title IS NULL THEN
      RAISE EXCEPTION 'invalid task' USING ERRCODE = '22023';
    END IF;

    INSERT INTO dev_todo (id, title, description, status, priority, assignee, depends_on, created_by, updated_by)
    VALUES (gen_random_uuid(), v_title, v_description, coalesce(p_status, 'todo'), coalesce(p_priority, 'normal'),
            v_assignee, coalesce(v_depends, '{}'),
            coalesce(panel_caller_discord_id(), ''), coalesce(panel_caller_discord_id(), ''));
  ELSE
    UPDATE dev_todo
    SET title = coalesce(v_title, title),
        -- Une description ou un assigné envoyé vide efface l'ancien ; NULL le garde.
        description = CASE WHEN p_description IS NULL THEN description ELSE v_description END,
        assignee = CASE WHEN p_assignee IS NULL THEN assignee ELSE v_assignee END,
        depends_on = coalesce(v_depends, depends_on),
        status = coalesce(p_status, status),
        priority = coalesce(p_priority, priority),
        updated_by = coalesce(panel_caller_discord_id(), ''),
        updated_at = now()
    WHERE id = v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown task' USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN panel_dev_todos();
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text, text, uuid[]) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text, text, uuid[]) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text, text, uuid[]) TO authenticated;
  END IF;
END;
$$;
