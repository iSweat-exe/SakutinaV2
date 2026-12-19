-- Messages épinglés (sticky), anniversaires, starboard et giveaways. Réglages et données par serveur (guild_id).
-- Aucun contenu de message de membre n'est écrit : le texte d'un sticky est écrit par un administrateur, le starboard ne
-- garde que des identifiants, un giveaway le lot décrit par son organisateur. L'anniversaire est donné par le membre
-- lui-même (opt-in), effacé par /me forget ; les participations aux giveaways aussi.
CREATE TABLE IF NOT EXISTS engagement_settings (
  guild_id text PRIMARY KEY,
  starboard_channel_id text,
  starboard_threshold integer NOT NULL DEFAULT 3,
  starboard_emoji text NOT NULL DEFAULT '⭐',
  birthday_channel_id text,
  birthday_role_id text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT engagement_settings_threshold CHECK (starboard_threshold BETWEEN 1 AND 50)
);
--> statement-breakpoint
ALTER TABLE engagement_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sticky_message (
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  content text NOT NULL,
  last_message_id text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, channel_id),
  CONSTRAINT sticky_message_content CHECK (char_length(content) BETWEEN 1 AND 1500)
);
--> statement-breakpoint
ALTER TABLE sticky_message ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS member_birthday (
  guild_id text NOT NULL,
  member_id text NOT NULL,
  month smallint NOT NULL,
  day smallint NOT NULL,
  year smallint,
  last_celebrated date,
  role_given boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, member_id),
  CONSTRAINT member_birthday_month CHECK (month BETWEEN 1 AND 12),
  CONSTRAINT member_birthday_day CHECK (day BETWEEN 1 AND 31)
);
--> statement-breakpoint
ALTER TABLE member_birthday ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS member_birthday_date_idx ON member_birthday (month, day);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS member_birthday_role_idx ON member_birthday (last_celebrated) WHERE role_given;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS starboard_post (
  guild_id text NOT NULL,
  source_message_id text NOT NULL,
  board_message_id text NOT NULL,
  stars integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, source_message_id)
);
--> statement-breakpoint
ALTER TABLE starboard_post ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS giveaway (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  message_id text,
  host_id text NOT NULL,
  prize text NOT NULL,
  coins bigint NOT NULL DEFAULT 0,
  winners smallint NOT NULL,
  required_role_id text,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open',
  winner_ids text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT giveaway_status CHECK (status IN ('open', 'ended', 'cancelled')),
  CONSTRAINT giveaway_winners CHECK (winners BETWEEN 1 AND 20),
  CONSTRAINT giveaway_coins CHECK (coins >= 0),
  CONSTRAINT giveaway_prize CHECK (char_length(prize) BETWEEN 1 AND 200)
);
--> statement-breakpoint
ALTER TABLE giveaway ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS giveaway_due_idx ON giveaway (ends_at) WHERE status = 'open';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS giveaway_guild_idx ON giveaway (guild_id, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS giveaway_entry (
  giveaway_id uuid NOT NULL REFERENCES giveaway (id) ON DELETE CASCADE,
  guild_id text NOT NULL,
  member_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (giveaway_id, member_id)
);
--> statement-breakpoint
ALTER TABLE giveaway_entry ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS giveaway_entry_member_idx ON giveaway_entry (guild_id, member_id);
