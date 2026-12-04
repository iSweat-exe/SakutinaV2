-- Casino : trois nouveaux jeux à issue immédiate, réglés comme les autres depuis le panneau (ouvert ou fermé, mise maximale).
--
-- - `dice`   : dés de 1 à 100, chance choisie de 10 à 90 %, gain = 97 % du multiple équitable (rendement 97 %), pire gain net 9 fois la mise.
-- - `wheel`  : roue de vingt cases de 0 à 5 fois la mise (rendement 95 %), pire gain net 4 fois la mise.
-- - `plinko` : bille dans l'une de 9 cases, trois niveaux de risque (rendements 96,2 à 96,6 %), pire gain net 19 fois la mise.
--
-- Règles de l'économie fermée (docs/architecture.md) : aucun jeu ne rend plus que la mise en moyenne ; une partie est écrite en
-- UNE entrée atomique du grand livre ; le compte du casino paie les gains, sans jamais passer sous zéro, et la mise maximale est
-- bornée par le pire gain net du jeu (`WORST_NET` côté bot, repris ici dans `panel_casino`). Les valeurs par défaut ouvrent
-- les jeux avec des plafonds prudents (500, 500, 250). `panel_casino` et `panel_set_casino_game` connaissent les sept jeux.

ALTER TABLE guild_settings
  ADD COLUMN IF NOT EXISTS casino_dice_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS casino_dice_max_bet integer NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS casino_wheel_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS casino_wheel_max_bet integer NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS casino_plinko_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS casino_plinko_max_bet integer NOT NULL DEFAULT 250;
--> statement-breakpoint
ALTER TABLE guild_settings ADD CONSTRAINT guild_settings_casino_new_max_bets CHECK (
  casino_dice_max_bet BETWEEN 10 AND 100000
  AND casino_wheel_max_bet BETWEEN 10 AND 100000
  AND casino_plinko_max_bet BETWEEN 10 AND 100000
);
--> statement-breakpoint
-- Le casino d'un serveur : chaque jeu (ouvert ou non, mise maximale réglée et mise que le compte du casino couvre vraiment,
-- valeur par défaut, parties et résultat des dernières 24 h) et le compte du casino lui-même.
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
      'max_bet', CASE d.game
        WHEN 'slots' THEN coalesce(s.casino_slots_max_bet, d.def)
        WHEN 'blackjack' THEN coalesce(s.casino_blackjack_max_bet, d.def)
        WHEN 'roulette' THEN coalesce(s.casino_roulette_max_bet, d.def)
        WHEN 'coinflip' THEN coalesce(s.casino_coinflip_max_bet, d.def)
        WHEN 'dice' THEN coalesce(s.casino_dice_max_bet, d.def)
        WHEN 'wheel' THEN coalesce(s.casino_wheel_max_bet, d.def)
        ELSE coalesce(s.casino_plinko_max_bet, d.def)
      END,
      'covered_bet', least(v_fund / 100, (v_fund * 20 / 100) / d.max_net),
      'default_max_bet', d.def,
      'rounds_24h', st.rounds,
      'house_net_24h', st.net
    ) ORDER BY d.ord
  )
  INTO v_games
  FROM (VALUES (1, 'slots', 500, 119), (2, 'blackjack', 2000, 2), (3, 'roulette', 1000, 35), (4, 'coinflip', 250, 1), (5, 'dice', 500, 9), (6, 'wheel', 500, 4), (7, 'plinko', 250, 19))
    AS d(ord, game, def, max_net)
  LEFT JOIN guild_settings s ON s.guild_id = p_guild_id
  CROSS JOIN LATERAL (
    -- Une main de blackjack compte une fois (sa mise) ; les autres jeux écrivent une ligne par partie non nulle.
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
    'bet_ceiling', 100000,
    'fund', v_fund,
    'jackpot', v_jackpot,
    'games', v_games
  );
END;
$$;
--> statement-breakpoint
-- Ouvre ou ferme un jeu, ou change sa mise maximale (les arguments omis ne changent rien). Journalisé avec son auteur.
-- Renvoie le casino à jour.
CREATE OR REPLACE FUNCTION panel_set_casino_game(
  p_guild_id text,
  p_game text DEFAULT NULL,
  p_enabled boolean DEFAULT NULL,
  p_max_bet integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_game IS NULL OR p_game NOT IN ('slots', 'blackjack', 'roulette', 'coinflip', 'dice', 'wheel', 'plinko') THEN
    RAISE EXCEPTION 'invalid game' USING ERRCODE = '22023';
  END IF;
  IF p_max_bet IS NOT NULL AND p_max_bet NOT BETWEEN 10 AND 100000 THEN
    RAISE EXCEPTION 'invalid max bet' USING ERRCODE = '22023';
  END IF;

  IF p_enabled IS NOT NULL OR p_max_bet IS NOT NULL THEN
    INSERT INTO guild_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

    UPDATE guild_settings SET
      casino_slots_enabled = CASE WHEN p_game = 'slots' THEN coalesce(p_enabled, casino_slots_enabled) ELSE casino_slots_enabled END,
      casino_slots_max_bet = CASE WHEN p_game = 'slots' THEN coalesce(p_max_bet, casino_slots_max_bet) ELSE casino_slots_max_bet END,
      casino_blackjack_enabled = CASE WHEN p_game = 'blackjack' THEN coalesce(p_enabled, casino_blackjack_enabled) ELSE casino_blackjack_enabled END,
      casino_blackjack_max_bet = CASE WHEN p_game = 'blackjack' THEN coalesce(p_max_bet, casino_blackjack_max_bet) ELSE casino_blackjack_max_bet END,
      casino_roulette_enabled = CASE WHEN p_game = 'roulette' THEN coalesce(p_enabled, casino_roulette_enabled) ELSE casino_roulette_enabled END,
      casino_roulette_max_bet = CASE WHEN p_game = 'roulette' THEN coalesce(p_max_bet, casino_roulette_max_bet) ELSE casino_roulette_max_bet END,
      casino_coinflip_enabled = CASE WHEN p_game = 'coinflip' THEN coalesce(p_enabled, casino_coinflip_enabled) ELSE casino_coinflip_enabled END,
      casino_coinflip_max_bet = CASE WHEN p_game = 'coinflip' THEN coalesce(p_max_bet, casino_coinflip_max_bet) ELSE casino_coinflip_max_bet END,
      casino_dice_enabled = CASE WHEN p_game = 'dice' THEN coalesce(p_enabled, casino_dice_enabled) ELSE casino_dice_enabled END,
      casino_dice_max_bet = CASE WHEN p_game = 'dice' THEN coalesce(p_max_bet, casino_dice_max_bet) ELSE casino_dice_max_bet END,
      casino_wheel_enabled = CASE WHEN p_game = 'wheel' THEN coalesce(p_enabled, casino_wheel_enabled) ELSE casino_wheel_enabled END,
      casino_wheel_max_bet = CASE WHEN p_game = 'wheel' THEN coalesce(p_max_bet, casino_wheel_max_bet) ELSE casino_wheel_max_bet END,
      casino_plinko_enabled = CASE WHEN p_game = 'plinko' THEN coalesce(p_enabled, casino_plinko_enabled) ELSE casino_plinko_enabled END,
      casino_plinko_max_bet = CASE WHEN p_game = 'plinko' THEN coalesce(p_max_bet, casino_plinko_max_bet) ELSE casino_plinko_max_bet END,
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
      jsonb_strip_nulls(jsonb_build_object(
        'game', p_game,
        'enabled', p_enabled,
        'max_bet', p_max_bet,
        'source', 'panel'
      ))
    );
  END IF;

  RETURN panel_casino(p_guild_id);
END;
$$;
