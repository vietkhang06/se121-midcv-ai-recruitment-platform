ALTER TABLE oauth_pending_registrations DROP CONSTRAINT oauth_pending_registrations_provider_check;
ALTER TABLE oauth_pending_registrations ADD CONSTRAINT oauth_pending_registrations_provider_check
    CHECK (provider IN ('google', 'github', 'linkedin'));
