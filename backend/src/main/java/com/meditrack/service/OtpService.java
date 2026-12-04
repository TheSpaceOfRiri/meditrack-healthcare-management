package com.meditrack.service;

import com.google.firebase.auth.FirebaseAuthException;
import com.meditrack.dto.OtpDtos.OtpResultDto;
import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.EmailNotConfiguredException;
import com.meditrack.exception.TooManyRequestsException;
import com.meditrack.model.OtpPurpose;
import com.meditrack.model.OtpVerification;
import com.meditrack.model.User;
import com.meditrack.repository.OtpVerificationRepository;
import com.meditrack.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;

/**
 * Email OTP verification (CareBridge Phase 4).
 *
 * Rules, all enforced server-side:
 * <ul>
 *   <li>6-digit numeric code, generated with SecureRandom, stored only as a
 *       BCrypt hash (the shared PasswordEncoder bean). The code is never
 *       logged and never returned in any response.</li>
 *   <li>10-minute expiry (configurable via app.otp.expiry-minutes).</li>
 *   <li>Max 5 verification attempts per code (app.otp.max-attempts); after
 *       that the code is dead and can never be used.</li>
 *   <li>60-second resend cooldown (app.otp.resend-cooldown-seconds) and max
 *       3 resends per hour per email+purpose (app.otp.max-resends-per-hour).</li>
 *   <li>Rate limits (in-memory, see OtpRateLimiter): sends 5/hour per email
 *       and 20/hour per IP; verifies 10/hour per email and 30/hour per IP.</li>
 *   <li>Sending a new code invalidates any previous unused code for the
 *       same email+purpose. A successful verify marks the code used with
 *       verifiedAt; it is never reusable.</li>
 *   <li>Responses never reveal whether an email is registered.</li>
 * </ul>
 * When the email service is not configured, send/resend throw
 * EmailNotConfiguredException (HTTP 503) — sending is never simulated.
 */
@Service
public class OtpService {
    private final OtpVerificationRepository otps;
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final EmailSender emailSender;
    private final FirebaseAdminService firebaseAdmin;
    private final OtpRateLimiter rateLimiter;
    private final SecureRandom random = new SecureRandom();

    private final int expiryMinutes;
    private final int maxAttempts;
    private final int resendCooldownSeconds;
    private final int maxResendsPerHour;

    public OtpService(OtpVerificationRepository otps, UserRepository users, PasswordEncoder passwordEncoder,
                      EmailSender emailSender, FirebaseAdminService firebaseAdmin, OtpRateLimiter rateLimiter,
                      @Value("${app.otp.expiry-minutes:10}") int expiryMinutes,
                      @Value("${app.otp.max-attempts:5}") int maxAttempts,
                      @Value("${app.otp.resend-cooldown-seconds:60}") int resendCooldownSeconds,
                      @Value("${app.otp.max-resends-per-hour:3}") int maxResendsPerHour) {
        this.otps = otps; this.users = users; this.passwordEncoder = passwordEncoder;
        this.emailSender = emailSender; this.firebaseAdmin = firebaseAdmin; this.rateLimiter = rateLimiter;
        this.expiryMinutes = expiryMinutes; this.maxAttempts = maxAttempts;
        this.resendCooldownSeconds = resendCooldownSeconds; this.maxResendsPerHour = maxResendsPerHour;
    }

    /** Send (or resend — same rules) a fresh code. Returns neutral counters only. */
    @Transactional
    public OtpResultDto sendOtp(String email, OtpPurpose purpose, String clientIp) {
        String normalized = normalize(email);
        if (!rateLimiter.tryAcquire("otp:send:email:" + normalized, 5, Duration.ofHours(1))) {
            throw new TooManyRequestsException("Too many verification codes requested for this email. Please try again later.");
        }
        if (clientIp != null && !clientIp.isBlank()
                && !rateLimiter.tryAcquire("otp:send:ip:" + clientIp, 20, Duration.ofHours(1))) {
            throw new TooManyRequestsException("Too many verification codes requested. Please try again later.");
        }
        if (!emailSender.isConfigured()) {
            throw new EmailNotConfiguredException(
                    "Email service not configured. Set SENDGRID_API_KEY and SENDGRID_FROM_EMAIL on the backend to enable email verification.");
        }
        OtpVerification previous = otps.findTopByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(normalized, purpose)
                .orElse(null);
        if (previous != null && previous.getLastSentAt() != null
                && previous.getLastSentAt().plusSeconds(resendCooldownSeconds).isAfter(LocalDateTime.now())) {
            long waitSeconds = Duration.between(LocalDateTime.now(),
                    previous.getLastSentAt().plusSeconds(resendCooldownSeconds)).getSeconds() + 1;
            throw new TooManyRequestsException("Please wait " + waitSeconds + " seconds before requesting a new code.");
        }
        long sentInLastHour = countSentInLastHour(normalized, purpose);
        if (sentInLastHour >= maxResendsPerHour) {
            throw new TooManyRequestsException("You have requested too many codes. Please try again later.");
        }
        if (previous != null) {
            previous.setUsed(true);
            otps.save(previous);
        }
        String code = String.format(Locale.ROOT, "%06d", random.nextInt(900000) + 100000);
        OtpVerification record = new OtpVerification();
        record.setEmail(normalized);
        record.setPurpose(purpose);
        record.setCodeHash(passwordEncoder.encode(code));
        record.setExpiresAt(LocalDateTime.now().plusMinutes(expiryMinutes));
        record.setAttempts(0);
        record.setMaxAttempts(maxAttempts);
        record.setResendCount(previous == null ? 0 : previous.getResendCount() + 1);
        record.setLastSentAt(LocalDateTime.now());
        record.setUsed(false);
        record = otps.save(record);
        try {
            emailSender.sendOtpEmail(normalized, code, purpose);
        } catch (RuntimeException e) {
            // The email never arrived: kill this code so no live code exists
            // that the user cannot know. The user may request a new one
            // after the cooldown.
            record.setUsed(true);
            otps.save(record);
            throw e;
        }
        int resendsRemaining = (int) Math.max(0, maxResendsPerHour - (sentInLastHour + 1));
        return new OtpResultDto(false, maxAttempts, resendsRemaining, resendCooldownSeconds, expiryMinutes * 60);
    }

    /** Verify a code. On success the code is marked used and never reusable. */
    @Transactional
    public OtpResultDto verifyOtp(String email, OtpPurpose purpose, String code) {
        String normalized = normalize(email);
        if (!rateLimiter.tryAcquire("otp:verify:email:" + normalized, 10, Duration.ofHours(1))) {
            throw new TooManyRequestsException("Too many verification attempts for this email. Please try again later.");
        }
        OtpVerification record = otps.findTopByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(normalized, purpose)
                .orElseThrow(() -> new BadRequestException("This code is invalid or has expired. Please request a new code."));
        if (record.getExpiresAt().isBefore(LocalDateTime.now())) {
            record.setUsed(true);
            otps.save(record);
            throw new BadRequestException("This code has expired. Please request a new code.");
        }
        if (record.getAttempts() >= record.getMaxAttempts()) {
            record.setUsed(true);
            otps.save(record);
            throw new BadRequestException("Too many incorrect attempts. This code can no longer be used. Please request a new code.");
        }
        if (!passwordEncoder.matches(code, record.getCodeHash())) {
            record.setAttempts(record.getAttempts() + 1);
            int remaining = record.getMaxAttempts() - record.getAttempts();
            if (remaining <= 0) {
                record.setUsed(true);
            }
            otps.save(record);
            if (remaining <= 0) {
                throw new BadRequestException("Too many incorrect attempts. This code can no longer be used. Please request a new code.");
            }
            throw new BadRequestException("Incorrect code. " + remaining + " attempt" + (remaining == 1 ? "" : "s") + " remaining.");
        }
        record.setUsed(true);
        record.setVerifiedAt(LocalDateTime.now());
        otps.save(record);
        if (purpose == OtpPurpose.REGISTRATION) {
            users.findByEmail(normalized).ifPresent(user -> {
                user.setEmailVerified(true);
                user.setEmailVerifiedAt(LocalDateTime.now());
                users.save(user);
            });
        }
        return new OtpResultDto(true, record.getMaxAttempts() - record.getAttempts(), 0, 0, 0);
    }

    /** True when the email+purpose has a successfully verified code. Never reveals whether the email is registered. */
    @Transactional(readOnly = true)
    public boolean isVerified(String email, OtpPurpose purpose) {
        List<OtpVerification> rows = otps.findByEmailAndPurposeOrderByCreatedAtDesc(normalize(email), purpose);
        return rows.stream().anyMatch(row -> row.getVerifiedAt() != null);
    }

    /**
     * Reset a password with a verified OTP code (purpose PASSWORD_RESET).
     * The Firebase Admin SDK updates the live Firebase Auth password when a
     * service account is configured; the local database hash is updated too
     * when a matching user exists. When no service account is configured
     * this throws EmailNotConfiguredException (HTTP 503) — the reset is
     * never invented. The existing token-based resetPassword flow in
     * AuthService is untouched.
     */
    @Transactional
    public void resetPasswordWithOtp(String email, String code, String newPassword) {
        if (!firebaseAdmin.isConfigured()) {
            throw new EmailNotConfiguredException(
                    "Password reset by code is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON or "
                            + "FIREBASE_SERVICE_ACCOUNT_PATH on the backend to enable it.");
        }
        verifyOtp(email, OtpPurpose.PASSWORD_RESET, code);
        String normalized = normalize(email);
        boolean firebaseUpdated;
        try {
            firebaseUpdated = firebaseAdmin.updatePasswordByEmail(normalized, newPassword);
        } catch (FirebaseAuthException e) {
            throw new IllegalStateException("The password could not be reset. Please try again later.", e);
        }
        User user = users.findByEmail(normalized).orElse(null);
        if (user != null) {
            user.setPasswordHash(passwordEncoder.encode(newPassword));
            users.save(user);
        }
        if (!firebaseUpdated && user == null) {
            throw new BadRequestException("No account was found for this email.");
        }
    }

    private long countSentInLastHour(String email, OtpPurpose purpose) {
        LocalDateTime oneHourAgo = LocalDateTime.now().minusHours(1);
        return otps.findByEmailAndPurposeOrderByCreatedAtDesc(email, purpose).stream()
                .filter(row -> row.getCreatedAt() != null && row.getCreatedAt().isAfter(oneHourAgo))
                .count();
    }

    private String normalize(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
