-- Les outils d'un serveur (suggestions, vocaux temporaires, journal, compteur infini) et les salons à choisir (textuels où le bot écrit, et vocaux). Sans réglage : tout coupé.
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
    'counting', jsonb_build_object(
      'enabled', EXISTS (SELECT 1 FROM counting_settings k WHERE k.guild_id = p_guild_id),
      'channel_id', (SELECT k.channel_id FROM counting_settings k WHERE k.guild_id = p_guild_id)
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
-- Ouvre ou ferme le compteur infini et choisit son salon (parmi ceux où le bot écrit). Ouvert, il exige un salon ;
-- fermé, le salon est oublié. Journalisé avec son auteur. Renvoie la fiche à jour.
CREATE OR REPLACE FUNCTION panel_set_counting(p_guild_id text, p_enabled boolean DEFAULT NULL, p_channel_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid enabled' USING ERRCODE = '22023';
  END IF;

  IF p_channel_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = p_channel_id) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND p_channel_id IS NULL THEN
    RAISE EXCEPTION 'channel required' USING ERRCODE = '22023';
  END IF;

  IF p_enabled THEN
    INSERT INTO counting_settings (guild_id, channel_id, updated_at)
    VALUES (p_guild_id, p_channel_id, now())
    ON CONFLICT (guild_id) DO UPDATE SET channel_id = EXCLUDED.channel_id, updated_at = now();
  ELSE
    DELETE FROM counting_settings WHERE guild_id = p_guild_id;
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.counting', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_strip_nulls(jsonb_build_object('enabled', p_enabled, 'channel', p_channel_id, 'source', 'panel')));

  RETURN panel_community(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_counting(text, boolean, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_set_counting(text, boolean, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_set_counting(text, boolean, text) TO authenticated;
  END IF;
END;
$$;
