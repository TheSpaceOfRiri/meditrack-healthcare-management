package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.AppointmentDtos.AppointmentDto;
import com.meditrack.dto.HospitalDtos.*;
import com.meditrack.model.HospitalStatus;
import com.meditrack.model.HospitalType;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.HospitalService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Hospital discovery (public) + management (hospital / platform admins). */
@RestController
@RequestMapping("/api/hospitals")
@SecurityRequirement(name = "bearerAuth")
public class HospitalController {
    private final HospitalService hospitals;
    private final UserRepository users;

    public HospitalController(HospitalService hospitals, UserRepository users) {
        this.hospitals = hospitals; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<HospitalDto>>> list(@RequestParam(required = false) String q,
                                                               @RequestParam(required = false) String city,
                                                               @RequestParam(required = false) HospitalStatus status,
                                                               @RequestParam(required = false) HospitalType type) {
        return ResponseEntity.ok(ApiResponse.ok(hospitals.list(q, city, status, type)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<HospitalDetailDto>> get(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(hospitals.getDetail(id)));
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<HospitalDto>> create(@AuthenticationPrincipal UserDetails principal,
                                                           @Valid @RequestBody CreateHospitalRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Hospital submitted for approval.", hospitals.create(current(principal), req)));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<HospitalDto>> update(@AuthenticationPrincipal UserDetails principal,
                                                           @PathVariable Long id,
                                                           @Valid @RequestBody UpdateHospitalRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Hospital updated.", hospitals.update(current(principal), id, req)));
    }

    @PatchMapping("/{id}/approve")
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<HospitalDto>> approve(@AuthenticationPrincipal UserDetails principal,
                                                            @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("Hospital approved.", hospitals.approve(current(principal), id)));
    }

    @PatchMapping("/{id}/suspend")
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<HospitalDto>> suspend(@AuthenticationPrincipal UserDetails principal,
                                                            @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("Hospital suspended.", hospitals.suspend(current(principal), id)));
    }

    @PatchMapping("/{id}/verified")
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<HospitalDto>> setVerified(@AuthenticationPrincipal UserDetails principal,
                                                                @PathVariable Long id,
                                                                @Valid @RequestBody SetVerifiedRequest req) {
        return ResponseEntity.ok(ApiResponse.ok(req.verified() ? "Hospital marked verified." : "Verified mark removed.",
                hospitals.setVerified(current(principal), id, req.verified())));
    }

    // -- Doctor affiliations + hospital-scoped appointments (Phase 5) ------
    // A hospital admin may only touch their own hospital; the service
    // layer returns 403 for another hospital's id.

    @GetMapping("/{id}/doctors")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<List<AffiliationDto>>> listDoctors(@AuthenticationPrincipal UserDetails principal,
                                                                         @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(hospitals.listAffiliations(current(principal), id)));
    }

    @PostMapping("/{id}/doctors")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<AffiliationDto>> addDoctor(@AuthenticationPrincipal UserDetails principal,
                                                                 @PathVariable Long id,
                                                                 @Valid @RequestBody AddAffiliationRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Doctor added to hospital.", hospitals.addDoctor(current(principal), id, req)));
    }

    @PatchMapping("/{id}/doctors/{doctorId}")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<AffiliationDto>> updateDoctorFee(@AuthenticationPrincipal UserDetails principal,
                                                                      @PathVariable Long id,
                                                                      @PathVariable Long doctorId,
                                                                      @Valid @RequestBody UpdateAffiliationFeeRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Consultation fee updated.", hospitals.updateAffiliationFee(current(principal), id, doctorId, req)));
    }

    @DeleteMapping("/{id}/doctors/{doctorId}")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<Void>> removeDoctor(@AuthenticationPrincipal UserDetails principal,
                                                        @PathVariable Long id,
                                                        @PathVariable Long doctorId) {
        hospitals.removeAffiliation(current(principal), id, doctorId);
        return ResponseEntity.ok(ApiResponse.ok("Doctor removed from hospital.", null));
    }

    @GetMapping("/{id}/appointments")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<List<AppointmentDto>>> listAppointments(@AuthenticationPrincipal UserDetails principal,
                                                                             @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(hospitals.listAppointments(current(principal), id)));
    }
}
