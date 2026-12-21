-- Vérification anti-bot : créer un portail depuis le panneau. Le panneau n'a aucun accès à Discord : il écrit un portail
-- `pending` (comme les panneaux de rôles) et le bot publie le message dans les secondes qui suivent (`posted`, ou
-- `failed` s'il ne peut pas écrire dans le salon). Un portail créé par `/verification create` est déjà `posted`.
-- `panel_verification` renvoie aussi le nom et la couleur du rôle donné, le nom du salon, et de quoi remplir les
-- sélecteurs du formulaire (salons du serveur, rôles que le bot peut donner).

ALTER TABLE verification_gate ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'posted';
--> statement-breakpoint
ALTER TABLE verification_gate ADD CONSTRAINT verification_gate_status CHECK (status IN ('pending', 'posted', 'failed'));
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES
  ('panel_create_verification_gate', 'moderation', true)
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
    'channel_name', c.name,
    'role_id', g.role_id,
    'role_name', r.name,
    'role_color', coalesce(r.color, 0),
    'title', g.title,
    'button_label', g.button_label,
    'enabled', g.enabled,
    'status', g.status,
    'created_at', g.created_at,
    'verified', (SELECT count(*) FROM verification_record v WHERE v.guild_id = p_guild_id AND v.gate_id = g.id)
  ) ORDER BY g.created_at DESC), '[]'::jsonb) INTO v_gates
  FROM verification_gate g
  LEFT JOIN guild_role r ON r.guild_id = g.guild_id AND r.role_id = g.role_id
  LEFT JOIN guild_channel c ON c.guild_id = g.guild_id AND c.channel_id = g.channel_id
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

  RETURN jsonb_build_object('generated_at', now(), 'totals', v_totals, 'gates', v_gates, 'recent', v_recent) || tools_directory(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_create_verification_gate(p_guild_id text, p_gate jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_title text;
  v_label text;
  v_channel text;
  v_role text;
  v_id uuid := gen_random_uuid();
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_gate IS NULL OR jsonb_typeof(p_gate) <> 'object' THEN
    RAISE EXCEPTION 'invalid verification gate' USING ERRCODE = '22023';
  END IF;

  v_title := tools_text(p_gate -> 'title', 1, 80);
  v_label := tools_text(p_gate -> 'button_label', 1, 40);
  v_channel := tools_channel(p_guild_id, p_gate -> 'channel_id');
  -- Seul un rôle que le bot peut donner est accepté (sous le sien, non géré par une intégration).
  v_role := (tools_roles(p_guild_id, jsonb_build_array(p_gate -> 'role_id'), 1, true))[1];

  IF v_channel IS NULL OR v_role IS NULL THEN
    RAISE EXCEPTION 'invalid verification gate' USING ERRCODE = '22023';
  END IF;

  IF (SELECT count(*) FROM verification_gate WHERE guild_id = p_guild_id AND enabled) >= 10 THEN
    RAISE EXCEPTION 'too many verification gates' USING ERRCODE = '22023';
  END IF;

  INSERT INTO verification_gate (id, guild_id, channel_id, role_id, title, button_label, created_by, status)
  VALUES (v_id, p_guild_id, v_channel, v_role, v_title, v_label, panel_caller_discord_id(), 'pending');

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    'settings.verification',
    p_guild_id,
    now(),
    panel_caller_discord_id(),
    NULL,
    jsonb_build_object('gate', v_id, 'created', true, 'channel', v_channel, 'role', v_role, 'source', 'panel')
  );

  RETURN panel_verification(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_verification(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_create_verification_gate(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_create_verification_gate(text, jsonb) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_create_verification_gate(text, jsonb) TO authenticated;
  END IF;
END;
$$;
