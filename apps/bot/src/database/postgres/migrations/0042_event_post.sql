-- Le message de l'événement aléatoire en cours sur un serveur (au plus un). L'événement lui-même vit en mémoire : si le
-- bot redémarre, cette ligne dit quel message est resté sans effet, pour le supprimer au démarrage. Aucune donnée de membre.
CREATE TABLE IF NOT EXISTS event_post (
  guild_id text PRIMARY KEY,
  channel_id text NOT NULL,
  message_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE event_post ENABLE ROW LEVEL SECURITY;
