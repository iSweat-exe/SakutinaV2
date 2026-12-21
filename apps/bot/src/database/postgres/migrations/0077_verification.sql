-- Vérification anti-bot. Le personnel crée un portail (un bouton dans un salon) ; le membre qui clique reçoit un lien
-- à usage unique vers une page web où il passe le CAPTCHA Turnstile, puis le bot lui donne le rôle choisi.
-- Le bot garde de quoi repérer à l'avance un compte à risque : l'IP n'est jamais écrite en clair (HMAC avec un sel secret
-- du bot), l'empreinte du navigateur non plus. Conservation : un an, purge dans `app/background-jobs.ts`. Ces données ne sont
-- pas effaçables par `/me forget` (sinon un compte à risque s'effacerait pour échapper à la détection) ; la politique de
-- confidentialité le dit.

CREATE TABLE IF NOT EXISTS verification_gate (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  message_id text,
  role_id text NOT NULL,
  title text NOT NULL,
  button_label text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS verification_gate_guild_idx ON verification_gate (guild_id, created_at);
--> statement-breakpoint
ALTER TABLE verification_gate ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Lien à usage unique : seul l'empreinte SHA-256 du jeton est gardée, le jeton n'existe que dans l'URL donnée au membre.
CREATE TABLE IF NOT EXISTS verification_link (
  token_hash text PRIMARY KEY,
  gate_id uuid NOT NULL REFERENCES verification_gate (id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS verification_link_user_idx ON verification_link (guild_id, user_id, created_at);
--> statement-breakpoint
ALTER TABLE verification_link ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Une vérification réussie. `gate_id` n'a pas de clé étrangère : supprimer un portail ne doit pas effacer la preuve.
CREATE TABLE IF NOT EXISTS verification_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  gate_id uuid,
  user_id text NOT NULL,
  ip_hash text NOT NULL,
  fingerprint_hash text NOT NULL,
  user_agent text NOT NULL,
  country text,
  client_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  proxy boolean,
  risk_score integer NOT NULL DEFAULT 0,
  risk_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  role_given boolean NOT NULL DEFAULT false,
  verified_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS verification_record_guild_idx ON verification_record (guild_id, verified_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS verification_record_ip_idx ON verification_record (ip_hash, verified_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS verification_record_fingerprint_idx ON verification_record (fingerprint_hash, verified_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS verification_record_user_idx ON verification_record (user_id, verified_at);
--> statement-breakpoint
ALTER TABLE verification_record ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Comportement prouvé d'un compte (détecté par le bot, jamais déclaré à la main) ; le score d'une IP vient des comptes qui
-- l'ont utilisée pour se vérifier. Un fait par (serveur, compte, nature).
CREATE TABLE IF NOT EXISTS risk_signal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('raid', 'nuke', 'ban')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by text,
  UNIQUE (guild_id, user_id, kind)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS risk_signal_user_idx ON risk_signal (user_id, occurred_at);
--> statement-breakpoint
ALTER TABLE risk_signal ENABLE ROW LEVEL SECURITY;
