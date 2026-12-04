-- Communauté : suggestions anonymes, vocaux temporaires, journal de messages. Chaque outil est réglé depuis le panneau
-- (fonctions `panel_set_*`) et lu par le bot ; tous sont COUPÉS par défaut.
--
-- - `guild_voice_channel`  : les salons vocaux que le bot voit, tenus par le bot comme `guild_channel` (0022, salons textuels)
--                            pour choisir le salon d'origine des vocaux temporaires dans le panneau. Aucune donnée de membre.
-- - `suggestion_settings`  : outil ouvert ou non, et salon où les suggestions sont publiées.
-- - `suggestion`           : une ligne par suggestion publiée. Le TEXTE n'est pas gardé (il n'existe que dans le message du
--                            salon). `author_id` n'est JAMAIS montré (ni salon, ni panneau) : il ne sert qu'au délai entre deux
--                            suggestions et à remonter un abus. Purgé à 30 jours (`app/background-jobs.ts`), effacé par
--                            `/me forget`. Les votes sont les réactions du message : Discord les compte, rien n'est gardé ici.
-- - `temp_voice_settings`  : salon d'origine (« rejoindre pour créer »), modèle du nom (`{user}` = nom du membre) et limite de
--                            membres (0 = aucune) des vocaux créés.
-- - `temp_voice`           : les vocaux temporaires vivants, pour les supprimer une fois vides, même après un redémarrage.
-- - `message_log_settings` : journal de messages. Il ne GARDE aucun contenu en base : le bot garde les messages récents en
--                            mémoire seulement, et seulement sur les serveurs qui l'ont activé (voir docs/architecture.md).

CREATE TABLE IF NOT EXISTS guild_voice_channel (
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  name text NOT NULL,
  category text,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, channel_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS suggestion_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  channel_id text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS suggestion (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  author_id text NOT NULL,
  channel_id text NOT NULL,
  message_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS suggestion_author_idx ON suggestion (guild_id, author_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS suggestion_message_idx ON suggestion (message_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS temp_voice_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  hub_channel_id text,
  name_template text NOT NULL DEFAULT '{user}',
  user_limit integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT temp_voice_limit CHECK (user_limit BETWEEN 0 AND 99),
  CONSTRAINT temp_voice_template CHECK (char_length(name_template) BETWEEN 1 AND 50)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS temp_voice (
  channel_id text PRIMARY KEY,
  guild_id text NOT NULL,
  owner_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS temp_voice_guild_idx ON temp_voice (guild_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS message_log_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  channel_id text,
  log_edits boolean NOT NULL DEFAULT true,
  log_deletes boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE guild_voice_channel ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE suggestion_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE suggestion ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE temp_voice_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE temp_voice ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE message_log_settings ENABLE ROW LEVEL SECURITY;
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
      'log_deletes', coalesce((SELECT m.log_deletes FROM message_log_settings m WHERE m.guild_id = p_guild_id), true)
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
-- Ouvre ou ferme les suggestions et choisit leur salon (parmi ceux où le bot écrit). Ouvertes, elles exigent un salon.
-- Journalisé avec son auteur. Renvoie la fiche à jour.
CREATE OR REPLACE FUNCTION panel_set_suggestions(p_guild_id text, p_enabled boolean DEFAULT NULL, p_channel_id text DEFAULT NULL) RETURNS jsonb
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

  INSERT INTO suggestion_settings (guild_id, enabled, channel_id, updated_at)
  VALUES (p_guild_id, p_enabled, p_channel_id, now())
  ON CONFLICT (guild_id) DO UPDATE SET enabled = EXCLUDED.enabled, channel_id = EXCLUDED.channel_id, updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.suggestions', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_strip_nulls(jsonb_build_object('enabled', p_enabled, 'channel', p_channel_id, 'source', 'panel')));

  RETURN panel_community(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Règle les vocaux temporaires : salon d'origine (un vocal que le bot voit), modèle du nom (1 à 50 caractères, sans
-- caractère de contrôle ; `{user}` devient le nom du membre) et limite de membres (0 à 99, 0 = aucune). Ouverts, ils
-- exigent un salon d'origine. Journalisé avec son auteur.
CREATE OR REPLACE FUNCTION panel_set_temp_voice(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_hub_channel_id text DEFAULT NULL,
  p_name_template text DEFAULT '{user}',
  p_user_limit integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid enabled' USING ERRCODE = '22023';
  END IF;

  IF p_name_template IS NULL OR char_length(btrim(p_name_template)) NOT BETWEEN 1 AND 50 OR p_name_template ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'invalid name template' USING ERRCODE = '22023';
  END IF;

  IF p_user_limit IS NULL OR p_user_limit NOT BETWEEN 0 AND 99 THEN
    RAISE EXCEPTION 'invalid user limit' USING ERRCODE = '22023';
  END IF;

  IF p_hub_channel_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM guild_voice_channel c
       WHERE c.guild_id = p_guild_id AND c.channel_id = p_hub_channel_id AND NOT EXISTS (SELECT 1 FROM temp_voice t WHERE t.channel_id = c.channel_id)
     ) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND p_hub_channel_id IS NULL THEN
    RAISE EXCEPTION 'channel required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO temp_voice_settings (guild_id, enabled, hub_channel_id, name_template, user_limit, updated_at)
  VALUES (p_guild_id, p_enabled, p_hub_channel_id, btrim(p_name_template), p_user_limit, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    hub_channel_id = EXCLUDED.hub_channel_id,
    name_template = EXCLUDED.name_template,
    user_limit = EXCLUDED.user_limit,
    updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.temp_voice', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_strip_nulls(jsonb_build_object('enabled', p_enabled, 'hub', p_hub_channel_id, 'userLimit', p_user_limit, 'source', 'panel')));

  RETURN panel_community(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Règle le journal de messages : salon (parmi ceux où le bot écrit) et ce qui est journalisé (suppressions, modifications).
-- Ouvert, il exige un salon et au moins un des deux. Journalisé avec son auteur.
CREATE OR REPLACE FUNCTION panel_set_message_log(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_channel_id text DEFAULT NULL,
  p_log_edits boolean DEFAULT true,
  p_log_deletes boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_enabled IS NULL OR p_log_edits IS NULL OR p_log_deletes IS NULL THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  IF p_channel_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = p_channel_id) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND p_channel_id IS NULL THEN
    RAISE EXCEPTION 'channel required' USING ERRCODE = '22023';
  END IF;

  IF p_enabled AND NOT (p_log_edits OR p_log_deletes) THEN
    RAISE EXCEPTION 'nothing to log' USING ERRCODE = '22023';
  END IF;

  INSERT INTO message_log_settings (guild_id, enabled, channel_id, log_edits, log_deletes, updated_at)
  VALUES (p_guild_id, p_enabled, p_channel_id, p_log_edits, p_log_deletes, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    channel_id = EXCLUDED.channel_id,
    log_edits = EXCLUDED.log_edits,
    log_deletes = EXCLUDED.log_deletes,
    updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.message_log', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_strip_nulls(jsonb_build_object('enabled', p_enabled, 'channel', p_channel_id, 'edits', p_log_edits, 'deletes', p_log_deletes, 'source', 'panel')));

  RETURN panel_community(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_community(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_suggestions(text, boolean, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_temp_voice(text, boolean, text, text, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_message_log(text, boolean, text, boolean, boolean) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_community(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_suggestions(text, boolean, text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_temp_voice(text, boolean, text, text, integer) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_message_log(text, boolean, text, boolean, boolean) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_community(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_suggestions(text, boolean, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_temp_voice(text, boolean, text, text, integer) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_message_log(text, boolean, text, boolean, boolean) TO authenticated;
  END IF;
END;
$$;
