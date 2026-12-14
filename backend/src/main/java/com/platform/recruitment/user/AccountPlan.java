package com.platform.recruitment.user;

import java.time.Instant;

public enum AccountPlan {
    STANDARD(5),
    PRO(10);

    private final int maxCvLimit;

    AccountPlan(int maxCvLimit) {
        this.maxCvLimit = maxCvLimit;
    }

    public int getMaxCvLimit() {
        return maxCvLimit;
    }

    /** Single source of truth for effective Candidate plan (falls back to STANDARD when paid Pro expires). */
    public static AccountPlan resolveEffectivePlan(User user) {
        if (user == null) {
            return STANDARD;
        }
        return user.getAccountPlan();
    }

    public static boolean isExpiredPaidPro(User user, Instant now) {
        return user != null
                && user.getRole() == Role.CANDIDATE
                && user.getCandidateProUntil() != null
                && !user.getCandidateProUntil().isAfter(now);
    }
}
