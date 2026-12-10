-- Module « images NSFW » (/nsfw) : interrupteur par serveur, fermé par défaut.
--
-- Un administrateur doit l'ouvrir lui-même depuis la page Modules du panneau. Même ouvert, le bot refuse la commande
-- hors des salons que Discord marque comme soumis à une limite d'âge.

ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS nsfw_enabled boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_modules(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN (
    SELECT jsonb_build_object(
      'antiraid', coalesce(s.antiraid_enabled, false),
      'casino', coalesce(s.casino_enabled, true),
      'phaethon', coalesce(s.phaethon_enabled, true),
      'profiling', coalesce(s.profiling_enabled, true),
      'nsfw', coalesce(s.nsfw_enabled, false),
      'raid_active', EXISTS (SELECT 1 FROM raid_event r WHERE r.guild_id = p_guild_id AND r.ended_at IS NULL)
    )
    FROM (SELECT 1) one
    LEFT JOIN guild_settings s ON s.guild_id = p_guild_id
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_module(p_guild_id text, p_module text DEFAULT NULL, p_enabled boolean DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_module IS NULL OR p_module NOT IN ('antiraid', 'casino', 'phaethon', 'profiling', 'nsfw') OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid module' USING ERRCODE = '22023';
  END IF;

  INSERT INTO guild_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

  UPDATE guild_settings SET
    antiraid_enabled = CASE WHEN p_module = 'antiraid' THEN p_enabled ELSE antiraid_enabled END,
    casino_enabled = CASE WHEN p_module = 'casino' THEN p_enabled ELSE casino_enabled END,
    phaethon_enabled = CASE WHEN p_module = 'phaethon' THEN p_enabled ELSE phaethon_enabled END,
    profiling_enabled = CASE WHEN p_module = 'profiling' THEN p_enabled ELSE profiling_enabled END,
    nsfw_enabled = CASE WHEN p_module = 'nsfw' THEN p_enabled ELSE nsfw_enabled END,
    updated_at = now()
  WHERE guild_id = p_guild_id;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'settings.module', p_guild_id, now(), panel_caller_discord_id(), NULL,
          jsonb_build_object('module', p_module, 'enabled', p_enabled, 'source', 'panel'));

  RETURN panel_modules(p_guild_id);
END;
$$;
