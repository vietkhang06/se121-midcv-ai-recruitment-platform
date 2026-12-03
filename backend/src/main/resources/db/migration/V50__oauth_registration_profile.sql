ALTER TABLE oauth_pending_registrations ADD COLUMN provider_email VARCHAR(255);
ALTER TABLE oauth_pending_registrations ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT false;
