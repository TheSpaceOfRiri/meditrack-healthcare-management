package com.meditrack.dto;

import com.meditrack.model.OtpPurpose;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Request/response shapes for the OTP endpoints (CareBridge Phase 4). No response ever contains the code. */
public class OtpDtos {
    public record SendOtpRequest(@NotBlank @Email String email, @NotNull OtpPurpose purpose) {}

    public record VerifyOtpRequest(
            @NotBlank @Email String email,
            @NotNull OtpPurpose purpose,
            @NotBlank @Pattern(regexp = "\\d{6}", message = "code must be 6 digits") String code) {}

    public record ResendOtpRequest(@NotBlank @Email String email, @NotNull OtpPurpose purpose) {}

    public record ResetPasswordWithOtpRequest(
            @NotBlank @Email String email,
            @NotBlank @Pattern(regexp = "\\d{6}", message = "code must be 6 digits") String code,
            @NotBlank @Size(min = 8, max = 100) String newPassword) {}

    /** Neutral counters only — whether a code was sent/verified, never the code itself. */
    public record OtpResultDto(
            boolean verified,
            int attemptsRemaining,
            int resendsRemaining,
            int cooldownSeconds,
            int expiresInSeconds) {}

    public record VerificationStatusDto(boolean verified) {}
}
