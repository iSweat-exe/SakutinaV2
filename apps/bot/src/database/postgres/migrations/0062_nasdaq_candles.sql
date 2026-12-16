-- Historique du cours de l'action Nasdaq (page Market du panneau, même graphique en bougies que l'action Casino).
-- `market_quote` ne garde que le dernier cours : chaque lecture réussie du bot alimente aussi les bougies de 15 min et
-- du jour de `market_quote_candle`. Donnée publique de marché, commune à tous les serveurs (aucune donnée de membre) ;
-- écrite par le bot seul. Les bougies de 15 min sont gardées 30 jours (purge faite à l'écriture), celles du jour sans limite.

CREATE TABLE IF NOT EXISTS market_quote_candle (
  symbol text NOT NULL,
  period text NOT NULL,
  bucket timestamptz NOT NULL,
  open bigint NOT NULL,
  high bigint NOT NULL,
  low bigint NOT NULL,
  close bigint NOT NULL,
  PRIMARY KEY (symbol, period, bucket),
  CONSTRAINT market_quote_candle_period CHECK (period IN ('15m', '1d')),
  CONSTRAINT market_quote_candle_prices CHECK (low > 0 AND low <= high AND open BETWEEN low AND high AND close BETWEEN low AND high)
);
--> statement-breakpoint
ALTER TABLE market_quote_candle ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Les bougies du Nasdaq-100 (ETF QQQ) pour la période demandée (`15m`, `1H`, `1D`, `1W` ; 80 au plus, les plus récentes),
-- au même format que `panel_market` (centièmes de pièce, volume nul : le cours vient de la bourse, pas des joueurs). Les
-- périodes sans lecture n'ont pas de bougie : le panneau les comble au cours précédent.
CREATE OR REPLACE FUNCTION panel_nasdaq_candles(p_guild_id text, p_period text DEFAULT '1H') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_period text := coalesce(p_period, '1H');
  v_candles jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF v_period NOT IN ('15m', '1H', '1D', '1W') THEN
    RAISE EXCEPTION 'invalid period' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('t', c.t, 'o', c.o, 'h', c.h, 'l', c.l, 'c', c.c, 'v', 0) ORDER BY c.t), '[]'::jsonb)
  INTO v_candles
  FROM (
    SELECT * FROM (
      SELECT
        g.t,
        (array_agg(m.open ORDER BY m.bucket))[1] AS o,
        max(m.high) AS h,
        min(m.low) AS l,
        (array_agg(m.close ORDER BY m.bucket DESC))[1] AS c
      FROM market_quote_candle m
      CROSS JOIN LATERAL (
        SELECT CASE v_period
          WHEN '1H' THEN date_trunc('hour', m.bucket AT TIME ZONE 'utc') AT TIME ZONE 'utc'
          WHEN '1W' THEN date_trunc('week', m.bucket AT TIME ZONE 'utc') AT TIME ZONE 'utc'
          ELSE m.bucket
        END AS t
      ) g
      WHERE m.symbol = 'QQQ'
        AND m.period = CASE WHEN v_period IN ('15m', '1H') THEN '15m' ELSE '1d' END
      GROUP BY g.t
      ORDER BY g.t DESC
      LIMIT 80
    ) recent
  ) c;

  RETURN jsonb_build_object('symbol', 'QQQ', 'period', v_period, 'candles', v_candles);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_nasdaq_candles(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_nasdaq_candles(text, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_nasdaq_candles(text, text) TO authenticated;
  END IF;
END;
$$;
