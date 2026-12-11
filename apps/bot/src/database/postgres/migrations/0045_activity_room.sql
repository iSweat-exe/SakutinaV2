-- Instantané des salons ouverts de l'Activity, écrit par le bot toutes les quelques secondes (l'état des tables
-- vit en mémoire). Aucune donnée personnelle : seulement des compteurs. Une ligne par salon vocal ; le bot
-- supprime celles des salons fermés, et le panneau ignore toute ligne qui n'a pas été rafraîchie récemment.

CREATE TABLE IF NOT EXISTS activity_room (
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  game text,
  phase text NOT NULL,
  members integer NOT NULL DEFAULT 0,
  players integer NOT NULL DEFAULT 0,
  spectators integer NOT NULL DEFAULT 0,
  opened_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, channel_id)
);
--> statement-breakpoint
ALTER TABLE activity_room ENABLE ROW LEVEL SECURITY;
