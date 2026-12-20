BEGIN;
DROP TABLE IF EXISTS audit_metadata, approvals, commands, encrypted_events, session_devices, sessions, access_tokens, devices, users CASCADE;
DROP FUNCTION IF EXISTS authenticate_relay_token(text);
DROP FUNCTION IF EXISTS app_user_id();
COMMIT;
