package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.OtpDtos.*;
import com.meditrack.model.OtpPurpose;
import com.meditrack.service.OtpService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Email OTP verification (CareBridge Phase 4). All endpoints are public —
 * they run before login — and rate-limited in OtpService. No response ever
 * contains the code. When the email service is not configured the send /
 * verify / resend endpoints answer 503; password reset by code also needs
 * the Firebase service account (503 without it). See docs/OTP_SETUP.md.
 */
@RestController
@RequestMapping("/api/auth")
@Tag(name = "OTP", description = "Email OTP verification")
public class OtpController {
    private final OtpService otps;

    public OtpController(OtpService otps) { this.otps = otps; }

    private String clientIp(HttpServletRequest req) {
        String forwarded = req.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return req.getRemoteAddr();
    }

    @PostMapping("/send-otp")
    @Operation(summary = "Send a 6-digit verification code (503 when the email service is not configured)")
    public ResponseEntity<ApiResponse<OtpResultDto>> sendOtp(@Valid @RequestBody SendOtpRequest req,
                                                             HttpServletRequest http) {
        return ResponseEntity.ok(ApiResponse.ok("A verification code has been sent to your email.",
                otps.sendOtp(req.email(), req.purpose(), clientIp(http))));
    }

    @PostMapping("/verify-otp")
    @Operation(summary = "Verify a 6-digit code")
    public ResponseEntity<ApiResponse<OtpResultDto>> verifyOtp(@Valid @RequestBody VerifyOtpRequest req,
                                                               HttpServletRequest http) {
        OtpResultDto result = otps.verifyOtp(req.email(), req.purpose(), req.code());
        String message = req.purpose() == OtpPurpose.PASSWORD_RESET
                ? "Code verified. You can now set a new password."
                : "Email verified.";
        return ResponseEntity.ok(ApiResponse.ok(message, result));
    }

    @PostMapping("/resend-otp")
    @Operation(summary = "Resend a verification code (60-second cooldown, max 3 per hour)")
    public ResponseEntity<ApiResponse<OtpResultDto>> resendOtp(@Valid @RequestBody ResendOtpRequest req,
                                                               HttpServletRequest http) {
        return ResponseEntity.ok(ApiResponse.ok("A new verification code has been sent to your email.",
                otps.sendOtp(req.email(), req.purpose(), clientIp(http))));
    }

    @PostMapping("/reset-password-with-otp")
    @Operation(summary = "Reset a password with a verified OTP code (503 when Firebase Admin is not configured)")
    public ResponseEntity<ApiResponse<String>> resetPasswordWithOtp(@Valid @RequestBody ResetPasswordWithOtpRequest req) {
        otps.resetPasswordWithOtp(req.email(), req.code(), req.newPassword());
        return ResponseEntity.ok(ApiResponse.ok("Your password has been reset. You can now log in.", null));
    }

    @GetMapping("/verification-status")
    @Operation(summary = "Whether an email has a verified OTP code (false for unknown and unverified emails alike)")
    public ResponseEntity<ApiResponse<VerificationStatusDto>> verificationStatus(
            @RequestParam String email, @RequestParam OtpPurpose purpose) {
        return ResponseEntity.ok(ApiResponse.ok(new VerificationStatusDto(otps.isVerified(email, purpose))));
    }
}
