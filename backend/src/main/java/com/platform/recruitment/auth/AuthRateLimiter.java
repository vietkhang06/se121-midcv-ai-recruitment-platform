package com.platform.recruitment.auth;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.function.LongSupplier;

/** Bounded per-process sliding-window limiter. Overflow keys share stable hash buckets. */
@Component
public class AuthRateLimiter {
    private static final int MAX_TRACKED_KEYS = 10_000;
    private static final long MAX_RETENTION_MILLIS = Duration.ofMinutes(5).toMillis();
    private final Map<String, Bucket> buckets = new HashMap<>();
    private final LongSupplier clock;
    private final int maxExactKeys;
    private final int overflowBuckets;
    private long nextPruneAt;

    public AuthRateLimiter() { this(System::currentTimeMillis, MAX_TRACKED_KEYS - 256, 256); }

    AuthRateLimiter(LongSupplier clock) { this(clock, MAX_TRACKED_KEYS - 256, 256); }

    AuthRateLimiter(LongSupplier clock, int maxExactKeys, int overflowBuckets) {
        this.clock = clock;
        this.maxExactKeys = maxExactKeys;
        this.overflowBuckets = overflowBuckets;
    }

    public synchronized void checkAllowed(String scope, String key, int maxAttempts, Duration window) {
        long now = clock.getAsLong();
        maybePrune(now);
        String requested = key(scope, key);
        String bucketKey = selectBucket(requested);
        Bucket bucket = buckets.computeIfAbsent(bucketKey, ignored -> new Bucket());
        bucket.trim(now - window.toMillis());
        if (bucket.attempts.size() >= maxAttempts) throw limited();
        bucket.attempts.addLast(now);
        bucket.lastAttempt = now;
    }

    public synchronized boolean isBlocked(String scope, String key, int maxAttempts, Duration window) {
        long now = clock.getAsLong();
        maybePrune(now);
        Bucket bucket = buckets.get(selectExisting(key(scope, key)));
        if (bucket == null) return false;
        bucket.trim(now - window.toMillis());
        return bucket.attempts.size() >= maxAttempts;
    }

    public synchronized void recordFailure(String scope, String key, int maxAttempts, Duration window) {
        long now = clock.getAsLong();
        maybePrune(now);
        String bucketKey = selectBucket(key(scope, key));
        Bucket bucket = buckets.computeIfAbsent(bucketKey, ignored -> new Bucket());
        bucket.trim(now - window.toMillis());
        if (bucket.attempts.size() < maxAttempts) bucket.attempts.addLast(now);
        bucket.lastAttempt = now;
    }

    public synchronized void reset(String scope, String key) {
        if (key == null) return;
        String exact = key(scope, key);
        if (buckets.size() <= maxExactKeys && !exact.startsWith("overflow:")) buckets.remove(exact);
    }

    private String selectExisting(String requested) {
        if (buckets.containsKey(requested)) return requested;
        String overflowKey = overflow(requested);
        return buckets.containsKey(overflowKey) ? overflowKey : requested;
    }

    private String selectBucket(String requested) {
        if (buckets.containsKey(requested)) return requested;
        String overflowKey = overflow(requested);
        if (buckets.containsKey(overflowKey)) return overflowKey;
        return buckets.size() < maxExactKeys ? requested : overflowKey;
    }

    private String overflow(String requested) {
        return "overflow:" + Math.floorMod(requested.hashCode(), overflowBuckets);
    }

    private static String key(String scope, String key) { return scope + ":" + (key == null ? "anon" : key); }

    private void prune(long now) {
        Iterator<Map.Entry<String, Bucket>> iterator = buckets.entrySet().iterator();
        while (iterator.hasNext()) {
            Bucket bucket = iterator.next().getValue();
            bucket.trim(now - MAX_RETENTION_MILLIS);
            if (bucket.attempts.isEmpty() && now - bucket.lastAttempt >= MAX_RETENTION_MILLIS) iterator.remove();
        }
    }

    private void maybePrune(long now) {
        if (now >= nextPruneAt) {
            prune(now);
            nextPruneAt = now + Duration.ofMinutes(1).toMillis();
        }
    }

    private static CustomException limited() {
        return new CustomException(ErrorCode.RATE_LIMIT_EXCEEDED, "Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau ít phút.");
    }

    private static final class Bucket {
        private final ArrayDeque<Long> attempts = new ArrayDeque<>();
        private long lastAttempt;
        private void trim(long cutoff) { while (!attempts.isEmpty() && attempts.peekFirst() <= cutoff) attempts.removeFirst(); }
    }
}
