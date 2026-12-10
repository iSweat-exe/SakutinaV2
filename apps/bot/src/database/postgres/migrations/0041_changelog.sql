-- Journal des nouveautés (lot 5 de la progression).
--
-- - `changelog_entry` : les notes de chaque version, écrites dans le dépôt (`domain/changelog/entries.ts`) et recopiées
--   au démarrage du bot pour que le panneau les lise (pagination des anciennes versions).
-- - `changelog_settings` : par serveur, l'annonce est-elle ouverte et dans quel salon (réglé depuis le panneau).
-- - `changelog_posted` : les versions déjà annoncées sur un serveur ; l'insertion est ce qui réserve l'annonce, donc une
--   version n'est jamais annoncée deux fois.

CREATE TABLE IF NOT EXISTS changelog_entry (
  version text PRIMARY KEY,
  released_on date NOT NULL,
  title text NOT NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS changelog_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  channel_id text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT changelog_settings_channel CHECK (NOT enabled OR channel_id IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS changelog_posted (
  guild_id text NOT NULL,
  version text NOT NULL,
  posted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, version)
);
--> statement-breakpoint
ALTER TABLE changelog_entry ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE changelog_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE changelog_posted ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Les réglages du journal et une page (5 versions, la plus récente d'abord) avec la date d'annonce sur ce serveur.
CREATE OR REPLACE FUNCTION panel_changelog(p_guild_id text, p_page integer DEFAULT 1) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_total integer;
  v_pages integer;
  v_page integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT count(*) INTO v_total FROM changelog_entry;
  v_pages := greatest(1, ceil(v_total / 5.0)::integer);
  v_page := least(greatest(coalesce(p_page, 1), 1), v_pages);

  RETURN jsonb_build_object(
    'enabled', coalesce((SELECT s.enabled FROM changelog_settings s WHERE s.guild_id = p_guild_id), false),
    'channel_id', (SELECT s.channel_id FROM changelog_settings s WHERE s.guild_id = p_guild_id),
    'text_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_channel c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb),
    'page', v_page,
    'pages', v_pages,
    'total', v_total,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'version', e.version, 'date', e.released_on, 'title', e.title, 'items', e.items,
        'posted_at', (SELECT p.posted_at FROM changelog_posted p WHERE p.guild_id = p_guild_id AND p.version = e.version)
      ) ORDER BY e.sort)
      FROM (SELECT * FROM changelog_entry ORDER BY sort LIMIT 5 OFFSET (v_page - 1) * 5) e
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Ouvre ou ferme l'annonce et choisit son salon (un salon connu du bot est exigé pour l'ouvrir).
CREATE OR REPLACE FUNCTION panel_set_changelog(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_enabled boolean;
  v_channel text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
  END IF;

  SELECT s.enabled, s.channel_id INTO v_enabled, v_channel FROM changelog_settings s WHERE s.guild_id = p_guild_id;
  v_enabled := coalesce(v_enabled, false);

  IF p_settings ? 'enabled' THEN
    IF jsonb_typeof(p_settings->'enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'invalid value' USING ERRCODE = '22023';
    END IF;

    v_enabled := (p_settings->>'enabled')::boolean;
  END IF;

  IF p_settings ? 'channel_id' THEN
    IF jsonb_typeof(p_settings->'channel_id') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
    END IF;

    v_channel := p_settings->>'channel_id';
  END IF;

  IF v_channel IS NOT NULL AND NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = v_channel) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  IF v_enabled AND v_channel IS NULL THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  INSERT INTO changelog_settings (guild_id, enabled, channel_id, updated_at) VALUES (p_guild_id, v_enabled, v_channel, now())
  ON CONFLICT (guild_id) DO UPDATE SET enabled = EXCLUDED.enabled, channel_id = EXCLUDED.channel_id, updated_at = now();

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.changelog', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_build_object('enabled', v_enabled, 'channel', v_channel, 'source', 'panel'));

  RETURN panel_changelog(p_guild_id, 1);
END;
$$;
--> statement-breakpoint
-- Les nouveautés pour un membre (côté Utilisateur) : une page de 5 versions, sans réglage.
CREATE OR REPLACE FUNCTION panel_my_changelog(p_guild_id text, p_page integer DEFAULT 1) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_total integer;
  v_pages integer;
  v_page integer;
BEGIN
  PERFORM panel_assert_member(p_guild_id);

  SELECT count(*) INTO v_total FROM changelog_entry;
  v_pages := greatest(1, ceil(v_total / 5.0)::integer);
  v_page := least(greatest(coalesce(p_page, 1), 1), v_pages);

  RETURN jsonb_build_object(
    'page', v_page,
    'pages', v_pages,
    'total', v_total,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('version', e.version, 'date', e.released_on, 'title', e.title, 'items', e.items) ORDER BY e.sort)
      FROM (SELECT * FROM changelog_entry ORDER BY sort LIMIT 5 OFFSET (v_page - 1) * 5) e
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_changelog(text, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_changelog(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_my_changelog(text, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_changelog(text, integer) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_changelog(text, jsonb) FROM anon;
    REVOKE ALL ON FUNCTION panel_my_changelog(text, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_changelog(text, integer) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_changelog(text, jsonb) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_my_changelog(text, integer) TO authenticated;
  END IF;
END
$$;
