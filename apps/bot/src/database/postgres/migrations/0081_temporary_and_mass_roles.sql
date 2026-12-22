-- Rôles temporaires et attributions de masse.
--
-- - `role_grant` : un rôle donné pour un temps à un membre, quelle que soit son origine (`/role`, attribution de masse,
--   menu de rôles, boutique). Une seule tâche les retire à échéance (`next_attempt_at` recule quand Discord refuse, pour
--   que la file n'attende pas derrière un échec). La ligne disparaît avec le rôle.
-- - `role_job` : « donner ce rôle à tous (ou à tous ceux qui ont tel autre rôle) », une opération en cours au plus par
--   serveur, reprise après un redémarrage grâce au dernier membre traité. Aucune liste de membres n'est gardée ;
--   les opérations terminées sont effacées après 7 jours.
--
-- Les rôles temporaires de la boutique (`shop_role_grant`, 0023) sont repris dans `role_grant` ; l'ancienne table n'est
-- plus écrite, elle reste le temps que l'instance précédente s'arrête.

CREATE TABLE IF NOT EXISTS role_grant (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  role_id text NOT NULL,
  source text NOT NULL,
  expires_at timestamptz NOT NULL,
  next_attempt_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id, role_id),
  CONSTRAINT role_grant_source CHECK (source IN ('command', 'mass', 'menu', 'shop'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS role_grant_due_idx ON role_grant (next_attempt_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS role_grant_guild_expiry_idx ON role_grant (guild_id, expires_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS role_grant_role_idx ON role_grant (guild_id, role_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS role_job (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  role_id text NOT NULL,
  source_role_id text,
  include_bots boolean NOT NULL DEFAULT false,
  duration_seconds integer,
  requested_by text NOT NULL,
  channel_id text NOT NULL,
  message_id text,
  status text NOT NULL DEFAULT 'running',
  failure text,
  cursor_member_id text,
  total integer NOT NULL DEFAULT 0,
  processed integer NOT NULL DEFAULT 0,
  added integer NOT NULL DEFAULT 0,
  skipped integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT role_job_status CHECK (status IN ('running', 'done', 'cancelled', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS role_job_running_idx ON role_job (guild_id) WHERE status = 'running';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS role_job_queue_idx ON role_job (updated_at) WHERE status = 'running';
--> statement-breakpoint
ALTER TABLE role_grant ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE role_job ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO role_grant (guild_id, member_id, role_id, source, expires_at, next_attempt_at, created_at)
SELECT guild_id, member_id, role_id, 'shop', expires_at, expires_at, created_at FROM shop_role_grant
ON CONFLICT (guild_id, member_id, role_id) DO NOTHING;
--> statement-breakpoint
DELETE FROM shop_role_grant;
--> statement-breakpoint
-- The previous instance may still sell a temporary role while this one starts: what it writes is carried over too.
CREATE OR REPLACE FUNCTION role_grant_from_shop() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO role_grant (guild_id, member_id, role_id, source, expires_at, next_attempt_at, created_at)
  VALUES (NEW.guild_id, NEW.member_id, NEW.role_id, 'shop', NEW.expires_at, NEW.expires_at, NEW.created_at)
  ON CONFLICT (guild_id, member_id, role_id) DO UPDATE
  SET expires_at = EXCLUDED.expires_at, next_attempt_at = EXCLUDED.expires_at;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION role_grant_from_shop() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER role_grant_from_shop AFTER INSERT OR UPDATE ON shop_role_grant
FOR EACH ROW EXECUTE FUNCTION role_grant_from_shop();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_shop_member(p_guild_id text, p_member_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_member_id IS NULL OR p_member_id !~ '^[0-9A-Za-z_-]{1,32}$' THEN
    RAISE EXCEPTION 'invalid member' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'member_id', p_member_id,
    'name', (SELECT m.display_name FROM member_profile m WHERE m.guild_id = p_guild_id AND m.member_id = p_member_id),
    'avatar', (SELECT m.avatar FROM member_profile m WHERE m.guild_id = p_guild_id AND m.member_id = p_member_id),
    'stacks', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'item_id', i.id, 'name', i.name, 'icon', i.icon, 'kind', i.kind, 'quantity', v.quantity,
          'archived', i.archived_at IS NOT NULL
        )
        ORDER BY lower(i.name), i.id
      )
      FROM shop_inventory v JOIN shop_item i ON i.id = v.item_id
      WHERE v.guild_id = p_guild_id AND v.member_id = p_member_id
    ), '[]'::jsonb),
    'effects', coalesce((
      SELECT jsonb_agg(jsonb_build_object('kind', e.kind, 'percent', e.percent, 'expires_at', e.expires_at) ORDER BY e.expires_at, e.kind)
      FROM member_effect e
      WHERE e.guild_id = p_guild_id AND e.member_id = p_member_id AND e.expires_at > now()
    ), '[]'::jsonb),
    'role_grants', coalesce((
      SELECT jsonb_agg(jsonb_build_object('role_id', g.role_id, 'expires_at', g.expires_at) ORDER BY g.expires_at, g.role_id)
      FROM role_grant g
      WHERE g.guild_id = p_guild_id AND g.member_id = p_member_id
    ), '[]'::jsonb)
  );
END;
$$;
