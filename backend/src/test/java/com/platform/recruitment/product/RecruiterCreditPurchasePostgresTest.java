package com.platform.recruitment.product;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.company.Company;
import com.platform.recruitment.company.CompanyOperationalStatus;
import com.platform.recruitment.company.CompanyService;
import com.platform.recruitment.company.CompanyVerification;
import com.platform.recruitment.user.Role;
import com.platform.recruitment.user.User;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.postgresql.ds.PGSimpleDataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfEnvironmentVariable(named = "MIDCV_DISPOSABLE_CREDIT_TEST", matches = "true")
class RecruiterCreditPurchasePostgresTest {
    @Test
    void concurrentRetriesReuseOriginalEntitlementsAndRespectWalletAndCompanyBoundaries() throws Exception {
        var ds = new PGSimpleDataSource();
        ds.setURL(System.getenv("DATABASE_URL"));
        ds.setUser(System.getenv("DATABASE_USERNAME"));
        ds.setPassword(System.getenv("DATABASE_PASSWORD"));
        Flyway.configure().dataSource(ds).load().migrate();
        var db = new JdbcTemplate(ds);
        var tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
        var ledger = new RecruiterCreditLedgerService(db);
        var companies = mock(CompanyService.class);
        var controller = new RecruiterServicesController(db, companies);
        controller.setCreditLedger(ledger);
        UUID actorId = UUID.randomUUID();
        UUID companyId = UUID.randomUUID();
        UUID jobId = UUID.randomUUID();
        UUID firstLot = UUID.randomUUID();
        UUID paidLot = UUID.randomUUID();
        var user = User.builder().email(actorId + "@example.test").role(Role.HR).build();
        user.setId(actorId);
        var company = Company.builder().name("Concurrent purchase fixture")
                .verificationStatus(CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE).build();
        company.setId(companyId);
        when(companies.getCompanyEntity(user)).thenReturn(company);
        db.update("INSERT INTO users(id,email,password_hash,role) VALUES (?,?,?,'HR')",
                actorId, user.getEmail(), "non-login-fixture");
        db.update("INSERT INTO companies(id,name,verification_status,operational_status) "
                + "VALUES (?,?,'VERIFIED','ACTIVE')", companyId, company.getName());
        db.update("INSERT INTO jobs(id,company_id,title,industry,seniority,description,status) "
                + "VALUES (?,?,'Concurrency','IND_TECH','JUNIOR','Java','PUBLISHED')", jobId, companyId);
        tx.executeWithoutResult(status -> {
            ledger.grantCredits(firstLot, companyId, actorId, 15, "ADMIN_TEST_GRANT",
                    java.time.OffsetDateTime.now().plusDays(1), "Test promotion");
            ledger.grantCredits(paidLot, companyId, actorId, 15, "PAYMENT_TOPUP", null, "Test paid balance");
        });
        var request = new RecruiterServicesController.Purchase(UUID.randomUUID(), "STANDARD_EXTRA", jobId);
        var start = new CountDownLatch(1);
        Callable<Map<String, Object>> purchase = () -> {
            assertTrue(start.await(10, TimeUnit.SECONDS));
            return tx.execute(status -> controller.buy(user, request).getData());
        };
        Map<String, Object> original;
        try (var pool = Executors.newFixedThreadPool(2)) {
            var left = pool.submit(purchase);
            var right = pool.submit(purchase);
            start.countDown();
            original = left.get(15, TimeUnit.SECONDS);
            assertEquals(original, right.get(15, TimeUnit.SECONDS));
        }
        assertEquals(30, original.get("balanceBefore"));
        assertEquals(10, original.get("balanceAfter"));
        assertNotNull(original.get("promotedUntil"));
        assertNotNull(original.get("aiScreeningUntil"));
        db.update("UPDATE jobs SET promoted_until=promoted_until+interval '1 day', "
                + "ai_screening_until=ai_screening_until+interval '1 day' WHERE id=?", jobId);
        assertEquals(original, tx.execute(status -> controller.buy(user, request).getData()));

        var distinct = new RecruiterServicesController.Purchase(UUID.randomUUID(), "STANDARD_EXTRA", jobId);
        assertThrows(CustomException.class, () -> tx.execute(status -> controller.buy(user, distinct)));
        assertEquals(0, db.queryForObject("SELECT count(*) FROM recruiter_credit_transactions WHERE id=?",
                Integer.class, distinct.requestId()));

        UUID otherCompanyId = UUID.randomUUID();
        var otherCompany = Company.builder().name("Other company")
                .verificationStatus(CompanyVerification.VERIFIED)
                .operationalStatus(CompanyOperationalStatus.ACTIVE).build();
        otherCompany.setId(otherCompanyId);
        db.update("INSERT INTO companies(id,name,verification_status,operational_status) "
                + "VALUES (?,?,'VERIFIED','ACTIVE')", otherCompanyId, otherCompany.getName());
        when(companies.getCompanyEntity(user)).thenReturn(otherCompany);
        assertThrows(CustomException.class, () -> tx.execute(status -> controller.buy(user, request)));
        assertThrows(CustomException.class, () -> tx.execute(status -> controller.buy(user, distinct)));
        assertEquals(0, db.queryForObject("SELECT count(*) FROM recruiter_credit_transactions WHERE company_id=?",
                Integer.class, otherCompanyId));
        int views = db.queryForObject("SELECT extra_cv_views FROM companies WHERE id=?", Integer.class, companyId);
        assertEquals(db.queryForObject("SELECT cv_views FROM recruiter_service_packages WHERE code='STANDARD_EXTRA'",
                Integer.class), views);
        assertEquals(10, db.queryForObject("SELECT credits FROM recruiter_wallets WHERE company_id=?",
                Integer.class, companyId));
        assertEquals(1, db.queryForObject("SELECT count(*) FROM recruiter_credit_transactions "
                + "WHERE company_id=? AND transaction_type='JD_SERVICE_PURCHASE'", Integer.class, companyId));
        assertEquals(0, db.queryForObject("SELECT remaining_amount FROM recruiter_credit_lots WHERE source_tx_id=?",
                Integer.class, firstLot));
        assertEquals(10, db.queryForObject("SELECT remaining_amount FROM recruiter_credit_lots WHERE source_tx_id=?",
                Integer.class, paidLot));
        assertThrows(CustomException.class, () -> tx.execute(status ->
                ledger.revokePromotionalCredits(UUID.randomUUID(), companyId, actorId, -1, "Test paid protection")));
        when(companies.getCompanyEntity(user)).thenReturn(company);
        db.update("UPDATE recruiter_credit_transactions SET purchase_promoted_until=NULL, "
                + "purchase_ai_screening_until=NULL WHERE id=?", request.requestId());
        var legacyReplay = tx.execute(status -> controller.buy(user, request).getData());
        assertEquals(original.keySet(), legacyReplay.keySet());
        assertNull(legacyReplay.get("promotedUntil"));
        assertNull(legacyReplay.get("aiScreeningUntil"));
        assertEquals(10, legacyReplay.get("credits"));

        tx.executeWithoutResult(status -> ledger.grantCredits(UUID.randomUUID(), companyId, actorId,
                20, "ADMIN_TEST_GRANT", null, "Credits for distinct requests"));
        var race = new CountDownLatch(1);
        Callable<Boolean> distinctPurchase = () -> {
            assertTrue(race.await(10, TimeUnit.SECONDS));
            try {
                tx.execute(status -> controller.buy(user, new RecruiterServicesController.Purchase(
                        UUID.randomUUID(), "STANDARD_EXTRA", jobId)));
                return true;
            } catch (CustomException ex) {
                return false;
            }
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var left = pool.submit(distinctPurchase);
            var right = pool.submit(distinctPurchase);
            race.countDown();
            assertNotEquals(left.get(15, TimeUnit.SECONDS), right.get(15, TimeUnit.SECONDS));
        }
        assertEquals(10, db.queryForObject("SELECT credits FROM recruiter_wallets WHERE company_id=?",
                Integer.class, companyId));
        assertEquals(2, db.queryForObject("SELECT count(*) FROM recruiter_credit_transactions "
                + "WHERE company_id=? AND transaction_type='JD_SERVICE_PURCHASE'", Integer.class, companyId));


    }
}
