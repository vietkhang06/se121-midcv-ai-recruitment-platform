package com.platform.recruitment.product;

import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyVerification;
import com.platform.recruitment.job.Job;
import com.platform.recruitment.job.JobStatus;
import com.platform.recruitment.user.User;
import java.nio.charset.StandardCharsets;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Explicit opt-in demo AI mode scoped strictly to the configured FPT Software (Demo) company
 * in dev/demo/local profiles (never active in prod).
 */
@Slf4j
@Service
public class HrDemoAiService implements com.platform.recruitment.job.PublishedJobHook {
  private final JdbcTemplate db;
  private final Environment environment;
  private final boolean enabled;
  private final UUID companyId;
  private final String recruiterEmail;
  private final int targetCredits;
  private final String packageCode;

  public HrDemoAiService(
      JdbcTemplate db,
      Environment environment,
      @Value("${app.demo.hr-ai.enabled:false}") boolean enabled,
      @Value("${app.demo.hr-ai.company-id:1f9a5644-2e38-4dc6-8b37-09fb810abd24}") String companyIdRaw,
      @Value("${app.demo.hr-ai.recruiter-email:hr.fptsoftware@example.test}") String recruiterEmail,
      @Value("${app.demo.hr-ai.credits:10000}") int targetCredits,
      @Value("${app.demo.hr-ai.package-code:MID_MAX}") String packageCode) {
    this.db = db;
    this.environment = environment;
    this.enabled = enabled;
    UUID parsed = null;
    if (companyIdRaw != null && !companyIdRaw.isBlank()) {
      try {
        parsed = UUID.fromString(companyIdRaw.trim());
      } catch (IllegalArgumentException ex) {
        log.warn("Invalid app.demo.hr-ai.company-id '{}'; HR demo AI mode disabled.", companyIdRaw);
      }
    }
    this.companyId = parsed;
    this.recruiterEmail = recruiterEmail == null ? "" : recruiterEmail.trim();
    this.targetCredits = Math.max(0, targetCredits);
    this.packageCode = packageCode == null || packageCode.isBlank() ? "MID_MAX" : packageCode.trim();
  }

  public boolean isActive() {
    return enabled
        && companyId != null
        && !recruiterEmail.isEmpty()
        && !environment.acceptsProfiles(Profiles.of("prod"))
        && environment.acceptsProfiles(Profiles.of("dev", "demo", "local"));
  }

  public boolean isDemoCompany(Company company) {
    if (!isActive() || company == null || !companyId.equals(company.getId())) {
      return false;
    }
    if (company.getVerificationStatus() != CompanyVerification.VERIFIED || !company.isOperational()) {
      return false;
    }
    return findVerifiedDemoActorId() != null;
  }

  @EventListener(ApplicationReadyEvent.class)
  @Transactional
  public void onApplicationReady() {
    ensureDemoSetup();
  }

  @Transactional
  public void ensureDemoSetup() {
    if (!isActive()) {
      return;
    }
    UUID actorId = findVerifiedDemoActorId();
    if (actorId == null) {
      log.info("HR Demo AI mode active, but demo company '{}' / HR '{}' not found or unverified; skipping setup.",
          companyId, recruiterEmail);
      return;
    }

    int currentBalance = ensureDemoCredits(actorId);
    grantMissingPackagesToPublishedJobs(actorId, currentBalance);
  }

  @Transactional
  public void grantDemoPackageOnPublish(Job job, User actor) {
    if (job == null || job.getId() == null || job.getStatus() != JobStatus.PUBLISHED) {
      return;
    }
    if (!isDemoCompany(job.getCompany())) {
      return;
    }
    if (job.getAiScreeningPackageCode() != null && !job.getAiScreeningPackageCode().isBlank()) {
      return;
    }
    Integer boostDays = findActivePackageBoostDays();
    if (boostDays == null) {
      return;
    }
    UUID actorId = actor != null && actor.getId() != null ? actor.getId() : findVerifiedDemoActorId();
    if (actorId == null) {
      return;
    }
    int currentBalance = readWalletBalance();
    applyFreeDemoPackage(job.getId(), job.getTitle(), actorId, boostDays, currentBalance);
    job.setAiScreeningPackageCode(packageCode);
    ZonedDateTime currentUntil = job.getPromotedUntil();
    ZonedDateTime base = currentUntil != null && currentUntil.isAfter(ZonedDateTime.now())
        ? currentUntil
        : ZonedDateTime.now();
    ZonedDateTime until = base.plusDays(boostDays);
    job.setPromotedUntil(until);
    job.setAiScreeningUntil(until);
  }

  private UUID findVerifiedDemoActorId() {
    List<UUID> ids = db.queryForList(
        """
        SELECT u.id
          FROM recruiter_profiles r
          JOIN users u ON u.id = r.user_id
          JOIN companies c ON c.id = r.company_id
         WHERE c.id = ?
           AND lower(u.email) = lower(?)
           AND c.verification_status = 'VERIFIED'
           AND c.operational_status = 'ACTIVE'
         LIMIT 1
        """,
        UUID.class,
        companyId,
        recruiterEmail);
    return ids.isEmpty() ? null : ids.getFirst();
  }

  private int ensureDemoCredits(UUID actorId) {
    db.update(
        "INSERT INTO recruiter_wallets(company_id, credits) VALUES (?, 0) ON CONFLICT (company_id) DO NOTHING",
        companyId);
    Integer current = db.queryForObject(
        "SELECT credits FROM recruiter_wallets WHERE company_id = ? FOR UPDATE",
        Integer.class,
        companyId);
    int balance = current == null ? 0 : current;
    if (balance >= targetCredits) {
      return balance;
    }
    int delta = targetCredits - balance;
    UUID txId = deterministicId("midcv-demo-credit:" + companyId + ":" + targetCredits);
    int inserted = db.update(
        """
        INSERT INTO recruiter_credit_transactions(
            id, company_id, actor_id, delta, balance_before, balance_after, transaction_type, reason)
        VALUES (?, ?, ?, ?, ?, ?, 'DEMO_GRANT', ?)
        ON CONFLICT (id) DO NOTHING
        """,
        txId,
        companyId,
        actorId,
        delta,
        balance,
        targetCredits,
        "Cấp credit demo miễn phí cho doanh nghiệp FPT Software (Demo)");
    if (inserted == 0) {
      return balance;
    }
    db.update("UPDATE recruiter_wallets SET credits = ? WHERE company_id = ?", targetCredits, companyId);
    db.update(
        """
        INSERT INTO recruiter_credit_lots(id, company_id, source_tx_id, lot_type, original_amount, remaining_amount, expires_at)
        SELECT ?, ?, ?, 'DEMO_GRANT', ?, ?, NULL
        WHERE EXISTS (SELECT 1 FROM recruiter_credit_transactions WHERE id = ?)
        ON CONFLICT (id) DO NOTHING
        """,
        deterministicId("midcv-demo-credit-lot:" + companyId + ":" + targetCredits),
        companyId,
        txId,
        delta,
        delta,
        txId);
    log.info("HR Demo AI granted {} credits to demo company {} (balance={}).", delta, companyId, targetCredits);
    return targetCredits;
  }

  private void grantMissingPackagesToPublishedJobs(UUID actorId, int currentBalance) {
    Integer boostDays = findActivePackageBoostDays();
    if (boostDays == null) {
      return;
    }
    List<Map<String, Object>> jobs = db.queryForList(
        """
        SELECT id, title
          FROM jobs
         WHERE company_id = ?
           AND status = 'PUBLISHED'
           AND (ai_screening_package_code IS NULL OR btrim(ai_screening_package_code) = '')
        """,
        companyId);
    for (Map<String, Object> row : jobs) {
      UUID jobId = (UUID) row.get("id");
      String title = String.valueOf(row.get("title"));
      applyFreeDemoPackage(jobId, title, actorId, boostDays, currentBalance);
    }
  }

  private void applyFreeDemoPackage(UUID jobId, String title, UUID actorId, int boostDays, int currentBalance) {
    int updated = db.update(
        """
        UPDATE jobs
           SET ai_screening_package_code = ?,
               promoted_until = greatest(coalesce(promoted_until, now()), now()) + (? * interval '1 day'),
               ai_screening_until = greatest(coalesce(ai_screening_until, promoted_until, now()), now()) + (? * interval '1 day')
         WHERE id = ?
           AND company_id = ?
           AND status = 'PUBLISHED'
           AND (ai_screening_package_code IS NULL OR btrim(ai_screening_package_code) = '')
        """,
        packageCode,
        boostDays,
        boostDays,
        jobId,
        companyId);
    if (updated > 0) {
      UUID txId = deterministicId("midcv-demo-job-grant:" + jobId + ":" + packageCode);
      db.update(
          """
          INSERT INTO recruiter_credit_transactions(
              id, company_id, actor_id, delta, balance_before, balance_after, package_code, job_id, transaction_type, reason)
          VALUES (?, ?, ?, 0, ?, ?, ?, ?, 'DEMO_GRANT', ?)
          ON CONFLICT (id) DO NOTHING
          """,
          txId,
          companyId,
          actorId,
          currentBalance,
          currentBalance,
          packageCode,
          jobId,
          "Gói tặng demo miễn phí (" + packageCode + ") cho tin " + title);
      log.info("HR Demo AI applied free package {} to published job {} ({}).", packageCode, jobId, title);
    }
  }

  private Integer findActivePackageBoostDays() {
    List<Integer> days = db.queryForList(
        "SELECT boost_days FROM recruiter_service_packages WHERE code = ? AND active = true LIMIT 1",
        Integer.class,
        packageCode);
    return days.isEmpty() ? null : days.getFirst();
  }

  private int readWalletBalance() {
    Integer balance = db.query(
        "SELECT credits FROM recruiter_wallets WHERE company_id = ?",
        rs -> rs.next() ? rs.getInt(1) : 0,
        companyId);
    return balance == null ? 0 : balance;
  }

  private static UUID deterministicId(String key) {
    return UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8));
  }
}
