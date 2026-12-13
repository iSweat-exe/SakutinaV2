-- Santé des shards pour la page /dev du panneau : une ligne par shard de la passerelle Discord (état, ping, serveurs,
-- membres, déconnexions depuis le démarrage). Le bot réécrit l'ensemble chaque minute avec son battement de cœur et retire
-- les shards qui n'existent plus (le nombre de shards change quand Discord en recommande davantage). Seulement des totaux :
-- aucun identifiant de membre, aucun contenu de message. État courant, pas d'historique : rien à purger.
CREATE TABLE IF NOT EXISTS bot_shard (
  shard_id integer PRIMARY KEY,
  status text NOT NULL,
  ping_ms integer,
  guilds integer NOT NULL DEFAULT 0,
  members integer NOT NULL DEFAULT 0,
  disconnects integer NOT NULL DEFAULT 0,
  ready_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bot_shard_status CHECK (status IN ('ready', 'connecting', 'reconnecting', 'disconnected', 'idle'))
);
--> statement-breakpoint
ALTER TABLE bot_shard ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- `stale` : plus aucune écriture depuis plus de trois minutes (le bot est arrêté ou ne répond plus), les chiffres sont alors
-- ceux de sa dernière minute en vie.
CREATE OR REPLACE FUNCTION panel_dev_shards() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'updated_at', (SELECT max(updated_at) FROM bot_shard),
    'stale', coalesce((SELECT now() - max(updated_at) > interval '3 minutes' FROM bot_shard), false),
    'shards', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'shard_id', shard_id,
            'status', status,
            'ping_ms', ping_ms,
            'guilds', guilds,
            'members', members,
            'disconnects', disconnects,
            'ready_at', ready_at
          )
          ORDER BY shard_id
        )
        FROM bot_shard
      ),
      '[]'::jsonb
    )
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_shards() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_dev_shards() FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_shards() TO authenticated;
  END IF;
END;
$$;
