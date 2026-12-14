-- Keep the original entitlement timestamps for idempotent JD purchase responses.
-- The original timestamps for earlier purchases are unknown and remain NULL.
ALTER TABLE recruiter_credit_transactions
    ADD COLUMN purchase_promoted_until TIMESTAMPTZ,
    ADD COLUMN purchase_ai_screening_until TIMESTAMPTZ;
