-- Panneau : vérification anti-bot. Le personnel voit ses portails et les vérifications récentes (membre, date, score de
-- risque et ses raisons, rôle donné, pays) et peut couper ou rouvrir un portail. Jamais l'adresse IP (même hachée), le
-- user-agent ni l'empreinte : ces données ne servent qu'au bot, qui compare les comptes entre eux.
-- Garde-fous vérifiés par test/database/postgres/panel-functions.test.ts : SECURITY DEFINER avec search_path
-- fixé, première instruction = PERFORM panel_assert_admin, EXECUTE retiré à PUBLIC.

INSERT INTO panel_function_area (function_name, area, manage) VALUES
  ('panel_verification', 'moderation', false),
  ('panel_set_verification_gate', 'moderation', true)
ON CONFLICT (function_name) DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_verification(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_gates jsonb;
  v_recent jsonb;
  v_totals jsonb;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'channel_id', g.channel_id,
    'role_id', g.role_id,
    'title', g.title,
    'button_label', g.button_label,
    'enabled', g.enabled,
    'created_at', g.created_at,
    'verified', (SELECT count(*) FROM verification_record r WHERE r.guild_id = p_guild_id AND r.gate_id = g.id)
  ) ORDER BY g.created_at DESC), '[]'::jsonb) INTO v_gates
  FROM verification_gate g
  WHERE g.guild_id = p_guild_id;

  SELECT coalesce(jsonb_agg(row ORDER BY (row ->> 'verified_at') DESC), '[]'::jsonb) INTO v_recent
  FROM (
    SELECT jsonb_build_object(
      'member_id', r.user_id,
      'name', p.display_name,
      'avatar', p.avatar,
      'verified_at', r.verified_at,
      'risk_score', r.risk_score,
      'risk_reasons', r.risk_reasons,
      'role_given', r.role_given,
      'country', r.country
    ) AS row
    FROM verification_record r
    LEFT JOIN member_profile p ON p.guild_id = r.guild_id AND p.member_id = r.user_id
    WHERE r.guild_id = p_guild_id
    ORDER BY r.verified_at DESC
    LIMIT 50
  ) shown;

  SELECT jsonb_build_object(
    'total', count(*),
    'last_30_days', count(*) FILTER (WHERE verified_at >= now() - interval '30 days'),
    'flagged', count(*) FILTER (WHERE risk_score >= 40),
    'role_failed', count(*) FILTER (WHERE NOT role_given)
  ) INTO v_totals
  FROM verification_record
  WHERE guild_id = p_guild_id;

  RETURN jsonb_build_object('generated_at', now(), 'totals', v_totals, 'gates', v_gates, 'recent', v_recent);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_verification_gate(p_guild_id text, p_gate_id uuid DEFAULT NULL, p_enabled boolean DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_gate_id IS NULL OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'invalid verification gate' USING ERRCODE = '22023';
  END IF;

  -- Le serveur est filtré dans la requête : un identifiant d'un autre serveur ne trouve rien.
  UPDATE verification_gate SET enabled = p_enabled WHERE id = p_gate_id AND guild_id = p_guild_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invalid verification gate' USING ERRCODE = '22023';
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    'settings.verification',
    p_guild_id,
    now(),
    panel_caller_discord_id(),
    NULL,
    jsonb_build_object('gate', p_gate_id, 'enabled', p_enabled, 'source', 'panel')
  );

  RETURN panel_verification(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_verification(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_verification_gate(text, uuid, boolean) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_verification(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_verification_gate(text, uuid, boolean) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_verification(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_verification_gate(text, uuid, boolean) TO authenticated;
  END IF;
END;
$$;
