-- TOTP replay protection (server/src/admin-auth.ts verifyTotpStep).
-- Records the time-step of the last accepted TOTP code per admin, so
-- one 6-digit code cannot mint two sessions inside its ±1-step
-- window. Safe to re-run: the _portal_migrations ledger skips applied
-- files; existing rows get NULL (no code has been recorded yet, so
-- the next login records its step normally).
ALTER TABLE `admin_users` ADD COLUMN `totp_last_step` integer;
