-- Outils de serveur : tickets, accueil (onboarding), panneaux de rôles, messages personnalisés, auto-modération étendue.
-- Tout est réglé depuis le panneau (fonctions `panel_set_*`, valeurs validées ici, action journalisée avec son auteur) et lu
-- par le bot ; tout est COUPÉ par défaut.
--
-- - `guild_role`, `guild_category` : rôles et catégories que le bot voit, tenus par le bot comme `guild_channel` (0022) pour
--                                    les choisir dans le panneau. Aucune donnée de membre.
-- - `ticket_settings`  : réglages des tickets. `ticket` : un ticket = un salon privé ; ni le sujet ni les messages ne sont
--                        gardés. `opener_id` sert à limiter les tickets ouverts ; purgé 30 jours après la fermeture
--                        (`app/background-jobs.ts`) et effacé par `/me forget`.
-- - `onboarding_settings` : messages d'arrivée et de départ, message privé, rôles donnés à l'arrivée.
-- - `role_panel`, `role_panel_item` : message à boutons où les membres prennent ou rendent un rôle. Le panneau n'a aucun accès
--                        à Discord : il écrit la définition (`status = 'pending'`) et le bot publie le message (`posted`).
-- - `custom_message`   : réponses automatiques (déclencheur -> texte) écrites par les administrateurs.
-- - `guild_settings`   : quatre colonnes de plus pour l'auto-modération (majuscules, invitations, exemptions, journal).

CREATE TABLE IF NOT EXISTS guild_role (
  guild_id text NOT NULL,
  role_id text NOT NULL,
  name text NOT NULL,
  color integer NOT NULL DEFAULT 0,
  position integer NOT NULL DEFAULT 0,
  assignable boolean NOT NULL DEFAULT false,
  PRIMARY KEY (guild_id, role_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS guild_category (
  guild_id text NOT NULL,
  category_id text NOT NULL,
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, category_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ticket_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  category_id text,
  support_role_ids text[] NOT NULL DEFAULT '{}',
  log_channel_id text,
  max_open integer NOT NULL DEFAULT 1,
  panel_title text NOT NULL DEFAULT 'Support',
  panel_text text NOT NULL DEFAULT 'Un souci, une question ? Ouvrez un ticket : l''équipe vous répondra dans un salon privé.',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_settings_max_open CHECK (max_open BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ticket (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  number integer NOT NULL,
  channel_id text NOT NULL,
  opener_id text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by text,
  CONSTRAINT ticket_status CHECK (status IN ('open', 'closed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS ticket_number_idx ON ticket (guild_id, number);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS ticket_channel_idx ON ticket (channel_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ticket_opener_idx ON ticket (guild_id, opener_id, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS onboarding_settings (
  guild_id text PRIMARY KEY,
  welcome_enabled boolean NOT NULL DEFAULT false,
  welcome_channel_id text,
  welcome_message text NOT NULL DEFAULT 'Bienvenue {user} sur {server} ! Vous êtes le membre n°{count}.',
  farewell_enabled boolean NOT NULL DEFAULT false,
  farewell_channel_id text,
  farewell_message text NOT NULL DEFAULT '{name} a quitté {server}.',
  dm_enabled boolean NOT NULL DEFAULT false,
  dm_message text NOT NULL DEFAULT 'Bienvenue sur {server} ! Prenez le temps de lire les règles.',
  auto_role_ids text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS role_panel (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  channel_id text NOT NULL,
  message_id text,
  mode text NOT NULL DEFAULT 'toggle',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_panel_mode CHECK (mode IN ('toggle', 'single')),
  CONSTRAINT role_panel_status CHECK (status IN ('pending', 'posted', 'failed', 'removing'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS role_panel_guild_idx ON role_panel (guild_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS role_panel_status_idx ON role_panel (status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS role_panel_item (
  panel_id uuid NOT NULL REFERENCES role_panel (id) ON DELETE CASCADE,
  role_id text NOT NULL,
  label text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (panel_id, role_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS custom_message (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  name text NOT NULL,
  trigger text NOT NULL,
  match_kind text NOT NULL DEFAULT 'exact',
  response text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  cooldown_seconds integer NOT NULL DEFAULT 10,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT custom_message_match CHECK (match_kind IN ('exact', 'contains', 'starts')),
  CONSTRAINT custom_message_cooldown CHECK (cooldown_seconds BETWEEN 0 AND 3600)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS custom_message_name_idx ON custom_message (guild_id, name);
--> statement-breakpoint
ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_caps boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_invites boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_exempt_role_ids text[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_log_channel_id text;
--> statement-breakpoint
ALTER TABLE guild_role ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE guild_category ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ticket_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ticket ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE onboarding_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE role_panel ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE role_panel_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE custom_message ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Listes à choisir dans le panneau (salons, rôles, catégories que le bot voit).
CREATE OR REPLACE FUNCTION tools_directory(p_guild_id text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'text_channels', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.channel_id, 'name', c.name, 'category', c.category) ORDER BY c.position, c.name)
      FROM guild_channel c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb),
    'roles', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', r.role_id, 'name', r.name, 'color', r.color, 'assignable', r.assignable) ORDER BY r.position DESC, r.name)
      FROM guild_role r WHERE r.guild_id = p_guild_id
    ), '[]'::jsonb),
    'categories', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.category_id, 'name', c.name) ORDER BY c.position, c.name)
      FROM guild_category c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb)
  );
$$;
--> statement-breakpoint
-- Vérifie une liste d'identifiants de rôles (tableau JSON de textes, au plus p_max, tous connus) et la renvoie dédoublonnée.
CREATE OR REPLACE FUNCTION tools_roles(p_guild_id text, p_value jsonb, p_max integer, p_assignable boolean DEFAULT false) RETURNS text[]
LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_ids text[];
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'array' THEN
    RAISE EXCEPTION 'invalid roles' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(array_agg(DISTINCT x), '{}'::text[]) INTO v_ids FROM jsonb_array_elements_text(p_value) AS x;

  IF cardinality(v_ids) > p_max OR EXISTS (
    SELECT 1 FROM unnest(v_ids) AS id
    WHERE NOT EXISTS (
      SELECT 1 FROM guild_role r WHERE r.guild_id = p_guild_id AND r.role_id = id AND (NOT p_assignable OR r.assignable)
    )
  ) THEN
    RAISE EXCEPTION 'invalid roles' USING ERRCODE = '22023';
  END IF;

  RETURN v_ids;
END;
$$;
--> statement-breakpoint
-- Un salon textuel connu du bot, ou NULL.
CREATE OR REPLACE FUNCTION tools_channel(p_guild_id text, p_value jsonb) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_id text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    RETURN NULL;
  END IF;

  IF jsonb_typeof(p_value) <> 'string' THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  v_id := p_value #>> '{}';

  IF NOT EXISTS (SELECT 1 FROM guild_channel WHERE guild_id = p_guild_id AND channel_id = v_id) THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  RETURN v_id;
END;
$$;
--> statement-breakpoint
-- Un texte de min à max caractères (sans caractère de contrôle, sauf les retours à la ligne si p_multiline).
CREATE OR REPLACE FUNCTION tools_text(p_value jsonb, p_min integer, p_max integer, p_multiline boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_text text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'string' THEN
    RAISE EXCEPTION 'invalid text' USING ERRCODE = '22023';
  END IF;

  v_text := btrim(p_value #>> '{}');

  IF char_length(v_text) NOT BETWEEN p_min AND p_max
     OR v_text ~ (CASE WHEN p_multiline THEN '[\x01-\x09\x0B-\x1F\x7F]' ELSE '[[:cntrl:]]' END) THEN
    RAISE EXCEPTION 'invalid text' USING ERRCODE = '22023';
  END IF;

  RETURN v_text;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION tools_bool(p_value jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'boolean' THEN
    RAISE EXCEPTION 'invalid flag' USING ERRCODE = '22023';
  END IF;

  RETURN (p_value #>> '{}')::boolean;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION tools_int(p_value jsonb, p_min integer, p_max integer) RETURNS integer
LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_value integer;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'number' OR (p_value #>> '{}') !~ '^-?[0-9]{1,9}$' THEN
    RAISE EXCEPTION 'invalid number' USING ERRCODE = '22023';
  END IF;

  v_value := (p_value #>> '{}')::integer;

  IF v_value NOT BETWEEN p_min AND p_max THEN
    RAISE EXCEPTION 'invalid number' USING ERRCODE = '22023';
  END IF;

  RETURN v_value;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION tools_audit(p_guild_id text, p_action text, p_metadata jsonb) RETURNS void
LANGUAGE sql VOLATILE SET search_path = public, pg_temp AS $$
  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (gen_random_uuid(), p_action, p_guild_id, now(), panel_caller_discord_id(), NULL, jsonb_strip_nulls(p_metadata || '{"source":"panel"}'::jsonb));
$$;
--> statement-breakpoint
-- ---------- Tickets ----------
CREATE OR REPLACE FUNCTION panel_tickets(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'enabled', coalesce((SELECT s.enabled FROM ticket_settings s WHERE s.guild_id = p_guild_id), false),
    'category_id', (SELECT s.category_id FROM ticket_settings s WHERE s.guild_id = p_guild_id),
    'support_role_ids', to_jsonb(coalesce((SELECT s.support_role_ids FROM ticket_settings s WHERE s.guild_id = p_guild_id), '{}'::text[])),
    'log_channel_id', (SELECT s.log_channel_id FROM ticket_settings s WHERE s.guild_id = p_guild_id),
    'max_open', coalesce((SELECT s.max_open FROM ticket_settings s WHERE s.guild_id = p_guild_id), 1),
    'panel_title', coalesce((SELECT s.panel_title FROM ticket_settings s WHERE s.guild_id = p_guild_id), 'Support'),
    'panel_text', coalesce((SELECT s.panel_text FROM ticket_settings s WHERE s.guild_id = p_guild_id), 'Un souci, une question ? Ouvrez un ticket : l''équipe vous répondra dans un salon privé.'),
    'open_count', (SELECT count(*) FROM ticket t WHERE t.guild_id = p_guild_id AND t.status = 'open'),
    'closed_30d', (SELECT count(*) FROM ticket t WHERE t.guild_id = p_guild_id AND t.status = 'closed' AND t.closed_at > now() - interval '30 days'),
    'recent', coalesce((
      SELECT jsonb_agg(jsonb_build_object('number', r.number, 'status', r.status, 'created_at', r.created_at, 'closed_at', r.closed_at) ORDER BY r.number DESC)
      FROM (SELECT t.number, t.status, t.created_at, t.closed_at FROM ticket t WHERE t.guild_id = p_guild_id ORDER BY t.number DESC LIMIT 20) r
    ), '[]'::jsonb)
  ) || tools_directory(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_tickets(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_enabled boolean;
  v_category text;
  v_roles text[];
  v_log text;
  v_max integer;
  v_title text;
  v_text text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid settings' USING ERRCODE = '22023';
  END IF;

  v_enabled := tools_bool(p_settings -> 'enabled');
  v_roles := tools_roles(p_guild_id, p_settings -> 'support_role_ids', 10);
  v_log := tools_channel(p_guild_id, p_settings -> 'log_channel_id');
  v_max := tools_int(p_settings -> 'max_open', 1, 5);
  v_title := tools_text(p_settings -> 'panel_title', 1, 80);
  v_text := tools_text(p_settings -> 'panel_text', 1, 300, true);

  IF jsonb_typeof(p_settings -> 'category_id') = 'string' THEN
    v_category := p_settings ->> 'category_id';

    IF NOT EXISTS (SELECT 1 FROM guild_category WHERE guild_id = p_guild_id AND category_id = v_category) THEN
      RAISE EXCEPTION 'invalid category' USING ERRCODE = '22023';
    END IF;
  ELSIF (p_settings -> 'category_id') IS NOT NULL AND jsonb_typeof(p_settings -> 'category_id') <> 'null' THEN
    RAISE EXCEPTION 'invalid category' USING ERRCODE = '22023';
  END IF;

  IF v_enabled AND cardinality(v_roles) = 0 THEN
    RAISE EXCEPTION 'support role required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO ticket_settings (guild_id, enabled, category_id, support_role_ids, log_channel_id, max_open, panel_title, panel_text, updated_at)
  VALUES (p_guild_id, v_enabled, v_category, v_roles, v_log, v_max, v_title, v_text, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    enabled = EXCLUDED.enabled, category_id = EXCLUDED.category_id, support_role_ids = EXCLUDED.support_role_ids,
    log_channel_id = EXCLUDED.log_channel_id, max_open = EXCLUDED.max_open, panel_title = EXCLUDED.panel_title,
    panel_text = EXCLUDED.panel_text, updated_at = now();

  PERFORM tools_audit(p_guild_id, 'settings.tickets', jsonb_build_object('enabled', v_enabled, 'support_roles', cardinality(v_roles), 'max_open', v_max));

  RETURN panel_tickets(p_guild_id);
END;
$$;
--> statement-breakpoint
-- ---------- Accueil ----------
CREATE OR REPLACE FUNCTION panel_onboarding(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s onboarding_settings;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO s FROM onboarding_settings WHERE guild_id = p_guild_id;

  IF NOT FOUND THEN
    s.welcome_enabled := false;
    s.welcome_message := 'Bienvenue {user} sur {server} ! Vous êtes le membre n°{count}.';
    s.farewell_enabled := false;
    s.farewell_message := '{name} a quitté {server}.';
    s.dm_enabled := false;
    s.dm_message := 'Bienvenue sur {server} ! Prenez le temps de lire les règles.';
    s.auto_role_ids := '{}';
  END IF;

  RETURN jsonb_build_object(
    'welcome_enabled', s.welcome_enabled,
    'welcome_channel_id', s.welcome_channel_id,
    'welcome_message', s.welcome_message,
    'farewell_enabled', s.farewell_enabled,
    'farewell_channel_id', s.farewell_channel_id,
    'farewell_message', s.farewell_message,
    'dm_enabled', s.dm_enabled,
    'dm_message', s.dm_message,
    'auto_role_ids', to_jsonb(s.auto_role_ids)
  ) || tools_directory(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_onboarding(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_welcome boolean;
  v_welcome_channel text;
  v_welcome_text text;
  v_farewell boolean;
  v_farewell_channel text;
  v_farewell_text text;
  v_dm boolean;
  v_dm_text text;
  v_roles text[];
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid settings' USING ERRCODE = '22023';
  END IF;

  v_welcome := tools_bool(p_settings -> 'welcome_enabled');
  v_welcome_channel := tools_channel(p_guild_id, p_settings -> 'welcome_channel_id');
  v_welcome_text := tools_text(p_settings -> 'welcome_message', 1, 500, true);
  v_farewell := tools_bool(p_settings -> 'farewell_enabled');
  v_farewell_channel := tools_channel(p_guild_id, p_settings -> 'farewell_channel_id');
  v_farewell_text := tools_text(p_settings -> 'farewell_message', 1, 500, true);
  v_dm := tools_bool(p_settings -> 'dm_enabled');
  v_dm_text := tools_text(p_settings -> 'dm_message', 1, 1000, true);
  v_roles := tools_roles(p_guild_id, p_settings -> 'auto_role_ids', 5, true);

  IF (v_welcome AND v_welcome_channel IS NULL) OR (v_farewell AND v_farewell_channel IS NULL) THEN
    RAISE EXCEPTION 'channel required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO onboarding_settings (guild_id, welcome_enabled, welcome_channel_id, welcome_message, farewell_enabled, farewell_channel_id,
                                   farewell_message, dm_enabled, dm_message, auto_role_ids, updated_at)
  VALUES (p_guild_id, v_welcome, v_welcome_channel, v_welcome_text, v_farewell, v_farewell_channel, v_farewell_text, v_dm, v_dm_text, v_roles, now())
  ON CONFLICT (guild_id) DO UPDATE SET
    welcome_enabled = EXCLUDED.welcome_enabled, welcome_channel_id = EXCLUDED.welcome_channel_id, welcome_message = EXCLUDED.welcome_message,
    farewell_enabled = EXCLUDED.farewell_enabled, farewell_channel_id = EXCLUDED.farewell_channel_id, farewell_message = EXCLUDED.farewell_message,
    dm_enabled = EXCLUDED.dm_enabled, dm_message = EXCLUDED.dm_message, auto_role_ids = EXCLUDED.auto_role_ids, updated_at = now();

  PERFORM tools_audit(p_guild_id, 'settings.onboarding',
    jsonb_build_object('welcome', v_welcome, 'farewell', v_farewell, 'dm', v_dm, 'auto_roles', cardinality(v_roles)));

  RETURN panel_onboarding(p_guild_id);
END;
$$;
--> statement-breakpoint
-- ---------- Auto-modération ----------
CREATE OR REPLACE FUNCTION panel_automod(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s guild_settings;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  SELECT * INTO s FROM guild_settings WHERE guild_id = p_guild_id;

  IF NOT FOUND THEN
    s.automod_spam := false;
    s.automod_links := false;
    s.automod_words := false;
    s.automod_mentions := false;
    s.automod_caps := false;
    s.automod_invites := false;
    s.banned_words := '{}';
    s.default_mute_minutes := 60;
    s.automod_exempt_role_ids := '{}';
  END IF;

  RETURN jsonb_build_object(
    'spam', s.automod_spam,
    'links', s.automod_links,
    'words', s.automod_words,
    'mentions', s.automod_mentions,
    'caps', s.automod_caps,
    'invites', s.automod_invites,
    'banned_words', to_jsonb(s.banned_words),
    'mute_minutes', s.default_mute_minutes,
    'exempt_role_ids', to_jsonb(s.automod_exempt_role_ids),
    'log_channel_id', s.automod_log_channel_id,
    'actions_7d', (
      SELECT count(*) FROM audit_event a WHERE a.guild_id = p_guild_id AND a.action LIKE 'automod.%' AND a.occurred_at > now() - interval '7 days'
    )
  ) || tools_directory(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_automod_rules(p_guild_id text, p_settings jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_words text[];
  v_roles text[];
  v_log text;
  v_mute integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid settings' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_settings -> 'banned_words') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'invalid banned words' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(array_agg(DISTINCT w ORDER BY w), '{}'::text[]) INTO v_words
  FROM (SELECT lower(btrim(x)) AS w FROM jsonb_array_elements_text(p_settings -> 'banned_words') AS x) t WHERE w <> '';

  IF cardinality(v_words) > 100 OR EXISTS (SELECT 1 FROM unnest(v_words) AS w WHERE char_length(w) > 32 OR w ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'invalid banned words' USING ERRCODE = '22023';
  END IF;

  v_mute := tools_int(p_settings -> 'mute_minutes', 1, 40320);
  v_roles := tools_roles(p_guild_id, p_settings -> 'exempt_role_ids', 20);
  v_log := tools_channel(p_guild_id, p_settings -> 'log_channel_id');

  INSERT INTO guild_settings (guild_id, automod_spam, automod_links, automod_words, automod_mentions, automod_caps, automod_invites,
                              banned_words, default_mute_minutes, automod_exempt_role_ids, automod_log_channel_id)
  VALUES (p_guild_id, tools_bool(p_settings -> 'spam'), tools_bool(p_settings -> 'links'), tools_bool(p_settings -> 'words'),
          tools_bool(p_settings -> 'mentions'), tools_bool(p_settings -> 'caps'), tools_bool(p_settings -> 'invites'),
          v_words, v_mute, v_roles, v_log)
  ON CONFLICT (guild_id) DO UPDATE SET
    automod_spam = EXCLUDED.automod_spam, automod_links = EXCLUDED.automod_links, automod_words = EXCLUDED.automod_words,
    automod_mentions = EXCLUDED.automod_mentions, automod_caps = EXCLUDED.automod_caps, automod_invites = EXCLUDED.automod_invites,
    banned_words = EXCLUDED.banned_words, default_mute_minutes = EXCLUDED.default_mute_minutes,
    automod_exempt_role_ids = EXCLUDED.automod_exempt_role_ids, automod_log_channel_id = EXCLUDED.automod_log_channel_id, updated_at = now();

  PERFORM tools_audit(p_guild_id, 'settings.automod', jsonb_build_object(
    'spam', p_settings -> 'spam', 'links', p_settings -> 'links', 'words', p_settings -> 'words', 'mentions', p_settings -> 'mentions',
    'caps', p_settings -> 'caps', 'invites', p_settings -> 'invites', 'banned_words_count', cardinality(v_words), 'mute_minutes', v_mute,
    'exempt_roles', cardinality(v_roles)));

  RETURN panel_automod(p_guild_id);
END;
$$;
--> statement-breakpoint
-- ---------- Panneaux de rôles ----------
CREATE OR REPLACE FUNCTION panel_role_panels(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'panels', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'description', p.description, 'channel_id', p.channel_id, 'mode', p.mode, 'status', p.status,
        'items', coalesce((
          SELECT jsonb_agg(jsonb_build_object('role_id', i.role_id, 'label', i.label) ORDER BY i.position)
          FROM role_panel_item i WHERE i.panel_id = p.id
        ), '[]'::jsonb)
      ) ORDER BY p.created_at)
      FROM role_panel p WHERE p.guild_id = p_guild_id AND p.status <> 'removing'
    ), '[]'::jsonb)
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
  v_item jsonb;
  v_position integer := 0;
  v_seen text[] := '{}';
  v_role text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_panel IS NULL OR jsonb_typeof(p_panel) <> 'object' THEN
    RAISE EXCEPTION 'invalid panel' USING ERRCODE = '22023';
  END IF;

  v_title := tools_text(p_panel -> 'title', 1, 80);
  v_description := CASE WHEN coalesce(p_panel ->> 'description', '') = '' THEN '' ELSE tools_text(p_panel -> 'description', 1, 300, true) END;
  v_channel := tools_channel(p_guild_id, p_panel -> 'channel_id');
  v_mode := p_panel ->> 'mode';

  IF v_channel IS NULL OR v_mode NOT IN ('toggle', 'single') THEN
    RAISE EXCEPTION 'invalid panel' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(p_panel -> 'items') IS DISTINCT FROM 'array' OR jsonb_array_length(p_panel -> 'items') NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'invalid items' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_panel ->> 'id', '') = '' THEN
    IF (SELECT count(*) FROM role_panel WHERE guild_id = p_guild_id AND status <> 'removing') >= 10 THEN
      RAISE EXCEPTION 'too many panels' USING ERRCODE = '22023';
    END IF;

    v_id := gen_random_uuid();
    INSERT INTO role_panel (id, guild_id, title, description, channel_id, mode, status) VALUES (v_id, p_guild_id, v_title, v_description, v_channel, v_mode, 'pending');
  ELSE
    v_id := (p_panel ->> 'id')::uuid;

    IF NOT EXISTS (SELECT 1 FROM role_panel WHERE id = v_id AND guild_id = p_guild_id AND status <> 'removing') THEN
      RAISE EXCEPTION 'unknown panel' USING ERRCODE = '22023';
    END IF;

    UPDATE role_panel SET title = v_title, description = v_description, channel_id = v_channel, mode = v_mode, status = 'pending', updated_at = now()
    WHERE id = v_id;
    DELETE FROM role_panel_item WHERE panel_id = v_id;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_panel -> 'items') LOOP
    v_role := (tools_roles(p_guild_id, jsonb_build_array(v_item -> 'role_id'), 1, true))[1];

    IF v_role = ANY (v_seen) THEN
      RAISE EXCEPTION 'duplicate role' USING ERRCODE = '22023';
    END IF;

    v_seen := v_seen || v_role;
    INSERT INTO role_panel_item (panel_id, role_id, label, position) VALUES (v_id, v_role, tools_text(v_item -> 'label', 1, 40), v_position);
    v_position := v_position + 1;
  END LOOP;

  PERFORM tools_audit(p_guild_id, 'settings.role_panel', jsonb_build_object('panel', v_id, 'roles', v_position, 'mode', v_mode));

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

  -- Un panneau jamais publié disparaît tout de suite ; un panneau publié attend que le bot retire son message.
  IF EXISTS (SELECT 1 FROM role_panel WHERE id = p_id AND message_id IS NOT NULL) THEN
    UPDATE role_panel SET status = 'removing', updated_at = now() WHERE id = p_id;
  ELSE
    DELETE FROM role_panel WHERE id = p_id;
  END IF;

  PERFORM tools_audit(p_guild_id, 'settings.role_panel_removed', jsonb_build_object('panel', p_id));

  RETURN panel_role_panels(p_guild_id);
END;
$$;
--> statement-breakpoint
-- ---------- Messages personnalisés ----------
CREATE OR REPLACE FUNCTION panel_custom_messages(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'limit', 50,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'trigger', m.trigger, 'match', m.match_kind, 'response', m.response, 'enabled', m.enabled,
        'cooldown_seconds', m.cooldown_seconds
      ) ORDER BY m.name)
      FROM custom_message m WHERE m.guild_id = p_guild_id
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_set_custom_message(p_guild_id text, p_item jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id uuid;
  v_name text;
  v_trigger text;
  v_match text;
  v_response text;
  v_enabled boolean;
  v_cooldown integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_item IS NULL OR jsonb_typeof(p_item) <> 'object' THEN
    RAISE EXCEPTION 'invalid message' USING ERRCODE = '22023';
  END IF;

  v_name := lower(tools_text(p_item -> 'name', 1, 32));
  v_trigger := tools_text(p_item -> 'trigger', 1, 100);
  v_match := p_item ->> 'match';
  v_response := tools_text(p_item -> 'response', 1, 1500, true);
  v_enabled := tools_bool(p_item -> 'enabled');
  v_cooldown := tools_int(p_item -> 'cooldown_seconds', 0, 3600);

  IF v_name !~ '^[a-z0-9_-]+$' OR v_match NOT IN ('exact', 'contains', 'starts') THEN
    RAISE EXCEPTION 'invalid message' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_item ->> 'id', '') = '' THEN
    IF (SELECT count(*) FROM custom_message WHERE guild_id = p_guild_id) >= 50 THEN
      RAISE EXCEPTION 'too many messages' USING ERRCODE = '22023';
    END IF;

    INSERT INTO custom_message (id, guild_id, name, trigger, match_kind, response, enabled, cooldown_seconds)
    VALUES (gen_random_uuid(), p_guild_id, v_name, v_trigger, v_match, v_response, v_enabled, v_cooldown);
  ELSE
    v_id := (p_item ->> 'id')::uuid;

    UPDATE custom_message SET name = v_name, trigger = v_trigger, match_kind = v_match, response = v_response, enabled = v_enabled,
      cooldown_seconds = v_cooldown
    WHERE id = v_id AND guild_id = p_guild_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown message' USING ERRCODE = '22023';
    END IF;
  END IF;

  PERFORM tools_audit(p_guild_id, 'settings.custom_message', jsonb_build_object('name', v_name, 'enabled', v_enabled));

  RETURN panel_custom_messages(p_guild_id);
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_delete_custom_message(p_guild_id text, p_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  DELETE FROM custom_message WHERE id = p_id AND guild_id = p_guild_id RETURNING name INTO v_name;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown message' USING ERRCODE = '22023';
  END IF;

  PERFORM tools_audit(p_guild_id, 'settings.custom_message_removed', jsonb_build_object('name', v_name));

  RETURN panel_custom_messages(p_guild_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tools_directory(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tools_roles(text, jsonb, integer, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tools_channel(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tools_text(jsonb, integer, integer, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tools_bool(jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tools_int(jsonb, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION tools_audit(text, text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_tickets(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_tickets(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_onboarding(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_onboarding(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_automod(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_automod_rules(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_role_panels(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_role_panel(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_delete_role_panel(text, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_custom_messages(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_custom_message(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_delete_custom_message(text, uuid) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION panel_tickets(text), panel_set_tickets(text, jsonb), panel_onboarding(text), panel_set_onboarding(text, jsonb),
      panel_automod(text), panel_set_automod_rules(text, jsonb), panel_role_panels(text), panel_set_role_panel(text, jsonb),
      panel_delete_role_panel(text, uuid), panel_custom_messages(text), panel_set_custom_message(text, jsonb),
      panel_delete_custom_message(text, uuid) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_tickets(text), panel_set_tickets(text, jsonb), panel_onboarding(text), panel_set_onboarding(text, jsonb),
      panel_automod(text), panel_set_automod_rules(text, jsonb), panel_role_panels(text), panel_set_role_panel(text, jsonb),
      panel_delete_role_panel(text, uuid), panel_custom_messages(text), panel_set_custom_message(text, jsonb),
      panel_set_custom_message(text, jsonb), panel_delete_custom_message(text, uuid) TO authenticated;
  END IF;
END;
$$;
