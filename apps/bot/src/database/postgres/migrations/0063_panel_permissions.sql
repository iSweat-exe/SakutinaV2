-- Permissions du panneau, par administrateur. L'administrateur suprême (identifiant Discord ci-dessous) donne ou retire à
-- un autre administrateur d'un serveur l'accès à chaque grande zone du panneau (modération, économie, boutique,
-- communauté, progression, réglages), en lecture seule (`zone`) ou avec modification (`zone.manage`, qui inclut la lecture).
--
-- Compatibilité : sans ligne dans `panel_admin_permission`, un administrateur garde l'accès complet d'avant. Une ligne
-- RESTREINT : seules les permissions listées valent. Le suprême n'est jamais restreint.
--
-- Où c'est appliqué : dans `panel_assert_admin`, que toutes les fonctions `panel_*` d'un serveur appellent en première
-- instruction. Il lit le nom de la fonction appelante (contexte PL/pgSQL), cherche sa zone dans `panel_function_area` et
-- refuse (`42501`) sans le niveau requis : lecture pour une lecture, `manage` pour une écriture. Une fonction absente de la
-- table est refusée à un administrateur restreint (échec fermé) ; un test vérifie que toute fonction y figure.
-- Le panneau masque en plus les pages verrouillées, mais ce n'est qu'un confort : la base décide.

CREATE TABLE IF NOT EXISTS panel_admin_permission (
  guild_id text NOT NULL,
  discord_id text NOT NULL,
  permissions text[] NOT NULL DEFAULT '{}',
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, discord_id)
);
--> statement-breakpoint
ALTER TABLE panel_admin_permission ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS panel_function_area (
  function_name text PRIMARY KEY,
  area text NOT NULL,
  manage boolean NOT NULL DEFAULT false,
  CONSTRAINT panel_function_area_area CHECK (area IN ('general', 'moderation', 'economy', 'shop', 'community', 'progression', 'settings'))
);
--> statement-breakpoint
ALTER TABLE panel_function_area ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES
  -- Toujours ouvertes à un administrateur : tableau de bord, identité, recherche de membre.
  ('panel_overview', 'general', false),
  ('panel_recent_audit', 'general', false),
  ('panel_guild', 'general', false),
  ('panel_find_members', 'general', false),
  ('panel_permissions', 'general', false),
  -- Modération et sécurité.
  ('panel_antiraid', 'moderation', false),
  ('panel_set_antiraid', 'moderation', true),
  ('panel_request_raid', 'moderation', true),
  ('panel_set_alert_channel', 'moderation', true),
  ('panel_moderation', 'moderation', false),
  ('panel_request_ban', 'moderation', true),
  ('panel_revoke_sanction', 'moderation', true),
  ('panel_phaethon', 'moderation', false),
  ('panel_phaethon_top', 'moderation', false),
  ('panel_set_phaethon_review', 'moderation', true),
  ('panel_automod', 'moderation', false),
  ('panel_set_automod', 'moderation', true),
  ('panel_set_automod_rules', 'moderation', true),
  ('panel_tickets', 'moderation', false),
  ('panel_set_tickets', 'moderation', true),
  -- Économie : réserve, casino, bourse, salles de l'Activity.
  ('panel_economy', 'economy', false),
  ('panel_set_economy_rules', 'economy', true),
  ('panel_treasury', 'economy', false),
  ('panel_treasury_pay_out', 'economy', true),
  ('panel_casino', 'economy', false),
  ('panel_set_casino_game', 'economy', true),
  ('panel_market', 'economy', false),
  ('panel_nasdaq', 'economy', false),
  ('panel_nasdaq_candles', 'economy', false),
  ('panel_activity_rooms', 'economy', false),
  ('panel_activity_trend', 'economy', false),
  -- Boutique.
  ('panel_shop', 'shop', false),
  ('panel_shop_member', 'shop', false),
  ('panel_shop_members', 'shop', false),
  ('panel_shop_sales', 'shop', false),
  ('panel_set_shop_category', 'shop', true),
  ('panel_set_shop_inventory', 'shop', true),
  ('panel_set_shop_item', 'shop', true),
  ('panel_set_shop_item_state', 'shop', true),
  ('panel_set_shop_settings', 'shop', true),
  -- Communauté : profils, social, outils, événements, accueil, invitations, présence, rôles, messages.
  ('panel_profiling', 'community', false),
  ('panel_social', 'community', false),
  ('panel_social_members', 'community', false),
  ('panel_set_social_action', 'community', true),
  ('panel_set_social_gif', 'community', true),
  ('panel_set_social_settings', 'community', true),
  ('panel_reset_social_counts', 'community', true),
  ('panel_community', 'community', false),
  ('panel_set_counting', 'community', true),
  ('panel_set_suggestions', 'community', true),
  ('panel_set_temp_voice', 'community', true),
  ('panel_set_message_log', 'community', true),
  ('panel_random_events', 'community', false),
  ('panel_set_random_events', 'community', true),
  ('panel_onboarding', 'community', false),
  ('panel_set_onboarding', 'community', true),
  ('panel_invites', 'community', false),
  ('panel_reset_invites', 'community', true),
  ('panel_presence', 'community', false),
  ('panel_role_panels', 'community', false),
  ('panel_set_role_panel', 'community', true),
  ('panel_delete_role_panel', 'community', true),
  ('panel_custom_messages', 'community', false),
  ('panel_set_custom_message', 'community', true),
  ('panel_delete_custom_message', 'community', true),
  -- Progression : niveaux, succès, quêtes, métiers, historique d'un membre.
  ('panel_progress', 'progression', false),
  ('panel_set_progress', 'progression', true),
  ('panel_progress_features', 'progression', false),
  ('panel_set_progress_features', 'progression', true),
  ('panel_achievements', 'progression', false),
  ('panel_quests', 'progression', false),
  ('panel_jobs', 'progression', false),
  ('panel_member_timeline', 'progression', false),
  -- Réglages : modules et journal des nouveautés.
  ('panel_modules', 'settings', false),
  ('panel_set_module', 'settings', true),
  ('panel_changelog', 'settings', false),
  ('panel_set_changelog', 'settings', true)
ON CONFLICT (function_name) DO NOTHING;
--> statement-breakpoint
-- Vrai pour l'administrateur suprême du bot. L'identifiant est écrit ici et nulle part ailleurs.
CREATE OR REPLACE FUNCTION panel_is_supreme() RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_signed_in();

  RETURN panel_caller_discord_id() = '1138590489176707093';
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_assert_supreme() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT panel_is_supreme() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint
-- Niveau de l'appelant sur une zone d'un serveur : `none`, `view` ou `manage`. Le suprême et un administrateur sans ligne
-- de permissions ont `manage` partout.
CREATE OR REPLACE FUNCTION panel_permission_level(p_guild_id text, p_area text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_permissions text[];
BEGIN
  IF panel_is_supreme() THEN
    RETURN 'manage';
  END IF;

  SELECT p.permissions INTO v_permissions
  FROM panel_admin_permission p
  WHERE p.guild_id = p_guild_id AND p.discord_id = panel_caller_discord_id();

  IF NOT FOUND THEN
    RETURN 'manage';
  END IF;

  IF (p_area || '.manage') = ANY (v_permissions) THEN
    RETURN 'manage';
  END IF;

  IF p_area = ANY (v_permissions) THEN
    RETURN 'view';
  END IF;

  RETURN 'none';
END;
$$;
--> statement-breakpoint
-- Refuse quiconque ne gère pas le serveur, puis (sans toucher au reste) quiconque n'a pas la permission de la zone de la
-- fonction `panel_*` qui l'appelle. Le nom de l'appelante vient du contexte PL/pgSQL : sa première ligne est cette fonction,
-- puis vient (après la ligne « SQL statement » du PERFORM) la première fonction appelante.
CREATE OR REPLACE FUNCTION panel_assert_admin(p_guild_id text) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_context text;
  v_caller text;
  v_area text;
  v_manage boolean;
  v_level text;
BEGIN
  IF panel_role(p_guild_id) IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  GET DIAGNOSTICS v_context = PG_CONTEXT;
  v_caller := substring(v_context FROM E'\nPL/pgSQL function (panel_[a-z0-9_]+)\\(');

  IF v_caller IS NULL THEN
    RETURN;
  END IF;

  SELECT a.area, a.manage INTO v_area, v_manage FROM panel_function_area a WHERE a.function_name = v_caller;

  IF v_area = 'general' THEN
    RETURN;
  END IF;

  -- Fonction inconnue de la table : un administrateur restreint n'y a pas accès (échec fermé).
  v_level := panel_permission_level(p_guild_id, coalesce(v_area, '?'));

  IF v_level = 'none' OR (coalesce(v_manage, true) AND v_level <> 'manage') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint
-- Ce que l'appelant peut faire dans chaque zone de ce serveur : le panneau grise les pages verrouillées. `restricted`
-- indique qu'une ligne de permissions le limite ; sinon (ou pour le suprême) tout est ouvert.
CREATE OR REPLACE FUNCTION panel_permissions(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'supreme', panel_is_supreme(),
    'restricted', NOT panel_is_supreme() AND EXISTS (
      SELECT 1 FROM panel_admin_permission p WHERE p.guild_id = p_guild_id AND p.discord_id = panel_caller_discord_id()
    ),
    'levels', coalesce(
      (
        SELECT jsonb_object_agg(z.area, panel_permission_level(p_guild_id, z.area))
        FROM (SELECT DISTINCT a.area FROM panel_function_area a WHERE a.area <> 'general') z
      ),
      '{}'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
-- Page « Permissions » de /dev, réservée à l'administrateur suprême : les serveurs du bot et, pour celui qui est choisi, ses
-- administrateurs (ajouts manuels, propriétaire, gestionnaires synchronisés) avec leurs permissions. `permissions` est NULL
-- pour un administrateur sans restriction. 200 administrateurs au plus.
CREATE OR REPLACE FUNCTION panel_supreme_permissions(p_guild_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_supreme();

  RETURN jsonb_build_object(
    'areas', (SELECT jsonb_agg(z.area ORDER BY z.area) FROM (SELECT DISTINCT a.area FROM panel_function_area a WHERE a.area <> 'general') z),
    'guilds', coalesce(
      (SELECT jsonb_agg(jsonb_build_object('id', g.guild_id, 'name', g.name, 'member_count', g.member_count) ORDER BY lower(g.name), g.guild_id)
       FROM (SELECT * FROM bot_guild ORDER BY lower(name), guild_id LIMIT 200) g),
      '[]'::jsonb
    ),
    'guild_id', p_guild_id,
    'admins', CASE WHEN p_guild_id IS NULL THEN '[]'::jsonb ELSE coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'discord_id', r.discord_id,
            'role', r.role,
            'name', pr.display_name,
            'avatar', pr.avatar,
            'supreme', r.discord_id = '1138590489176707093',
            'permissions', to_jsonb(pp.permissions)
          )
          ORDER BY (r.role = 'owner') DESC, (pr.display_name IS NULL), lower(pr.display_name), r.discord_id
        )
        FROM (
          SELECT DISTINCT ON (x.discord_id) x.discord_id, x.role
          FROM (
            SELECT a.discord_id, a.role, 1 AS rank FROM panel_admin a WHERE a.guild_id = p_guild_id
            UNION ALL
            SELECT g.owner_id, 'owner', 2 FROM bot_guild g WHERE g.guild_id = p_guild_id
            UNION ALL
            SELECT m.member_id, 'admin', 3 FROM guild_manager m JOIN bot_guild g ON g.guild_id = m.guild_id WHERE m.guild_id = p_guild_id
          ) x
          ORDER BY x.discord_id, x.rank
          LIMIT 200
        ) r
        LEFT JOIN member_profile pr ON pr.guild_id = p_guild_id AND pr.member_id = r.discord_id
        LEFT JOIN panel_admin_permission pp ON pp.guild_id = p_guild_id AND pp.discord_id = r.discord_id
      ),
      '[]'::jsonb
    ) END
  );
END;
$$;
--> statement-breakpoint
-- Fixe les permissions d'un administrateur d'un serveur. `p_permissions` NULL : retour à l'accès complet (la ligne est
-- supprimée) ; une liste : seules ces permissions valent (`zone` = lecture, `zone.manage` = lecture et modification ; une zone
-- inconnue est refusée avec 22023, jamais ignorée). La cible doit administrer le serveur, et le suprême ne se restreint pas.
-- Journalisé dans `audit_event` avec l'auteur.
CREATE OR REPLACE FUNCTION panel_supreme_set_permissions(p_guild_id text, p_discord_id text, p_permissions text[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_areas text[];
  v_item text;
  v_clean text[] := '{}';
BEGIN
  PERFORM panel_assert_supreme();

  IF p_guild_id IS NULL OR p_discord_id IS NULL OR p_discord_id !~ '^\d{5,25}$' OR p_discord_id = '1138590489176707093' THEN
    RAISE EXCEPTION 'invalid administrator' USING ERRCODE = '22023';
  END IF;

  IF NOT (
    EXISTS (SELECT 1 FROM panel_admin a WHERE a.guild_id = p_guild_id AND a.discord_id = p_discord_id)
    OR EXISTS (SELECT 1 FROM bot_guild g WHERE g.guild_id = p_guild_id AND g.owner_id = p_discord_id)
    OR EXISTS (SELECT 1 FROM guild_manager m JOIN bot_guild g ON g.guild_id = m.guild_id WHERE m.guild_id = p_guild_id AND m.member_id = p_discord_id)
  ) THEN
    RAISE EXCEPTION 'not an administrator of this server' USING ERRCODE = '22023';
  END IF;

  IF p_permissions IS NULL THEN
    DELETE FROM panel_admin_permission WHERE guild_id = p_guild_id AND discord_id = p_discord_id;
  ELSE
    SELECT array_agg(DISTINCT a.area) INTO v_areas FROM panel_function_area a WHERE a.area <> 'general';

    FOREACH v_item IN ARRAY p_permissions LOOP
      IF v_item IS NULL OR regexp_replace(v_item, '\.manage$', '') <> ALL (v_areas) THEN
        RAISE EXCEPTION 'unknown permission' USING ERRCODE = '22023';
      END IF;

      -- Modifier suppose de pouvoir lire.
      v_clean := v_clean || regexp_replace(v_item, '\.manage$', '');

      IF v_item LIKE '%.manage' THEN
        v_clean := v_clean || v_item;
      END IF;
    END LOOP;

    SELECT coalesce(array_agg(DISTINCT x ORDER BY x), '{}') INTO v_clean FROM unnest(v_clean) x;

    INSERT INTO panel_admin_permission (guild_id, discord_id, permissions, updated_by, updated_at)
    VALUES (p_guild_id, p_discord_id, v_clean, panel_caller_discord_id(), now())
    ON CONFLICT (guild_id, discord_id)
    DO UPDATE SET permissions = excluded.permissions, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'panel.permissions', p_guild_id, now(), panel_caller_discord_id(), p_discord_id,
          jsonb_build_object('permissions', to_jsonb(CASE WHEN p_permissions IS NULL THEN NULL ELSE v_clean END), 'source', 'panel'));

  RETURN panel_supreme_permissions(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_is_supreme() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_assert_supreme() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_permission_level(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_permissions(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_supreme_permissions(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_supreme_set_permissions(text, text, text[]) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_is_supreme() FROM anon;
    REVOKE ALL ON FUNCTION panel_assert_supreme() FROM anon;
    REVOKE ALL ON FUNCTION panel_permission_level(text, text) FROM anon;
    REVOKE ALL ON FUNCTION panel_permissions(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_supreme_permissions(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_supreme_set_permissions(text, text, text[]) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION panel_assert_supreme() FROM authenticated;
    REVOKE ALL ON FUNCTION panel_permission_level(text, text) FROM authenticated;
    GRANT EXECUTE ON FUNCTION panel_is_supreme() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_permissions(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_supreme_permissions(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_supreme_set_permissions(text, text, text[]) TO authenticated;
  END IF;
END;
$$;
