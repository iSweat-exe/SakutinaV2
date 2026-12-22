-- Self-role menus: reactions, buttons or a dropdown, an assignment mode, a limit per member and a duration per role. A new
-- menu stays a `draft` until it is posted; `revision` lets the bot notice a change made while it was publishing. Panels
-- already posted keep their message and their buttons.

ALTER TABLE role_panel ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'button';
--> statement-breakpoint
ALTER TABLE role_panel ADD COLUMN IF NOT EXISTS max_roles integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE role_panel ADD COLUMN IF NOT EXISTS posted_channel_id text;
--> statement-breakpoint
ALTER TABLE role_panel ADD COLUMN IF NOT EXISTS repost boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE role_panel ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE role_panel SET posted_channel_id = channel_id WHERE message_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE role_panel ADD CONSTRAINT role_panel_kind CHECK (kind IN ('reaction', 'button', 'select'));
--> statement-breakpoint
ALTER TABLE role_panel ADD CONSTRAINT role_panel_max_roles CHECK (max_roles BETWEEN 0 AND 20);
--> statement-breakpoint
ALTER TABLE role_panel DROP CONSTRAINT role_panel_mode;
--> statement-breakpoint
ALTER TABLE role_panel ADD CONSTRAINT role_panel_mode CHECK (mode IN ('toggle', 'add', 'remove', 'single'));
--> statement-breakpoint
ALTER TABLE role_panel DROP CONSTRAINT role_panel_status;
--> statement-breakpoint
ALTER TABLE role_panel ADD CONSTRAINT role_panel_status CHECK (status IN ('draft', 'pending', 'posted', 'failed', 'removing'));
--> statement-breakpoint
ALTER TABLE role_panel_item ADD COLUMN IF NOT EXISTS duration_seconds integer;
--> statement-breakpoint
ALTER TABLE role_panel_item ADD COLUMN IF NOT EXISTS emoji text NOT NULL DEFAULT '';
--> statement-breakpoint
-- How many roles members took from menus, per day: a count only, never who.
CREATE TABLE IF NOT EXISTS role_pick_daily (
  guild_id text NOT NULL,
  day date NOT NULL,
  picks integer NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, day)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS role_pick_daily_day_idx ON role_pick_daily (day);
--> statement-breakpoint
ALTER TABLE role_pick_daily ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO panel_function_area (function_name, area, manage) VALUES
  ('panel_post_role_panel', 'community', true),
  ('panel_set_auto_roles', 'community', true)
ON CONFLICT (function_name) DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_role_panels(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'panels', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'description', p.description, 'channel_id', p.channel_id, 'mode', p.mode, 'status', p.status,
        'kind', p.kind, 'max_roles', p.max_roles, 'posted', p.message_id IS NOT NULL,
        'items', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'role_id', i.role_id, 'label', i.label, 'duration_seconds', i.duration_seconds, 'emoji', i.emoji) ORDER BY i.position)
          FROM role_panel_item i WHERE i.panel_id = p.id
        ), '[]'::jsonb)
      ) ORDER BY p.created_at)
      FROM role_panel p WHERE p.guild_id = p_guild_id AND p.status <> 'removing'
    ), '[]'::jsonb),
    'picks_7d', coalesce((
      SELECT sum(d.picks) FROM role_pick_daily d
      WHERE d.guild_id = p_guild_id AND d.day > (now() AT TIME ZONE 'UTC')::date - 7
    ), 0),
    'auto_role_ids', to_jsonb(coalesce((SELECT s.auto_role_ids FROM onboarding_settings s WHERE s.guild_id = p_guild_id), '{}'::text[]))
  ) || tools_directory(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_role_panel(p_guild_id text, p_panel jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id uuid;
  v_title text;
  v_description text;
  v_channel text;
  v_mode text;
  v_kind text;
  v_max integer;
  v_item jsonb;
  v_position integer := 0;
  v_seen text[] := '{}';
  v_emojis text[] := '{}';
  v_role text;
  v_emoji text;
  v_duration integer;
  -- The reaction emojis the panel offers: twenty, one per possible role of a menu.
  c_emojis CONSTANT text[] := ARRAY['✅','🎮','🎨','🎵','🔔','📅','⭐','🔥','💜','💙','💚','💛','🎲','📚','🎬','⚽','🍕','🐱','🌙','🚀'];
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_panel IS NULL OR jsonb_typeof(p_panel) <> 'object' THEN
    RAISE EXCEPTION 'invalid panel' USING ERRCODE = '22023';
  END IF;

  v_title := tools_text(p_panel -> 'title', 1, 80);
  v_description := CASE WHEN coalesce(p_panel ->> 'description', '') = '' THEN '' ELSE tools_text(p_panel -> 'description', 1, 300, true) END;
  v_channel := tools_channel(p_guild_id, p_panel -> 'channel_id');
  v_mode := p_panel ->> 'mode';
  v_kind := coalesce(p_panel ->> 'kind', 'button');
  v_max := CASE WHEN p_panel ? 'max_roles' THEN tools_int(p_panel -> 'max_roles', 0, 20) ELSE 0 END;

  IF v_channel IS NULL OR v_mode IS NULL OR v_mode NOT IN ('toggle', 'add', 'remove', 'single') OR v_kind NOT IN ('reaction', 'button', 'select') THEN
    RAISE EXCEPTION 'invalid panel' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_panel -> 'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_panel -> 'items') > 20 THEN
    RAISE EXCEPTION 'invalid items' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_panel ->> 'id', '') = '' THEN
    IF (SELECT count(*) FROM role_panel WHERE guild_id = p_guild_id AND status <> 'removing') >= 10 THEN
      RAISE EXCEPTION 'too many panels' USING ERRCODE = '22023';
    END IF;

    v_id := gen_random_uuid();
    INSERT INTO role_panel (id, guild_id, title, description, channel_id, mode, kind, max_roles, status)
    VALUES (v_id, p_guild_id, v_title, v_description, v_channel, v_mode, v_kind, v_max, 'draft');
  ELSE
    v_id := (p_panel ->> 'id')::uuid;

    IF NOT EXISTS (SELECT 1 FROM role_panel WHERE id = v_id AND guild_id = p_guild_id AND status <> 'removing') THEN
      RAISE EXCEPTION 'unknown panel' USING ERRCODE = '22023';
    END IF;

    -- A menu already on Discord (or about to be) follows its changes; one never posted stays a draft.
    UPDATE role_panel SET title = v_title, description = v_description, channel_id = v_channel, mode = v_mode, kind = v_kind,
      max_roles = v_max, revision = revision + 1, updated_at = now(),
      status = CASE WHEN message_id IS NOT NULL OR status = 'pending' THEN 'pending' ELSE 'draft' END
    WHERE id = v_id;
    DELETE FROM role_panel_item WHERE panel_id = v_id;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_panel -> 'items') LOOP
    v_role := (tools_roles(p_guild_id, jsonb_build_array(v_item -> 'role_id'), 1, true))[1];

    IF v_role = ANY (v_seen) THEN
      RAISE EXCEPTION 'duplicate role' USING ERRCODE = '22023';
    END IF;

    v_seen := v_seen || v_role;
    v_duration := CASE WHEN coalesce(jsonb_typeof(v_item -> 'duration_seconds'), 'null') = 'null' THEN NULL
      ELSE tools_int(v_item -> 'duration_seconds', 3600, 2592000) END;
    v_emoji := coalesce(v_item ->> 'emoji', '');

    IF v_duration IS NOT NULL AND v_duration NOT IN (3600, 86400, 604800, 2592000) THEN
      RAISE EXCEPTION 'invalid duration' USING ERRCODE = '22023';
    END IF;

    IF v_emoji <> '' AND NOT v_emoji = ANY (c_emojis) THEN
      RAISE EXCEPTION 'invalid emoji' USING ERRCODE = '22023';
    END IF;

    IF v_kind = 'reaction' THEN
      IF v_emoji = '' OR v_emoji = ANY (v_emojis) THEN
        RAISE EXCEPTION 'invalid emoji' USING ERRCODE = '22023';
      END IF;

      v_emojis := v_emojis || v_emoji;
    END IF;

    INSERT INTO role_panel_item (panel_id, role_id, label, position, duration_seconds, emoji)
    VALUES (v_id, v_role, tools_text(v_item -> 'label', 1, 40), v_position, v_duration, v_emoji);
    v_position := v_position + 1;
  END LOOP;

  PERFORM tools_audit(p_guild_id, 'settings.role_panel',
    jsonb_build_object('panel', v_id, 'roles', v_position, 'mode', v_mode, 'kind', v_kind));

  RETURN panel_role_panels(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_post_role_panel(p_guild_id text, p_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_id IS NULL OR NOT EXISTS (SELECT 1 FROM role_panel WHERE id = p_id AND guild_id = p_guild_id AND status <> 'removing') THEN
    RAISE EXCEPTION 'unknown panel' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM role_panel_item WHERE panel_id = p_id) THEN
    RAISE EXCEPTION 'empty panel' USING ERRCODE = '22023';
  END IF;

  UPDATE role_panel SET status = 'pending', repost = true, revision = revision + 1, updated_at = now() WHERE id = p_id;
  PERFORM tools_audit(p_guild_id, 'settings.role_panel_posted', jsonb_build_object('panel', p_id));

  RETURN panel_role_panels(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_delete_role_panel(p_guild_id text, p_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_id IS NULL OR NOT EXISTS (SELECT 1 FROM role_panel WHERE id = p_id AND guild_id = p_guild_id) THEN
    RAISE EXCEPTION 'unknown panel' USING ERRCODE = '22023';
  END IF;

  -- A menu never posted disappears at once; a posted one waits for the bot to delete its message.
  IF EXISTS (SELECT 1 FROM role_panel WHERE id = p_id AND message_id IS NOT NULL) THEN
    UPDATE role_panel SET status = 'removing', revision = revision + 1, updated_at = now() WHERE id = p_id;
  ELSE
    DELETE FROM role_panel WHERE id = p_id;
  END IF;

  PERFORM tools_audit(p_guild_id, 'settings.role_panel_removed', jsonb_build_object('panel', p_id));

  RETURN panel_role_panels(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_auto_roles(p_guild_id text, p_roles jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_roles text[];
BEGIN
  PERFORM panel_assert_admin(p_guild_id);
  v_roles := tools_roles(p_guild_id, p_roles, 5, true);

  INSERT INTO onboarding_settings (guild_id, auto_role_ids, updated_at) VALUES (p_guild_id, v_roles, now())
  ON CONFLICT (guild_id) DO UPDATE SET auto_role_ids = EXCLUDED.auto_role_ids, updated_at = now();

  PERFORM tools_audit(p_guild_id, 'settings.auto_roles', jsonb_build_object('roles', cardinality(v_roles)));

  RETURN panel_role_panels(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_role_panels(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_role_panel(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_post_role_panel(text, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_delete_role_panel(text, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_auto_roles(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_role_panels(text), panel_set_role_panel(text, jsonb), panel_post_role_panel(text, uuid), panel_delete_role_panel(text, uuid), panel_set_auto_roles(text, jsonb) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_role_panels(text), panel_set_role_panel(text, jsonb), panel_post_role_panel(text, uuid), panel_delete_role_panel(text, uuid), panel_set_auto_roles(text, jsonb) TO authenticated;
  END IF;
END;
$$;
