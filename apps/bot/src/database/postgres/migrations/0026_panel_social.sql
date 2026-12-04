-- Panneau : Social. Réglages, actions ouvertes ou fermées, GIF du serveur et compteurs d'interactions.
--
-- Le panneau ne lit aucune table : tout passe par ces fonctions, réservées aux administrateurs du serveur. Chaque écriture
-- valide ses valeurs ici (comme le bot) et se journalise dans `audit_event` avec son auteur ; le bot relit les réglages à
-- chaque commande, donc un changement vaut tout de suite.
--
-- Le mariage est global et n'est ni lu ni modifié par le panneau : seuls les deux époux peuvent le dissoudre.

-- La liste des actions de /interact : à garder identique à `SOCIAL_ACTIONS` (domain/social/social-types.ts).
CREATE OR REPLACE FUNCTION social_actions() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT ARRAY[
    'hug', 'cuddle', 'sleep', 'confused', 'blush', 'think', 'highfive', 'bite', 'shocked', 'bleh', 'bored', 'nya',
    'pat', 'angry', 'kiss', 'handshake', 'cry', 'lappillow', 'blowkiss', 'waifu', 'laugh', 'thumbsup', 'shake', 'yawn'
  ]::text[]
$$;
--> statement-breakpoint
-- Réglages, une ligne par action (ouverte, GIF du serveur, total reçu) et totaux du serveur.
CREATE OR REPLACE FUNCTION panel_social(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'generated_at', now(),
    'settings', jsonb_build_object(
      'enabled', coalesce((SELECT s.enabled FROM social_settings s WHERE s.guild_id = p_guild_id), true),
      'marriage_enabled', coalesce((SELECT s.marriage_enabled FROM social_settings s WHERE s.guild_id = p_guild_id), true),
      'custom_gifs_only', coalesce((SELECT s.custom_gifs_only FROM social_settings s WHERE s.guild_id = p_guild_id), false)
    ),
    'totals', jsonb_build_object(
      'interactions', coalesce((SELECT sum(c.count) FROM social_count c WHERE c.guild_id = p_guild_id), 0),
      'members', (SELECT count(DISTINCT c.member_id) FROM social_count c WHERE c.guild_id = p_guild_id)
    ),
    'actions', (
      SELECT jsonb_agg(
        jsonb_build_object(
          'action', a.action,
          'enabled', coalesce((SELECT sa.enabled FROM social_action sa WHERE sa.guild_id = p_guild_id AND sa.action = a.action), true),
          'received', coalesce((SELECT sum(c.count) FROM social_count c WHERE c.guild_id = p_guild_id AND c.action = a.action), 0),
          'gifs', coalesce((
            SELECT jsonb_agg(
              jsonb_build_object('id', g.id, 'url', g.url, 'created_at', g.created_at)
              ORDER BY g.created_at, g.id
            )
            FROM social_gif g WHERE g.guild_id = p_guild_id AND g.action = a.action
          ), '[]'::jsonb)
        )
        ORDER BY a.ord
      )
      FROM unnest(social_actions()) WITH ORDINALITY AS a(action, ord)
    )
  );
END;
$$;
--> statement-breakpoint
-- Les membres qui ont reçu des interactions : les plus gâtés d'abord, ou ceux dont le nom (ou l'identifiant exact)
-- correspond à `p_query`. Une ligne par membre, avec son total et son détail par action.
CREATE OR REPLACE FUNCTION panel_social_members(p_guild_id text, p_query text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_query text := lower(btrim(coalesce(p_query, '')));
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF char_length(v_query) > 64 THEN
    RAISE EXCEPTION 'invalid query' USING ERRCODE = '22023';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object('member_id', r.member_id, 'name', r.name, 'avatar', r.avatar, 'total', r.total, 'counts', r.counts)
      ORDER BY r.total DESC, lower(coalesce(r.name, r.member_id)), r.member_id
    )
    FROM (
      SELECT c.member_id, m.display_name AS name, m.avatar, sum(c.count) AS total,
        jsonb_object_agg(c.action, c.count) AS counts
      FROM social_count c
      LEFT JOIN member_profile m ON m.guild_id = c.guild_id AND m.member_id = c.member_id
      WHERE c.guild_id = p_guild_id
        AND (v_query = '' OR c.member_id = v_query OR position(v_query in lower(coalesce(m.display_name, ''))) > 0)
      GROUP BY c.member_id, m.display_name, m.avatar
      ORDER BY 4 DESC, lower(coalesce(m.display_name, c.member_id)), c.member_id
      LIMIT 10
    ) r
  ), '[]'::jsonb);
END;
$$;
--> statement-breakpoint
-- Ouvre ou ferme le module, le mariage, ou n'utilise que les GIF du serveur. Les valeurs omises ne changent pas.
CREATE OR REPLACE FUNCTION panel_set_social_settings(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_marriage_enabled boolean DEFAULT NULL,
  p_custom_gifs_only boolean DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NOT NULL OR p_marriage_enabled IS NOT NULL OR p_custom_gifs_only IS NOT NULL THEN
    INSERT INTO social_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

    UPDATE social_settings SET
      enabled = coalesce(p_enabled, enabled),
      marriage_enabled = coalesce(p_marriage_enabled, marriage_enabled),
      custom_gifs_only = coalesce(p_custom_gifs_only, custom_gifs_only),
      updated_at = now()
    WHERE guild_id = p_guild_id;

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (
      gen_random_uuid(),
      'settings.social',
      p_guild_id,
      now(),
      panel_caller_discord_id(),
      NULL,
      jsonb_strip_nulls(jsonb_build_object(
        'enabled', p_enabled,
        'marriage_enabled', p_marriage_enabled,
        'custom_gifs_only', p_custom_gifs_only,
        'source', 'panel'
      ))
    );
  END IF;

  RETURN panel_social(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Ouvre ou ferme une action de /interact sur ce serveur (la commande répond alors par un refus privé).
CREATE OR REPLACE FUNCTION panel_set_social_action(
  p_guild_id text,
  p_action text DEFAULT NULL,
  p_enabled boolean DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_action IS NULL OR NOT (p_action = ANY (social_actions())) OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;

  INSERT INTO social_action (guild_id, action, enabled) VALUES (p_guild_id, p_action, p_enabled)
  ON CONFLICT (guild_id, action) DO UPDATE SET enabled = excluded.enabled;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    'social.action',
    p_guild_id,
    now(),
    panel_caller_discord_id(),
    NULL,
    jsonb_build_object('action', p_action, 'enabled', p_enabled, 'source', 'panel')
  );

  RETURN panel_social(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Ajoute un GIF à une action (sans `p_gif_id`) ou retire celui qui porte cet identifiant (avec `p_delete`).
-- Un GIF est une adresse https de 300 caractères au plus, sans espace ; 10 par action au plus ; pas de doublon.
CREATE OR REPLACE FUNCTION panel_set_social_gif(
  p_guild_id text,
  p_action text DEFAULT NULL,
  p_url text DEFAULT NULL,
  p_gif_id uuid DEFAULT NULL,
  p_delete boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_url text := btrim(coalesce(p_url, ''));
  v_gif social_gif;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF coalesce(p_delete, false) THEN
    DELETE FROM social_gif WHERE id = p_gif_id AND guild_id = p_guild_id RETURNING * INTO v_gif;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown gif' USING ERRCODE = '22023';
    END IF;

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (
      gen_random_uuid(),
      'social.gif.removed',
      p_guild_id,
      now(),
      panel_caller_discord_id(),
      NULL,
      jsonb_build_object('action', v_gif.action, 'url', v_gif.url, 'source', 'panel')
    );

    RETURN panel_social(p_guild_id);
  END IF;

  IF p_action IS NULL OR NOT (p_action = ANY (social_actions())) THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;

  IF v_url !~ '^https://[^[:space:]]+$' OR char_length(v_url) > 300 THEN
    RAISE EXCEPTION 'invalid url' USING ERRCODE = '22023';
  END IF;

  IF (SELECT count(*) FROM social_gif g WHERE g.guild_id = p_guild_id AND g.action = p_action) >= 10 THEN
    RAISE EXCEPTION 'too many gifs' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM social_gif g WHERE g.guild_id = p_guild_id AND g.action = p_action AND g.url = v_url) THEN
    RAISE EXCEPTION 'gif already exists' USING ERRCODE = '22023';
  END IF;

  INSERT INTO social_gif (id, guild_id, action, url, added_by)
  VALUES (gen_random_uuid(), p_guild_id, p_action, v_url, panel_caller_discord_id());

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    'social.gif.added',
    p_guild_id,
    now(),
    panel_caller_discord_id(),
    NULL,
    jsonb_build_object('action', p_action, 'url', v_url, 'source', 'panel')
  );

  RETURN panel_social(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Remet des compteurs à zéro : ceux d'un membre (`p_member_id`), ceux d'une action (`p_action`), les deux à la fois, ou,
-- sans aucun des deux, ceux de tout le serveur. Renvoie la fiche à jour ; le nombre de compteurs effacés est journalisé.
CREATE OR REPLACE FUNCTION panel_reset_social_counts(
  p_guild_id text,
  p_member_id text DEFAULT NULL,
  p_action text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_rows integer;
  v_total bigint;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_action IS NOT NULL AND NOT (p_action = ANY (social_actions())) THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;

  IF p_member_id IS NOT NULL AND p_member_id !~ '^[0-9A-Za-z_-]{1,32}$' THEN
    RAISE EXCEPTION 'invalid member' USING ERRCODE = '22023';
  END IF;

  WITH removed AS (
    DELETE FROM social_count c
    WHERE c.guild_id = p_guild_id
      AND (p_member_id IS NULL OR c.member_id = p_member_id)
      AND (p_action IS NULL OR c.action = p_action)
    RETURNING c.count AS removed_count
  )
  SELECT count(*), coalesce(sum(removed_count), 0) INTO v_rows, v_total FROM removed;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    'social.reset',
    p_guild_id,
    now(),
    panel_caller_discord_id(),
    p_member_id,
    jsonb_strip_nulls(jsonb_build_object('action', p_action, 'rows', v_rows, 'total', v_total, 'source', 'panel'))
  );

  RETURN panel_social(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION social_actions() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_social(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_social_members(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_social_settings(text, boolean, boolean, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_social_action(text, text, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_social_gif(text, text, text, uuid, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_reset_social_counts(text, text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION social_actions() FROM anon;
    REVOKE ALL ON FUNCTION panel_social(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_social_members(text, text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_social_settings(text, boolean, boolean, boolean) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_social_action(text, text, boolean) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_social_gif(text, text, text, uuid, boolean) FROM anon;
    REVOKE ALL ON FUNCTION panel_reset_social_counts(text, text, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION social_actions() FROM authenticated;
    GRANT EXECUTE ON FUNCTION panel_social(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_social_members(text, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_social_settings(text, boolean, boolean, boolean) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_social_action(text, text, boolean) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_social_gif(text, text, text, uuid, boolean) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_reset_social_counts(text, text, text) TO authenticated;
  END IF;
END;
$$;
