-- Développeurs du bot : l'équipe (ou le propriétaire) de l'application Discord, plus `DEVELOPER_IDS`. C'est le bot qui
-- écrit cette table (il remplace l'ensemble à chaque synchronisation) : le panneau ne la lit jamais directement, il
-- passe par les fonctions `panel_dev_*`, qui refusent quiconque n'y figure pas. Retirer quelqu'un de l'équipe Discord
-- lui retire donc l'accès au panneau à la synchronisation suivante.
CREATE TABLE IF NOT EXISTS bot_developer (
  discord_id text PRIMARY KEY,
  source text NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bot_developer_source CHECK (source IN ('application', 'env'))
);
--> statement-breakpoint
ALTER TABLE bot_developer ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Refuse quiconque n'est pas développeur du bot. L'identité vient de `auth.identities` (fournisseur Discord), jamais de
-- `user_metadata` que l'utilisateur peut modifier lui-même.
CREATE OR REPLACE FUNCTION panel_assert_developer() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM bot_developer d
    JOIN auth.identities i ON i.provider = 'discord' AND i.provider_id = d.discord_id
    WHERE i.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint
-- L'appelant est-il développeur ? Sert au panneau à choisir entre la page /dev et un refus ; ne révèle rien d'autre.
CREATE OR REPLACE FUNCTION panel_is_developer() RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_signed_in();

  RETURN EXISTS (
    SELECT 1
    FROM bot_developer d
    JOIN auth.identities i ON i.provider = 'discord' AND i.provider_id = d.discord_id
    WHERE i.user_id = auth.uid()
  );
END;
$$;
--> statement-breakpoint
-- Vue d'ensemble du bot, tous serveurs confondus (page /dev).
CREATE OR REPLACE FUNCTION panel_dev_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'guilds', (SELECT count(*) FROM bot_guild),
    'members', (SELECT coalesce(sum(member_count), 0) FROM bot_guild),
    'humans', (SELECT coalesce(sum(human_count), 0) FROM bot_guild),
    'developers', (SELECT count(*) FROM bot_developer),
    'developers_synced_at', (SELECT max(synced_at) FROM bot_developer),
    'latest_version', (SELECT version FROM changelog_entry ORDER BY released_on DESC, sort ASC LIMIT 1),
    'recent_guilds', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object('id', g.guild_id, 'name', g.name, 'icon', g.icon, 'member_count', g.member_count, 'joined_at', g.joined_at)
          ORDER BY g.joined_at DESC
        )
        FROM (SELECT * FROM bot_guild ORDER BY joined_at DESC LIMIT 10) g
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_assert_developer() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_is_developer() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_overview() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_assert_developer() FROM anon;
    REVOKE ALL ON FUNCTION panel_is_developer() FROM anon;
    REVOKE ALL ON FUNCTION panel_dev_overview() FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION panel_assert_developer() FROM authenticated;
    GRANT EXECUTE ON FUNCTION panel_is_developer() TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_dev_overview() TO authenticated;
  END IF;
END;
$$;
