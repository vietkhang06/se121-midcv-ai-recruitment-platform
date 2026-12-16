ALTER TABLE jobs
    ADD COLUMN salary_mode VARCHAR(16),
    ADD COLUMN salary_period VARCHAR(8) NOT NULL DEFAULT 'MONTH',
    ADD COLUMN salary_basis VARCHAR(16) NOT NULL DEFAULT 'UNSPECIFIED',
    ADD COLUMN bonus_description VARCHAR(500),
    ADD COLUMN commission_description VARCHAR(500),
    ADD COLUMN allowance_description VARCHAR(500),
    ADD CONSTRAINT chk_jobs_salary_period CHECK (salary_period IN ('HOUR', 'DAY', 'MONTH', 'YEAR')),
    ADD CONSTRAINT chk_jobs_salary_basis CHECK (salary_basis IN ('GROSS', 'NET', 'UNSPECIFIED')),
    ADD CONSTRAINT chk_jobs_salary_mode CHECK (
        salary_mode IS NULL OR CASE salary_mode
            WHEN 'UNDISCLOSED' THEN NOT salary_negotiable AND min_salary IS NULL AND max_salary IS NULL
            WHEN 'NEGOTIABLE' THEN salary_negotiable AND min_salary IS NULL AND max_salary IS NULL
            WHEN 'FIXED' THEN NOT salary_negotiable AND min_salary IS NOT NULL AND max_salary IS NOT NULL AND min_salary = max_salary
            WHEN 'RANGE' THEN NOT salary_negotiable AND min_salary IS NOT NULL AND max_salary IS NOT NULL AND min_salary < max_salary
            WHEN 'FROM' THEN NOT salary_negotiable AND min_salary IS NOT NULL AND max_salary IS NULL
            WHEN 'UP_TO' THEN NOT salary_negotiable AND min_salary IS NULL AND max_salary IS NOT NULL
            WHEN 'STIPEND' THEN NOT salary_negotiable AND min_salary IS NOT NULL AND max_salary IS NOT NULL AND min_salary = max_salary
            ELSE FALSE
        END
    );
