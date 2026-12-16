package com.platform.recruitment.product;

import com.platform.recruitment.admin.service.AdminAuditLogService;
import com.platform.recruitment.common.*;
import com.platform.recruitment.company.CompanyService;
import com.platform.recruitment.user.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class RecruiterServicesController {
  private static final Set<String> ADMIN_ALLOWED_CREDIT_TYPES =
      Set.of("ADMIN_TEST_GRANT", "ADMIN_REVOKE");

  private final JdbcTemplate db;
  private final CompanyService companies;
  private AdminAuditLogService audit;
  private RecruiterCreditLedgerService creditLedger;

  @Autowired(required = false)
  public void setAudit(AdminAuditLogService audit) {
    this.audit = audit;
  }

  @Autowired(required = false)
  public void setCreditLedger(RecruiterCreditLedgerService creditLedger) {
    this.creditLedger = creditLedger;
  }

  private RecruiterCreditLedgerService ledger() {
    if (creditLedger == null) {
      creditLedger = new RecruiterCreditLedgerService(db);
    }
    return creditLedger;
  }

  public record Purchase(
      @NotNull UUID requestId, @NotBlank String packageCode, @NotNull UUID jobId) {}

  public record Credit(
      @NotNull UUID requestId,
      @Min(-1000000) @Max(1000000) int amount,
      @NotBlank @Size(max = 2000) String reason,
      String transactionType,
      OffsetDateTime expiresAt) {
    public Credit(UUID requestId, int amount, String reason) {
      this(requestId, amount, reason, null, null);
    }
  }

  @GetMapping("/recruiter/services")
  @Transactional(readOnly = true)
  public ApiResponse<Map<String, Object>> catalog(@AuthenticationPrincipal User user) {
    UUID company = companies.getCompanyEntity(user).getId();
    var summary = ledger().readSummary(company);
    List<Map<String, Object>> packages =
        db.queryForList(
                "SELECT * FROM recruiter_service_packages WHERE active=true ORDER BY credit_cost")
            .stream()
            .map(
                p -> {
                  var copy = new LinkedHashMap<>(p);
                  copy.put("grantsCompanyPro", false);
                  copy.put("aiScreeningIncluded", true);
                  return (Map<String, Object>) copy;
                })
            .toList();
    var res = new LinkedHashMap<String, Object>();
    res.put("credits", summary.availableCredits());
    res.put("expiredPendingCredits", summary.expiredPendingCredits());
    res.put("nextExpiryAt", summary.nextExpiryAt());
    res.put("expiringLots", db.queryForList("""
        SELECT id, remaining_amount, expires_at FROM recruiter_credit_lots
        WHERE company_id=? AND remaining_amount > 0 AND expires_at > now()
        ORDER BY expires_at, created_at, id LIMIT 20
        """, company));
    res.put("packages", packages);
    res.put(
        "transactions",
        db.queryForList(
            "SELECT * FROM recruiter_credit_transactions WHERE company_id=? ORDER BY created_at"
                + " DESC LIMIT 100",
            company));
    return ApiResponse.success(res);
  }

  @PostMapping("/recruiter/services/purchase")
  @Transactional
  public ApiResponse<Map<String, Object>> buy(
      @AuthenticationPrincipal User user, @Valid @RequestBody Purchase request) {
    var company = companies.getCompanyEntity(user);
    UUID id = company.getId();
    if (company.getVerificationStatus()
            != com.platform.recruitment.company.CompanyVerification.VERIFIED
        || !company.isOperational()) throw error("Xác minh doanh nghiệp trước khi mua dịch vụ.");
    lockCreditRequest(request.requestId());
    ledger().lockAndSyncAvailableCredits(id, user.getId());
    var previous =
        db.queryForList(
            "SELECT * FROM recruiter_credit_transactions WHERE id=?", request.requestId());
    if (!previous.isEmpty()) {
      var row = previous.getFirst();
      if (!id.equals(row.get("company_id"))
          || !"JD_SERVICE_PURCHASE".equals(row.get("transaction_type"))
          || !request.packageCode().equals(row.get("package_code"))
          || !request.jobId().equals(row.get("job_id")))
        throw error("Mã giao dịch đã được sử dụng cho nội dung khác.");
      return ApiResponse.success(purchaseResponse(request,
          (Integer) row.get("balance_before"), (Integer) row.get("balance_after"),
          row.get("purchase_promoted_until"), row.get("purchase_ai_screening_until")));
    }
    var packages =
        db.queryForList(
            "SELECT * FROM recruiter_service_packages WHERE code=? AND active=true",
            request.packageCode());
    if (packages.isEmpty()) throw error("Gói dịch vụ không khả dụng.");
    var pack = packages.getFirst();
    int cost = ((Number) pack.get("credit_cost")).intValue();
    if (!Boolean.TRUE.equals(
        db.queryForObject(
            "SELECT EXISTS(SELECT 1 FROM jobs WHERE id=? AND company_id=? AND status='PUBLISHED' FOR UPDATE)",
            Boolean.class,
            request.jobId(),
            id))) throw error("Chọn tin đang đăng thuộc doanh nghiệp.");
    var tx =
        ledger()
            .consumeCreditsFefo(
                request.requestId(),
                id,
                user.getId(),
                cost,
                request.packageCode(),
                request.jobId(),
                "Mua gói " + pack.get("name"));
    db.update(
        "UPDATE companies SET extra_cv_views=extra_cv_views+? WHERE id=?",
        pack.get("cv_views"),
        id);
    db.update(
        "UPDATE jobs SET promoted_until=greatest(coalesce(promoted_until,now()),now()) + (? *"
            + " interval '1 day'), ai_screening_until=greatest(coalesce(ai_screening_until,"
            + " promoted_until,now()),now()) + (? * interval '1 day'),"
            + " ai_screening_package_code=? WHERE id=?",
        pack.get("boost_days"),
        pack.get("boost_days"),
        request.packageCode(),
        request.jobId());
    var jobUntil = db.queryForMap(
        "SELECT promoted_until, ai_screening_until FROM jobs WHERE id=?",
        request.jobId());
    db.update(
        "UPDATE recruiter_credit_transactions SET purchase_promoted_until=?,"
            + " purchase_ai_screening_until=? WHERE id=?",
        jobUntil.get("promoted_until"), jobUntil.get("ai_screening_until"), request.requestId());
    return ApiResponse.success(purchaseResponse(request, tx.balanceBefore(), tx.balanceAfter(),
        jobUntil.get("promoted_until"), jobUntil.get("ai_screening_until")));
  }

  private Map<String, Object> purchaseResponse(Purchase request, Integer balanceBefore,
      Integer balanceAfter, Object promotedUntil, Object aiScreeningUntil) {
    var response = new LinkedHashMap<String, Object>();
    response.put("id", request.requestId());
    response.put("credits", balanceAfter);
    response.put("balanceBefore", balanceBefore);
    response.put("balanceAfter", balanceAfter);
    response.put("packageCode", request.packageCode());
    response.put("jobId", request.jobId());
    response.put("promotedUntil", promotedUntil);
    response.put("aiScreeningUntil", aiScreeningUntil);
    response.put("transactionType", "JD_SERVICE_PURCHASE");
    return response;
  }

  @GetMapping("/admin/companies/{id}/credits")
  @Transactional(readOnly = true)
  public ApiResponse<Map<String, Object>> adminCompanyCredits(@PathVariable UUID id) {
    var companiesFound =
        db.queryForList(
            "SELECT id, name, recruiter_plan, recruiter_pro_until, extra_cv_views"
                + " FROM companies WHERE id=?",
            id);
    if (companiesFound.isEmpty()) {
      throw new ResourceNotFoundException("Company", "id", id);
    }
    var company = companiesFound.getFirst();
    var summary = ledger().readSummary(id);
    var transactions =
        db.queryForList(
            "SELECT id, company_id, actor_id, delta, balance_before, balance_after,"
                + " package_code, job_id, transaction_type, reason, expires_at, created_at"
                + " FROM recruiter_credit_transactions WHERE company_id=?"
                + " ORDER BY created_at DESC LIMIT 100",
            id);
    var result = new LinkedHashMap<String, Object>();
    result.put("companyId", id);
    result.put("companyName", company.get("name"));
    result.put("recruiterPlan", company.get("recruiter_plan"));
    result.put("recruiterProUntil", company.get("recruiter_pro_until"));
    result.put("extraCvViews", company.get("extra_cv_views"));
    result.put("credits", summary.availableCredits());
    result.put("expiredPendingCredits", summary.expiredPendingCredits());
    result.put("nextExpiryAt", summary.nextExpiryAt());
    result.put("transactions", transactions);
    return ApiResponse.success(result);
  }

  @PostMapping("/admin/companies/{id}/credits")
  @Transactional
  public ApiResponse<Map<String, Object>> credit(
      @AuthenticationPrincipal User admin,
      @PathVariable UUID id,
      @Valid @RequestBody Credit request) {
    if (request.amount() == 0) {
      throw error("Số credit điều chỉnh phải khác 0.");
    }
    if (!Boolean.TRUE.equals(
        db.queryForObject("SELECT EXISTS(SELECT 1 FROM companies WHERE id=?)", Boolean.class, id))) {
      throw new ResourceNotFoundException("Company", "id", id);
    }
    String expectedDefaultType = request.amount() > 0 ? "ADMIN_TEST_GRANT" : "ADMIN_REVOKE";
    String txType =
        (request.transactionType() == null || request.transactionType().isBlank())
            ? expectedDefaultType
            : request.transactionType().trim().toUpperCase(Locale.ROOT);
    if (!ADMIN_ALLOWED_CREDIT_TYPES.contains(txType)) {
      throw error("Admin chỉ được sử dụng loại giao dịch ADMIN_TEST_GRANT hoặc ADMIN_REVOKE.");
    }
    if ("ADMIN_TEST_GRANT".equals(txType) && request.amount() < 0) {
      throw error("ADMIN_TEST_GRANT yêu cầu số credit dương.");
    }
    if ("ADMIN_REVOKE".equals(txType) && request.amount() > 0) {
      throw error("ADMIN_REVOKE yêu cầu số credit âm.");
    }
    OffsetDateTime expiresAt = request.expiresAt() == null ? null
        : request.expiresAt().withOffsetSameInstant(java.time.ZoneOffset.UTC)
            .truncatedTo(java.time.temporal.ChronoUnit.MICROS);
    String reason = request.reason().trim();
    if ("ADMIN_REVOKE".equals(txType) && expiresAt != null) {
      throw error("Thời hạn chỉ áp dụng khi cấp credit.");
    }
    lockCreditRequest(request.requestId());
    ledger().lockAndSyncAvailableCredits(id, admin.getId());
    var prior =
        db.queryForList(
            "SELECT * FROM recruiter_credit_transactions WHERE id=?", request.requestId());
    if (!prior.isEmpty()) {
      var row = prior.getFirst();
      Timestamp storedExpiry = (Timestamp) row.get("expires_at");
      OffsetDateTime priorExpiry = storedExpiry == null ? null
          : storedExpiry.toInstant().atOffset(java.time.ZoneOffset.UTC);
      if (!id.equals(row.get("company_id"))
          || ((Number) row.get("delta")).intValue() != request.amount()
          || !txType.equals(row.get("transaction_type"))
          || !reason.equals(row.get("reason"))
          || !Objects.equals(expiresAt, priorExpiry)) {
        throw error("Mã giao dịch đã dùng cho yêu cầu khác.");
      }
      return ApiResponse.success(adminCreditResponse(request.requestId(), id, request.amount(),
          txType, expiresAt, ((Number) row.get("balance_before")).intValue(),
          ((Number) row.get("balance_after")).intValue()));
    }
    if (expiresAt != null && !expiresAt.isAfter(OffsetDateTime.now())) {
      throw error("Thời hạn hết hạn của credit khuyến mãi phải nằm trong tương lai.");
    }
    var tx =
        "ADMIN_TEST_GRANT".equals(txType)
            ? ledger()
                .grantCredits(
                    request.requestId(),
                    id,
                    admin.getId(),
                    request.amount(),
                    txType,
                    expiresAt,
                    reason)
            : ledger()
                .revokePromotionalCredits(
                    request.requestId(),
                    id,
                    admin.getId(),
                    request.amount(),
                    reason);
    if (audit != null) {
      audit.log(
          admin,
          "ADMIN_TEST_GRANT".equals(txType) ? "ADMIN_CREDIT_GRANT" : "ADMIN_CREDIT_REVOKE",
          "COMPANY",
          id,
          String.valueOf(tx.balanceBefore()),
          String.valueOf(tx.balanceAfter()),
          reason,
          null,
          null);
    }
    return ApiResponse.success(adminCreditResponse(request.requestId(), id, request.amount(),
        txType, expiresAt, tx.balanceBefore(), tx.balanceAfter()));
  }

  private void lockCreditRequest(UUID requestId) {
    // The transaction ID is unique across wallets, so serialize retries before locking a wallet.
    db.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(CAST(? AS text), 0))",
        requestId.toString());
  }

  private Map<String, Object> adminCreditResponse(UUID requestId, UUID companyId, int delta,
      String txType, OffsetDateTime expiresAt, int before, int after) {
    var result = new LinkedHashMap<String, Object>();
    result.put("id", requestId);
    result.put("companyId", companyId);
    result.put("credits", after);
    result.put("balanceBefore", before);
    result.put("balanceAfter", after);
    result.put("delta", delta);
    result.put("transactionType", txType);
    result.put("expiresAt", expiresAt);
    return result;
  }

  private int wallet(UUID id) {
    db.update("INSERT INTO recruiter_wallets(company_id) VALUES (?) ON CONFLICT DO NOTHING", id);
    return db.queryForObject(
        "SELECT credits FROM recruiter_wallets WHERE company_id=? FOR UPDATE", Integer.class, id);
  }

  private static CustomException error(String message) {
    return new CustomException(ErrorCode.VALIDATION_ERROR, message);
  }
}
