CREATE TABLE IF NOT EXISTS support_messages (
  id text PRIMARY KEY,
  sender_profile_id text NOT NULL REFERENCES collector_profiles(id) ON DELETE CASCADE,
  sender_name text NOT NULL,
  sender_email text NOT NULL,
  subject text,
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_messages_created_idx
  ON support_messages (created_at);

CREATE INDEX IF NOT EXISTS support_messages_read_idx
  ON support_messages (read_at, created_at);
