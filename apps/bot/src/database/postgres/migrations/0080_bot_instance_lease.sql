-- Which bot process may connect to Discord. During a deployment the old and the new instance run side by side: the new one
-- waits for this lease, so no event is handled twice. Infrastructure only: no server or member data, so no guild_id.
-- A lease table rather than an advisory lock: session locks do not survive the Supabase transaction pooler.

CREATE TABLE IF NOT EXISTS bot_instance_lease (
  name text PRIMARY KEY,
  holder text NOT NULL,
  expires_at timestamptz NOT NULL
);
--> statement-breakpoint
ALTER TABLE bot_instance_lease ENABLE ROW LEVEL SECURITY;
