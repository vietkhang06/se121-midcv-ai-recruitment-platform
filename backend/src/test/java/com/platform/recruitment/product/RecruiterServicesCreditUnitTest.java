package com.platform.recruitment.product;

import com.platform.recruitment.admin.service.AdminAuditLogService;
import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyOperationalStatus;
import com.platform.recruitment.company.CompanyService;
import com.platform.recruitment.company.CompanyVerification;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class RecruiterServicesCreditUnitTest {

    private JdbcTemplate db;
    private CompanyService companies;
    private AdminAuditLogService audit;
    private RecruiterCreditLedgerService creditLedger;
    private RecruiterServicesController controller;

    private UUID companyId;
    private UUID jobId;
    private User hrUser;
    private User adminUser;
    private Company verifiedCompany;

    @BeforeEach
    void setUp() {
        db = mock(JdbcTemplate.class);
        companies = mock(CompanyService.class);
        audit = mock(AdminAuditLogService.class);
        creditLedger = mock(RecruiterCreditLedgerService.class);
        controller = new RecruiterServicesController(db, companies);
        controller.setAudit(audit);
        controller.setCreditLedger(creditLedger);

        companyId = UUID.randomUUID();
        jobId = UUID.randomUUID();
        hrUser = User.builder().email("hr@test.local").role(Role.HR).build();
        hrUser.setId(UUID.randomUUID());
        adminUser = User.builder().email("admin@test.local").role(Role.ADMIN).build();
        adminUser.setId(UUID.randomUUID());
        verifiedCompany = Company.builder()
                .name("Verified Co")
                .verificationStatus(CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE)
                .build();
        verifiedCompany.setId(companyId);
        when(companies.getCompanyEntity(hrUser)).thenReturn(verifiedCompany);
    }

    @Test
    void buyingJdPackageDoesNotMutateCompanyRecruiterPlanAndRecordsPurchase() {
        UUID reqId = UUID.randomUUID();
        when(creditLedger.lockAndSyncAvailableCredits(companyId, hrUser.getId())).thenReturn(120);
        when(db.queryForList(contains("FROM recruiter_credit_transactions WHERE id=?"), eq(reqId)))
                .thenReturn(List.of());
        when(db.queryForList(contains("FROM recruiter_service_packages"), eq("MID_ECO_PLUS")))
                .thenReturn(List.of(Map.of(
                        "code", "MID_ECO_PLUS",
                        "name", "Mid Eco Plus",
                        "credit_cost", 50,
                        "boost_days", 14,
                        "cv_views", 60,
                        "pro_access", false)));
        when(db.queryForObject(contains("SELECT EXISTS(SELECT 1 FROM jobs"), eq(Boolean.class), eq(jobId), eq(companyId)))
                .thenReturn(true);
        when(creditLedger.consumeCreditsFefo(
                eq(reqId), eq(companyId), eq(hrUser.getId()), eq(50), eq("MID_ECO_PLUS"), eq(jobId), anyString()))
                .thenReturn(new RecruiterCreditLedgerService.BalanceTransition(120, 70));
        Timestamp until = Timestamp.from(Instant.now().plusSeconds(14 * 86400L));
        when(db.queryForMap(contains("SELECT promoted_until, ai_screening_until FROM jobs"), eq(jobId)))
                .thenReturn(Map.of("promoted_until", until, "ai_screening_until", until));

        var resp = controller.buy(hrUser, new RecruiterServicesController.Purchase(reqId, "MID_ECO_PLUS", jobId));
        assertEquals(70, resp.getData().get("credits"));
        assertEquals("JD_SERVICE_PURCHASE", resp.getData().get("transactionType"));

        verify(db, never()).update(contains("SET recruiter_plan"), any(), any());
        verify(db).update(contains("UPDATE jobs SET promoted_until="), eq(14), eq(14), eq("MID_ECO_PLUS"), eq(jobId));
    }

    @Test
    void adminCreditGrantAndRevokeEnforceNonNegativeBalanceAndAudit() {
        UUID grantId = UUID.randomUUID();
        OffsetDateTime exp = OffsetDateTime.now(java.time.ZoneOffset.UTC).plusDays(7).truncatedTo(java.time.temporal.ChronoUnit.MICROS);
        when(db.queryForObject(contains("SELECT EXISTS(SELECT 1 FROM companies"), eq(Boolean.class), eq(companyId)))
                .thenReturn(true);
        when(creditLedger.lockAndSyncAvailableCredits(companyId, adminUser.getId())).thenReturn(40);
        when(db.queryForList(contains("FROM recruiter_credit_transactions WHERE id=?"), eq(grantId)))
                .thenReturn(List.of());
        when(creditLedger.grantCredits(
                eq(grantId), eq(companyId), eq(adminUser.getId()), eq(60), eq("ADMIN_TEST_GRANT"), eq(exp), eq("Cấp credit kiểm thử")))
                .thenReturn(new RecruiterCreditLedgerService.BalanceTransition(40, 100));

        var grantResp = controller.credit(
                adminUser,
                companyId,
                new RecruiterServicesController.Credit(grantId, 60, "Cấp credit kiểm thử", null, exp));
        assertEquals(100, grantResp.getData().get("credits"));
        assertEquals(40, grantResp.getData().get("balanceBefore"));
        assertEquals("ADMIN_TEST_GRANT", grantResp.getData().get("transactionType"));
        verify(audit).log(eq(adminUser), eq("ADMIN_CREDIT_GRANT"), eq("COMPANY"), eq(companyId),
                eq("40"), eq("100"), eq("Cấp credit kiểm thử"), isNull(), isNull());

        // Reject PAYMENT_TOPUP via Admin endpoint
        CustomException topupEx = assertThrows(CustomException.class, () -> controller.credit(
                adminUser,
                companyId,
                new RecruiterServicesController.Credit(UUID.randomUUID(), 50, "Fake topup", "PAYMENT_TOPUP", null)));
        assertEquals(ErrorCode.VALIDATION_ERROR, topupEx.getErrorCode());

        // Revoke propagates negative balance / paid-balance protection
        UUID revokeId = UUID.randomUUID();
        when(db.queryForList(contains("FROM recruiter_credit_transactions WHERE id=?"), eq(revokeId)))
                .thenReturn(List.of());
        when(creditLedger.revokePromotionalCredits(
                eq(revokeId), eq(companyId), eq(adminUser.getId()), eq(-50), eq("Thu hồi vượt số dư")))
                .thenThrow(new CustomException(ErrorCode.VALIDATION_ERROR, "Số dư credit không đủ để thu hồi (không cho phép số dư âm)."));
        CustomException negEx = assertThrows(CustomException.class, () -> controller.credit(
                adminUser,
                companyId,
                new RecruiterServicesController.Credit(revokeId, -50, "Thu hồi vượt số dư", "ADMIN_REVOKE", null)));
        assertEquals(ErrorCode.VALIDATION_ERROR, negEx.getErrorCode());
    }

    @Test
    void adminRetryAfterExpirationReturnsOriginalResponseAndRejectsChangedPayload() {
        UUID requestId = UUID.randomUUID();
        OffsetDateTime expired = OffsetDateTime.now(java.time.ZoneOffset.UTC).minusDays(1)
                .truncatedTo(java.time.temporal.ChronoUnit.MICROS);
        when(db.queryForObject(contains("SELECT EXISTS(SELECT 1 FROM companies"), eq(Boolean.class), eq(companyId)))
                .thenReturn(true);
        when(db.queryForList(contains("FROM recruiter_credit_transactions WHERE id=?"), eq(requestId)))
                .thenReturn(List.of(Map.of("company_id", companyId, "delta", 20,
                        "transaction_type", "ADMIN_TEST_GRANT", "reason", "Grant",
                        "balance_before", 30, "balance_after", 50,
                        "expires_at", Timestamp.from(expired.toInstant()))));

        var replay = controller.credit(adminUser, companyId,
                new RecruiterServicesController.Credit(requestId, 20, "Grant", null, expired));
        assertEquals(Map.of("id", requestId, "companyId", companyId, "delta", 20,
                "credits", 50, "balanceBefore", 30, "balanceAfter", 50,
                "transactionType", "ADMIN_TEST_GRANT", "expiresAt", expired), replay.getData());
        assertThrows(CustomException.class, () -> controller.credit(adminUser, companyId,
                new RecruiterServicesController.Credit(requestId, 20, "Changed", null, expired)));
        assertThrows(CustomException.class, () -> controller.credit(adminUser, companyId,
                new RecruiterServicesController.Credit(requestId, 20, "Grant", null, expired.plusHours(1))));
        verifyNoInteractions(audit);
        verify(creditLedger, never()).grantCredits(any(), any(), any(), anyInt(), any(), any(), any());
    }

    @Test
    void adminGetCreditsReturnsCompanyWalletAndTransactions() {
        when(db.queryForList(contains("SELECT id, name, recruiter_plan"), eq(companyId)))
                .thenReturn(List.of(Map.of(
                        "id", companyId,
                        "name", "Verified Co",
                        "recruiter_plan", "STANDARD",
                        "extra_cv_views", 20)));
        when(creditLedger.readSummary(companyId))
                .thenReturn(new RecruiterCreditLedgerService.WalletSummary(80, 10, null));
        when(db.queryForList(contains("FROM recruiter_credit_transactions WHERE company_id=?"), eq(companyId)))
                .thenReturn(List.of());

        var resp = controller.adminCompanyCredits(companyId);
        assertEquals(80, resp.getData().get("credits"));
        assertEquals(10, resp.getData().get("expiredPendingCredits"));
        assertEquals("STANDARD", resp.getData().get("recruiterPlan"));
    }
}
