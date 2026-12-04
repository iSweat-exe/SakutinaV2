-- Action Nasdaq : une entreprise du marché dont le cours est lu sur la bourse (l'ETF QQQ, qui suit le Nasdaq-100), pas
-- fait par l'activité des joueurs. 1 pièce = 1 dollar. Le serveur est la contrepartie comme pour l'action Casino : tout
-- l'argent passe par la réserve, qui ne paie jamais au-delà de son solde (SB-CLE).
--
-- - `economy_account.nasdaq_shares` : actions Nasdaq d'un membre, dans la même transaction que son portefeuille et le
--                                    grand livre (jamais de position sans l'écriture d'argent correspondante).
-- - `market_quote`                 : le dernier cours lu, une ligne par symbole, commun à tous les serveurs. Donnée
--                                    publique de marché : aucune donnée de membre. Écrit par le bot seul.

ALTER TABLE economy_account ADD COLUMN IF NOT EXISTS nasdaq_shares bigint NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE economy_account ADD CONSTRAINT economy_account_nasdaq_shares CHECK (nasdaq_shares >= 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS market_quote (
  symbol text PRIMARY KEY,
  price_cents bigint NOT NULL,
  previous_close_cents bigint,
  source text NOT NULL,
  fetched_at timestamptz NOT NULL,
  CONSTRAINT market_quote_prices CHECK (price_cents > 0 AND (previous_close_cents IS NULL OR previous_close_cents > 0))
);
--> statement-breakpoint
ALTER TABLE market_quote ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- L'action Nasdaq d'un serveur, pour l'administrateur : le cours lu, d'où et quand, ce que les membres en détiennent et ce
-- que la réserve leur devrait au cours actuel (son exposition). Sans cours encore lu : `price_cents` nul.
CREATE OR REPLACE FUNCTION panel_nasdaq(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  q market_quote%ROWTYPE;
  v_holders integer;
  v_shares bigint;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO q FROM market_quote WHERE symbol = 'QQQ';
  SELECT count(*), coalesce(sum(nasdaq_shares), 0) INTO v_holders, v_shares
  FROM economy_account WHERE guild_id = p_guild_id AND nasdaq_shares > 0;

  RETURN jsonb_build_object(
    'symbol', 'QQQ',
    'price_cents', q.price_cents,
    'previous_close_cents', q.previous_close_cents,
    'source', q.source,
    'fetched_at', q.fetched_at,
    'holders', v_holders,
    'shares_held', v_shares,
    'value_held', CASE WHEN q.price_cents IS NULL THEN 0 ELSE floor(v_shares * q.price_cents / 100.0)::bigint END
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_nasdaq(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_nasdaq(text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_nasdaq(text) TO authenticated;
  END IF;
END;
$$;
