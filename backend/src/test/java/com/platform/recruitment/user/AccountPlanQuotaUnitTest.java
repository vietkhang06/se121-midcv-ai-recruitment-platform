package com.platform.recruitment.user;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;

class AccountPlanQuotaUnitTest {

    @Test
    void authoritativeQuotaLimitsAreFiveAndTen() {
        assertEquals(5, AccountPlan.STANDARD.getMaxCvLimit());
        assertEquals(10, AccountPlan.PRO.getMaxCvLimit());
    }

    @Test
    void expiredPaidProFallsBackToStandard_whileLegacyAdminGrantRemainsPro() {
        Instant now = Instant.now();

        User expiredPaid = User.builder()
                .role(Role.CANDIDATE)
                .accountPlan(AccountPlan.PRO)
                .candidateProUntil(now.minusSeconds(30))
                .build();
        assertTrue(AccountPlan.isExpiredPaidPro(expiredPaid, now));
        assertEquals(AccountPlan.STANDARD, AccountPlan.resolveEffectivePlan(expiredPaid));
        assertEquals(5, AccountPlan.resolveEffectivePlan(expiredPaid).getMaxCvLimit());

        User activePaid = User.builder()
                .role(Role.CANDIDATE)
                .accountPlan(AccountPlan.PRO)
                .candidateProUntil(now.plusSeconds(3600))
                .build();
        assertFalse(AccountPlan.isExpiredPaidPro(activePaid, now));
        assertEquals(AccountPlan.PRO, AccountPlan.resolveEffectivePlan(activePaid));
        assertEquals(10, AccountPlan.resolveEffectivePlan(activePaid).getMaxCvLimit());

        User legacyAdminGrant = User.builder()
                .role(Role.CANDIDATE)
                .accountPlan(AccountPlan.PRO)
                .candidateProUntil(null)
                .build();
        assertFalse(AccountPlan.isExpiredPaidPro(legacyAdminGrant, now));
        assertEquals(AccountPlan.PRO, AccountPlan.resolveEffectivePlan(legacyAdminGrant));
    }
}
