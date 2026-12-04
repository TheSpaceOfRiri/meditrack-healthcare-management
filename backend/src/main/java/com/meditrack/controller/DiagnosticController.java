package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.DiagnosticDtos.*;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.DiagnosticCatalogService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Public diagnostic catalogue + price comparison (Phase 3). */
@RestController
@RequestMapping("/api/diagnostics")
@SecurityRequirement(name = "bearerAuth")
public class DiagnosticController {
    private final DiagnosticCatalogService catalog;
    private final UserRepository users;

    public DiagnosticController(DiagnosticCatalogService catalog, UserRepository users) {
        this.catalog = catalog; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping("/tests")
    public ResponseEntity<ApiResponse<List<DiagnosticTestDto>>> tests(@RequestParam(required = false) String category,
                                                                      @RequestParam(required = false) String q) {
        return ResponseEntity.ok(ApiResponse.ok(catalog.listTests(category, q)));
    }

    @GetMapping("/centres")
    public ResponseEntity<ApiResponse<List<DiagnosticCentreDto>>> centres(@RequestParam(required = false) String city) {
        return ResponseEntity.ok(ApiResponse.ok(catalog.listCentres(city)));
    }

    @GetMapping("/services")
    public ResponseEntity<ApiResponse<List<DiagnosticServiceDto>>> services(@RequestParam(required = false) Long testId,
                                                                            @RequestParam(required = false) Long centreId) {
        return ResponseEntity.ok(ApiResponse.ok(catalog.listServices(testId, centreId)));
    }

    /** Centres offering one test, cheapest effective price first. */
    @GetMapping("/compare")
    public ResponseEntity<ApiResponse<List<TestPriceDto>>> compare(@RequestParam Long testId) {
        return ResponseEntity.ok(ApiResponse.ok(catalog.comparePrices(testId)));
    }

    /** Priced-service create / update (Phase 5): own hospital's centres only. */
    @PostMapping("/services")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<DiagnosticServiceDto>> createService(@AuthenticationPrincipal UserDetails principal,
                                                                           @Valid @RequestBody CreateDiagnosticServiceRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Diagnostic service created.", catalog.createService(current(principal), req)));
    }

    @PatchMapping("/services/{id}")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<DiagnosticServiceDto>> updateService(@AuthenticationPrincipal UserDetails principal,
                                                                           @PathVariable Long id,
                                                                           @Valid @RequestBody UpdateDiagnosticServiceRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Diagnostic service updated.", catalog.updateService(current(principal), id, req)));
    }
}
