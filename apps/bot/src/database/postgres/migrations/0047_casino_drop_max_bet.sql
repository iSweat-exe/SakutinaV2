-- Casino : la mise maximale par jeu n'est plus un réglage du serveur. La limite réelle était déjà le plus petit de deux
-- plafonds, et le second (ce que le compte du casino couvre, calculé par `casinoBetCeiling`) décidait dès que la réserve
-- était basse : le réglage ne servait qu'à brider volontairement, au prix d'un champ trompeur dans le panneau.
-- Désormais : plafond fixe par jeu dans le code (`MAX_BET`) et couverture de la réserve. Reste réglable : ouvert ou fermé.
-- Les colonnes sont supprimées (aucune donnée à garder), `panel_casino` renvoie le plafond fixe, et
-- `panel_set_casino_game` ne prend plus de mise maximale (nouvelle signature : l'ancienne est retirée).

ALTER TABLE guild_settings DROP CONSTRAINT IF EXISTS guild_settings_casino_max_bets;
--> statement-breakpoint
ALTER TABLE guild_settings DROP CONSTRAINT IF EXISTS guild_settings_casino_new_max_bets;
--> statement-breakpoint
ALTER TABLE guild_settings
  DROP COLUMN IF EXISTS casino_slots_max_bet,
  DROP COLUMN IF EXISTS casino_blackjack_max_bet,
  DROP COLUMN IF EXISTS casino_roulette_max_bet,
  DROP COLUMN IF EXISTS casino_coinflip_max_bet,
  DROP COLUMN IF EXISTS casino_dice_max_bet,
  DROP COLUMN IF EXISTS casino_wheel_max_bet,
  DROP COLUMN IF EXISTS casino_plinko_max_bet;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_casino(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_games jsonb;
  v_fund bigint;
  v_jackpot bigint;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT coalesce(max(f.balance), 0), coalesce(max(f.jackpot), 0) INTO v_fund, v_jackpot
  FROM casino_fund f WHERE f.guild_id = p_guild_id;

  -- `max_bet` is the game's fixed cap (MAX_BET in the bot); `covered_bet` is what the casino account can pay out right now.
  SELECT jsonb_agg(
    jsonb_build_object(
      'game', d.game,
      'enabled', CASE d.game
        WHEN 'slots' THEN coalesce(s.casino_slots_enabled, true)
        WHEN 'blackjack' THEN coalesce(s.casino_blackjack_enabled, true)
        WHEN 'roulette' THEN coalesce(s.casino_roulette_enabled, true)
        WHEN 'coinflip' THEN coalesce(s.casino_coinflip_enabled, true)
        WHEN 'dice' THEN coalesce(s.casino_dice_enabled, true)
        WHEN 'wheel' THEN coalesce(s.casino_wheel_enabled, true)
        ELSE coalesce(s.casino_plinko_enabled, true)
      END,
      'max_bet', d.def,
      'covered_bet', least(v_fund / 100, (v_fund * 20 / 100) / d.max_net),
      'rounds_24h', st.rounds,
      'house_net_24h', st.net
    ) ORDER BY d.ord
  )
  INTO v_games
  FROM (VALUES (1, 'slots', 500, 119), (2, 'blackjack', 2000, 2), (3, 'roulette', 1000, 35), (4, 'coinflip', 250, 1), (5, 'dice', 500, 9), (6, 'wheel', 500, 4), (7, 'plinko', 250, 19))
    AS d(ord, game, def, max_net)
  LEFT JOIN guild_settings s ON s.guild_id = p_guild_id
  CROSS JOIN LATERAL (
    SELECT
      count(*) FILTER (WHERE d.game <> 'blackjack' OR c.reason = 'casino:blackjack:bet') AS rounds,
      coalesce(sum(c.amount), 0) AS net
    FROM casino_entry c
    WHERE c.guild_id = p_guild_id
      AND c.pool = 'casino'
      AND c.created_at > now() - interval '24 hours'
      AND c.reason LIKE 'casino:' || d.game || ':%'
  ) st;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'currency_name', coalesce((SELECT s.currency_name FROM guild_settings s WHERE s.guild_id = p_guild_id), 'pièces'),
    'min_bet', 10,
    'fund', v_fund,
    'jackpot', v_jackpot,
    'games', v_games
  );
END;
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS panel_set_casino_game(text, text, boolean, integer);
--> statement-breakpoint
-- Ouvre ou ferme un jeu. Journalisé avec son auteur. Renvoie le casino à jour.
CREATE OR REPLACE FUNCTION panel_set_casino_game(
  p_guild_id text,
  p_game text DEFAULT NULL,
  p_enabled boolean DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_game IS NULL OR p_game NOT IN ('slots', 'blackjack', 'roulette', 'coinflip', 'dice', 'wheel', 'plinko') THEN
    RAISE EXCEPTION 'invalid game' USING ERRCODE = '22023';
  END IF;

  IF p_enabled IS NOT NULL THEN
    INSERT INTO guild_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

    UPDATE guild_settings SET
      casino_slots_enabled = CASE WHEN p_game = 'slots' THEN p_enabled ELSE casino_slots_enabled END,
      casino_blackjack_enabled = CASE WHEN p_game = 'blackjack' THEN p_enabled ELSE casino_blackjack_enabled END,
      casino_roulette_enabled = CASE WHEN p_game = 'roulette' THEN p_enabled ELSE casino_roulette_enabled END,
      casino_coinflip_enabled = CASE WHEN p_game = 'coinflip' THEN p_enabled ELSE casino_coinflip_enabled END,
      casino_dice_enabled = CASE WHEN p_game = 'dice' THEN p_enabled ELSE casino_dice_enabled END,
      casino_wheel_enabled = CASE WHEN p_game = 'wheel' THEN p_enabled ELSE casino_wheel_enabled END,
      casino_plinko_enabled = CASE WHEN p_game = 'plinko' THEN p_enabled ELSE casino_plinko_enabled END,
      updated_at = now()
    WHERE guild_id = p_guild_id;

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (
      gen_random_uuid(),
      'settings.casino',
      p_guild_id,
      now(),
      panel_caller_discord_id(),
      NULL,
      jsonb_build_object('game', p_game, 'enabled', p_enabled, 'source', 'panel')
    );
  END IF;

  RETURN panel_casino(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_casino_game(text, text, boolean) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_set_casino_game(text, text, boolean) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_set_casino_game(text, text, boolean) TO authenticated;
  END IF;
END;
$$;
