-- Page /dev : le nombre d'utilisateurs distincts, tous serveurs confondus (une personne présente sur deux serveurs ne
-- compte qu'une fois), et les arrivées récentes du bot. Seulement des totaux : aucun identifiant n'est renvoyé.
-- Remplace panel_dev_overview (0052) ; ses droits (EXECUTE retiré à PUBLIC) sont conservés.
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
