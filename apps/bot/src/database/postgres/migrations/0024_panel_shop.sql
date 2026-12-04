-- Boutique : la page Shop du panneau (catalogue, ventes, inventaires des membres, réglages).
--
-- Le panneau ne lit aucune table : tout passe par ces fonctions, réservées aux administrateurs du serveur
-- (`panel_assert_admin` en première instruction). Chaque écriture valide ses valeurs ici, avec les mêmes bornes que le
-- bot (`domain/shop/shop-catalog.ts`) et la migration 0023, et se journalise dans `audit_event` avec son auteur.
-- Le panneau n'a pas accès à Discord : il ne peut ni donner un rôle ni en retirer. Un article « rôle » ou « boost »
-- s'applique à l'achat : le panneau ne peut donc pas en mettre dans un inventaire (seulement des objets et des
-- consommables).

-- Vérifie l'effet d'un article et le renvoie sous sa forme canonique (clés identiques à celles que le bot écrit).
CREATE OR REPLACE FUNCTION shop_int(p_value jsonb) RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  SELECT CASE
    WHEN jsonb_typeof(p_value) = 'number' AND p_value::text ~ '^-?[0-9]{1,15}$' THEN p_value::text::bigint
    ELSE NULL
  END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION shop_normalize_effect(p_kind text, p_effect jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE
  v_effect jsonb := coalesce(p_effect, '{"type":"none"}'::jsonb);
  v_type text;
  v_duration bigint;
  v_percent bigint;
  v_min bigint;
  v_max bigint;
  v_targets jsonb;
BEGIN
  IF jsonb_typeof(v_effect) <> 'object' THEN
    RAISE EXCEPTION 'invalid item: effect' USING ERRCODE = '22023';
  END IF;

  v_type := coalesce(v_effect ->> 'type', 'none');

  -- L'effet qui convient au type d'article.
  IF NOT (
    (p_kind = 'role' AND v_type = 'role')
    OR (p_kind = 'boost' AND v_type = 'boost')
    OR (p_kind = 'object' AND v_type = 'none')
    OR (p_kind = 'consumable' AND v_type IN ('role', 'boost', 'money', 'work_reset', 'tax_shield'))
  ) THEN
    RAISE EXCEPTION 'invalid item: effect' USING ERRCODE = '22023';
  END IF;

  IF v_type IN ('none', 'work_reset') THEN
    RETURN jsonb_build_object('type', v_type);
  END IF;

  IF v_type = 'role' THEN
    v_duration := shop_int(v_effect -> 'durationSeconds');

    IF jsonb_typeof(v_effect -> 'roleId') IS DISTINCT FROM 'string' OR (v_effect ->> 'roleId') !~ '^[0-9]{5,25}$' THEN
      RAISE EXCEPTION 'invalid item: role' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_effect -> 'durationSeconds') IS NOT NULL AND jsonb_typeof(v_effect -> 'durationSeconds') <> 'null'
       AND (v_duration IS NULL OR v_duration NOT BETWEEN 60 AND 31536000) THEN
      RAISE EXCEPTION 'invalid item: duration' USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object('type', 'role', 'roleId', v_effect ->> 'roleId', 'durationSeconds', v_duration);
  END IF;

  IF v_type = 'boost' THEN
    v_percent := shop_int(v_effect -> 'percent');
    v_duration := shop_int(v_effect -> 'durationSeconds');

    IF jsonb_typeof(v_effect -> 'targets') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'invalid item: targets' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(jsonb_agg(t.target ORDER BY t.ord), '[]'::jsonb)
    INTO v_targets
    FROM (VALUES (1, 'work'), (2, 'daily'), (3, 'interest')) AS t(ord, target)
    WHERE v_effect -> 'targets' ? t.target;

    IF jsonb_array_length(v_targets) = 0 THEN
      RAISE EXCEPTION 'invalid item: targets' USING ERRCODE = '22023';
    END IF;
    IF v_percent IS NULL OR v_percent NOT BETWEEN 101 AND 1000 THEN
      RAISE EXCEPTION 'invalid item: percent' USING ERRCODE = '22023';
    END IF;
    IF v_duration IS NULL OR v_duration NOT BETWEEN 60 AND 31536000 THEN
      RAISE EXCEPTION 'invalid item: duration' USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object('type', 'boost', 'targets', v_targets, 'percent', v_percent, 'durationSeconds', v_duration);
  END IF;

  IF v_type = 'money' THEN
    v_min := shop_int(v_effect -> 'min');
    v_max := shop_int(v_effect -> 'max');

    IF v_min IS NULL OR v_max IS NULL OR v_min NOT BETWEEN 1 AND 1000000000 OR v_max NOT BETWEEN v_min AND 1000000000 THEN
      RAISE EXCEPTION 'invalid item: money' USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object('type', 'money', 'min', v_min, 'max', v_max);
  END IF;

  IF v_type = 'tax_shield' THEN
    v_duration := shop_int(v_effect -> 'durationSeconds');

    IF v_duration IS NULL OR v_duration NOT BETWEEN 60 AND 31536000 THEN
      RAISE EXCEPTION 'invalid item: duration' USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object('type', 'tax_shield', 'durationSeconds', v_duration);
  END IF;

  RAISE EXCEPTION 'invalid item: effect' USING ERRCODE = '22023';
END;
$$;
--> statement-breakpoint
-- Un article tel que le panneau l'affiche : ses champs, ce qu'il a rapporté (achats non remboursés) et combien de
-- membres en possèdent.
CREATE OR REPLACE FUNCTION shop_item_json(p_item_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'id', i.id,
    'category_id', i.category_id,
    'name', i.name,
    'description', i.description,
    'icon', i.icon,
    'image_url', i.image_url,
    'kind', i.kind,
    'price', i.price,
    'effect', i.effect,
    'stock', i.stock,
    'max_per_member', i.max_per_member,
    'available_from', i.available_from,
    'available_until', i.available_until,
    'required_role_id', i.required_role_id,
    'required_days', i.required_days,
    'required_item_id', i.required_item_id,
    'transferable', i.transferable,
    'sellable', i.sellable,
    'active', i.active,
    'position', i.position,
    'units_sold', coalesce(p.units, 0),
    'revenue', coalesce(p.revenue, 0),
    'owners', coalesce(o.owners, 0)
  )
  FROM shop_item i
  LEFT JOIN LATERAL (
    SELECT sum(quantity) AS units, sum(total) AS revenue
    FROM shop_purchase
    WHERE guild_id = i.guild_id AND item_id = i.id AND refunded_at IS NULL
  ) p ON true
  LEFT JOIN LATERAL (
    SELECT count(*) AS owners FROM shop_inventory WHERE guild_id = i.guild_id AND item_id = i.id
  ) o ON true
  WHERE i.id = p_item_id
$$;
--> statement-breakpoint
-- La boutique d'un serveur : réglages, catégories et articles en vente ou masqués (les archivés n'y figurent pas).
-- Un serveur sans réglages reçoit les valeurs par défaut.
CREATE OR REPLACE FUNCTION panel_shop(p_guild_id text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  RETURN jsonb_build_object(
    'generated_at', now(),
    'currency_name', coalesce((SELECT g.currency_name FROM guild_settings g WHERE g.guild_id = p_guild_id), 'pièces'),
    'settings', jsonb_build_object(
      'enabled', coalesce((SELECT s.enabled FROM shop_settings s WHERE s.guild_id = p_guild_id), true),
      'resale_percent', coalesce((SELECT s.resale_percent FROM shop_settings s WHERE s.guild_id = p_guild_id), 50),
      'boost_max_percent', coalesce((SELECT s.boost_max_percent FROM shop_settings s WHERE s.guild_id = p_guild_id), 200)
    ),
    'categories', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object('id', c.id, 'name', c.name, 'position', c.position,
          'items', (SELECT count(*) FROM shop_item i WHERE i.category_id = c.id AND i.archived_at IS NULL))
        ORDER BY c.position, lower(c.name)
      )
      FROM shop_category c WHERE c.guild_id = p_guild_id
    ), '[]'::jsonb),
    'items', coalesce((
      SELECT jsonb_agg(shop_item_json(i.id) ORDER BY i.position, i.created_at, i.id)
      FROM (
        SELECT id, position, created_at FROM shop_item
        WHERE guild_id = p_guild_id AND archived_at IS NULL
        ORDER BY position, created_at, id
        LIMIT 500
      ) i
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Ventes des `p_days` derniers jours (1 à 90) : recettes, commandes, unités, remboursements, un point par jour (UTC),
-- les articles les plus rentables et les derniers achats. Les achats remboursés ne comptent pas dans les recettes.
CREATE OR REPLACE FUNCTION panel_shop_sales(p_guild_id text, p_days integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_since timestamptz;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 90 THEN
    RAISE EXCEPTION 'invalid days' USING ERRCODE = '22023';
  END IF;

  v_since := date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc' - make_interval(days => p_days - 1);

  RETURN jsonb_build_object(
    'generated_at', now(),
    'days', p_days,
    'revenue', coalesce((SELECT sum(total) FROM shop_purchase WHERE guild_id = p_guild_id AND created_at >= v_since AND refunded_at IS NULL), 0),
    'orders', (SELECT count(*) FROM shop_purchase WHERE guild_id = p_guild_id AND created_at >= v_since AND refunded_at IS NULL),
    'units', coalesce((SELECT sum(quantity) FROM shop_purchase WHERE guild_id = p_guild_id AND created_at >= v_since AND refunded_at IS NULL), 0),
    'refunds', (SELECT count(*) FROM shop_purchase WHERE guild_id = p_guild_id AND created_at >= v_since AND refunded_at IS NOT NULL),
    'daily', (
      SELECT jsonb_agg(
        jsonb_build_object('day', d.day, 'revenue', coalesce(s.revenue, 0), 'orders', coalesce(s.orders, 0))
        ORDER BY d.day
      )
      FROM generate_series((v_since AT TIME ZONE 'utc')::date, (now() AT TIME ZONE 'utc')::date, interval '1 day') AS g(day)
      CROSS JOIN LATERAL (SELECT g.day::date AS day) d
      LEFT JOIN LATERAL (
        SELECT sum(total) AS revenue, count(*) AS orders
        FROM shop_purchase
        WHERE guild_id = p_guild_id AND refunded_at IS NULL
          AND created_at >= v_since AND (created_at AT TIME ZONE 'utc')::date = d.day
      ) s ON true
    ),
    'top', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object('item_id', t.item_id, 'name', t.name, 'units', t.units, 'revenue', t.revenue)
        ORDER BY t.revenue DESC, t.item_id
      )
      FROM (
        SELECT p.item_id, (array_agg(p.item_name ORDER BY p.created_at DESC))[1] AS name, sum(p.quantity) AS units, sum(p.total) AS revenue
        FROM shop_purchase p
        WHERE p.guild_id = p_guild_id AND p.created_at >= v_since AND p.refunded_at IS NULL
        GROUP BY p.item_id
        ORDER BY sum(p.total) DESC, p.item_id
        LIMIT 8
      ) t
    ), '[]'::jsonb),
    'recent', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id, 'member_id', r.member_id, 'name', r.name, 'item_name', r.item_name, 'quantity', r.quantity,
          'total', r.total, 'created_at', r.created_at, 'refunded', r.refunded_at IS NOT NULL
        )
        ORDER BY r.created_at DESC, r.id
      )
      FROM (
        SELECT p.id, p.member_id, m.display_name AS name, p.item_name, p.quantity, p.total, p.created_at, p.refunded_at
        FROM shop_purchase p
        LEFT JOIN member_profile m ON m.guild_id = p.guild_id AND m.member_id = p.member_id
        WHERE p.guild_id = p_guild_id
        ORDER BY p.created_at DESC, p.id
        LIMIT 20
      ) r
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Cherche des membres par nom (ou identifiant exact) pour ouvrir leur inventaire ; sans texte, ceux qui possèdent le
-- plus d'objets. Dix résultats au plus.
CREATE OR REPLACE FUNCTION panel_shop_members(p_guild_id text, p_query text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_query text := lower(btrim(coalesce(p_query, '')));
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF char_length(v_query) > 64 THEN
    RAISE EXCEPTION 'invalid query' USING ERRCODE = '22023';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object('member_id', r.member_id, 'name', r.name, 'avatar', r.avatar, 'units', r.units)
      ORDER BY r.units DESC, lower(coalesce(r.name, r.member_id)), r.member_id
    )
    FROM (
      SELECT m.member_id, m.display_name AS name, m.avatar,
        coalesce((SELECT sum(i.quantity) FROM shop_inventory i WHERE i.guild_id = m.guild_id AND i.member_id = m.member_id), 0) AS units
      FROM member_profile m
      WHERE m.guild_id = p_guild_id
        AND (
          (v_query = '' AND EXISTS (SELECT 1 FROM shop_inventory i WHERE i.guild_id = m.guild_id AND i.member_id = m.member_id))
          OR (v_query <> '' AND (m.member_id = v_query OR position(v_query in lower(coalesce(m.display_name, ''))) > 0))
        )
      ORDER BY 4 DESC, lower(coalesce(m.display_name, m.member_id)), m.member_id
      LIMIT 10
    ) r
  ), '[]'::jsonb);
END;
$$;
--> statement-breakpoint
-- L'inventaire d'un membre : objets (articles archivés compris : il les garde), boosts et protections encore actifs,
-- rôles temporaires à retirer.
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
      FROM shop_role_grant g
      WHERE g.guild_id = p_guild_id AND g.member_id = p_member_id
    ), '[]'::jsonb)
  );
END;
$$;
--> statement-breakpoint
-- Ouvre ou ferme la boutique, règle la part rendue à la revente et le multiplicateur maximal des boosts (les arguments
-- omis ne changent rien). Journalisé avec son auteur. Renvoie la boutique à jour.
CREATE OR REPLACE FUNCTION panel_set_shop_settings(
  p_guild_id text,
  p_enabled boolean DEFAULT NULL,
  p_resale_percent integer DEFAULT NULL,
  p_boost_max_percent integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_resale_percent IS NOT NULL AND p_resale_percent NOT BETWEEN 0 AND 100 THEN
    RAISE EXCEPTION 'invalid resale percent' USING ERRCODE = '22023';
  END IF;
  IF p_boost_max_percent IS NOT NULL AND p_boost_max_percent NOT BETWEEN 100 AND 1000 THEN
    RAISE EXCEPTION 'invalid boost maximum' USING ERRCODE = '22023';
  END IF;

  IF p_enabled IS NOT NULL OR p_resale_percent IS NOT NULL OR p_boost_max_percent IS NOT NULL THEN
    INSERT INTO shop_settings (guild_id) VALUES (p_guild_id) ON CONFLICT (guild_id) DO NOTHING;

    UPDATE shop_settings SET
      enabled = coalesce(p_enabled, enabled),
      resale_percent = coalesce(p_resale_percent, resale_percent),
      boost_max_percent = coalesce(p_boost_max_percent, boost_max_percent),
      updated_at = now()
    WHERE guild_id = p_guild_id;

    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
    VALUES (
      gen_random_uuid(),
      'settings.shop',
      p_guild_id,
      now(),
      panel_caller_discord_id(),
      NULL,
      jsonb_strip_nulls(jsonb_build_object(
        'enabled', p_enabled,
        'resale_percent', p_resale_percent,
        'boost_max_percent', p_boost_max_percent,
        'source', 'panel'
      ))
    );
  END IF;

  RETURN panel_shop(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Crée (sans `p_category_id`), renomme ou supprime une catégorie. Supprimer une catégorie ne supprime pas ses articles :
-- ils n'ont simplement plus de catégorie. Renvoie la boutique à jour.
CREATE OR REPLACE FUNCTION panel_set_shop_category(
  p_guild_id text,
  p_category_id uuid DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_delete boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid := p_category_id;
  v_action text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF coalesce(p_delete, false) THEN
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'invalid category' USING ERRCODE = '22023';
    END IF;

    SELECT name INTO v_name FROM shop_category WHERE id = v_id AND guild_id = p_guild_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'invalid category' USING ERRCODE = '22023';
    END IF;

    DELETE FROM shop_category WHERE id = v_id AND guild_id = p_guild_id;
    v_action := 'shop.category.deleted';
  ELSE
    IF char_length(v_name) NOT BETWEEN 1 AND 40 THEN
      RAISE EXCEPTION 'invalid category name' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
      SELECT 1 FROM shop_category WHERE guild_id = p_guild_id AND lower(name) = lower(v_name) AND id IS DISTINCT FROM v_id
    ) THEN
      RAISE EXCEPTION 'invalid category name: already exists' USING ERRCODE = '22023';
    END IF;

    IF v_id IS NULL THEN
      v_id := gen_random_uuid();
      INSERT INTO shop_category (id, guild_id, name, position)
      VALUES (v_id, p_guild_id, v_name, coalesce((SELECT max(position) + 1 FROM shop_category WHERE guild_id = p_guild_id), 0));
      v_action := 'shop.category.created';
    ELSE
      UPDATE shop_category SET name = v_name WHERE id = v_id AND guild_id = p_guild_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid category' USING ERRCODE = '22023';
      END IF;

      v_action := 'shop.category.updated';
    END IF;
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(), v_action, p_guild_id, now(), panel_caller_discord_id(), NULL,
    jsonb_build_object('category', v_name, 'categoryId', v_id, 'source', 'panel')
  );

  RETURN panel_shop(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Crée (sans `id`) ou modifie un article à partir de ses champs (`p_item`, JSON). Tout est validé ici : nom, prix, effet
-- cohérent avec le type, fenêtre de disponibilité, prérequis. Un article archivé ne se modifie plus. Un rôle ou un boost
-- n'est ni revendable ni transférable. Renvoie la boutique à jour.
CREATE OR REPLACE FUNCTION panel_set_shop_item(p_guild_id text, p_item jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id uuid;
  v_exists boolean := false;
  v_kind text;
  v_name text;
  v_description text;
  v_icon text;
  v_image text;
  v_price bigint;
  v_effect jsonb;
  v_category uuid;
  v_stock bigint;
  v_max bigint;
  v_days bigint;
  v_from timestamptz;
  v_until timestamptz;
  v_role text;
  v_required uuid;
  v_position bigint;
  v_stackable boolean;
  v_transferable boolean;
  v_sellable boolean;
  v_active boolean;
  v_previous shop_item;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_item IS NULL OR jsonb_typeof(p_item) <> 'object' THEN
    RAISE EXCEPTION 'invalid item' USING ERRCODE = '22023';
  END IF;

  IF p_item ->> 'id' IS NOT NULL AND jsonb_typeof(p_item -> 'id') <> 'null' THEN
    IF (p_item ->> 'id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
      RAISE EXCEPTION 'invalid item: id' USING ERRCODE = '22023';
    END IF;

    v_id := (p_item ->> 'id')::uuid;
    SELECT * INTO v_previous FROM shop_item WHERE id = v_id AND guild_id = p_guild_id AND archived_at IS NULL FOR UPDATE;
    v_exists := FOUND;

    IF NOT v_exists THEN
      RAISE EXCEPTION 'invalid item: unknown item' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_id := gen_random_uuid();
  END IF;

  IF jsonb_typeof(p_item -> 'kind') IS DISTINCT FROM 'string' OR (p_item ->> 'kind') NOT IN ('role', 'boost', 'object', 'consumable') THEN
    RAISE EXCEPTION 'invalid item: kind' USING ERRCODE = '22023';
  END IF;
  v_kind := p_item ->> 'kind';

  IF jsonb_typeof(p_item -> 'name') IS DISTINCT FROM 'string' OR char_length(btrim(p_item ->> 'name')) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'invalid item: name' USING ERRCODE = '22023';
  END IF;
  v_name := btrim(p_item ->> 'name');

  v_description := btrim(coalesce(CASE WHEN jsonb_typeof(p_item -> 'description') = 'string' THEN p_item ->> 'description' END, ''));
  IF jsonb_typeof(p_item -> 'description') NOT IN ('string', 'null') AND p_item ? 'description' OR char_length(v_description) > 300 THEN
    RAISE EXCEPTION 'invalid item: description' USING ERRCODE = '22023';
  END IF;

  v_icon := nullif(btrim(CASE WHEN jsonb_typeof(p_item -> 'icon') = 'string' THEN p_item ->> 'icon' ELSE '' END), '');
  IF char_length(v_icon) > 16 OR (jsonb_typeof(p_item -> 'icon') NOT IN ('string', 'null') AND p_item ? 'icon') THEN
    RAISE EXCEPTION 'invalid item: icon' USING ERRCODE = '22023';
  END IF;

  v_image := nullif(btrim(CASE WHEN jsonb_typeof(p_item -> 'image_url') = 'string' THEN p_item ->> 'image_url' ELSE '' END), '');
  IF v_image IS NOT NULL AND (char_length(v_image) > 300 OR v_image !~ '^https://')
     OR (jsonb_typeof(p_item -> 'image_url') NOT IN ('string', 'null') AND p_item ? 'image_url') THEN
    RAISE EXCEPTION 'invalid item: image' USING ERRCODE = '22023';
  END IF;

  v_price := shop_int(p_item -> 'price');
  IF v_price IS NULL OR v_price NOT BETWEEN 1 AND 1000000000 THEN
    RAISE EXCEPTION 'invalid item: price' USING ERRCODE = '22023';
  END IF;

  v_effect := shop_normalize_effect(v_kind, CASE WHEN p_item ? 'effect' THEN p_item -> 'effect' ELSE NULL END);

  v_stock := shop_int(p_item -> 'stock');
  IF p_item ? 'stock' AND jsonb_typeof(p_item -> 'stock') <> 'null' AND (v_stock IS NULL OR v_stock NOT BETWEEN 0 AND 1000000) THEN
    RAISE EXCEPTION 'invalid item: stock' USING ERRCODE = '22023';
  END IF;

  v_max := shop_int(p_item -> 'max_per_member');
  IF p_item ? 'max_per_member' AND jsonb_typeof(p_item -> 'max_per_member') <> 'null' AND (v_max IS NULL OR v_max NOT BETWEEN 1 AND 1000000) THEN
    RAISE EXCEPTION 'invalid item: max_per_member' USING ERRCODE = '22023';
  END IF;

  v_days := shop_int(p_item -> 'required_days');
  IF p_item ? 'required_days' AND jsonb_typeof(p_item -> 'required_days') <> 'null' AND (v_days IS NULL OR v_days NOT BETWEEN 1 AND 3650) THEN
    RAISE EXCEPTION 'invalid item: required_days' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_from := CASE WHEN jsonb_typeof(p_item -> 'available_from') = 'string' THEN (p_item ->> 'available_from')::timestamptz END;
    v_until := CASE WHEN jsonb_typeof(p_item -> 'available_until') = 'string' THEN (p_item ->> 'available_until')::timestamptz END;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'invalid item: window' USING ERRCODE = '22023';
  END;
  IF v_from IS NOT NULL AND v_until IS NOT NULL AND v_from >= v_until THEN
    RAISE EXCEPTION 'invalid item: window' USING ERRCODE = '22023';
  END IF;

  v_role := nullif(btrim(CASE WHEN jsonb_typeof(p_item -> 'required_role_id') = 'string' THEN p_item ->> 'required_role_id' ELSE '' END), '');
  IF v_role IS NOT NULL AND v_role !~ '^[0-9]{5,25}$' THEN
    RAISE EXCEPTION 'invalid item: required_role' USING ERRCODE = '22023';
  END IF;

  v_category := NULL;
  IF jsonb_typeof(p_item -> 'category_id') = 'string' THEN
    IF (p_item ->> 'category_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       OR NOT EXISTS (SELECT 1 FROM shop_category WHERE id = (p_item ->> 'category_id')::uuid AND guild_id = p_guild_id) THEN
      RAISE EXCEPTION 'invalid item: category' USING ERRCODE = '22023';
    END IF;

    v_category := (p_item ->> 'category_id')::uuid;
  END IF;

  v_required := NULL;
  IF jsonb_typeof(p_item -> 'required_item_id') = 'string' THEN
    IF (p_item ->> 'required_item_id') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       OR NOT EXISTS (SELECT 1 FROM shop_item WHERE id = (p_item ->> 'required_item_id')::uuid AND guild_id = p_guild_id) THEN
      RAISE EXCEPTION 'invalid item: required_item' USING ERRCODE = '22023';
    END IF;

    v_required := (p_item ->> 'required_item_id')::uuid;
    IF v_required = v_id THEN
      v_required := NULL;
    END IF;
  END IF;

  v_position := coalesce(shop_int(p_item -> 'position'), CASE WHEN v_exists THEN v_previous.position END, 0);
  IF v_position NOT BETWEEN 0 AND 100000 THEN
    RAISE EXCEPTION 'invalid item: position' USING ERRCODE = '22023';
  END IF;

  v_stackable := v_kind IN ('object', 'consumable');
  v_transferable := v_stackable AND coalesce(CASE WHEN jsonb_typeof(p_item -> 'transferable') = 'boolean' THEN (p_item ->> 'transferable')::boolean END, false);
  v_sellable := v_stackable AND coalesce(CASE WHEN jsonb_typeof(p_item -> 'sellable') = 'boolean' THEN (p_item ->> 'sellable')::boolean END, false);
  v_active := coalesce(CASE WHEN jsonb_typeof(p_item -> 'active') = 'boolean' THEN (p_item ->> 'active')::boolean END, true);

  IF v_exists THEN
    UPDATE shop_item SET
      category_id = v_category, name = v_name, description = v_description, icon = v_icon, image_url = v_image,
      kind = v_kind, price = v_price, effect = v_effect, stock = v_stock, max_per_member = v_max,
      available_from = v_from, available_until = v_until, required_role_id = v_role, required_days = v_days,
      required_item_id = v_required, transferable = v_transferable, sellable = v_sellable, active = v_active,
      position = v_position, updated_at = now()
    WHERE id = v_id AND guild_id = p_guild_id;
  ELSE
    INSERT INTO shop_item (
      id, guild_id, category_id, name, description, icon, image_url, kind, price, effect, stock, max_per_member,
      available_from, available_until, required_role_id, required_days, required_item_id, transferable, sellable,
      active, position
    ) VALUES (
      v_id, p_guild_id, v_category, v_name, v_description, v_icon, v_image, v_kind, v_price, v_effect, v_stock, v_max,
      v_from, v_until, v_role, v_days, v_required, v_transferable, v_sellable, v_active, v_position
    );
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    CASE WHEN v_exists THEN 'shop.item.updated' ELSE 'shop.item.created' END,
    p_guild_id, now(), panel_caller_discord_id(), NULL,
    jsonb_build_object('item', v_name, 'itemId', v_id, 'kind', v_kind, 'price', v_price, 'active', v_active, 'source', 'panel')
  );

  RETURN panel_shop(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Masque un article de la vente ou le remet en vente (`p_active`), ou le retire pour de bon (`p_archive` : il n'apparaît
-- plus nulle part, les membres qui le possèdent le gardent). Renvoie la boutique à jour.
CREATE OR REPLACE FUNCTION panel_set_shop_item_state(
  p_guild_id text,
  p_item_id uuid DEFAULT NULL,
  p_active boolean DEFAULT NULL,
  p_archive boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text;
  v_action text;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_item_id IS NULL OR (p_active IS NULL AND NOT coalesce(p_archive, false)) THEN
    RAISE EXCEPTION 'invalid item' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_archive, false) THEN
    UPDATE shop_item SET archived_at = now(), active = false, updated_at = now()
    WHERE id = p_item_id AND guild_id = p_guild_id AND archived_at IS NULL
    RETURNING name INTO v_name;
    v_action := 'shop.item.archived';
  ELSE
    UPDATE shop_item SET active = p_active, updated_at = now()
    WHERE id = p_item_id AND guild_id = p_guild_id AND archived_at IS NULL
    RETURNING name INTO v_name;
    v_action := 'shop.item.updated';
  END IF;

  IF v_name IS NULL THEN
    RAISE EXCEPTION 'invalid item: unknown item' USING ERRCODE = '22023';
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(), v_action, p_guild_id, now(), panel_caller_discord_id(), NULL,
    jsonb_strip_nulls(jsonb_build_object('item', v_name, 'itemId', p_item_id, 'active', p_active, 'source', 'panel'))
  );

  RETURN panel_shop(p_guild_id);
END;
$$;
--> statement-breakpoint
-- Donne (`p_delta` > 0) ou retire (`p_delta` < 0) des exemplaires d'un objet ou d'un consommable à un membre, sans
-- paiement ni remboursement. Le membre doit être connu du serveur ; on ne retire jamais plus que ce qu'il possède.
-- Journalisé avec son auteur (`shop.give` / `shop.take`). Renvoie l'inventaire du membre.
CREATE OR REPLACE FUNCTION panel_set_shop_inventory(
  p_guild_id text,
  p_member_id text DEFAULT NULL,
  p_item_id uuid DEFAULT NULL,
  p_delta integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_item shop_item;
  v_have integer;
BEGIN
  PERFORM panel_assert_admin(p_guild_id);

  IF p_member_id IS NULL OR p_member_id !~ '^[0-9A-Za-z_-]{1,32}$' THEN
    RAISE EXCEPTION 'invalid member' USING ERRCODE = '22023';
  END IF;
  IF p_delta IS NULL OR p_delta = 0 OR abs(p_delta) > 1000 THEN
    RAISE EXCEPTION 'invalid quantity' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_item FROM shop_item WHERE id = p_item_id AND guild_id = p_guild_id;

  IF NOT FOUND OR v_item.kind NOT IN ('object', 'consumable') THEN
    RAISE EXCEPTION 'invalid item' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM member_profile WHERE guild_id = p_guild_id AND member_id = p_member_id) THEN
    RAISE EXCEPTION 'invalid member: unknown member' USING ERRCODE = '22023';
  END IF;

  -- Même verrou que le bot pour les opérations d'un membre : pas d'achat ou d'usage en même temps.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_guild_id || ':' || p_member_id, 0));

  SELECT quantity INTO v_have FROM shop_inventory
  WHERE guild_id = p_guild_id AND member_id = p_member_id AND item_id = p_item_id FOR UPDATE;

  IF p_delta > 0 THEN
    IF coalesce(v_have, 0) + p_delta > 1000000 THEN
      RAISE EXCEPTION 'invalid quantity: too many' USING ERRCODE = '22023';
    END IF;

    INSERT INTO shop_inventory (guild_id, member_id, item_id, quantity)
    VALUES (p_guild_id, p_member_id, p_item_id, p_delta)
    ON CONFLICT (guild_id, member_id, item_id) DO UPDATE SET quantity = shop_inventory.quantity + EXCLUDED.quantity;
  ELSE
    IF v_have IS NULL OR v_have < -p_delta THEN
      RAISE EXCEPTION 'invalid quantity: not owned' USING ERRCODE = '22023';
    END IF;

    IF v_have = -p_delta THEN
      DELETE FROM shop_inventory WHERE guild_id = p_guild_id AND member_id = p_member_id AND item_id = p_item_id;
    ELSE
      UPDATE shop_inventory SET quantity = quantity + p_delta
      WHERE guild_id = p_guild_id AND member_id = p_member_id AND item_id = p_item_id;
    END IF;
  END IF;

  INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
  VALUES (
    gen_random_uuid(),
    CASE WHEN p_delta > 0 THEN 'shop.give' ELSE 'shop.take' END,
    p_guild_id, now(), panel_caller_discord_id(), p_member_id,
    jsonb_build_object('item', v_item.name, 'itemId', v_item.id, 'quantity', abs(p_delta), 'source', 'panel')
  );

  RETURN panel_shop_member(p_guild_id, p_member_id);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION shop_int(jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION shop_normalize_effect(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION shop_item_json(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_shop(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_shop_sales(text, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_shop_members(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_shop_member(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_shop_settings(text, boolean, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_shop_category(text, uuid, text, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_shop_item(text, jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_shop_item_state(text, uuid, boolean, boolean) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_set_shop_inventory(text, text, uuid, integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION shop_int(jsonb) FROM anon;
    REVOKE ALL ON FUNCTION shop_normalize_effect(text, jsonb) FROM anon;
    REVOKE ALL ON FUNCTION shop_item_json(uuid) FROM anon;
    REVOKE ALL ON FUNCTION panel_shop(text) FROM anon;
    REVOKE ALL ON FUNCTION panel_shop_sales(text, integer) FROM anon;
    REVOKE ALL ON FUNCTION panel_shop_members(text, text) FROM anon;
    REVOKE ALL ON FUNCTION panel_shop_member(text, text) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_shop_settings(text, boolean, integer, integer) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_shop_category(text, uuid, text, boolean) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_shop_item(text, jsonb) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_shop_item_state(text, uuid, boolean, boolean) FROM anon;
    REVOKE ALL ON FUNCTION panel_set_shop_inventory(text, text, uuid, integer) FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION shop_int(jsonb) FROM authenticated;
    REVOKE ALL ON FUNCTION shop_normalize_effect(text, jsonb) FROM authenticated;
    REVOKE ALL ON FUNCTION shop_item_json(uuid) FROM authenticated;
    GRANT EXECUTE ON FUNCTION panel_shop(text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_shop_sales(text, integer) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_shop_members(text, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_shop_member(text, text) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_shop_settings(text, boolean, integer, integer) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_shop_category(text, uuid, text, boolean) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_shop_item(text, jsonb) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_shop_item_state(text, uuid, boolean, boolean) TO authenticated;
    GRANT EXECUTE ON FUNCTION panel_set_shop_inventory(text, text, uuid, integer) TO authenticated;
  END IF;
END;
$$;
