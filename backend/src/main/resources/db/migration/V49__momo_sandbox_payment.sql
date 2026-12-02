ALTER TABLE billing_plan_orders
    ADD COLUMN provider VARCHAR(24) NOT NULL DEFAULT 'LEGACY_INTERNAL',
    ADD COLUMN provider_partner_code VARCHAR(50),
    ADD COLUMN provider_transaction_id BIGINT,
    ADD COLUMN provider_result_code INTEGER,
    ADD COLUMN pay_url TEXT,
    ADD COLUMN qr_payload TEXT,
    ADD COLUMN last_checked_at TIMESTAMPTZ,
    ADD COLUMN activated_at TIMESTAMPTZ,
    ADD CONSTRAINT billing_plan_provider CHECK (
        provider IN ('LEGACY_INTERNAL', 'MOMO_SANDBOX')
        AND (provider <> 'MOMO_SANDBOX' OR provider_partner_code IS NOT NULL)),
    ADD CONSTRAINT billing_plan_momo_receipt CHECK (
        provider <> 'MOMO_SANDBOX' OR state NOT IN ('PAID','ACTIVATED')
        OR (provider_transaction_id IS NOT NULL AND provider_transaction_id > 0
            AND provider_result_code IS NOT NULL AND provider_result_code = 0 AND paid_at IS NOT NULL)),
    ADD CONSTRAINT billing_plan_momo_activation CHECK (
        provider <> 'MOMO_SANDBOX' OR state <> 'ACTIVATED'
        OR (activated_at IS NOT NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at > starts_at));

DROP INDEX billing_plan_open_candidate;
DROP INDEX billing_plan_open_company;
CREATE UNIQUE INDEX billing_plan_open_candidate ON billing_plan_orders(user_id)
    WHERE provider='MOMO_SANDBOX' AND company_id IS NULL AND state IN ('PENDING_PAYMENT','PAID');
CREATE UNIQUE INDEX billing_plan_open_company ON billing_plan_orders(company_id)
    WHERE provider='MOMO_SANDBOX' AND company_id IS NOT NULL AND state IN ('PENDING_PAYMENT','PAID');
CREATE UNIQUE INDEX billing_plan_provider_transaction ON billing_plan_orders(provider_partner_code, provider_transaction_id)
    WHERE provider='MOMO_SANDBOX' AND provider_transaction_id IS NOT NULL;
