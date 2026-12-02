\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('midcv_demo.candidates', :'candidate_emails', true);
SELECT set_config('midcv_demo.operation', :'operation', true);
SELECT pg_advisory_xact_lock(5272510);

CREATE TABLE IF NOT EXISTS midcv_demo_access_receipts (
  kind text NOT NULL CHECK (kind IN ('candidate','company','job')),
  target_id uuid NOT NULL,
  old_plan text,
  old_until timestamptz,
  granted_until timestamptz,
  old_package text,
  new_package text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, target_id)
);

DO $demo$
DECLARE
  operation text := current_setting('midcv_demo.operation');
  emails text[] := string_to_array(lower(current_setting('midcv_demo.candidates')), ',');
  until_time timestamptz := now() + interval '48 hours';
  vietnam_today date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  pro_package text;
  hr_count int;
  company_count int;
  candidate_count int;
  rec record;
  changed int;
BEGIN
  IF current_database() <> 'airecruit_db' OR operation NOT IN ('grant','revert') THEN
    RAISE EXCEPTION 'Dùng database Docker Compose dev airecruit_db và thao tác hợp lệ.';
  END IF;

  IF operation = 'revert' THEN
    FOR rec IN SELECT * FROM midcv_demo_access_receipts LOOP
      IF rec.kind = 'candidate' THEN
        UPDATE users SET account_plan=rec.old_plan, candidate_pro_until=rec.old_until
        WHERE id=rec.target_id AND role='CANDIDATE' AND account_plan='PRO' AND candidate_pro_until=rec.granted_until;
      ELSIF rec.kind = 'company' THEN
        UPDATE companies SET recruiter_plan=rec.old_plan, recruiter_pro_until=rec.old_until, version=version+1
        WHERE id=rec.target_id AND recruiter_plan='PRO' AND recruiter_pro_until=rec.granted_until;
      ELSE
        UPDATE jobs SET ai_screening_package_code=rec.old_package
        WHERE id=rec.target_id AND ai_screening_package_code=rec.new_package
            AND NOT EXISTS (
              SELECT 1 FROM recruiter_credit_transactions t
              WHERE t.job_id=rec.target_id AND t.created_at >= rec.recorded_at);
      END IF;
      GET DIAGNOSTICS changed = ROW_COUNT;
      IF changed = 1 THEN
        DELETE FROM midcv_demo_access_receipts WHERE kind=rec.kind AND target_id=rec.target_id;
      ELSE
        RAISE NOTICE 'Giữ trạng thái hiện tại của % %, vì bản ghi đã đổi hoặc đã bị xóa.', rec.kind, rec.target_id;
      END IF;
    END LOOP;
    RETURN;
  END IF;

  IF coalesce(cardinality(emails),0) NOT BETWEEN 1 AND 30
      OR cardinality(emails) <> (SELECT count(DISTINCT email) FROM unnest(emails) AS e(email)) THEN
    RAISE EXCEPTION 'Nhập email của các tài khoản Candidate demo, mỗi email một lần.';
  END IF;

  CREATE TEMP TABLE demo_hr ON COMMIT DROP AS
    SELECT u.email, c.id AS company_id, c.name
    FROM (VALUES
      ('hr.fptsoftware@example.test','FPT Software (Demo)'),
      ('hr.momo@example.test','MoMo (Demo)'),
      ('hr.pnj@example.test','PNJ (Demo)'),
      ('hr.highlands@example.test','Highlands Coffee (Demo)'),
      ('hr.ghn@example.test','GHN (Demo)')
    ) AS e(email, company_name)
    JOIN users u ON lower(u.email)=e.email AND u.role='HR'
         AND u.account_status='ACTIVE' AND u.email_verified
    JOIN recruiter_profiles r ON r.user_id=u.id
    JOIN companies c ON c.id=r.company_id AND lower(btrim(c.name))=lower(e.company_name)
         AND c.operational_status='ACTIVE' AND c.verification_status='VERIFIED';

  SELECT count(*), count(DISTINCT company_id) INTO hr_count,company_count FROM demo_hr;
  IF hr_count <> 5 OR company_count <> 5 THEN
    RAISE EXCEPTION 'Chỉ xác nhận được %/5 HR và %/5 công ty demo. Kiểm tra email, tên, xác minh và trạng thái tài khoản.', hr_count,company_count;
  END IF;

  SELECT count(*) INTO candidate_count FROM users u WHERE lower(u.email)=ANY(emails)
       AND u.role='CANDIDATE' AND u.account_status='ACTIVE' AND u.email_verified
       AND EXISTS (SELECT 1 FROM candidate_profiles p WHERE p.user_id=u.id);
  IF candidate_count <> cardinality(emails) THEN
    RAISE EXCEPTION 'Chỉ xác nhận được %/% Candidate. Kiểm tra email đăng nhập, vai trò và xác thực.', candidate_count,cardinality(emails);
  END IF;

  SELECT code INTO pro_package FROM recruiter_service_packages
    WHERE active AND pro_access ORDER BY (code='MID_MAX') DESC, credit_cost DESC LIMIT 1;
  IF pro_package IS NULL THEN
    RAISE EXCEPTION 'Catalog dev chưa có gói AI Pro đang hoạt động.';
  END IF;

  PERFORM 1 FROM users u WHERE lower(u.email)=ANY(emails) FOR UPDATE;
  PERFORM 1 FROM companies c JOIN demo_hr h ON c.id=h.company_id FOR UPDATE OF c;
  PERFORM 1 FROM jobs j JOIN demo_hr h ON j.company_id=h.company_id FOR UPDATE OF j;

  WITH captured AS (
    INSERT INTO midcv_demo_access_receipts(kind,target_id,old_plan,old_until,granted_until)
    SELECT 'candidate',u.id,u.account_plan,u.candidate_pro_until,until_time FROM users u
    WHERE lower(u.email)=ANY(emails) AND u.role='CANDIDATE'
        AND NOT (u.account_plan='PRO' AND (u.candidate_pro_until IS NULL OR u.candidate_pro_until>=until_time))
    ON CONFLICT DO NOTHING RETURNING target_id,granted_until
  )
  UPDATE users u SET account_plan='PRO', candidate_pro_until=x.granted_until FROM captured x WHERE u.id=x.target_id;

  WITH captured AS (
    INSERT INTO midcv_demo_access_receipts(kind,target_id,old_plan,old_until,granted_until)
    SELECT 'company',c.id,c.recruiter_plan,c.recruiter_pro_until,until_time FROM companies c JOIN demo_hr h ON c.id=h.company_id
    WHERE c.recruiter_plan <> 'PRO' OR c.recruiter_pro_until IS NULL OR c.recruiter_pro_until < until_time
    ON CONFLICT DO NOTHING RETURNING target_id,granted_until
  )
  UPDATE companies c SET recruiter_plan='PRO', recruiter_pro_until=x.granted_until, version=c.version+1
    FROM captured x WHERE c.id=x.target_id;

  WITH captured AS (
    INSERT INTO midcv_demo_access_receipts(kind,target_id,old_package,new_package)
    SELECT 'job',j.id,j.ai_screening_package_code,pro_package FROM jobs j JOIN demo_hr h ON j.company_id=h.company_id
    WHERE j.status='PUBLISHED' AND (j.application_deadline IS NULL OR j.application_deadline >= vietnam_today)
        AND j.ai_screening_policy_version IS NOT NULL AND NULLIF(btrim(j.ai_screening_package_code),'') IS NULL
    ON CONFLICT DO NOTHING RETURNING target_id,new_package
  )
  UPDATE jobs j SET ai_screening_package_code=x.new_package FROM captured x WHERE j.id=x.target_id;

  IF EXISTS (SELECT 1 FROM demo_hr h WHERE NOT EXISTS (
      SELECT 1 FROM jobs j WHERE j.company_id=h.company_id AND j.status='PUBLISHED'
      AND (j.application_deadline IS NULL OR j.application_deadline >= vietnam_today)
      AND (j.ai_screening_policy_version IS NULL OR NULLIF(btrim(j.ai_screening_package_code),'') IS NOT NULL))) THEN
    RAISE EXCEPTION 'Ít nhất một công ty demo chưa có tin công khai còn hạn. Đăng tin rồi chạy lại.';
  END IF;
END $demo$;

\if :reverting
SELECT kind, count(*) AS receipts_not_reverted FROM midcv_demo_access_receipts GROUP BY kind ORDER BY kind;
\else
SELECT h.email,h.name,c.recruiter_plan,c.recruiter_pro_until,
       count(j.id) FILTER (WHERE j.status='PUBLISHED'
         AND (j.application_deadline IS NULL OR j.application_deadline >= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)
         AND (j.ai_screening_policy_version IS NULL OR NULLIF(btrim(j.ai_screening_package_code),'') IS NOT NULL)) AS eligible_open_jobs
FROM demo_hr h JOIN companies c ON c.id=h.company_id LEFT JOIN jobs j ON j.company_id=h.company_id
GROUP BY h.email,h.name,c.recruiter_plan,c.recruiter_pro_until ORDER BY h.email;
SELECT email,account_plan,candidate_pro_until FROM users
WHERE lower(email)=ANY(string_to_array(lower(current_setting('midcv_demo.candidates')),',')) ORDER BY email;
\endif

\if :apply
COMMIT;
\else
ROLLBACK;
\endif
