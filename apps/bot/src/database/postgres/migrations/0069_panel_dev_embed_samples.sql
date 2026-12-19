-- Éditeur d'embeds (/dev/embeds) : les données de l'appelant lui-même, serveur par serveur, pour que l'aperçu montre son
-- propre profil plutôt que des valeurs d'exemple. Lecture seule, réservée aux développeurs : aucune donnée d'un autre
-- membre, aucun contenu de message. L'identifiant Discord vient de `auth.identities`, jamais de `user_metadata`.
-- Garde-fous vérifiés par test/database/postgres/panel-functions.test.ts : SECURITY DEFINER avec search_path
-- fixé, première instruction = PERFORM panel_assert_developer, EXECUTE retiré à PUBLIC.
CREATE OR REPLACE FUNCTION panel_dev_embed_samples() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_me text;
BEGIN
  PERFORM panel_assert_developer();

  SELECT i.provider_id INTO v_me
  FROM auth.identities i
  WHERE i.provider = 'discord' AND i.user_id = auth.uid()
  LIMIT 1;

  RETURN jsonb_build_object(
    'discord_id', v_me,
    -- Les serveurs où l'appelant est présent, 25 au plus (le plus récemment actif d'abord). Rang : parmi les 100 premières
    -- fortunes du serveur (portefeuille + banque), absent au-delà, comme dans l'embed.
    'guilds', coalesce(
      (
        SELECT jsonb_agg(g ORDER BY g.active_at DESC NULLS LAST, g.name)
        FROM (
          SELECT
            bg.guild_id,
            bg.name,
            bg.icon,
            bg.member_count,
            coalesce(gs.currency_name, 'pièces') AS currency,
            mp.display_name,
            mp.username,
            mp.avatar,
            mp.joined_at,
            mp.last_active_at AS active_at,
            coalesce(xp.xp, 0) AS xp,
            coalesce(act.messages, 0) AS messages,
            coalesce(act.voice_seconds, 0) AS voice_seconds,
            ea.wallet,
            ea.bank,
            CASE
              WHEN ea.guild_id IS NULL THEN NULL
              ELSE (
                SELECT rank FROM (
                  SELECT count(*) + 1 AS rank
                  FROM economy_account other
                  WHERE other.guild_id = bg.guild_id AND other.wallet + other.bank > ea.wallet + ea.bank
                ) ranked
                WHERE rank <= 100
              )
            END AS rank,
            coalesce(
              (SELECT jsonb_object_agg(mj.job_id, mj.level) FROM member_job mj WHERE mj.guild_id = bg.guild_id AND mj.member_id = v_me),
              '{}'::jsonb
            ) AS jobs
          FROM member_profile mp
          JOIN bot_guild bg ON bg.guild_id = mp.guild_id
          LEFT JOIN guild_settings gs ON gs.guild_id = bg.guild_id
          LEFT JOIN member_xp xp ON xp.guild_id = bg.guild_id AND xp.member_id = v_me
          LEFT JOIN economy_account ea ON ea.guild_id = bg.guild_id AND ea.member_id = v_me
          LEFT JOIN LATERAL (
            -- Mêmes 30 jours que `/me card` (rétention de l'activité).
            SELECT sum(d.messages)::bigint AS messages, sum(d.voice_seconds)::bigint AS voice_seconds
            FROM activity_daily d
            WHERE d.guild_id = bg.guild_id AND d.member_id = v_me AND d.day >= (now() AT TIME ZONE 'utc')::date - 29
          ) act ON true
          WHERE mp.member_id = v_me AND mp.left_at IS NULL
          ORDER BY mp.last_active_at DESC NULLS LAST, bg.name
          LIMIT 25
        ) g
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_embed_samples() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_dev_embed_samples() FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_embed_samples() TO authenticated;
  END IF;
END;
$$;
