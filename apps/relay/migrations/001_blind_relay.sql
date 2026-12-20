BEGIN;

CREATE TABLE users (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devices (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  public_key text NOT NULL CHECK (char_length(public_key) BETWEEN 32 AND 8192),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_user_id_idx ON devices(user_id);

CREATE TABLE access_tokens (
  token_digest text PRIMARY KEY CHECK (char_length(token_digest) = 64),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE session_devices (
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, device_id)
);

CREATE TABLE encrypted_events (
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  sender_device_id uuid NOT NULL REFERENCES devices(id),
  sequence bigint NOT NULL CHECK (sequence > 0),
  key_id text NOT NULL CHECK (char_length(key_id) BETWEEN 1 AND 128),
  nonce text NOT NULL CHECK (char_length(nonce) BETWEEN 16 AND 256),
  ciphertext text NOT NULL CHECK (char_length(ciphertext) BETWEEN 1 AND 349526),
  stored_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, event_id),
  UNIQUE (session_id, sequence)
);
CREATE INDEX encrypted_events_replay_idx ON encrypted_events(session_id, sequence, event_id);

CREATE TABLE commands (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  ciphertext text NOT NULL CHECK (char_length(ciphertext) BETWEEN 1 AND 349526),
  key_id text NOT NULL CHECK (char_length(key_id) BETWEEN 1 AND 128),
  nonce text NOT NULL CHECK (char_length(nonce) BETWEEN 16 AND 256),
  holder_device_id uuid REFERENCES devices(id),
  lease_token uuid,
  lease_expires_at timestamptz,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'leased', 'completed', 'failed', 'needs_review')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE approvals (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  command_id uuid NOT NULL REFERENCES commands(id) ON DELETE CASCADE,
  ciphertext text NOT NULL CHECK (char_length(ciphertext) BETWEEN 1 AND 349526),
  key_id text NOT NULL CHECK (char_length(key_id) BETWEEN 1 AND 128),
  nonce text NOT NULL CHECK (char_length(nonce) BETWEEN 16 AND 256),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_metadata (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id uuid REFERENCES devices(id) ON DELETE SET NULL,
  session_id uuid REFERENCES sessions(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 80),
  outcome text NOT NULL CHECK (outcome IN ('allowed', 'denied', 'error')),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION authenticate_relay_token(candidate_digest text)
RETURNS TABLE(user_id uuid, device_id uuid)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public
STABLE
AS $$
  SELECT t.user_id, t.device_id
  FROM public.access_tokens t
  JOIN public.devices d ON d.id = t.device_id AND d.user_id = t.user_id
  WHERE t.token_digest = candidate_digest
    AND t.expires_at > now()
    AND d.revoked_at IS NULL
$$;
REVOKE ALL ON FUNCTION authenticate_relay_token(text) FROM PUBLIC;

CREATE FUNCTION app_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;

ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE encrypted_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_metadata ENABLE ROW LEVEL SECURITY;

CREATE POLICY devices_owner ON devices USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY sessions_owner ON sessions USING (owner_id = app_user_id()) WITH CHECK (owner_id = app_user_id());
CREATE POLICY session_devices_owner ON session_devices USING (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
) WITH CHECK (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
);
CREATE POLICY encrypted_events_owner ON encrypted_events USING (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
) WITH CHECK (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
);
CREATE POLICY commands_owner ON commands USING (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
) WITH CHECK (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
);
CREATE POLICY approvals_owner ON approvals USING (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
) WITH CHECK (
  EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.owner_id = app_user_id())
);
CREATE POLICY audit_owner ON audit_metadata USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

COMMIT;
