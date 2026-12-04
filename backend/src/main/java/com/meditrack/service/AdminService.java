package com.meditrack.service;

import com.meditrack.dto.CommonDtos.*;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Admin operations. Admins manage users/doctors/settings — they do NOT get
 *  access to private medical records through this service. */
@Service
public class AdminService {
    private final UserRepository users;
    private final PatientRepository patients;
    private final DoctorRepository doctors;
    private final AppointmentRepository appointments;
    private final SpecializationRepository specializations;
    private final AuditLogRepository auditLogs;
    private final NotificationService notifications;

    public AdminService(UserRepository users, PatientRepository patients, DoctorRepository doctors,
                        AppointmentRepository appointments, SpecializationRepository specializations,
                        AuditLogRepository auditLogs, NotificationService notifications) {
        this.users = users; this.patients = patients; this.doctors = doctors;
        this.appointments = appointments; this.specializations = specializations;
        this.auditLogs = auditLogs; this.notifications = notifications;
    }

    public Map<String, Object> stats() {
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalPatients", patients.count());
        stats.put("totalDoctors", doctors.count());
        stats.put("totalAppointments", appointments.count());
        stats.put("pendingDoctors", doctors.findByStatus(DoctorStatus.PENDING).size());
        Map<String, Long> byStatus = new LinkedHashMap<>();
        for (AppointmentStatus s : AppointmentStatus.values()) byStatus.put(s.name(), appointments.countByStatus(s));
        stats.put("appointmentsByStatus", byStatus);
        return stats;
    }

    public List<DoctorDto> pendingDoctors() {
        return doctors.findByStatusOrderByIdDesc(DoctorStatus.PENDING).stream().map(this::toDto).toList();
    }

    @Transactional
    public DoctorDto approveDoctor(Long id) {
        Doctor doctor = doctors.findById(id).orElseThrow(() -> new ResourceNotFoundException("Doctor not found."));
        doctor.setStatus(DoctorStatus.APPROVED);
        doctors.save(doctor);
        notifications.notify(doctor.getUser(), "Doctor account approved",
                "Your CareBridge doctor account has been approved. You can now accept appointments.", "ACCOUNT");
        return toDto(doctor);
    }

    @Transactional
    public DoctorDto suspendDoctor(Long id) {
        Doctor doctor = doctors.findById(id).orElseThrow(() -> new ResourceNotFoundException("Doctor not found."));
        doctor.setStatus(DoctorStatus.SUSPENDED);
        doctors.save(doctor);
        notifications.notify(doctor.getUser(), "Doctor account suspended",
                "Your CareBridge doctor account has been suspended. Please contact support.", "ACCOUNT");
        return toDto(doctor);
    }

    public List<User> allUsers() { return users.findAll(); }

    public List<SpecializationDto> specializations() {
        return specializations.findAll().stream()
                .map(s -> new SpecializationDto(s.getId(), s.getName(), s.getDescription())).toList();
    }

    @Transactional
    public SpecializationDto createSpecialization(CreateSpecializationRequest req) {
        Specialization s = new Specialization();
        s.setName(req.name());
        s.setDescription(req.description());
        s = specializations.save(s);
        return new SpecializationDto(s.getId(), s.getName(), s.getDescription());
    }

    public List<AuditLog> auditLogs() { return auditLogs.findAllByOrderByCreatedAtDesc(); }

    private DoctorDto toDto(Doctor d) {
        return new DoctorDto(d.getId(), d.getUser().getFullName(), d.getSpecialization().getName(),
                d.getSpecialization().getId(), d.getExperienceYears(), d.getBio(),
                d.getConsultationFee() == null ? null : d.getConsultationFee().toString(), d.getStatus().name());
    }
}
