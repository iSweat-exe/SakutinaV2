-- Page /dev du panneau : les rapports de bug envoyés par `/bug report`. Réservé aux développeurs du bot (équipe de
-- l'application Discord) : être administrateur d'un serveur ne donne aucun droit ici. Lecture bornée (200 rapports) ;
-- le changement de statut est journalisé dans `audit_event` (serveur du rapport, auteur = le développeur).

CREATE OR REPLACE FUNCTION panel_dev_bugs() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'open', (SELECT count(*) FROM bug_report WHERE status = 'open'),
    'resolved', (SELECT count(*) FROM bug_report WHERE status = 'resolved'),
    'reports', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.status = 'resolved', r.created_at DESC)
        FROM (
          SELECT
            b.id,
            b.guild_id,
            g.name AS guild_name,
            b.user_id,
            b.area,
            b.title,
            b.description,
            b.steps,
            b.app_version,
            b.status,
            b.created_at,
            b.resolved_at,
            b.resolved_by
          FROM bug_report b
          LEFT JOIN bot_guild g ON g.guild_id = b.guild_id
          ORDER BY b.status = 'resolved', b.created_at DESC
          LIMIT 200
        ) r
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
-- Passe un rapport à `open` ou `resolved`. Un statut inconnu ou un rapport introuvable est refusé (22023), jamais ignoré.
CREATE OR REPLACE FUNCTION panel_dev_set_bug_status(p_id uuid, p_status text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_guild text;
BEGIN
  PERFORM panel_assert_developer();

  IF p_id IS NULL OR p_status IS NULL OR p_status NOT IN ('open', 'resolved') THEN
    RAISE EXCEPTION 'invalid bug status' USING ERRCODE = '22023';
  END IF;

  UPDATE bug_report
  SET status = p_status,
      resolved_at = CASE WHEN p_status = 'resolved' THEN now() ELSE NULL END,
      resolved_by = CASE WHEN p_status = 'resolved' THEN panel_caller_discord_id() ELSE NULL END
  WHERE id = p_id
  RETURNING guild_id INTO v_guild;

  IF v_guild IS NULL THEN
    RAISE EXCEPTION 'unknown bug report' USING ERRCODE = '22023';
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'bug.status', v_guild, now(), panel_caller_discord_id(), p_id::text,
          jsonb_build_object('status', p_status, 'source', 'panel'));

  RETURN panel_dev_bugs();
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_bugs() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_set_bug_status(uuid, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_dev_bugs() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_set_bug_status(uuid, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_bugs() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_set_bug_status(uuid, text) TO authenticated;
  END IF;
END;
$$;
