package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.AppointmentDtos.*;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.AppointmentService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/appointments")
@SecurityRequirement(name = "bearerAuth")
public class AppointmentController {
    private final AppointmentService appointments;
    private final UserRepository users;

    public AppointmentController(AppointmentService appointments, UserRepository users) {
        this.appointments = appointments; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<AppointmentDto>> book(@AuthenticationPrincipal UserDetails principal,
                                                            @Valid @RequestBody CreateAppointmentRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Appointment requested.", appointments.book(current(principal), req)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<AppointmentDto>> getById(@AuthenticationPrincipal UserDetails principal,
                                                               @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(appointments.getById(current(principal), id)));
    }

    @GetMapping("/mine")
    public ResponseEntity<ApiResponse<List<AppointmentDto>>> mine(@AuthenticationPrincipal UserDetails principal) {
        return ResponseEntity.ok(ApiResponse.ok(appointments.myAppointments(current(principal))));
    }

    @GetMapping("/doctor")
    public ResponseEntity<ApiResponse<List<AppointmentDto>>> doctor(@AuthenticationPrincipal UserDetails principal) {
        return ResponseEntity.ok(ApiResponse.ok(appointments.myAppointments(current(principal))));
    }

    @PatchMapping("/{id}/reschedule")
    public ResponseEntity<ApiResponse<AppointmentDto>> reschedule(@AuthenticationPrincipal UserDetails principal,
                                                                  @PathVariable Long id,
                                                                  @Valid @RequestBody RescheduleRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Appointment rescheduled.", appointments.reschedule(current(principal), id, req)));
    }

    @PatchMapping("/{id}/cancel")
    public ResponseEntity<ApiResponse<AppointmentDto>> cancel(@AuthenticationPrincipal UserDetails principal,
                                                              @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("Appointment cancelled.", appointments.cancel(current(principal), id)));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<ApiResponse<AppointmentDto>> status(@AuthenticationPrincipal UserDetails principal,
                                                              @PathVariable Long id,
                                                              @Valid @RequestBody UpdateStatusRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Appointment status updated.",
                appointments.updateStatus(current(principal), id, req.status())));
    }
}
