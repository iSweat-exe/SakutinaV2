-- L'administrateur suprême a toujours accès à /dev, même s'il ne figure pas (encore) dans `bot_developer`. Le reste de
-- l'équipe de l'application Discord y accède déjà par cette table ; seule la gestion des permissions reste au suprême.
CREATE OR REPLACE FUNCTION panel_assert_developer() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT panel_is_developer() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_is_developer() RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_signed_in();

  RETURN panel_caller_discord_id() = '1138590489176707093' OR EXISTS (
    SELECT 1
    FROM bot_developer d
    JOIN auth.identities i ON i.provider = 'discord' AND i.provider_id = d.discord_id
    WHERE i.user_id = auth.uid()
  );
END;
$$;
