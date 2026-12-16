-- Rapports de bug envoyés par `/bug report` : une donnée soumise volontairement par l'utilisateur (titre, description,
-- étapes), lue par l'équipe du bot dans la page /dev du panneau (fonctions `panel_dev_*`, réservées aux développeurs).
-- Jamais de contenu de message Discord : seulement ce que l'utilisateur écrit dans le formulaire. `/me forget` efface les
-- rapports de la personne. Un rapport résolu est supprimé après 90 jours ; un rapport ouvert reste.
CREATE TABLE IF NOT EXISTS bug_report (
  id uuid PRIMARY KEY,
  guild_id text NOT NULL,
  user_id text NOT NULL,
  area text NOT NULL DEFAULT 'other',
  title text NOT NULL,
  description text NOT NULL,
  steps text,
  app_version text,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text,
  CONSTRAINT bug_report_status CHECK (status IN ('open', 'resolved')),
  CONSTRAINT bug_report_title CHECK (char_length(title) BETWEEN 1 AND 100),
  CONSTRAINT bug_report_description CHECK (char_length(description) BETWEEN 1 AND 1500),
  CONSTRAINT bug_report_steps CHECK (steps IS NULL OR char_length(steps) <= 1000)
);
--> statement-breakpoint
ALTER TABLE bug_report ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS bug_report_status_idx ON bug_report (status, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS bug_report_user_idx ON bug_report (user_id, created_at);
