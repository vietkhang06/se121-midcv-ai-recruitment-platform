package com.platform.recruitment.auth;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import com.platform.recruitment.config.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class SecurityHardeningAcceptanceTest {

    private final PasswordEncoder passwordEncoder = new SecurityConfig(null).passwordEncoder();

    @Test
    void secT01_validVietnameseAndInternationalNamesAreAcceptedAndNormalized() {
        assertEquals("Nguyễn Văn An", InputSecurityValidator.normalizeAndValidateFullName("  Nguyễn   Văn   An "));
        assertEquals("Patrick O'Connor", InputSecurityValidator.normalizeAndValidateFullName("Patrick O'Connor"));
        assertEquals("Jean-Luc Picard", InputSecurityValidator.normalizeAndValidateFullName("Jean-Luc Picard"));
        // Decomposed NFD input normalizes to NFC
        String nfd = "Nguye\u0302\u0303n Va\u0306n An";
        assertEquals("Nguyễn Văn An", InputSecurityValidator.normalizeAndValidateFullName(nfd));
    }

    @Test
    void secT02_invalidNamesDigitsEmojiControlCharsAreRejectedWithoutStripping() {
        assertThrows(CustomException.class, () -> InputSecurityValidator.normalizeAndValidateFullName("Nguyen Van 123"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.normalizeAndValidateFullName("An 😀"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.normalizeAndValidateFullName("A"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.normalizeAndValidateFullName("An\u0000Binh"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.normalizeAndValidateFullName("'; DROP TABLE users;--"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.normalizeAndValidateFullName("---'''"));
    }

    @Test
    void secT03_ageAndTargetIndustriesAreStrictlyValidated() {
        assertEquals(16, InputSecurityValidator.validateAge(16));
        assertEquals(100, InputSecurityValidator.validateAge(100));
        assertNull(InputSecurityValidator.validateAge(null));
        assertThrows(CustomException.class, () -> InputSecurityValidator.validateAge(15));
        assertThrows(CustomException.class, () -> InputSecurityValidator.validateAge(101));
        assertThrows(CustomException.class, () -> InputSecurityValidator.validateAge(-5));

        List<String> valid = InputSecurityValidator.normalizeAndValidateIndustries(null, List.of("IND_TECH", "IND_DATA_AI", "IND_FINANCE"));
        assertEquals(3, valid.size());
        assertThrows(CustomException.class, () ->
                InputSecurityValidator.normalizeAndValidateIndustries(null, List.of("IND_TECH", "IND_DATA_AI", "IND_FINANCE", "IND_HR")));
        assertThrows(CustomException.class, () ->
                InputSecurityValidator.normalizeAndValidateIndustries(null, List.of("IND_TECH", "ind_tech")));
        assertThrows(CustomException.class, () ->
                InputSecurityValidator.normalizeAndValidateIndustries(null, List.of("UNKNOWN_INDUSTRY_XYZ")));
    }

    @Test
    void secT04AndT05_longUnicodePasswordsSupportedWithoutTruncationAndLegacyHashesCompatible() {
        // Reject < 15 chars and common passwords
        assertThrows(CustomException.class, () -> InputSecurityValidator.validateNewPassword("Short123!", "u@test.com", "User Name"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.validateNewPassword("password123456", "u@test.com", "User Name"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.validateNewPassword("aaaaaaaaaaaaaaa", "u@test.com", "User Name"));

        // Accept >= 64 char Unicode passphrase with spaces
        String longUnicode = "Mật khẩu dài bảo mật trên sáu mươi bốn ký tự của Nguyễn Văn An 2026!";
        assertTrue(longUnicode.length() > 64);
        assertDoesNotThrow(() -> InputSecurityValidator.validateNewPassword(longUnicode, "other@test.com", "Tran Binh"));

        // Verify SHA256-BCrypt does NOT silently truncate after 72 bytes
        String hash = passwordEncoder.encode(longUnicode);
        assertTrue(hash.startsWith("{sha256-bcrypt}"));
        assertTrue(passwordEncoder.matches(longUnicode, hash));
        assertFalse(passwordEncoder.matches(longUnicode + "X", hash));

        // Legacy raw BCrypt hashes remain valid and trigger upgradeEncoding=true
        String legacyHash = new BCryptPasswordEncoder(10).encode("legacyPassword123");
        assertTrue(passwordEncoder.matches("legacyPassword123", legacyHash));
        assertTrue(passwordEncoder.upgradeEncoding(legacyHash));
        assertFalse(passwordEncoder.upgradeEncoding(hash));
    }

    @Test
    void secT08_rateLimiterBlocksAbuseTemporarilyWithoutPermanentLockout() {
        AuthRateLimiter limiter = new AuthRateLimiter();
        for (int i = 0; i < 3; i++) {
            limiter.checkAllowed("login-test", "127.0.0.1:user@test.com", 3, Duration.ofMinutes(5));
        }
        CustomException ex = assertThrows(CustomException.class, () ->
                limiter.checkAllowed("login-test", "127.0.0.1:user@test.com", 3, Duration.ofMinutes(5)));
        assertEquals(ErrorCode.RATE_LIMIT_EXCEEDED, ex.getErrorCode());

        limiter.reset("login-test", "127.0.0.1:user@test.com");
        assertDoesNotThrow(() -> limiter.checkAllowed("login-test", "127.0.0.1:user@test.com", 3, Duration.ofMinutes(5)));
    }

    @Test
    void secT08_concurrentLoginReservationsCannotExceedConfiguredWindowLimit() throws Exception {
        AuthRateLimiter limiter = new AuthRateLimiter();
        int requests = 24;
        var ready = new CountDownLatch(requests);
        var start = new CountDownLatch(1);
        var allowed = new AtomicInteger();
        try (var executor = Executors.newFixedThreadPool(requests)) {
            for (int i = 0; i < requests; i++) {
                executor.submit(() -> {
                    ready.countDown();
                    try {
                        start.await();
                        limiter.checkAllowed("login-attempt", "synthetic-ip:synthetic-user", 10, Duration.ofMinutes(5));
                        allowed.incrementAndGet();
                    } catch (CustomException expected) {
                        assertEquals(ErrorCode.RATE_LIMIT_EXCEEDED, expected.getErrorCode());
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        fail(interrupted);
                    }
                });
            }
            ready.await();
            start.countDown();
        }
        assertEquals(10, allowed.get());
    }

    @Test
    void secT19_githubUrlSanitizerBlocksNonGithubDestinations() {
        assertEquals("https://github.com/vietkhang06", InputSecurityValidator.sanitizeGithubUrlOrHandle("vietkhang06"));
        assertEquals("https://github.com/vietkhang06", InputSecurityValidator.sanitizeGithubUrlOrHandle("https://github.com/vietkhang06/repo"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.sanitizeGithubUrlOrHandle("http://169.254.169.254/latest/meta-data"));
        assertThrows(CustomException.class, () -> InputSecurityValidator.sanitizeGithubUrlOrHandle("../../admin"));
    }
}
