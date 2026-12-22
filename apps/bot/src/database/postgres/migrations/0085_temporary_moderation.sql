-- Modération temporaire : mutes et bannissements programmés, et levée automatique des bannissements temporaires.
--
-- `moderation_scheduled` : une sanction à appliquer à `starts_at` (commande du bot ou demande du panneau). La fin prévue
--   `ends_at` est fixée à la demande : un bot en retard raccourcit la sanction au lieu de la décaler. `running` est une
--   réservation courte : si le processus meurt, la ligne redevient à faire quand `next_attempt_at` est passé.
--   Les lignes traitées sont purgées après 30 jours ; `/me forget` les efface aussi.
-- `moderation_sanction` : un bannissement temporaire garde sa fin dans `ends_at` ; le bot le lève à l'échéance et note
--   ici les essais ratés (`lift_attempts`, `lift_after`).

CREATE TABLE IF NOT EXISTS moderation_scheduled (
  id serial PRIMARY KEY,
  guild_id text NOT NULL,
  member_id text NOT NULL,
  kind text NOT NULL,
  reason text NOT NULL,
  requested_by text NOT NULL,
  source text NOT NULL,
  delete_days integer NOT NULL DEFAULT 0,
  requested_at timestamptz NOT NULL DEFAULT now(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL,
  processed_at timestamptz,
  error text,
  CONSTRAINT moderation_scheduled_kind CHECK (kind IN ('mute', 'ban')),
  CONSTRAINT moderation_scheduled_source CHECK (source IN ('command', 'panel')),
  CONSTRAINT moderation_scheduled_status CHECK (status IN ('pending', 'running', 'done', 'failed', 'skipped', 'cancelled')),
  CONSTRAINT moderation_scheduled_mute_end CHECK (kind <> 'mute' OR ends_at IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS moderation_scheduled_due_idx ON moderation_scheduled (next_attempt_at) WHERE status IN ('pending', 'running');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS moderation_scheduled_guild_idx ON moderation_scheduled (guild_id, status, starts_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS moderation_scheduled_processed_idx ON moderation_scheduled (processed_at) WHERE processed_at IS NOT NULL;
--> statement-breakpoint
ALTER TABLE moderation_scheduled ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE moderation_sanction ADD COLUMN IF NOT EXISTS lift_attempts integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE moderation_sanction ADD COLUMN IF NOT EXISTS lift_after timestamptz;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS moderation_sanction_expiry_idx ON moderation_sanction (ends_at)
  WHERE kind = 'ban' AND revoked_at IS NULL AND ends_at IS NOT NULL;
--> statement-breakpoint
-- Comme en 0012, avec deux changements : un bannissement reste listé tant qu'il n'est pas levé (même échu, le bot le lève
-- dans les secondes qui suivent), et les sanctions programmées sont listées (en attente, ou ratées depuis moins de 24 h).
CREATE OR REPLACE FUNCTION panel_moderation(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actions bigint;
  v_by_bot bigint;
  v_warnings bigint;
  v_warned bigint;
  v_sanctions jsonb;
  v_scheduled jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  -- Actions réussies : le résultat est absent (avertissement…) ou « ok ». « Sakutina » = auto-modération.
  SELECT
    count(*),
    count(*) FILTER (WHERE action LIKE 'automod.%' OR actor_id IS NULL)
  INTO v_actions, v_by_bot
  FROM audit_event
  WHERE guild_id = p_guild_id
    AND occurred_at > now() - interval '24 hours'
    AND (action LIKE 'moderation.%' OR action LIKE 'automod.%')
    AND (metadata ->> 'result' IS NULL OR metadata ->> 'result' = 'ok');

  SELECT count(*), count(DISTINCT member_id) FILTER (WHERE n >= 2)
  INTO v_warnings, v_warned
  FROM (
    SELECT member_id, count(*) OVER (PARTITION BY member_id) AS n
    FROM moderation_warning
    WHERE guild_id = p_guild_id AND created_at > now() - interval '7 days'
  ) w;

  SELECT coalesce(jsonb_agg(s.item ORDER BY s.created_at DESC), '[]'::jsonb)
  INTO v_sanctions
  FROM (
    SELECT created_at, item
    FROM (
      SELECT
        x.created_at,
        jsonb_build_object(
          'id', x.kind || ':' || x.id,
          'kind', x.kind,
          'member_id', x.member_id,
          'name', p.display_name,
          'avatar', p.avatar,
          'reason', x.reason,
          'by', CASE WHEN x.moderator_id IS NULL THEN 'Discord' WHEN x.moderator_id = 'sakutina' THEN 'Sakutina' ELSE coalesce(m.display_name, 'Moderator …' || right(x.moderator_id, 6)) END,
          'created_at', x.created_at,
          'ends_at', x.ends_at,
          'revoke_status', x.revoke_status
        ) AS item
      FROM (
        SELECT
          'mute'::text AS kind, s.id, s.member_id, s.moderator_id, s.reason, s.created_at, s.ends_at,
          (SELECT c.status FROM moderation_command c WHERE c.guild_id = s.guild_id AND c.sanction_id = s.id AND c.status <> 'done' ORDER BY c.requested_at DESC LIMIT 1) AS revoke_status,
          s.guild_id
        FROM moderation_sanction s
        WHERE s.guild_id = p_guild_id AND s.kind = 'mute' AND s.revoked_at IS NULL AND s.ends_at > now()
        UNION ALL
        SELECT
          'ban', s.id, s.member_id, s.moderator_id, s.reason, s.created_at, s.ends_at,
          (SELECT c.status FROM moderation_command c WHERE c.guild_id = s.guild_id AND c.sanction_id = s.id AND c.status <> 'done' ORDER BY c.requested_at DESC LIMIT 1),
          s.guild_id
        FROM moderation_sanction s
        WHERE s.guild_id = p_guild_id AND s.kind = 'ban' AND s.revoked_at IS NULL
        UNION ALL
        SELECT 'warn', w.id, w.member_id, w.moderator_id, w.reason, w.created_at, w.created_at + interval '365 days', NULL, w.guild_id
        FROM moderation_warning w
        WHERE w.guild_id = p_guild_id AND w.created_at > now() - interval '365 days'
      ) x
      LEFT JOIN member_profile p ON p.guild_id = x.guild_id AND p.member_id = x.member_id
      LEFT JOIN member_profile m ON m.guild_id = x.guild_id AND m.member_id = x.moderator_id
      ORDER BY x.created_at DESC
      LIMIT 100
    ) limited
  ) s;

  SELECT coalesce(jsonb_agg(q.item ORDER BY q.starts_at, q.id), '[]'::jsonb)
  INTO v_scheduled
  FROM (
    SELECT s.id, s.starts_at,
      jsonb_build_object(
        'id', s.id,
        'kind', s.kind,
        'member_id', s.member_id,
        'name', p.display_name,
        'reason', s.reason,
        'starts_at', s.starts_at,
        'ends_at', s.ends_at,
        'status', CASE WHEN s.status IN ('failed', 'skipped') THEN s.status ELSE 'pending' END,
        'error', s.error
      ) AS item
    FROM moderation_scheduled s
    LEFT JOIN member_profile p ON p.guild_id = s.guild_id AND p.member_id = s.member_id
    WHERE s.guild_id = p_guild_id
      AND (s.status IN ('pending', 'running') OR (s.status IN ('failed', 'skipped') AND s.processed_at > now() - interval '24 hours'))
    ORDER BY s.starts_at, s.id
    LIMIT 100
  ) q;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'actions_24h', v_actions,
    'actions_by_bot_24h', v_by_bot,
    'warnings_7d', v_warnings,
    'warned_members_2plus', v_warned,
    'sanctions', v_sanctions,
    'scheduled', v_scheduled,
    'automod', panel_automod_json(p_guild_id)
  );
END;
$$;
--> statement-breakpoint
-- Programme un mute ou un bannissement. `p_starts_at` NULL = maintenant ; `p_duration_seconds` NULL ou 0 = bannissement
-- permanent. Le bot vérifie la hiérarchie au moment d'appliquer, avec les rôles que les personnes ont alors.
CREATE OR REPLACE FUNCTION panel_schedule_sanction(
  p_guild_id text,
  p_member_id text DEFAULT NULL,
  p_kind text DEFAULT NULL,
  p_duration_seconds integer DEFAULT NULL,
  p_starts_at timestamptz DEFAULT NULL,
  p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_caller text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_duration integer := nullif(p_duration_seconds, 0);
  v_starts timestamptz := coalesce(p_starts_at, now());
  v_id integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  v_caller := panel_caller_discord_id();

  IF p_kind IS NULL OR p_kind NOT IN ('mute', 'ban')
     OR p_member_id IS NULL OR p_member_id !~ '^[0-9]{5,25}$'
     OR char_length(v_reason) NOT BETWEEN 1 AND 120 OR v_reason ~ '[[:cntrl:]]'
     OR p_member_id = v_caller
     OR NOT EXISTS (SELECT 1 FROM member_profile WHERE guild_id = p_guild_id AND member_id = p_member_id)
     OR EXISTS (SELECT 1 FROM bot_guild WHERE guild_id = p_guild_id AND owner_id = p_member_id)
     OR EXISTS (SELECT 1 FROM panel_admin WHERE guild_id = p_guild_id AND discord_id = p_member_id)
     OR EXISTS (SELECT 1 FROM guild_manager WHERE guild_id = p_guild_id AND member_id = p_member_id)
     OR v_starts < now() - interval '2 minutes' OR v_starts > now() + interval '31 days' THEN
    RAISE EXCEPTION 'invalid sanction' USING ERRCODE = '22023';
  END IF;

  -- Discord limite un mute à 28 jours ; un bannissement temporaire va jusqu'à un an.
  IF (p_kind = 'mute' AND (v_duration IS NULL OR v_duration NOT BETWEEN 60 AND 2419200))
     OR (p_kind = 'ban' AND v_duration IS NOT NULL AND v_duration NOT BETWEEN 60 AND 31536000) THEN
    RAISE EXCEPTION 'invalid duration' USING ERRCODE = '22023';
  END IF;

  IF (SELECT count(*) FROM moderation_scheduled WHERE guild_id = p_guild_id AND status = 'pending') >= 100 THEN
    RAISE EXCEPTION 'invalid: too many scheduled sanctions' USING ERRCODE = '22023';
  END IF;

  INSERT INTO moderation_scheduled (guild_id, member_id, kind, reason, requested_by, source, starts_at, ends_at, next_attempt_at)
  VALUES (p_guild_id, p_member_id, p_kind, v_reason, coalesce(v_caller, 'unknown'), 'panel', v_starts,
          v_starts + make_interval(secs => v_duration), v_starts)
  RETURNING id INTO v_id;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), 'sanction.scheduled', p_guild_id, now(), v_caller, p_member_id,
          jsonb_build_object('kind', p_kind, 'reason', v_reason, 'startsAt', v_starts, 'source', 'panel'));

  RETURN jsonb_build_object('id', v_id);
END;
$$;
--> statement-breakpoint
-- Annule une sanction programmée pas encore appliquée, ou retire de la liste une qui a échoué.
CREATE OR REPLACE FUNCTION panel_cancel_scheduled_sanction(p_guild_id text, p_id integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_member text;
  v_kind text;
  v_status text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT member_id, kind, status INTO v_member, v_kind, v_status
  FROM moderation_scheduled
  WHERE id = p_id AND guild_id = p_guild_id AND status IN ('pending', 'failed', 'skipped')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid sanction' USING ERRCODE = '22023';
  END IF;

  UPDATE moderation_scheduled SET status = 'cancelled', processed_at = now() WHERE id = p_id;

  IF v_status = 'pending' THEN
    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (gen_random_uuid(), 'sanction.cancelled', p_guild_id, now(), panel_caller_discord_id(), v_member,
            jsonb_build_object('kind', v_kind, 'source', 'panel'));
  END IF;

  RETURN jsonb_build_object('status', 'done');
END;
$$;
--> statement-breakpoint
-- Comme en 0012, mais un bannissement échu pas encore levé peut aussi être levé à la main.
CREATE OR REPLACE FUNCTION panel_revoke_sanction(
  p_guild_id text,
  p_kind text DEFAULT NULL,
  p_id integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_member text;
  v_caller text := panel_caller_discord_id();
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_kind IS NULL OR p_kind NOT IN ('mute', 'ban', 'warn') OR p_id IS NULL THEN
    RAISE EXCEPTION 'invalid sanction' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'warn' THEN
    DELETE FROM moderation_warning WHERE id = p_id AND guild_id = p_guild_id RETURNING member_id INTO v_member;

    IF v_member IS NULL THEN
      RAISE EXCEPTION 'invalid sanction' USING ERRCODE = '22023';
    END IF;

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (gen_random_uuid(), 'moderation.unwarn', p_guild_id, now(), v_caller, v_member,
            jsonb_build_object('warning_id', p_id, 'result', 'ok', 'source', 'panel'));

    RETURN jsonb_build_object('status', 'done');
  END IF;

  SELECT s.member_id INTO v_member
  FROM moderation_sanction s
  WHERE s.id = p_id AND s.guild_id = p_guild_id AND s.kind = p_kind AND s.revoked_at IS NULL
    AND (s.kind = 'ban' OR s.ends_at > now());

  IF v_member IS NULL THEN
    RAISE EXCEPTION 'invalid sanction' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM moderation_command c WHERE c.guild_id = p_guild_id AND c.sanction_id = p_id AND c.status = 'pending'
  ) THEN
    INSERT INTO moderation_command (guild_id, sanction_id, requested_by)
    VALUES (p_guild_id, p_id, coalesce(v_caller, 'unknown'));
  END IF;

  RETURN jsonb_build_object('status', 'pending');
END;
$$;
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES
  ('panel_schedule_sanction', 'moderation', true),
  ('panel_cancel_scheduled_sanction', 'moderation', true)
ON CONFLICT (function_name) DO NOTHING;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_schedule_sanction(text, text, text, integer, timestamptz, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_cancel_scheduled_sanction(text, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_schedule_sanction(text, text, text, integer, timestamptz, text) FROM anon;
    REVOKE ALL ON FUNCTION panel_cancel_scheduled_sanction(text, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_schedule_sanction(text, text, text, integer, timestamptz, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_cancel_scheduled_sanction(text, integer) TO authenticated;
  END IF;
END;
$$;
