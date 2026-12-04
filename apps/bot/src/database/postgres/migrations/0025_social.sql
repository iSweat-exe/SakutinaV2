-- Social : interactions (/interact), mariage (/marry) et GIF.
--
-- - `social_settings`  : réglages du serveur. `enabled` coupe tout le module, `marriage_enabled` coupe /marry (et le bonus
--                        de la récompense quotidienne) sur ce serveur, `custom_gifs_only` n'utilise que les GIF du serveur
--                        quand l'action en a au moins un (sinon, comme sans GIF perso, ceux de nekos.best).
-- - `social_action`    : une ligne par action dont l'état a été changé depuis le panneau ; sans ligne, l'action est ouverte.
--                        La liste des actions n'est pas figée ici (aucune contrainte) : elle vit dans `social_actions()`
--                        (0026) et dans le bot, pour qu'en ajouter une ne demande pas de modifier une table.
-- - `social_gif`       : GIF ajoutés par un administrateur, par action (https, 300 caractères, 10 par action au plus).
-- - `social_count`     : « combien de fois ce membre a reçu cette action sur ce serveur ». Des compteurs de jeu, pas de
--                        l'activité : gardés jusqu'à une remise à zéro (panneau) ou `/me forget`. Jamais de message.
-- - `marriage`, `marriage_member` : le mariage est GLOBAL (un partenaire, valable sur tous les serveurs), la seule donnée du
--                        bot qui n'est pas rangée par `guild_id`. Personne ne peut le dissoudre sauf les deux époux
--                        (`/marry divorce`) ; le panneau ne le lit ni ne le modifie. `marriage_member.member_id` est
--                        unique : un membre ne peut appartenir qu'à un mariage, même si deux demandes se croisent.
--                        `/me forget` le supprime.

CREATE TABLE IF NOT EXISTS social_settings (
  guild_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  marriage_enabled boolean NOT NULL DEFAULT true,
  custom_gifs_only boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS social_action (
  guild_id text NOT NULL,
  action text NOT NULL,
  enabled boolean NOT NULL,
  PRIMARY KEY (guild_id, action)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS social_gif (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  action text NOT NULL,
  url text NOT NULL,
  added_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_gif_url CHECK (url ~ '^https://[^[:space:]]+$' AND char_length(url) <= 300)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS social_gif_unique_idx ON social_gif (guild_id, action, url);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS social_count (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  action text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, member_id, action),
  CONSTRAINT social_count_positive CHECK (count >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS social_count_member_idx ON social_count (member_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS marriage (
  id uuid PRIMARY KEY,
  member_a text NOT NULL,
  member_b text NOT NULL,
  married_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marriage_distinct CHECK (member_a <> member_b)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS marriage_member (
  member_id text PRIMARY KEY,
  marriage_id uuid NOT NULL REFERENCES marriage (id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS marriage_member_marriage_idx ON marriage_member (marriage_id);
--> statement-breakpoint
ALTER TABLE social_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE social_action ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE social_gif ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE social_count ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE marriage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE marriage_member ENABLE ROW LEVEL SECURITY;
