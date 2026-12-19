-- TODO des développeurs : l'assigné devient un vrai compte Discord de l'équipe (`assignee_discord_id`), chaque tâche a une
-- taille et une échéance facultative, et le bot rappelle l'échéance au développeur assigné (une seule fois par seuil :
-- `reminded_*_at`). Notes internes : aucune donnée de membre. `panel_dev_set_todo` change de signature : l'ancienne est supprimée.
--
-- L'ancien assigné en texte libre est abandonné proprement : un identifiant Discord y est repris tel quel, tout autre texte
-- est conservé en fin de description (« Previous assignee: … ») avant la suppression de la colonne.
ALTER TABLE bot_developer ADD COLUMN IF NOT EXISTS display_name text;
--> statement-breakpoint
ALTER TABLE bot_developer ADD COLUMN IF NOT EXISTS avatar_url text;
--> statement-breakpoint
-- Écrits par le bot (qui connaît Discord) à chaque synchronisation : le panneau n'a ni jeton Discord ni droit de lecture sur
-- `auth.users`, et ne se fie jamais à `user_metadata` (modifiable par l'utilisateur) pour une identité.
ALTER TABLE bot_developer ADD CONSTRAINT bot_developer_display_name CHECK (display_name IS NULL OR char_length(display_name) BETWEEN 1 AND 100);
--> statement-breakpoint
ALTER TABLE bot_developer ADD CONSTRAINT bot_developer_avatar_url
  CHECK (avatar_url IS NULL OR (char_length(avatar_url) <= 300 AND avatar_url LIKE 'https://cdn.discordapp.com/%'));
--> statement-breakpoint
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS assignee_discord_id text;
--> statement-breakpoint
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS size text NOT NULL DEFAULT 'medium';
--> statement-breakpoint
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS deadline timestamptz;
--> statement-breakpoint
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS reminded_24h_at timestamptz;
--> statement-breakpoint
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS reminded_1h_at timestamptz;
--> statement-breakpoint
ALTER TABLE dev_todo ADD COLUMN IF NOT EXISTS reminded_late_at timestamptz;
--> statement-breakpoint
ALTER TABLE dev_todo ADD CONSTRAINT dev_todo_size CHECK (size IN ('small', 'medium', 'xl', 'xxl'));
--> statement-breakpoint
ALTER TABLE dev_todo ADD CONSTRAINT dev_todo_assignee_discord_id CHECK (assignee_discord_id IS NULL OR char_length(assignee_discord_id) BETWEEN 1 AND 100);
--> statement-breakpoint
UPDATE dev_todo SET assignee_discord_id = btrim(assignee) WHERE assignee IS NOT NULL AND btrim(assignee) ~ '^[0-9]{15,25}$';
--> statement-breakpoint
UPDATE dev_todo
SET description = btrim(left(coalesce(description, ''), 4000 - char_length(E'\n\nPrevious assignee: ' || assignee)) || E'\n\nPrevious assignee: ' || assignee, E'\n')
WHERE assignee IS NOT NULL AND btrim(assignee) !~ '^[0-9]{15,25}$';
--> statement-breakpoint
ALTER TABLE dev_todo DROP COLUMN assignee;
--> statement-breakpoint
-- Le relevé des rappels du bot : une seule requête sur les tâches ouvertes, assignées, avec échéance, pas encore signalées en retard.
CREATE INDEX IF NOT EXISTS dev_todo_deadline_idx ON dev_todo (deadline)
  WHERE status <> 'done' AND deadline IS NOT NULL AND assignee_discord_id IS NOT NULL AND reminded_late_at IS NULL;
--> statement-breakpoint
-- Changer l'échéance ou l'assigné, ou rouvrir une tâche terminée, rend les rappels à nouveau possibles. Un déclencheur plutôt
-- que la fonction du panneau : `bun run todo` et le bot écrivent aussi dans la table.
CREATE OR REPLACE FUNCTION dev_todo_reset_reminders() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.deadline IS DISTINCT FROM OLD.deadline
    OR NEW.assignee_discord_id IS DISTINCT FROM OLD.assignee_discord_id
    OR (OLD.status = 'done' AND NEW.status <> 'done') THEN
    NEW.reminded_24h_at := NULL;
    NEW.reminded_1h_at := NULL;
    NEW.reminded_late_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER dev_todo_reset_reminders BEFORE UPDATE OF deadline, assignee_discord_id, status ON dev_todo
  FOR EACH ROW EXECUTE FUNCTION dev_todo_reset_reminders();
--> statement-breakpoint
-- Tâches par statut puis par urgence, puis par échéance (les terminées en dernier). 500 au plus, avec les développeurs
-- assignables (nom et photo copiés par le bot).
CREATE OR REPLACE FUNCTION panel_dev_todos() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'todo', (SELECT count(*) FROM dev_todo WHERE status = 'todo'),
    'doing', (SELECT count(*) FROM dev_todo WHERE status = 'doing'),
    'done', (SELECT count(*) FROM dev_todo WHERE status = 'done'),
    'generated_at', now(),
    'developers', coalesce(
      (
        SELECT jsonb_agg(jsonb_build_object('discord_id', d.discord_id, 'name', d.display_name, 'avatar', d.avatar_url) ORDER BY coalesce(d.display_name, d.discord_id))
        FROM bot_developer d
      ),
      '[]'::jsonb
    ),
    'items', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(t))
        FROM (
          SELECT id, title, description, status, priority, size, deadline, assignee_discord_id, depends_on,
                 created_by, updated_by, created_at, updated_at
          FROM dev_todo
          ORDER BY
            status = 'done',
            CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
            deadline ASC NULLS LAST,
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
DROP FUNCTION IF EXISTS panel_dev_set_todo(uuid, text, text, text, text, text, text, uuid[]);
--> statement-breakpoint
-- Crée (`p_id` NULL), modifie ou supprime (`p_action = 'delete'`) une tâche. À la modification, un argument NULL ne change
-- rien ; `p_assignee_discord_id` vide retire l'assigné (sinon : un développeur du bot, refusé avec 22023 s'il n'en est pas
-- un), `p_clear_deadline` retire l'échéance, `p_depends_on` vide (`{}`) retire les dépendances. Taille inconnue, dépendance
-- inconnue, sur soi-même ou formant un cycle : refusées avec 22023. Supprimer une tâche la retire des dépendances des autres.
CREATE OR REPLACE FUNCTION panel_dev_set_todo(
  p_id uuid DEFAULT NULL,
  p_action text DEFAULT 'save',
  p_title text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_priority text DEFAULT NULL,
  p_assignee_discord_id text DEFAULT NULL,
  p_depends_on uuid[] DEFAULT NULL,
  p_size text DEFAULT NULL,
  p_deadline timestamptz DEFAULT NULL,
  p_clear_deadline boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_title text := nullif(btrim(p_title), '');
  v_description text := nullif(btrim(p_description), '');
  v_assignee text := nullif(btrim(p_assignee_discord_id), '');
  v_depends uuid[];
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
    OR (p_size IS NOT NULL AND p_size NOT IN ('small', 'medium', 'xl', 'xxl'))
    OR (v_title IS NOT NULL AND char_length(v_title) > 200)
    OR (v_description IS NOT NULL AND char_length(v_description) > 4000)
    OR (p_deadline IS NOT NULL AND (p_clear_deadline OR p_deadline NOT BETWEEN now() - interval '10 years' AND now() + interval '10 years')) THEN
    RAISE EXCEPTION 'invalid task' USING ERRCODE = '22023';
  END IF;

  IF v_assignee IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bot_developer WHERE discord_id = v_assignee) THEN
    RAISE EXCEPTION 'invalid assignee' USING ERRCODE = '22023';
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

    INSERT INTO dev_todo (id, title, description, status, priority, size, deadline, assignee_discord_id, depends_on, created_by, updated_by)
    VALUES (gen_random_uuid(), v_title, v_description, coalesce(p_status, 'todo'), coalesce(p_priority, 'normal'),
            coalesce(p_size, 'medium'), p_deadline, v_assignee, coalesce(v_depends, '{}'),
            coalesce(panel_caller_discord_id(), ''), coalesce(panel_caller_discord_id(), ''));
  ELSE
    UPDATE dev_todo
    SET title = coalesce(v_title, title),
        -- Une description ou un assigné envoyé vide efface l'ancien ; NULL le garde.
        description = CASE WHEN p_description IS NULL THEN description ELSE v_description END,
        assignee_discord_id = CASE WHEN p_assignee_discord_id IS NULL THEN assignee_discord_id ELSE v_assignee END,
        deadline = CASE WHEN p_clear_deadline THEN NULL ELSE coalesce(p_deadline, deadline) END,
        depends_on = coalesce(v_depends, depends_on),
        status = coalesce(p_status, status),
        priority = coalesce(p_priority, priority),
        size = coalesce(p_size, size),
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
REVOKE ALL ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text, text, uuid[], text, timestamptz, boolean) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text, text, uuid[], text, timestamptz, boolean) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_set_todo(uuid, text, text, text, text, text, text, uuid[], text, timestamptz, boolean) TO authenticated;
  END IF;
END;
$$;
