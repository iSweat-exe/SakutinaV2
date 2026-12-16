-- Table dev_todo : à décrire.
-- Rappels : une migration appliquée ne se modifie jamais (en écrire une nouvelle) ; toute table a RLS ;
-- le dossier schema/ (Drizzle) reste identique (un test le vérifie) ; si la table contient de l'activité,
-- décider sa durée de conservation (30 jours par défaut) et l'ajouter à la purge de app/background-jobs.ts.

CREATE TABLE IF NOT EXISTS dev_todo (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id)
);
--> statement-breakpoint
ALTER TABLE dev_todo ENABLE ROW LEVEL SECURITY;
