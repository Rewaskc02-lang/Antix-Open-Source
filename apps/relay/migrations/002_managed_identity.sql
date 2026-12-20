BEGIN;

CREATE TABLE external_identities (
  provider text NOT NULL CHECK (provider = 'clerk'),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 256),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider)
);

CREATE INDEX access_tokens_expiry_idx ON access_tokens(expires_at);

COMMIT;
