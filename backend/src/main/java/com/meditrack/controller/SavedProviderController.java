package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.SavedProviderDtos.*;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.SavedProviderService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** The signed-in patient's saved hospitals/doctors (Phase 3). */
@RestController
@RequestMapping("/api/saved")
@SecurityRequirement(name = "bearerAuth")
public class SavedProviderController {
    private final SavedProviderService saved;
    private final UserRepository users;

    public SavedProviderController(SavedProviderService saved, UserRepository users) {
        this.saved = saved; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<SavedProviderDto>>> list(@AuthenticationPrincipal UserDetails principal) {
        return ResponseEntity.ok(ApiResponse.ok(saved.list(current(principal))));
    }

    /** Toggle semantics: saves the provider if not saved, removes it if saved. */
    @PostMapping
    public ResponseEntity<ApiResponse<ToggleSavedResponse>> toggle(@AuthenticationPrincipal UserDetails principal,
                                                                   @Valid @RequestBody ToggleSavedRequest req) {
        ToggleSavedResponse res = saved.toggle(current(principal), req);
        return ResponseEntity.ok(ApiResponse.ok(res.saved() ? "Provider saved." : "Provider removed from saved.", res));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> remove(@AuthenticationPrincipal UserDetails principal,
                                                    @PathVariable Long id) {
        saved.remove(current(principal), id);
        return ResponseEntity.ok(ApiResponse.ok("Saved provider removed.", null));
    }
}
