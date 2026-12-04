package com.meditrack.dto;

import com.meditrack.model.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class AuthDtos {
    public record RegisterRequest(
            @NotBlank @Size(max = 120) String fullName,
            @NotBlank @Email String email,
            @NotBlank @Size(min = 8, max = 100) String password,
            Role role,
            Long specializationId,
            // Phase 7: experienceYears was unbounded (a negative value was
            // stored as-is) and licenseNumber had no length cap.
            @Size(max = 100) String licenseNumber,
            @Min(0) @Max(80) Integer experienceYears) {}

    public record LoginRequest(@NotBlank @Email String email, @NotBlank String password) {}

    public record AuthResponse(String token, String tokenType, UserDto user) {}

    public record UserDto(Long id, String fullName, String email, Role role) {}

    public record ForgotPasswordRequest(@NotBlank @Email String email) {}

    public record ResetPasswordRequest(@NotBlank String token, @NotBlank @Size(min = 8, max = 100) String newPassword) {}
}
