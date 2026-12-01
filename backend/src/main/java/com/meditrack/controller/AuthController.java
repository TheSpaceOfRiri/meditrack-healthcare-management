package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.AuthDtos.*;
import com.meditrack.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Auth", description = "Registration, login, password reset")
public class AuthController {
    private final AuthService auth;

    public AuthController(AuthService auth) { this.auth = auth; }

    @PostMapping("/register")
    @Operation(summary = "Register a patient or a doctor (doctors need admin approval)")
    public ResponseEntity<ApiResponse<UserDto>> register(@Valid @RequestBody RegisterRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Account created.", auth.register(req)));
    }

    @PostMapping("/login")
    @Operation(summary = "Log in and receive a JWT")
    public ResponseEntity<ApiResponse<AuthResponse>> login(@Valid @RequestBody LoginRequest req) {
        return ResponseEntity.ok(ApiResponse.ok(auth.login(req)));
    }

    @PostMapping("/forgot-password")
    @Operation(summary = "Request a password reset link (never reveals whether the email exists)")
    public ResponseEntity<ApiResponse<String>> forgot(@Valid @RequestBody ForgotPasswordRequest req) {
        auth.forgotPassword(req);
        return ResponseEntity.ok(ApiResponse.ok("If an account exists for that email, a reset link has been sent.", null));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse<String>> reset(@Valid @RequestBody ResetPasswordRequest req) {
        auth.resetPassword(req);
        return ResponseEntity.ok(ApiResponse.ok("Your password has been reset. You can now log in.", null));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<String>> logout() {
        // JWTs are stateless; the client discards the token on logout.
        return ResponseEntity.ok(ApiResponse.ok("Logged out.", null));
    }
}
