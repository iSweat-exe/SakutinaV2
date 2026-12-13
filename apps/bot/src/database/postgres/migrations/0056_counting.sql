-- Compteur infini : un salon par serveur où les membres comptent 1, 2, 3… Aucun message n'est conservé : le bot relit
-- seulement le message précédent dans Discord. Absence de ligne = compteur éteint.

CREATE TABLE IF NOT EXISTS counting_settings (
  guild_id text PRIMARY KEY,
  channel_id text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE counting_settings ENABLE ROW LEVEL SECURITY;
