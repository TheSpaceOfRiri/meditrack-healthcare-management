package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.CommonDtos.*;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.PatientService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/patients")
@SecurityRequirement(name = "bearerAuth")
public class PatientController {
    private final PatientService patients;
    private final UserRepository users;

    public PatientController(PatientService patients, UserRepository users) {
        this.patients = patients; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<PatientProfileDto>> me(@AuthenticationPrincipal UserDetails principal) {
        return ResponseEntity.ok(ApiResponse.ok(patients.me(current(principal))));
    }

    @PatchMapping("/me")
    public ResponseEntity<ApiResponse<PatientProfileDto>> updateMe(@AuthenticationPrincipal UserDetails principal,
                                                                    @Valid @RequestBody UpdateProfileRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Profile updated.", patients.updateMe(current(principal), req)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<PatientProfileDto>> get(@AuthenticationPrincipal UserDetails principal,
                                                              @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(patients.get(current(principal), id)));
    }
}
