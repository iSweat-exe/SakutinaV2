-- Journal du serveur : le journal de messages (0028) couvre désormais tout ce qui se passe sur le serveur. Même table, même
-- salon, mêmes règles : tout est COUPÉ par défaut et réglé depuis le panneau. Cinq catégories s'ajoutent aux modifications et
-- suppressions de messages : arrivées et départs de membres, connexions vocales, rôles (créés, modifiés, supprimés, donnés
-- ou retirés), salons (créés, modifiés, supprimés) et emojis. Rien de plus n'est GARDÉ : le bot publie chaque événement dans le
-- salon choisi et l'oublie ; seuls les messages passent par la copie en mémoire du processus (voir docs/architecture.md).
--
-- Les catégories valent `true` par défaut : un serveur qui a déjà ouvert son journal reçoit tout, comme demandé ; l'administrateur
-- décoche ce qu'il ne veut pas. `panel_set_message_log` change de signature : l'ancienne est supprimée.

ALTER TABLE message_log_settings
  ADD COLUMN IF NOT EXISTS log_members boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS log_voice boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS log_roles boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS log_channels boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS log_emojis boolean NOT NULL DEFAULT true;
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
      'log_edits', coalesce((SELECT m.log_edits FROM message_log_settings m WHERE m.guild_id = p_guild_id), true),
      'log_deletes', coalesce((SELECT m.log_deletes FROM message_log_settings m WHERE m.guild_id = p_guild_id), true),
      'log_members', coalesce((SELECT m.log_members FROM message_log_settings m WHERE m.guild_id = p_guild_id), true),
      'log_voice', coalesce((SELECT m.log_voice FROM message_log_settings m WHERE m.guild_id = p_guild_id), true),
      'log_roles', coalesce((SELECT m.log_roles FROM message_log_settings m WHERE m.guild_id = p_guild_id), true),
      'log_channels', coalesce((SELECT m.log_channels FROM message_log_settings m WHERE m.guild_id = p_guild_id), true),
      'log_emojis', coalesce((SELECT m.log_emojis FROM message_log_settings m WHERE m.guild_id = p_guild_id), true)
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
-- Règle le journal du serveur : salon (parmi ceux où le bot écrit) et ce qui est journalisé (sept catégories). Ouvert, il
-- exige un salon et au moins une catégorie. Journalisé avec son auteur.
CREATE OR REPLACE FUNCTION panel_set_message_log(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_channel_id text DEFAULT NULL,
  p_log_edits boolean DEFAULT true,
  p_log_deletes boolean DEFAULT true,
  p_log_members boolean DEFAULT true,
  p_log_voice boolean DEFAULT true,
  p_log_roles boolean DEFAULT true,
  p_log_channels boolean DEFAULT true,
  p_log_emojis boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NULL OR p_log_edits IS NULL OR p_log_deletes IS NULL OR p_log_members IS NULL OR p_log_voice IS NULL
     OR p_log_roles IS NULL OR p_log_channels IS NULL OR p_log_emojis IS NULL THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  IF p_channel_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = p_channel_id) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND p_channel_id IS NULL THEN
    RAISE EXCEPTION 'channel required' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND NOT (p_log_edits OR p_log_deletes OR p_log_members OR p_log_voice OR p_log_roles OR p_log_channels OR p_log_emojis) THEN
    RAISE EXCEPTION 'nothing to log' USING ERRCODE = '22023';
  END IF;

  INSERT INTO message_log_settings (guild_id, enabled, channel_id, log_edits, log_deletes, log_members, log_voice, log_roles, log_channels, log_emojis, updated_at)
  VALUES (p_guild_id, p_enabled, p_channel_id, p_log_edits, p_log_deletes, p_log_members, p_log_voice, p_log_roles, p_log_channels, p_log_emojis, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    channel_id = EXCLUDED.channel_id,
    log_edits = EXCLUDED.log_edits,
    log_deletes = EXCLUDED.log_deletes,
    log_members = EXCLUDED.log_members,
    log_voice = EXCLUDED.log_voice,
    log_roles = EXCLUDED.log_roles,
    log_channels = EXCLUDED.log_channels,
    log_emojis = EXCLUDED.log_emojis,
    updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.message_log', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_strip_nulls(jsonb_build_object(
            'enabled', p_enabled, 'channel', p_channel_id, 'edits', p_log_edits, 'deletes', p_log_deletes,
            'members', p_log_members, 'voice', p_log_voice, 'roles', p_log_roles, 'channels', p_log_channels,
            'emojis', p_log_emojis, 'source', 'panel')));

  RETURN panel_community(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_message_log(text, boolean, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_set_message_log(text, boolean, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_set_message_log(text, boolean, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean) TO authenticated;
  END IF;
END;
$$;
