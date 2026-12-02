ALTER TABLE users ADD COLUMN candidate_pro_until TIMESTAMPTZ;

CREATE TABLE billing_plan_orders (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id),
    company_id UUID REFERENCES companies(id),
    plan_code VARCHAR(32) NOT NULL,
    amount_vnd INTEGER NOT NULL CHECK (amount_vnd > 0),
    duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    state VARCHAR(32) NOT NULL CHECK (state IN
        ('PENDING_PAYMENT', 'PAYMENT_FAILED', 'PAID', 'ACTIVATED', 'REJECTED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at TIMESTAMPTZ,
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES users(id),
    review_note VARCHAR(500),
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    CHECK ((plan_code = 'CANDIDATE_PRO' AND company_id IS NULL) OR
           (plan_code = 'RECRUITER_PRO' AND company_id IS NOT NULL))
);

CREATE UNIQUE INDEX billing_plan_open_candidate ON billing_plan_orders(user_id)
    WHERE company_id IS NULL AND state IN ('PENDING_PAYMENT', 'PAID');
CREATE UNIQUE INDEX billing_plan_open_company ON billing_plan_orders(company_id)
    WHERE company_id IS NOT NULL AND state IN ('PENDING_PAYMENT', 'PAID');
CREATE INDEX billing_plan_orders_user ON billing_plan_orders(user_id, created_at DESC);
CREATE INDEX billing_plan_orders_company ON billing_plan_orders(company_id, created_at DESC);

ALTER TABLE account_upgrade_requests
    ADD COLUMN reviewed_at TIMESTAMPTZ,
    ADD COLUMN reviewed_by UUID REFERENCES users(id),
    ADD COLUMN review_note VARCHAR(500);
