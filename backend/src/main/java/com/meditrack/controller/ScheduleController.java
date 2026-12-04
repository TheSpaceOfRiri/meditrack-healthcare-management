package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.ScheduleDtos.*;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.ScheduleService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

/** Weekly schedules: create / update for hospital and platform admins. */
@RestController
@RequestMapping("/api/schedules")
@SecurityRequirement(name = "bearerAuth")
public class ScheduleController {
    private final ScheduleService schedules;
    private final UserRepository users;

    public ScheduleController(ScheduleService schedules, UserRepository users) {
        this.schedules = schedules; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<ScheduleDto>> create(@AuthenticationPrincipal UserDetails principal,
                                                         @Valid @RequestBody CreateScheduleRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Schedule created.", schedules.create(current(principal), req)));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('HOSPITAL_ADMIN', 'PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<ScheduleDto>> update(@AuthenticationPrincipal UserDetails principal,
                                                         @PathVariable Long id,
                                                         @Valid @RequestBody UpdateScheduleRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Schedule updated.", schedules.update(current(principal), id, req)));
    }
}
