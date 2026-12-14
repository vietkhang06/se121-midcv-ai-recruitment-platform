package com.platform.recruitment.product;

import com.platform.recruitment.common.CustomException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class RecruiterCreditLedgerUnitTest {

    private JdbcTemplate db;
    private RecruiterCreditLedgerService ledger;
    private UUID companyId;
    private UUID actorId;

    @BeforeEach
    void setUp() {
        db = mock(JdbcTemplate.class);
        ledger = new RecruiterCreditLedgerService(db);
        companyId = UUID.randomUUID();
        actorId = UUID.randomUUID();
    }

    @Test
    void expiredPromotionalLotIsZeroedAndCannotBeSpent() {
        UUID expiredLotId = UUID.randomUUID();
        when(db.queryForObject(contains("SELECT credits FROM recruiter_wallets"), eq(Integer.class), eq(companyId)))
                .thenReturn(50);
        when(db.queryForList(contains("expires_at IS NOT NULL AND expires_at <= now()"), eq(companyId)))
                .thenReturn(List.of(Map.of("id", expiredLotId, "remaining_amount", 50)));
        when(db.queryForObject(contains("SELECT coalesce(sum(remaining_amount), 0)"), eq(Integer.class), eq(companyId)))
                .thenReturn(0);
        when(db.queryForObject(contains("SELECT count(*) FROM recruiter_credit_lots"), eq(Integer.class), eq(companyId)))
                .thenReturn(1);

        CustomException ex = assertThrows(CustomException.class, () ->
                ledger.consumeCreditsFefo(UUID.randomUUID(), companyId, actorId, 20, "STANDARD_EXTRA", UUID.randomUUID(), "Mua gói"));
        assertTrue(ex.getMessage().contains("Không đủ credit khả dụng"));
        verify(db).update(contains("UPDATE recruiter_credit_lots SET remaining_amount=0"), eq(expiredLotId));
        verify(db).update(contains("INSERT INTO recruiter_credit_transactions"), any(), eq(companyId), eq(actorId),
                eq(-50), eq(50), eq(0), eq("CREDIT_EXPIRED"), any());
    }

    @Test
    void adminRevokeCannotConsumePaidTopupLots() {
        when(db.queryForObject(contains("SELECT credits FROM recruiter_wallets"), eq(Integer.class), eq(companyId)))
                .thenReturn(100);
        when(db.queryForList(contains("expires_at IS NOT NULL AND expires_at <= now()"), eq(companyId)))
                .thenReturn(List.of());
        when(db.queryForObject(contains("SELECT coalesce(sum(remaining_amount), 0)"), eq(Integer.class), eq(companyId)))
                .thenReturn(100);
        when(db.queryForObject(contains("SELECT count(*) FROM recruiter_credit_lots"), eq(Integer.class), eq(companyId)))
                .thenReturn(2);
        // Only 20 credits came from promotional/admin grant; remaining 80 are PAYMENT_TOPUP
        when(db.queryForList(contains("lot_type <> 'PAYMENT_TOPUP'"), eq(companyId)))
                .thenReturn(List.of(Map.of("id", UUID.randomUUID(), "remaining_amount", 20)));

        CustomException ex = assertThrows(CustomException.class, () ->
                ledger.revokePromotionalCredits(UUID.randomUUID(), companyId, actorId, -50, "Thu hồi test"));
        assertTrue(ex.getMessage().contains("không được thu hồi số dư đã thanh toán"));
    }

    @Test
    void consumeCreditsFefoConsumesExpiringLotFirst() {
        UUID expiringLot = UUID.randomUUID();
        UUID nonExpiringLot = UUID.randomUUID();
        when(db.queryForObject(contains("SELECT credits FROM recruiter_wallets"), eq(Integer.class), eq(companyId)))
                .thenReturn(70);
        when(db.queryForList(contains("expires_at IS NOT NULL AND expires_at <= now()"), eq(companyId)))
                .thenReturn(List.of());
        when(db.queryForObject(contains("SELECT coalesce(sum(remaining_amount), 0)"), eq(Integer.class), eq(companyId)))
                .thenReturn(70);
        when(db.queryForObject(contains("SELECT count(*) FROM recruiter_credit_lots"), eq(Integer.class), eq(companyId)))
                .thenReturn(2);
        when(db.queryForList(contains("ORDER BY expires_at ASC NULLS LAST"), eq(companyId)))
                .thenReturn(List.of(
                        Map.of("id", expiringLot, "remaining_amount", 30),
                        Map.of("id", nonExpiringLot, "remaining_amount", 40)));

        var tx = ledger.consumeCreditsFefo(
                UUID.randomUUID(), companyId, actorId, 50, "MID_ECO_PLUS", UUID.randomUUID(), "Mua gói");
        assertEquals(70, tx.balanceBefore());
        assertEquals(20, tx.balanceAfter());
        verify(db).update(contains("UPDATE recruiter_credit_lots SET remaining_amount=?"), eq(0), eq(expiringLot));
        verify(db).update(contains("UPDATE recruiter_credit_lots SET remaining_amount=?"), eq(20), eq(nonExpiringLot));
    }
}
