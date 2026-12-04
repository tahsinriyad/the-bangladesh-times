-- Pending TOTP secret for safe rotation (SECURITY batch, H3).
-- adminSetupTotp stores the fresh secret here instead of overwriting
-- totp_secret: the live secret and totp_enabled stay untouched until
-- adminEnableTotp verifies a live code against the pending secret.
-- Additive only: existing rows get NULL (no pending rotation).
ALTER TABLE `admin_users` ADD COLUMN `pending_totp_secret` text;
