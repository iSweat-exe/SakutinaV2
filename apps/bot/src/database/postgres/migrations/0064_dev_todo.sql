-- Page /dev « TODO » : le carnet de bugs et de tâches des développeurs du bot. Notes internes, tous serveurs confondus : aucune
-- donnée de membre ni contenu de message. Réservé aux développeurs (`panel_assert_developer`) ; l'auteur et la date de
-- chaque changement restent sur la ligne (pas d'`audit_event`, qui est rangé par serveur).
CREATE TABLE IF NOT EXISTS dev_todo (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'todo',
  priority text NOT NULL DEFAULT 'normal',
  created_by text NOT NULL,
  updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dev_todo_title CHECK (char_length(title) BETWEEN 1 AND 200),
  CONSTRAINT dev_todo_description CHECK (description IS NULL OR char_length(description) <= 4000),
  CONSTRAINT dev_todo_status CHECK (status IN ('todo', 'doing', 'done')),
  CONSTRAINT dev_todo_priority CHECK (priority IN ('low', 'normal', 'high', 'urgent'))
);
--> statement-breakpoint
ALTER TABLE dev_todo ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dev_todo_status_idx ON dev_todo (status, updated_at);
--> statement-breakpoint
-- Tâches par statut puis par urgence (les terminées en dernier, les plus récentes d'abord). 500 au plus.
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
          SELECT id, title, description, status, priority, created_by, updated_by, created_at, updated_at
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
-- rien. Un titre vide ou trop long, un statut ou une priorité inconnus, une tâche introuvable : refusés avec 22023, jamais
-- rognés. Renvoie la liste à jour.
CREATE OR REPLACE FUNCTION panel_dev_set_todo(
  p_id uuid DEFAULT NULL,
  p_action text DEFAULT 'save',
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_priority text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_title text := nullif(btrim(p_title), '');
  v_description text := nullif(btrim(p_description), '');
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

    RETURN panel_dev_todos();
  END IF;

  IF (p_status IS NOT NULL AND p_status NOT IN ('todo', 'doing', 'done'))
    OR (p_priority IS NOT NULL AND p_priority NOT IN ('low', 'normal', 'high', 'urgent'))
    OR (v_title IS NOT NULL AND char_length(v_title) > 200)
    OR (v_description IS NOT NULL AND char_length(v_description) > 4000) THEN
    RAISE EXCEPTION 'invalid task' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    IF v_title IS NULL THEN
      RAISE EXCEPTION 'invalid task' USING ERRCODE = '22023';
    END IF;

    INSERT INTO dev_todo (id, title, description, status, priority, created_by, updated_by)
    VALUES (gen_random_uuid(), v_title, v_description, coalesce(p_status, 'todo'), coalesce(p_priority, 'normal'),
            coalesce(panel_caller_discord_id(), ''), coalesce(panel_caller_discord_id(), ''));
  ELSE
    UPDATE dev_todo
    SET title = coalesce(v_title, title),
        -- Une description envoyée vide efface l'ancienne ; NULL la garde.
        description = CASE WHEN p_description IS NULL THEN description ELSE v_description END,
        status = coalesce(p_status, status),
        priority = coalesce(p_priority, priority),
        updated_by = coalesce(panel_caller_discord_id(), ''),
        updated_at = now()
    WHERE id = p_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown task' USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN panel_dev_todos();
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_todos() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_dev_todos() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_todos() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text) TO authenticated;
  END IF;
END;
$$;
