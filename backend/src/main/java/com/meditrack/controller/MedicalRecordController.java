package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.CommonDtos.*;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.MedicalRecordService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/medical-records")
@SecurityRequirement(name = "bearerAuth")
public class MedicalRecordController {
    private final MedicalRecordService records;
    private final UserRepository users;

    public MedicalRecordController(MedicalRecordService records, UserRepository users) {
        this.records = records; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<MedicalRecordDto>> getById(@AuthenticationPrincipal UserDetails principal,
                                                                 @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(records.getById(current(principal), id)));
    }

    @GetMapping("/patient/{patientId}")
    public ResponseEntity<ApiResponse<List<MedicalRecordDto>>> forPatient(@AuthenticationPrincipal UserDetails principal,
                                                                          @PathVariable Long patientId) {
        return ResponseEntity.ok(ApiResponse.ok(records.forPatient(current(principal), patientId)));
    }

    @PostMapping
    @PreAuthorize("hasRole('DOCTOR')")
    public ResponseEntity<ApiResponse<MedicalRecordDto>> add(@AuthenticationPrincipal UserDetails principal,
                                                             @Valid @RequestBody CreateMedicalRecordRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Consultation note saved.", records.add(current(principal), req)));
    }
}
