-- Métiers interactifs (ferme, pêche, et ceux à venir) : un membre débloque un métier (accès), joue pour obtenir des
-- ressources dans son inventaire, puis les revend à la réserve du serveur. Tout est rangé par serveur (guild_id).
-- Les prix de vente suivent l'offre et la demande par serveur et par denrée : `profession_market` garde la pression de vente.
-- Aucune de ces tables ne contient de contenu de message. Conservation : l'état de jeu (accès, inventaire, parcelles)
-- reste tant que le membre joue ; `/me forget` efface tout. Les lignes de pêche terminées sont purgées après un jour.

-- Accès à un métier et expérience gagnée dedans (le niveau se déduit de l'expérience).
CREATE TABLE IF NOT EXISTS profession_membership (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  profession_id text NOT NULL,
  xp integer NOT NULL DEFAULT 0,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id, profession_id),
  CONSTRAINT profession_membership_xp CHECK (xp >= 0)
);
--> statement-breakpoint
ALTER TABLE profession_membership ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Ressources des métiers : intrants (graines, appâts) et produits (récoltes, poissons). Une ligne disparaît à zéro.
CREATE TABLE IF NOT EXISTS profession_inventory (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  item_id text NOT NULL,
  quantity integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id, item_id),
  CONSTRAINT profession_inventory_quantity CHECK (quantity > 0)
);
--> statement-breakpoint
ALTER TABLE profession_inventory ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Parcelles de la ferme : une ligne par parcelle occupée (planté, prêt dès `ready_at`). Récolter ou faner supprime la ligne.
CREATE TABLE IF NOT EXISTS profession_plot (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  slot integer NOT NULL,
  crop_id text NOT NULL,
  planted_at timestamptz NOT NULL,
  ready_at timestamptz NOT NULL,
  PRIMARY KEY (guild_id, member_id, slot),
  CONSTRAINT profession_plot_slot CHECK (slot >= 0 AND slot < 32),
  CONSTRAINT profession_plot_dates CHECK (ready_at >= planted_at)
);
--> statement-breakpoint
ALTER TABLE profession_plot ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Pression de vente d'une denrée sur un serveur, en millièmes d'unité : elle baisse seule avec le temps (le calcul est dans
-- le bot). Plus elle est haute, plus le prix de la denrée est bas ; absence de ligne = prix de base.
CREATE TABLE IF NOT EXISTS profession_market (
  guild_id text NOT NULL,
  item_id text NOT NULL,
  pressure_milli integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, item_id),
  CONSTRAINT profession_market_pressure CHECK (pressure_milli >= 0)
);
--> statement-breakpoint
ALTER TABLE profession_market ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Ligne de pêche : une seule par membre et par serveur (la dernière). `state` : waiting (à l'eau, rien n'a mordu), biting
-- (ça mord, fenêtre jusqu'à `expires_at`), puis caught, escaped ou abandoned (fin). Le message publié est retenu pour que la
-- réaction du joueur retrouve sa ligne ; un redémarrage du bot abandonne les lignes en cours et rend l'appât.
CREATE TABLE IF NOT EXISTS profession_cast (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  state text NOT NULL,
  channel_id text,
  message_id text,
  started_at timestamptz NOT NULL,
  bite_at timestamptz NOT NULL,
  expires_at timestamptz,
  finished_at timestamptz,
  PRIMARY KEY (guild_id, member_id),
  CONSTRAINT profession_cast_state CHECK (state IN ('waiting', 'biting', 'caught', 'escaped', 'abandoned'))
);
--> statement-breakpoint
ALTER TABLE profession_cast ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS profession_cast_state_idx ON profession_cast (state, bite_at);
