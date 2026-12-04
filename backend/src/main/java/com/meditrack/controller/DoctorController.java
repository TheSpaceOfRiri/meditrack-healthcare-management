package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.CommonDtos.DoctorDto;
import com.meditrack.dto.CommonDtos.PatientProfileDto;
import com.meditrack.model.User;
import com.meditrack.repository.AppointmentRepository;
import com.meditrack.repository.PatientRepository;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.AuthorizationService;
import com.meditrack.service.DoctorService;
import com.meditrack.service.PatientService;
import com.meditrack.service.ScheduleService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@RestController
@RequestMapping("/api/doctors")
public class DoctorController {
    private final DoctorService doctors;
    private final AppointmentRepository appointments;
    private final PatientRepository patients;
    private final UserRepository users;
    private final AuthorizationService authorization;
    private final PatientService patientService;
    private final com.meditrack.service.AppointmentService appointmentService;
    private final ScheduleService schedules;

    public DoctorController(DoctorService doctors, AppointmentRepository appointments,
                            PatientRepository patients, UserRepository users,
                            AuthorizationService authorization, PatientService patientService,
                            com.meditrack.service.AppointmentService appointmentService,
                            ScheduleService schedules) {
        this.doctors = doctors; this.appointments = appointments; this.patients = patients;
        this.users = users; this.authorization = authorization; this.patientService = patientService;
        this.appointmentService = appointmentService; this.schedules = schedules;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<DoctorDto>>> search(@RequestParam(required = false) String q,
                                                               @RequestParam(required = false) Long specializationId,
                                                               @RequestParam(required = false) Long hospitalId,
                                                               @RequestParam(required = false) String city,
                                                               @RequestParam(required = false) BigDecimal maxFee) {
        return ResponseEntity.ok(ApiResponse.ok(doctors.search(q, specializationId, hospitalId, city, maxFee)));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<DoctorDto>> get(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(doctors.get(id)));
    }

    /**
     * Available times for one doctor on one date. With a hospitalId and a
     * real affiliation, times come from that hospital's schedules; otherwise
     * the fixed 11-slot day is used (unaffiliated doctors, Phase 3 fallback).
     */
    @GetMapping("/{id}/slots")
    public ResponseEntity<ApiResponse<List<LocalTime>>> slots(@PathVariable Long id,
                                                              @RequestParam LocalDate date,
                                                              @RequestParam(required = false) Long hospitalId) {
        if (hospitalId != null && schedules.hasAffiliation(id, hospitalId)) {
            return ResponseEntity.ok(ApiResponse.ok(schedules.listAvailableSlots(id, hospitalId, date)));
        }
        return ResponseEntity.ok(ApiResponse.ok(appointmentService.availableSlots(id, date)));
    }

    @GetMapping("/me/patients")
    public ResponseEntity<ApiResponse<List<PatientProfileDto>>> myPatients(
            @AuthenticationPrincipal UserDetails principal,
            @RequestParam(required = false) String q) {
        User user = users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
        var doctor = authorization.requireDoctor(user);
        var list = appointments.findByDoctorIdOrderByAppointmentDateAscStartTimeAsc(doctor.getId()).stream()
                .map(a -> a.getPatient()).distinct()
                .filter(p -> q == null || q.isBlank() || p.getUser().getFullName().toLowerCase().contains(q.toLowerCase()))
                .map(PatientService::toDto).toList();
        return ResponseEntity.ok(ApiResponse.ok(list));
    }
}
