-- Boutique (shop) : catalogue par serveur, inventaire des membres, boosts et protections actifs.
--
-- - `shop_category`   : catégories libres créées par l'administrateur.
-- - `shop_item`       : un article. `kind` = role | boost | object | consumable ; `effect` (jsonb) décrit ce qu'il fait
--                       (rôle, boost d'argent, coffre, remise à zéro de /work, bouclier d'impôt) et est validé par le
--                       bot comme par les fonctions du panneau. Un article n'est jamais supprimé (il est archivé) :
--                       les membres qui le possèdent le gardent.
-- - `shop_inventory`  : objets possédés (quantité > 0).
-- - `shop_purchase`   : achats (prix payé, remboursement éventuel) : de quoi calculer les ventes du panneau, la limite
--                       par membre, et rembourser un rôle que Discord a refusé.
-- - `member_effect`   : boosts d'argent (`boost_work`, `boost_daily`, `boost_interest`, en pourcentage : 150 = ×1,5) et
--                       bouclier d'impôt (`tax_shield`) actifs jusqu'à `expires_at`.
-- - `shop_role_grant` : rôles temporaires à retirer à `expires_at` (le bot les relit : un redémarrage ne les perd pas).
-- - `shop_settings`   : réglages du serveur (ouverture, revente, plafond des boosts).
--
-- L'argent dépensé va à la réserve du serveur (circuit fermé, 0018) ; la revente, un coffre ou un remboursement la
-- débitent, jamais au-delà de son solde. Les données d'un membre s'effacent avec `/me forget`.

CREATE TABLE IF NOT EXISTS shop_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  resale_percent integer NOT NULL DEFAULT 50,
  boost_max_percent integer NOT NULL DEFAULT 200,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_settings_resale CHECK (resale_percent BETWEEN 0 AND 100),
  CONSTRAINT shop_settings_boost_max CHECK (boost_max_percent BETWEEN 100 AND 1000)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS shop_category (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_category_name CHECK (char_length(name) BETWEEN 1 AND 40)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS shop_category_name_idx ON shop_category (guild_id, lower(name));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS shop_item (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  category_id uuid REFERENCES shop_category (id) ON DELETE SET NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon text,
  image_url text,
  kind text NOT NULL,
  price bigint NOT NULL,
  effect jsonb NOT NULL DEFAULT '{"type":"none"}'::jsonb,
  stock integer,
  max_per_member integer,
  available_from timestamptz,
  available_until timestamptz,
  required_role_id text,
  required_days integer,
  required_item_id uuid,
  transferable boolean NOT NULL DEFAULT false,
  sellable boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shop_item_kind CHECK (kind IN ('role', 'boost', 'object', 'consumable')),
  CONSTRAINT shop_item_name CHECK (char_length(name) BETWEEN 1 AND 60),
  CONSTRAINT shop_item_description CHECK (char_length(description) <= 300),
  CONSTRAINT shop_item_icon CHECK (icon IS NULL OR char_length(icon) <= 16),
  CONSTRAINT shop_item_image CHECK (image_url IS NULL OR (char_length(image_url) <= 300 AND image_url ~ '^https://')),
  CONSTRAINT shop_item_price CHECK (price BETWEEN 1 AND 1000000000),
  CONSTRAINT shop_item_stock CHECK (stock IS NULL OR stock >= 0),
  CONSTRAINT shop_item_max_per_member CHECK (max_per_member IS NULL OR max_per_member >= 1),
  CONSTRAINT shop_item_window CHECK (available_from IS NULL OR available_until IS NULL OR available_from < available_until),
  CONSTRAINT shop_item_required_days CHECK (required_days IS NULL OR required_days BETWEEN 1 AND 3650),
  CONSTRAINT shop_item_effect CHECK (jsonb_typeof(effect) = 'object' AND effect ? 'type')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS shop_item_guild_idx ON shop_item (guild_id, archived_at, position);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS shop_inventory (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  item_id uuid NOT NULL REFERENCES shop_item (id),
  quantity integer NOT NULL,
  acquired_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id, item_id),
  CONSTRAINT shop_inventory_quantity CHECK (quantity > 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS shop_purchase (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  member_id text NOT NULL,
  item_id uuid NOT NULL REFERENCES shop_item (id),
  item_name text NOT NULL,
  kind text NOT NULL,
  quantity integer NOT NULL,
  unit_price bigint NOT NULL,
  total bigint NOT NULL,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  refunded_at timestamptz,
  CONSTRAINT shop_purchase_quantity CHECK (quantity BETWEEN 1 AND 100),
  CONSTRAINT shop_purchase_total CHECK (unit_price > 0 AND total = unit_price * quantity)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS shop_purchase_key_idx ON shop_purchase (guild_id, idempotency_key);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS shop_purchase_member_idx ON shop_purchase (guild_id, member_id, item_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS shop_purchase_time_idx ON shop_purchase (guild_id, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS member_effect (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  kind text NOT NULL,
  percent integer NOT NULL DEFAULT 100,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (guild_id, member_id, kind),
  CONSTRAINT member_effect_kind CHECK (kind IN ('boost_work', 'boost_daily', 'boost_interest', 'tax_shield')),
  CONSTRAINT member_effect_percent CHECK (percent BETWEEN 100 AND 1000)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS member_effect_expiry_idx ON member_effect (expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS shop_role_grant (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  member_id text NOT NULL,
  role_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS shop_role_grant_member_idx ON shop_role_grant (guild_id, member_id, role_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS shop_role_grant_expiry_idx ON shop_role_grant (expires_at);
--> statement-breakpoint
ALTER TABLE shop_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE shop_category ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE shop_item ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE shop_inventory ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE shop_purchase ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE member_effect ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE shop_role_grant ENABLE ROW LEVEL SECURITY;
