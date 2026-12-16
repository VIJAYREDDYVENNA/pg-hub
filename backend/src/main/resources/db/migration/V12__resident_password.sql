-- Residents may set a password so they can sign in from the one shared sign-in page like everybody
-- else, instead of waiting for a one-time code every time.
--
-- Nullable on purpose: a one-time code stays the way in for a resident who has not set one, and is how
-- someone who has forgotten theirs gets back in. There is no password-reset email for residents,
-- because most of them have no e-mail address on record.
ALTER TABLE resident_logins
    ADD COLUMN password_hash       VARCHAR(100) NULL AFTER mobile_normalized,
    ADD COLUMN password_changed_at DATETIME(6)  NULL AFTER password_hash;
