package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.PrescriptionDtos.*;
import com.meditrack.model.User;
import com.meditrack.repository.PatientRepository;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.PrescriptionService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/prescriptions")
@SecurityRequirement(name = "bearerAuth")
public class PrescriptionController {
    private final PrescriptionService prescriptions;
    private final UserRepository users;
    private final PatientRepository patients;

    public PrescriptionController(PrescriptionService prescriptions, UserRepository users,
                                  PatientRepository patients) {
        this.prescriptions = prescriptions; this.users = users; this.patients = patients;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @PostMapping
    @PreAuthorize("hasRole('DOCTOR')")
    public ResponseEntity<ApiResponse<PrescriptionDto>> create(@AuthenticationPrincipal UserDetails principal,
                                                               @Valid @RequestBody CreatePrescriptionRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Prescription issued.", prescriptions.create(current(principal), req)));
    }

    @GetMapping("/patient/{patientId}")
    public ResponseEntity<ApiResponse<List<PrescriptionDto>>> forPatient(@AuthenticationPrincipal UserDetails principal,
                                                                         @PathVariable Long patientId) {
        return ResponseEntity.ok(ApiResponse.ok(prescriptions.forPatient(current(principal), patientId)));
    }

    @GetMapping("/mine")
    public ResponseEntity<ApiResponse<List<PrescriptionDto>>> mine(@AuthenticationPrincipal UserDetails principal) {
        User user = current(principal);
        // Resolve the caller's own patient record; doctors/admins have none.
        return patients.findByUserId(user.getId())
                .map(p -> ResponseEntity.ok(ApiResponse.ok(prescriptions.forPatient(user, p.getId()))))
                .orElseGet(() -> ResponseEntity.ok(ApiResponse.ok(List.of())));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<PrescriptionDto>> get(@AuthenticationPrincipal UserDetails principal,
                                                            @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(prescriptions.get(current(principal), id)));
    }

    @GetMapping("/{id}/pdf")
    public ResponseEntity<byte[]> pdf(@AuthenticationPrincipal UserDetails principal, @PathVariable Long id) {
        byte[] pdf = prescriptions.generatePdf(current(principal), id);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=prescription-" + id + ".pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }
}
