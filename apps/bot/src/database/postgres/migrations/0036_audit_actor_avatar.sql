-- Panneau : la modération récente montre aussi la photo de qui a agi (`actor_avatar`), comme `target_avatar` pour le membre visé.
-- Même fonction qu'en 0013 avec une colonne de plus ; NULL tant que le bot n'a pas vu le modérateur. Droits d'exécution inchangés (0007).

CREATE OR REPLACE FUNCTION panel_recent_audit(p_guild_id text, p_limit integer DEFAULT 6) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN coalesce(
    (
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.occurred_at DESC)
      FROM (
        SELECT
          e.id, e.action, e.occurred_at, e.actor_id, e.target_id, e.metadata,
          t.display_name AS target_name,
          t.avatar AS target_avatar,
          a.display_name AS actor_name,
          a.avatar AS actor_avatar
        FROM audit_event e
        LEFT JOIN member_profile t ON t.guild_id = e.guild_id AND t.member_id = e.target_id
        LEFT JOIN member_profile a ON a.guild_id = e.guild_id AND a.member_id = e.actor_id
        WHERE e.guild_id = p_guild_id AND (e.action LIKE 'moderation.%' OR e.action LIKE 'automod.%')
        ORDER BY e.occurred_at DESC
        LIMIT least(greatest(p_limit, 1), 50)
      ) r
    ),
    '[]'::jsonb
  );
END;
$$;
