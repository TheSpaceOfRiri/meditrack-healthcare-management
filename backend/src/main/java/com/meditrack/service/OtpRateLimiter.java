package com.meditrack.service;

import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Small in-memory rate limiter for the OTP endpoints (per email and per IP).
 * A fixed window of timestamps is kept per key; a request is allowed only
 * while fewer than {@code maxAttempts} timestamps fall inside the window.
 * This is deliberately simple: limits are per application instance and
 * reset on restart. A distributed deployment would need a shared store
 * (for example Redis) instead — see docs/OTP_SETUP.md.
 */
@Component
public class OtpRateLimiter {
    private final ConcurrentHashMap<String, ArrayDeque<Long>> attempts = new ConcurrentHashMap<>();

    /** Returns true when the call is within the limit (and records it); false when the limit is hit. */
    public synchronized boolean tryAcquire(String key, int maxAttempts, Duration window) {
        long now = System.currentTimeMillis();
        ArrayDeque<Long> times = attempts.computeIfAbsent(key, k -> new ArrayDeque<>());
        while (!times.isEmpty() && times.peekFirst() < now - window.toMillis()) {
            times.pollFirst();
        }
        if (times.size() >= maxAttempts) {
            return false;
        }
        times.addLast(now);
        return true;
    }
}
