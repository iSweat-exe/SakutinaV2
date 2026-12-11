-- Panneau : Invitations. Le classement des membres qui font venir du monde, et la remise à zéro des compteurs.
--
-- Le panneau ne lit aucune table : tout passe par ces fonctions, réservées aux administrateurs du serveur. La remise à zéro
-- se journalise dans `audit_event` avec son auteur. Elle supprime les arrivées comptées pour un inviteur (ou pour tout le
-- serveur) : les prochaines arrivées recommencent à compter.

-- Les 50 premiers inviteurs (présents d'abord) avec leur nom, et les totaux du serveur.
CREATE OR REPLACE FUNCTION panel_invites(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'generated_at', now(),
    'totals', jsonb_build_object(
      'joined', (SELECT count(*) FROM invite_join j WHERE j.guild_id = p_guild_id AND j.inviter_id IS NOT NULL),
      'present', (SELECT count(*) FROM invite_join j WHERE j.guild_id = p_guild_id AND j.inviter_id IS NOT NULL AND j.left_at IS NULL),
      'inviters', (SELECT count(DISTINCT j.inviter_id) FROM invite_join j WHERE j.guild_id = p_guild_id AND j.inviter_id IS NOT NULL),
      'unattributed', (SELECT count(*) FROM invite_join j WHERE j.guild_id = p_guild_id AND j.inviter_id IS NULL)
    ),
    'inviters', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'member_id', r.inviter_id, 'name', r.name, 'avatar', r.avatar,
          'joined', r.joined, 'present', r.present, 'left', r.joined - r.present
        )
        ORDER BY r.present DESC, r.joined DESC, r.inviter_id
      )
      FROM (
        SELECT j.inviter_id, m.display_name AS name, m.avatar,
          count(*) AS joined, count(*) FILTER (WHERE j.left_at IS NULL) AS present
        FROM invite_join j
        LEFT JOIN member_profile m ON m.guild_id = j.guild_id AND m.member_id = j.inviter_id
        WHERE j.guild_id = p_guild_id AND j.inviter_id IS NOT NULL
        GROUP BY j.inviter_id, m.display_name, m.avatar
        ORDER BY count(*) FILTER (WHERE j.left_at IS NULL) DESC, count(*) DESC, j.inviter_id
        LIMIT 50
      ) r
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Remet à zéro les compteurs d'un membre (`p_member_id`) ou, sans lui, de tout le serveur. Renvoie le classement à jour.
CREATE OR REPLACE FUNCTION panel_reset_invites(p_guild_id text, p_member_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_rows integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_member_id IS NOT NULL AND p_member_id !~ '^[0-9A-Za-z_-]{1,32}$' THEN
    RAISE EXCEPTION 'invalid member' USING ERRCODE = '22023';
  END IF;

  WITH removed AS (
    DELETE FROM invite_join j
    WHERE j.guild_id = p_guild_id AND j.inviter_id IS NOT NULL AND (p_member_id IS NULL OR j.inviter_id = p_member_id)
    RETURNING 1
  )
  SELECT count(*) INTO v_rows FROM removed;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    'invites.reset',
    p_guild_id,
    now(),
    panel_caller_discord_id(),
    p_member_id,
    jsonb_build_object('rows', v_rows, 'source', 'panel')
  );

  RETURN panel_invites(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_invites(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_reset_invites(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_invites(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_reset_invites(text, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_invites(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_reset_invites(text, text) TO authenticated;
  END IF;
END;
$$;
