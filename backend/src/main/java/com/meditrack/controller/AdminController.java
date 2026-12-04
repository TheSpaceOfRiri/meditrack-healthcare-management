package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.CommonDtos.*;
import com.meditrack.model.AuditLog;
import com.meditrack.model.User;
import com.meditrack.service.AdminService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin")
@SecurityRequirement(name = "bearerAuth")
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
public class AdminController {
    private final AdminService admin;

    public AdminController(AdminService admin) { this.admin = admin; }

    @GetMapping("/stats")
    public ResponseEntity<ApiResponse<Map<String, Object>>> stats() {
        return ResponseEntity.ok(ApiResponse.ok(admin.stats()));
    }

    @GetMapping("/users")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> users() {
        var list = admin.allUsers().stream()
                .map((User u) -> Map.<String, Object>of("id", u.getId(), "fullName", u.getFullName(),
                        "email", u.getEmail(), "role", u.getRole().name(), "enabled", u.isEnabled()))
                .toList();
        return ResponseEntity.ok(ApiResponse.ok(list));
    }

    @GetMapping("/doctors/pending")
    public ResponseEntity<ApiResponse<List<DoctorDto>>> pendingDoctors() {
        return ResponseEntity.ok(ApiResponse.ok(admin.pendingDoctors()));
    }

    @PatchMapping("/doctors/{id}/approve")
    public ResponseEntity<ApiResponse<DoctorDto>> approve(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("Doctor approved.", admin.approveDoctor(id)));
    }

    @PatchMapping("/doctors/{id}/suspend")
    public ResponseEntity<ApiResponse<DoctorDto>> suspend(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("Doctor suspended.", admin.suspendDoctor(id)));
    }

    @GetMapping("/specializations")
    public ResponseEntity<ApiResponse<List<SpecializationDto>>> specializations() {
        return ResponseEntity.ok(ApiResponse.ok(admin.specializations()));
    }

    @PostMapping("/specializations")
    public ResponseEntity<ApiResponse<SpecializationDto>> createSpecialization(@Valid @RequestBody CreateSpecializationRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Specialization created.", admin.createSpecialization(req)));
    }

    @GetMapping("/audit-logs")
    public ResponseEntity<ApiResponse<List<AuditLog>>> auditLogs() {
        return ResponseEntity.ok(ApiResponse.ok(admin.auditLogs()));
    }

    @GetMapping("/issues")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> issues() {
        // Reported issues are tracked here; there is no issue-reporting table in
        // v1, so this returns an empty list with the contract documented.
        return ResponseEntity.ok(ApiResponse.ok(List.of()));
    }
}
