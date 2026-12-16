-- Some pre-ledger wallets have a positive balance without a transaction to reference.
ALTER TABLE recruiter_credit_lots ALTER COLUMN source_tx_id DROP NOT NULL;

INSERT INTO recruiter_credit_lots
    (id, company_id, source_tx_id, lot_type, original_amount, remaining_amount)
SELECT gen_random_uuid(), w.company_id, NULL, 'LEGACY_BALANCE', w.credits, w.credits
FROM recruiter_wallets w
WHERE w.credits > 0
  AND NOT EXISTS (
      SELECT 1 FROM recruiter_credit_lots l WHERE l.company_id = w.company_id
  );

CREATE UNIQUE INDEX idx_credit_lots_unattributed_legacy
    ON recruiter_credit_lots(company_id) WHERE source_tx_id IS NULL;

ALTER TABLE recruiter_credit_lots ADD CONSTRAINT chk_credit_lots_unattributed_legacy
    CHECK (source_tx_id IS NOT NULL OR lot_type = 'LEGACY_BALANCE');
