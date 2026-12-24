package com.platform.recruitment.auth;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class AuthRateLimiterCapacityTest {
    @Test void activeLimitsSurviveCapacityOverflow() {
        var limiter = new AuthRateLimiter(System::currentTimeMillis, 1, 1);
        limiter.checkAllowed("login", "first", 1, Duration.ofMinutes(5));
        limiter.checkAllowed("login", "second", 1, Duration.ofMinutes(5));
        assertRateLimited(() -> limiter.checkAllowed("login", "first", 1, Duration.ofMinutes(5)));
        assertRateLimited(() -> limiter.checkAllowed("login", "third", 1, Duration.ofMinutes(5)));
    }

    @Test void expiredEntriesAreReclaimedWithoutResettingLiveEntries() {
        var now = new AtomicLong(1_000_000);
        var limiter = new AuthRateLimiter(now::get, 1, 1);
        limiter.checkAllowed("login", "live", 1, Duration.ofMinutes(5));
        now.addAndGet(Duration.ofMinutes(5).toMillis() + 1);
        assertDoesNotThrow(() -> limiter.checkAllowed("login", "new", 1, Duration.ofMinutes(5)));
    }

    @Test void concurrentReservationsNeverExceedWindowLimit() throws Exception {
        var limiter = new AuthRateLimiter(System::currentTimeMillis, 1, 1);
        int requests = 24;
        var ready = new CountDownLatch(requests);
        var start = new CountDownLatch(1);
        var allowed = new AtomicInteger();
        try (var executor = Executors.newFixedThreadPool(requests)) {
            for (int i = 0; i < requests; i++) executor.submit(() -> {
                ready.countDown();
                try {
                    start.await();
                    limiter.checkAllowed("login", "same-key", 10, Duration.ofMinutes(5));
                    allowed.incrementAndGet();
                } catch (CustomException ex) {
                    assertEquals(ErrorCode.RATE_LIMIT_EXCEEDED, ex.getErrorCode());
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    fail(ex);
                }
            });
            ready.await();
            start.countDown();
        }
        assertEquals(10, allowed.get());
    }

    private static void assertRateLimited(org.junit.jupiter.api.function.Executable action) {
        var error = assertThrows(CustomException.class, action);
        assertEquals(ErrorCode.RATE_LIMIT_EXCEEDED, error.getErrorCode());
    }
}
