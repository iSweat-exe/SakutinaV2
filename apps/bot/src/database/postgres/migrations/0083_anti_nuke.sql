-- Anti-nuke : protection contre un administrateur ou un bot qui détruit le serveur, avec restauration.
--
-- Le bot compte les gestes sensibles du journal d'audit de Discord sur 60 secondes, arrête l'auteur qui dépasse une
-- limite, puis remet le serveur d'après une photo (salons, rôles, porteurs des rôles, réglages du serveur). Les messages
-- ne sont jamais photographiés. Les permissions propres à un membre et les porteurs de rôles sont des lignes à part, pour
-- que `/me forget` les efface. Seul le propriétaire du serveur change les réglages : la base le vérifie.

CREATE TABLE IF NOT EXISTS anti_nuke_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  response text NOT NULL DEFAULT 'strip' CHECK (response IN ('strip', 'ban')),
  auto_restore boolean NOT NULL DEFAULT true,
  restore_channels boolean NOT NULL DEFAULT true,
  restore_roles boolean NOT NULL DEFAULT true,
  restore_bans boolean NOT NULL DEFAULT true,
  restore_server boolean NOT NULL DEFAULT false,
  limit_channels integer NOT NULL DEFAULT 3 CHECK (limit_channels BETWEEN 1 AND 20),
  limit_roles integer NOT NULL DEFAULT 3 CHECK (limit_roles BETWEEN 1 AND 20),
  limit_members integer NOT NULL DEFAULT 5 CHECK (limit_members BETWEEN 1 AND 20),
  limit_webhooks integer NOT NULL DEFAULT 3 CHECK (limit_webhooks BETWEEN 1 AND 20),
  limit_bots integer NOT NULL DEFAULT 1 CHECK (limit_bots BETWEEN 1 AND 20),
  trusted_ids text[] NOT NULL DEFAULT '{}',
  -- Permissions que le bot n'a pas, notées à chaque photo : le panneau les affiche.
  missing_permissions text[] NOT NULL DEFAULT '{}',
  -- Dernier passage de la photo périodique : chaque serveur protégé a son tour, même quand la photo échoue.
  attempted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_settings_due_idx ON anti_nuke_settings (attempted_at NULLS FIRST) WHERE enabled;
--> statement-breakpoint
ALTER TABLE anti_nuke_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_snapshot (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  created_at timestamptz NOT NULL,
  -- Rafraîchi tant que le serveur reste identique : pas de nouvelle copie pour rien.
  taken_at timestamptz NOT NULL,
  hash text NOT NULL,
  channel_count integer NOT NULL,
  role_count integer NOT NULL,
  data jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_snapshot_guild_idx ON anti_nuke_snapshot (guild_id, created_at DESC);
--> statement-breakpoint
ALTER TABLE anti_nuke_snapshot ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_snapshot_holder (
  snapshot_id uuid NOT NULL REFERENCES anti_nuke_snapshot (id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  role_id text NOT NULL,
  member_id text NOT NULL,
  PRIMARY KEY (snapshot_id, role_id, member_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_snapshot_holder_member_idx ON anti_nuke_snapshot_holder (guild_id, member_id);
--> statement-breakpoint
ALTER TABLE anti_nuke_snapshot_holder ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_snapshot_overwrite (
  snapshot_id uuid NOT NULL REFERENCES anti_nuke_snapshot (id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  member_id text NOT NULL,
  allow text NOT NULL,
  deny text NOT NULL,
  PRIMARY KEY (snapshot_id, channel_id, member_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_snapshot_overwrite_member_idx ON anti_nuke_snapshot_overwrite (guild_id, member_id);
--> statement-breakpoint
ALTER TABLE anti_nuke_snapshot_overwrite ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Bots et porteurs de permissions dangereuses à la dernière photo : les noms proposés pour la liste de confiance.
CREATE TABLE IF NOT EXISTS anti_nuke_staff (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  name text NOT NULL,
  bot boolean NOT NULL DEFAULT false,
  PRIMARY KEY (guild_id, member_id)
);
--> statement-breakpoint
ALTER TABLE anti_nuke_staff ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_incident (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  trigger_kind text NOT NULL,
  opened_at timestamptz NOT NULL,
  stopped_at timestamptz NOT NULL,
  last_event_at timestamptz NOT NULL,
  closed_at timestamptz,
  resolved_at timestamptz,
  snapshot_id uuid
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_incident_guild_idx ON anti_nuke_incident (guild_id, opened_at DESC);
--> statement-breakpoint
-- Un seul incident ouvert par serveur.
CREATE UNIQUE INDEX IF NOT EXISTS anti_nuke_incident_open_idx ON anti_nuke_incident (guild_id) WHERE closed_at IS NULL;
--> statement-breakpoint
ALTER TABLE anti_nuke_incident ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_incident_actor (
  id bigserial PRIMARY KEY,
  incident_id uuid NOT NULL REFERENCES anti_nuke_incident (id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  actor_id text,
  name text,
  bot boolean NOT NULL DEFAULT false,
  outcome text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_incident_actor_idx ON anti_nuke_incident_actor (incident_id);
--> statement-breakpoint
ALTER TABLE anti_nuke_incident_actor ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_incident_item (
  id bigserial PRIMARY KEY,
  incident_id uuid NOT NULL REFERENCES anti_nuke_incident (id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  kind text NOT NULL,
  target_id text NOT NULL,
  member_id text,
  name text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS anti_nuke_incident_item_unique ON anti_nuke_incident_item (incident_id, kind, target_id, coalesce(member_id, ''));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_incident_item_member_idx ON anti_nuke_incident_item (guild_id, member_id) WHERE member_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE anti_nuke_incident_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_incident_log (
  id bigserial PRIMARY KEY,
  incident_id uuid NOT NULL REFERENCES anti_nuke_incident (id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  at timestamptz NOT NULL,
  code text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_incident_log_idx ON anti_nuke_incident_log (incident_id, id);
--> statement-breakpoint
ALTER TABLE anti_nuke_incident_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_restore (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  incident_id uuid,
  snapshot_id uuid NOT NULL,
  requested_by text,
  full_restore boolean NOT NULL,
  restore_channels boolean NOT NULL,
  restore_roles boolean NOT NULL,
  restore_bans boolean NOT NULL,
  restore_server boolean NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'failed')),
  cursor text,
  restored_channels integer NOT NULL DEFAULT 0,
  restored_roles integer NOT NULL DEFAULT 0,
  unbanned integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  not_before timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  finished_at timestamptz
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_restore_due_idx ON anti_nuke_restore (not_before) WHERE status IN ('pending', 'running');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_restore_guild_idx ON anti_nuke_restore (guild_id, created_at DESC);
--> statement-breakpoint
ALTER TABLE anti_nuke_restore ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Ancien identifiant → salon ou rôle recréé : une reprise ou une seconde restauration ne fait pas de doublon.
CREATE TABLE IF NOT EXISTS anti_nuke_id_map (
  guild_id text NOT NULL,
  old_id text NOT NULL,
  new_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, old_id)
);
--> statement-breakpoint
ALTER TABLE anti_nuke_id_map ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS anti_nuke_command (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('snapshot', 'restore')),
  requested_by text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed')),
  processed_at timestamptz,
  error text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_command_pending_idx ON anti_nuke_command (requested_at) WHERE status = 'pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS anti_nuke_command_guild_idx ON anti_nuke_command (guild_id, requested_at DESC);
--> statement-breakpoint
ALTER TABLE anti_nuke_command ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES
  ('panel_anti_nuke', 'moderation', false),
  ('panel_set_anti_nuke', 'moderation', true),
  ('panel_request_anti_nuke', 'moderation', true)
ON CONFLICT (function_name) DO NOTHING;
--> statement-breakpoint
-- L'appelant est-il le propriétaire Discord du serveur ? Être administrateur du panneau ne suffit pas : un compte
-- administrateur compromis pourrait sinon couper la protection ou se mettre en confiance avant d'attaquer.
CREATE OR REPLACE FUNCTION anti_nuke_is_owner(p_guild_id text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM bot_guild g WHERE g.guild_id = p_guild_id AND g.owner_id = panel_caller_discord_id());
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_anti_nuke(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s anti_nuke_settings%ROWTYPE;
  v_owner text;
  v_trusted jsonb;
  v_candidates jsonb;
  v_snapshot jsonb;
  v_incidents jsonb;
  v_stopped integer;
  v_restored integer;
  v_pending jsonb;
  v_failure jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO s FROM anti_nuke_settings WHERE guild_id = p_guild_id;
  SELECT g.owner_id INTO v_owner FROM bot_guild g WHERE g.guild_id = p_guild_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', coalesce(p.display_name, st.name)) ORDER BY t.position), '[]'::jsonb)
  INTO v_trusted
  FROM unnest(coalesce(s.trusted_ids, '{}')) WITH ORDINALITY AS t(id, position)
  LEFT JOIN member_profile p ON p.guild_id = p_guild_id AND p.member_id = t.id
  LEFT JOIN anti_nuke_staff st ON st.guild_id = p_guild_id AND st.member_id = t.id;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'bot', c.bot) ORDER BY lower(c.name), c.id), '[]'::jsonb)
  INTO v_candidates
  FROM (
    SELECT u.id, coalesce(p.display_name, st.name) AS name, coalesce(st.bot, false) AS bot
    FROM (
      SELECT member_id AS id FROM anti_nuke_staff WHERE guild_id = p_guild_id
      UNION SELECT member_id FROM guild_manager WHERE guild_id = p_guild_id
      UNION SELECT discord_id FROM panel_admin WHERE guild_id = p_guild_id
    ) u
    LEFT JOIN member_profile p ON p.guild_id = p_guild_id AND p.member_id = u.id
    LEFT JOIN anti_nuke_staff st ON st.guild_id = p_guild_id AND st.member_id = u.id
    WHERE coalesce(p.display_name, st.name) IS NOT NULL
      AND u.id IS DISTINCT FROM v_owner
      AND NOT u.id = ANY (coalesce(s.trusted_ids, '{}'))
    ORDER BY lower(coalesce(p.display_name, st.name))
    LIMIT 100
  ) c;

  SELECT jsonb_build_object('taken_at', n.taken_at, 'channels', n.channel_count, 'roles', n.role_count) INTO v_snapshot
  FROM anti_nuke_snapshot n WHERE n.guild_id = p_guild_id ORDER BY n.created_at DESC LIMIT 1;

  SELECT count(*) INTO v_stopped
  FROM anti_nuke_incident i
  WHERE i.guild_id = p_guild_id AND i.opened_at >= now() - interval '30 days'
    AND EXISTS (SELECT 1 FROM anti_nuke_incident_actor a WHERE a.incident_id = i.id AND a.outcome <> 'failed');

  SELECT coalesce(sum(r.restored_channels + r.restored_roles), 0) INTO v_restored
  FROM anti_nuke_restore r WHERE r.guild_id = p_guild_id AND r.created_at >= now() - interval '30 days';

  SELECT coalesce(jsonb_agg(x.row ORDER BY x.opened_at DESC), '[]'::jsonb) INTO v_incidents
  FROM (
    SELECT i.opened_at, jsonb_build_object(
      'id', i.id,
      'trigger', i.trigger_kind,
      'opened_at', i.opened_at,
      'stopped_at', i.stopped_at,
      'state', CASE
        WHEN r.status IN ('pending', 'running') THEN 'restoring'
        WHEN r.status = 'done' AND r.failed = 0 THEN 'restored'
        WHEN r.status IN ('done', 'failed') THEN 'partly_restored'
        WHEN NOT EXISTS (SELECT 1 FROM anti_nuke_incident_actor a WHERE a.incident_id = i.id AND a.outcome <> 'failed') THEN 'not_stopped'
        ELSE 'stopped'
      END,
      'actor', (
        SELECT jsonb_build_object('name', a.name, 'bot', a.bot, 'outcome', a.outcome)
        FROM anti_nuke_incident_actor a WHERE a.incident_id = i.id ORDER BY a.id LIMIT 1
      ),
      'actors', (SELECT count(DISTINCT coalesce(a.actor_id, a.id::text)) FROM anti_nuke_incident_actor a WHERE a.incident_id = i.id),
      'counts', coalesce(
        (
          SELECT jsonb_object_agg(k.kind, k.total)
          FROM (SELECT t.kind, count(*) AS total FROM anti_nuke_incident_item t WHERE t.incident_id = i.id GROUP BY t.kind) k
        ),
        '{}'::jsonb
      ),
      'log', coalesce(
        (
          SELECT jsonb_agg(jsonb_build_object('at', l.at, 'code', l.code, 'data', l.data) ORDER BY l.id)
          FROM (SELECT * FROM anti_nuke_incident_log WHERE incident_id = i.id ORDER BY id LIMIT 40) l
        ),
        '[]'::jsonb
      )
    ) AS row
    FROM anti_nuke_incident i
    LEFT JOIN LATERAL (
      SELECT q.status, q.failed FROM anti_nuke_restore q WHERE q.incident_id = i.id ORDER BY q.created_at DESC LIMIT 1
    ) r ON true
    WHERE i.guild_id = p_guild_id
    ORDER BY i.opened_at DESC
    LIMIT 20
  ) x;

  SELECT jsonb_build_object('action', c.action, 'requested_at', c.requested_at) INTO v_pending
  FROM anti_nuke_command c
  WHERE c.guild_id = p_guild_id AND c.status = 'pending'
  ORDER BY c.requested_at DESC LIMIT 1;

  SELECT jsonb_build_object('action', c.action, 'error', c.error, 'at', c.processed_at) INTO v_failure
  FROM anti_nuke_command c
  WHERE c.guild_id = p_guild_id AND c.status = 'failed' AND c.processed_at >= now() - interval '1 hour'
  ORDER BY c.processed_at DESC LIMIT 1;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'is_owner', anti_nuke_is_owner(p_guild_id),
    'settings', jsonb_build_object(
      'enabled', coalesce(s.enabled, false),
      'response', coalesce(s.response, 'strip'),
      'auto_restore', coalesce(s.auto_restore, true),
      'restore_channels', coalesce(s.restore_channels, true),
      'restore_roles', coalesce(s.restore_roles, true),
      'restore_bans', coalesce(s.restore_bans, true),
      'restore_server', coalesce(s.restore_server, false),
      'limit_channels', coalesce(s.limit_channels, 3),
      'limit_roles', coalesce(s.limit_roles, 3),
      'limit_members', coalesce(s.limit_members, 5),
      'limit_webhooks', coalesce(s.limit_webhooks, 3),
      'limit_bots', coalesce(s.limit_bots, 1)
    ),
    'missing_permissions', to_jsonb(coalesce(s.missing_permissions, '{}')),
    'trusted', v_trusted,
    'candidates', v_candidates,
    'snapshot', v_snapshot,
    'stopped_30d', v_stopped,
    'restored_30d', v_restored,
    'restoring', EXISTS (SELECT 1 FROM anti_nuke_restore q WHERE q.guild_id = p_guild_id AND q.status IN ('pending', 'running')),
    'pending', v_pending,
    'last_failure', v_failure,
    'incidents', v_incidents
  );
END;
$$;
--> statement-breakpoint
-- Change seulement les clés présentes dans `p_settings` ; toute clé inconnue ou valeur hors limites est refusée (22023).
CREATE OR REPLACE FUNCTION panel_set_anti_nuke(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_key text;
  v_value jsonb;
  v_trusted text[];
  v_limit integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF NOT anti_nuke_is_owner(p_guild_id) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' OR p_settings = '{}'::jsonb THEN
    RAISE EXCEPTION 'invalid anti-nuke settings' USING ERRCODE = '22023';
  END IF;

  INSERT INTO anti_nuke_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(p_settings) LOOP
    IF v_key IN ('enabled', 'auto_restore', 'restore_channels', 'restore_roles', 'restore_bans', 'restore_server') THEN
      IF jsonb_typeof(v_value) <> 'boolean' THEN
        RAISE EXCEPTION 'invalid anti-nuke settings' USING ERRCODE = '22023';
      END IF;

      EXECUTE format('UPDATE anti_nuke_settings SET %I = $1 WHERE guild_id = $2', v_key) USING (v_value #>> '{}')::boolean, p_guild_id;

      -- Protection ouverte : la première photo est prise au prochain passage du bot.
      IF v_key = 'enabled' AND (v_value #>> '{}')::boolean THEN
        UPDATE anti_nuke_settings SET attempted_at = NULL WHERE guild_id = p_guild_id;
      END IF;
    ELSIF v_key IN ('limit_channels', 'limit_roles', 'limit_members', 'limit_webhooks', 'limit_bots') THEN
      IF jsonb_typeof(v_value) <> 'number' OR (v_value #>> '{}') !~ '^\d{1,2}$' THEN
        RAISE EXCEPTION 'invalid limit' USING ERRCODE = '22023';
      END IF;

      v_limit := (v_value #>> '{}')::integer;

      IF v_limit NOT BETWEEN 1 AND 20 THEN
        RAISE EXCEPTION 'invalid limit' USING ERRCODE = '22023';
      END IF;

      EXECUTE format('UPDATE anti_nuke_settings SET %I = $1 WHERE guild_id = $2', v_key) USING v_limit, p_guild_id;
    ELSIF v_key = 'response' THEN
      IF v_value NOT IN ('"strip"'::jsonb, '"ban"'::jsonb) THEN
        RAISE EXCEPTION 'invalid response' USING ERRCODE = '22023';
      END IF;

      UPDATE anti_nuke_settings SET response = v_value #>> '{}' WHERE guild_id = p_guild_id;
    ELSIF v_key = 'trusted_ids' THEN
      IF jsonb_typeof(v_value) <> 'array' OR jsonb_array_length(v_value) > 25
         OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_value) e WHERE jsonb_typeof(e) <> 'string' OR (e #>> '{}') !~ '^\d{5,25}$') THEN
        RAISE EXCEPTION 'invalid trusted list' USING ERRCODE = '22023';
      END IF;

      SELECT coalesce(array_agg(t.id ORDER BY t.first), '{}') INTO v_trusted
      FROM (SELECT x.id, min(x.position) AS first FROM jsonb_array_elements_text(v_value) WITH ORDINALITY AS x(id, position) GROUP BY x.id) t;

      UPDATE anti_nuke_settings SET trusted_ids = v_trusted WHERE guild_id = p_guild_id;
    ELSE
      RAISE EXCEPTION 'unknown anti-nuke setting' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  UPDATE anti_nuke_settings SET updated_at = now() WHERE guild_id = p_guild_id;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    'settings.antinuke',
    p_guild_id,
    now(),
    panel_caller_discord_id(),
    NULL,
    jsonb_build_object('changed', (SELECT string_agg(k, ',' ORDER BY k) FROM jsonb_object_keys(p_settings) k), 'source', 'panel')
  );

  RETURN panel_anti_nuke(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Demande une photo ou une restauration depuis la dernière photo ; le bot l'exécute dans les secondes qui suivent.
CREATE OR REPLACE FUNCTION panel_request_anti_nuke(p_guild_id text, p_action text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF NOT anti_nuke_is_owner(p_guild_id) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_action IS NULL OR p_action NOT IN ('snapshot', 'restore') THEN
    RAISE EXCEPTION 'invalid anti-nuke request' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'restore' AND NOT EXISTS (SELECT 1 FROM anti_nuke_snapshot WHERE guild_id = p_guild_id) THEN
    RAISE EXCEPTION 'invalid anti-nuke request: no snapshot' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM anti_nuke_command WHERE guild_id = p_guild_id AND action = p_action AND status = 'pending') THEN
    INSERT INTO anti_nuke_command (guild_id, action, requested_by) VALUES (p_guild_id, p_action, panel_caller_discord_id());

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (
      gen_random_uuid(),
      'antinuke.requested',
      p_guild_id,
      now(),
      panel_caller_discord_id(),
      NULL,
      jsonb_build_object('request', p_action, 'source', 'panel')
    );
  END IF;

  RETURN jsonb_build_object('status', 'pending');
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION anti_nuke_is_owner(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_anti_nuke(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_anti_nuke(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_request_anti_nuke(text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION anti_nuke_is_owner(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_anti_nuke(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_anti_nuke(text, jsonb) FROM anon;
    REVOKE ALL ON FUNCTION panel_request_anti_nuke(text, text) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION anti_nuke_is_owner(text) FROM authenticated;
    GRANT EXECUTE ON FUNCTION panel_anti_nuke(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_anti_nuke(text, jsonb) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_request_anti_nuke(text, text) TO authenticated;
  END IF;
END;
$$;
