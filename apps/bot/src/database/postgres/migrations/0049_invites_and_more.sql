-- Compteur d'invitations par membre, nombre de membres humains, et message du journal des nouveautés.
--
-- - `invite_join` : une ligne par membre arrivé par une invitation connue : qui l'a invité, avec quel code, quand, et quand il est
--   reparti. Des identifiants et des dates : jamais de contenu. Clé (serveur, membre) : un membre qui revient ne compte pas deux fois.
--   Conservée tant que le serveur la garde ; un administrateur la remet à zéro depuis le panneau, `/me forget` en retire le membre.
-- - `bot_guild.human_count` : membres du serveur sans les bots (les quêtes de la communauté s'y adaptent).
-- - `changelog_posted.channel_id/message_id` : le message d'annonce, pour supprimer l'ancien quand le suivant arrive.

CREATE TABLE IF NOT EXISTS invite_join (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  inviter_id text,
  code text,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  PRIMARY KEY (guild_id, member_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS invite_join_inviter ON invite_join (guild_id, inviter_id);
--> statement-breakpoint
ALTER TABLE invite_join ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE bot_guild ADD COLUMN IF NOT EXISTS human_count integer;
--> statement-breakpoint
ALTER TABLE changelog_posted ADD COLUMN IF NOT EXISTS channel_id text;
--> statement-breakpoint
ALTER TABLE changelog_posted ADD COLUMN IF NOT EXISTS message_id text;
