-- Journal du serveur : le journal de messages (0028) couvre désormais tout ce qui se passe sur le serveur, au choix précis.
-- Même table, même salon, mêmes règles : tout est COUPÉ par défaut et réglé depuis le panneau. L'administrateur coche
-- EXACTEMENT les événements qu'il veut parmi dix-huit (modification et suppression de message, arrivée et départ de membre,
-- rôle donné ou retiré à un membre, connexion, déconnexion et changement de salon vocal, rôle créé, modifié ou supprimé,
-- salon créé, modifié ou supprimé, emoji ajouté, modifié ou supprimé), ou tout. Rien de plus n'est GARDÉ : le bot publie chaque
-- événement dans le salon choisi et l'oublie ; seuls les messages passent par la copie en mémoire du processus (docs/architecture.md).
--
-- `log_events` remplace `log_edits` et `log_deletes` : un serveur qui avait déjà ouvert son journal garde ses choix pour les
-- messages et reçoit en plus tous les nouveaux événements ; l'administrateur décoche ce qu'il ne veut pas. La liste est
-- validée en base (valeurs connues seulement). `panel_set_message_log` change de signature : l'ancienne est supprimée.

ALTER TABLE message_log_settings
  ADD COLUMN IF NOT EXISTS log_events text[] NOT NULL DEFAULT ARRAY['channel_create', 'channel_delete', 'channel_update', 'emoji_create', 'emoji_delete', 'emoji_update', 'member_join', 'member_leave', 'member_role_add', 'member_role_remove', 'message_delete', 'message_edit', 'role_create', 'role_delete', 'role_update', 'voice_join', 'voice_leave', 'voice_move']::text[];
--> statement-breakpoint
UPDATE message_log_settings
SET log_events = ARRAY(
  SELECT e FROM unnest(log_events) AS e
  WHERE (e <> 'message_edit' OR log_edits) AND (e <> 'message_delete' OR log_deletes)
);
--> statement-breakpoint
ALTER TABLE message_log_settings
  ADD CONSTRAINT message_log_events_known CHECK (log_events <@ ARRAY['channel_create', 'channel_delete', 'channel_update', 'emoji_create', 'emoji_delete', 'emoji_update', 'member_join', 'member_leave', 'member_role_add', 'member_role_remove', 'message_delete', 'message_edit', 'role_create', 'role_delete', 'role_update', 'voice_join', 'voice_leave', 'voice_move']::text[]);
--> statement-breakpoint
-- Les trois outils d'un serveur et les salons à choisir (textuels où le bot écrit, et vocaux). Sans réglage : tout coupé.
-- Jamais d'auteur de suggestion : seulement le nombre de suggestions des 30 derniers jours.
CREATE OR REPLACE FUNCTION panel_community(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'suggestions', jsonb_build_object(
      'enabled', coalesce((SELECT s.enabled FROM suggestion_settings s WHERE s.guild_id = p_guild_id), false),
      'channel_id', (SELECT s.channel_id FROM suggestion_settings s WHERE s.guild_id = p_guild_id),
      'sent_30d', (SELECT count(*) FROM suggestion x WHERE x.guild_id = p_guild_id AND x.created_at > now() - interval '30 days')
    ),
    'voice', jsonb_build_object(
      'enabled', coalesce((SELECT v.enabled FROM temp_voice_settings v WHERE v.guild_id = p_guild_id), false),
      'hub_channel_id', (SELECT v.hub_channel_id FROM temp_voice_settings v WHERE v.guild_id = p_guild_id),
      'name_template', coalesce((SELECT v.name_template FROM temp_voice_settings v WHERE v.guild_id = p_guild_id), '{user}'),
      'user_limit', coalesce((SELECT v.user_limit FROM temp_voice_settings v WHERE v.guild_id = p_guild_id), 0),
      'active', (SELECT count(*) FROM temp_voice t WHERE t.guild_id = p_guild_id)
    ),
    'message_log', jsonb_build_object(
      'enabled', coalesce((SELECT m.enabled FROM message_log_settings m WHERE m.guild_id = p_guild_id), false),
      'channel_id', (SELECT m.channel_id FROM message_log_settings m WHERE m.guild_id = p_guild_id),
      'events', to_jsonb(coalesce((SELECT m.log_events FROM message_log_settings m WHERE m.guild_id = p_guild_id), ARRAY['channel_create', 'channel_delete', 'channel_update', 'emoji_create', 'emoji_delete', 'emoji_update', 'member_join', 'member_leave', 'member_role_add', 'member_role_remove', 'message_delete', 'message_edit', 'role_create', 'role_delete', 'role_update', 'voice_join', 'voice_leave', 'voice_move']::text[]))
    ),
    'text_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_channel c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb),
    'voice_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_voice_channel c
      WHERE c.guild_id = p_guild_id AND NOT EXISTS (SELECT 1 FROM temp_voice t WHERE t.channel_id = c.channel_id)
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS panel_set_message_log(text, boolean, text, boolean, boolean);
--> statement-breakpoint
ALTER TABLE message_log_settings DROP COLUMN log_edits, DROP COLUMN log_deletes;
--> statement-breakpoint
-- Règle le journal du serveur : salon (parmi ceux où le bot écrit) et événements journalisés (valeurs connues seulement,
-- sans doublon). Ouvert, il exige un salon et au moins un événement. Journalisé avec son auteur.
CREATE OR REPLACE FUNCTION panel_set_message_log(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_channel_id text DEFAULT NULL,
  p_events text[] DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_events text[];
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NULL OR p_events IS NULL OR array_position(p_events, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  IF NOT (p_events <@ ARRAY['channel_create', 'channel_delete', 'channel_update', 'emoji_create', 'emoji_delete', 'emoji_update', 'member_join', 'member_leave', 'member_role_add', 'member_role_remove', 'message_delete', 'message_edit', 'role_create', 'role_delete', 'role_update', 'voice_join', 'voice_leave', 'voice_move']::text[]) THEN
    RAISE EXCEPTION 'invalid event' USING ERRCODE = '22023';
  END IF;

  v_events := ARRAY(SELECT DISTINCT e FROM unnest(p_events) AS e ORDER BY e);

  IF p_channel_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = p_channel_id) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND p_channel_id IS NULL THEN
    RAISE EXCEPTION 'channel required' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND cardinality(v_events) = 0 THEN
    RAISE EXCEPTION 'nothing to log' USING ERRCODE = '22023';
  END IF;

  INSERT INTO message_log_settings (guild_id, enabled, channel_id, log_events, updated_at)
  VALUES (p_guild_id, p_enabled, p_channel_id, v_events, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    channel_id = EXCLUDED.channel_id,
    log_events = EXCLUDED.log_events,
    updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.message_log', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_strip_nulls(jsonb_build_object('enabled', p_enabled, 'channel', p_channel_id, 'events', to_jsonb(v_events), 'source', 'panel')));

  RETURN panel_community(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_message_log(text, boolean, text, text[]) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_set_message_log(text, boolean, text, text[]) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_set_message_log(text, boolean, text, text[]) TO authenticated;
  END IF;
END;
$$;
