ALTER TABLE recruiter_credit_transactions
    ADD COLUMN IF NOT EXISTS transaction_type VARCHAR(40) NOT NULL DEFAULT 'LEGACY_ADJUSTMENT',
    ADD COLUMN IF NOT EXISTS balance_before INTEGER,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

UPDATE recruiter_credit_transactions
SET transaction_type = CASE
        WHEN package_code IS NOT NULL AND delta < 0 THEN 'JD_SERVICE_PURCHASE'
        WHEN delta > 0 THEN 'ADMIN_TEST_GRANT'
        ELSE 'ADMIN_REVOKE'
    END,
    balance_before = balance_after - delta
WHERE balance_before IS NULL;

CREATE INDEX IF NOT EXISTS idx_credit_tx_type
    ON recruiter_credit_transactions(company_id, transaction_type, created_at DESC);

CREATE TABLE IF NOT EXISTS recruiter_credit_lots (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id),
    source_tx_id UUID NOT NULL REFERENCES recruiter_credit_transactions(id),
    lot_type VARCHAR(40) NOT NULL,
    original_amount INTEGER NOT NULL CHECK (original_amount > 0),
    remaining_amount INTEGER NOT NULL CHECK (remaining_amount >= 0),
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_credit_lots_company_exp
    ON recruiter_credit_lots(company_id, remaining_amount, expires_at, created_at);

-- Backfill any pre-existing non-zero wallets into a single non-expiring legacy lot
INSERT INTO recruiter_credit_lots (id, company_id, source_tx_id, lot_type, original_amount, remaining_amount, expires_at)
SELECT gen_random_uuid(),
       w.company_id,
       (SELECT t.id
          FROM recruiter_credit_transactions t
         WHERE t.company_id = w.company_id
         ORDER BY t.created_at DESC
         LIMIT 1),
       'LEGACY_BALANCE',
       w.credits,
       w.credits,
       NULL
FROM recruiter_wallets w
WHERE w.credits > 0
  AND NOT EXISTS (SELECT 1 FROM recruiter_credit_lots l WHERE l.company_id = w.company_id)
  AND EXISTS (SELECT 1 FROM recruiter_credit_transactions t WHERE t.company_id = w.company_id);

ALTER TABLE jobs
    ADD COLUMN IF NOT EXISTS ai_screening_until TIMESTAMPTZ;

UPDATE jobs
SET ai_screening_until = promoted_until
WHERE ai_screening_package_code IS NOT NULL
  AND promoted_until IS NOT NULL
  AND ai_screening_until IS NULL;

-- Legacy pro_access metadata no longer grants company-wide HR Pro subscription
UPDATE recruiter_service_packages
SET pro_access = FALSE
WHERE pro_access = TRUE;
