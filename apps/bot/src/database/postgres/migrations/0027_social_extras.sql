-- Social, suite : compteurs « donnés », vie privée (blocage, refus des interactions) et anniversaire de mariage.
--
-- - `social_given`   : « combien de fois ce membre a FAIT cette action » dans une portée (un serveur, ou `dm:<salon>` pour une
--                      conversation privée : même convention que `social_count`, voir 0025). Mêmes règles de conservation :
--                      un compteur de jeu, gardé jusqu'à une remise à zéro (panneau) ou `/me forget`. Jamais de message.
-- - `social_optout`  : une ligne = ce membre ne veut recevoir aucune interaction (`/social privacy`). Réglage personnel, donc
--                      GLOBAL (valable partout, serveurs et messages privés), comme le mariage. Le panneau ne le lit pas.
-- - `social_block`   : `member_id` ne veut pas que `blocked_id` le vise (interactions et demandes en mariage). Également
--                      global et invisible du panneau. `/me forget` supprime les blocages posés par le membre ; ceux qui le
--                      visent appartiennent à d'autres personnes et restent.
-- - `marriage.anniversary_notified_year` : dernière année dont l'anniversaire a été souhaité (une seule fois par an).
--
-- `panel_reset_social_counts` remet aussi à zéro les compteurs donnés du serveur (même périmètre que les reçus).

CREATE TABLE IF NOT EXISTS social_given (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  action text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, member_id, action),
  CONSTRAINT social_given_positive CHECK (count >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS social_given_member_idx ON social_given (member_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS social_optout (
  member_id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS social_block (
  member_id text NOT NULL,
  blocked_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, blocked_id),
  CONSTRAINT social_block_distinct CHECK (member_id <> blocked_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS social_block_blocked_idx ON social_block (blocked_id);
--> statement-breakpoint
ALTER TABLE marriage ADD COLUMN IF NOT EXISTS anniversary_notified_year integer;
--> statement-breakpoint
ALTER TABLE social_given ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE social_optout ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE social_block ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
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

  DELETE FROM social_given g
  WHERE g.guild_id = p_guild_id
    AND (p_member_id IS NULL OR g.member_id = p_member_id)
    AND (p_action IS NULL OR g.action = p_action);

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
