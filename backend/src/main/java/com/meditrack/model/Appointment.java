package com.meditrack.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

/**
 * The unique constraint on (doctor, date, start_time) is the last line of
 * defence against double-booking; AppointmentService also checks first and
 * runs the booking in a transaction so a race still fails cleanly.
 */
@Entity
@Table(name = "appointments",
    uniqueConstraints = @UniqueConstraint(name = "uk_doctor_slot",
        columnNames = {"doctor_id", "appointment_date", "start_time"}),
    indexes = {
        @Index(name = "idx_appt_patient", columnList = "patient_id"),
        @Index(name = "idx_appt_doctor_date", columnList = "doctor_id, appointment_date"),
        @Index(name = "idx_appt_hospital", columnList = "hospital_id")
    })
public class Appointment {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "patient_id", nullable = false)
    private Patient patient;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "doctor_id", nullable = false)
    private Doctor doctor;

    @NotNull @Column(nullable = false)
    private LocalDate appointmentDate;

    @NotNull @Column(nullable = false)
    private LocalTime startTime;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ConsultationType consultationType = ConsultationType.IN_PERSON;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AppointmentStatus status = AppointmentStatus.PENDING;

    @Size(max = 500)
    private String reason;

    /** Hospital the appointment is at. NULL for pre-Phase-2 appointments. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hospital_id")
    private Hospital hospital;

    /** Booked slot. NULL until slot-based booking lands (Phase 3);
     *  uk_doctor_slot stays the double-booking guard until then. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "appointment_slot_id")
    private AppointmentSlot appointmentSlot;

    /** Booked diagnostic service, for diagnostic (non-consultation) bookings. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "diagnostic_service_id")
    private DiagnosticService diagnosticService;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    private LocalDateTime updatedAt;

    @PreUpdate
    void onUpdate() { updatedAt = LocalDateTime.now(); }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Patient getPatient() { return patient; }
    public void setPatient(Patient patient) { this.patient = patient; }
    public Doctor getDoctor() { return doctor; }
    public void setDoctor(Doctor doctor) { this.doctor = doctor; }
    public LocalDate getAppointmentDate() { return appointmentDate; }
    public void setAppointmentDate(LocalDate appointmentDate) { this.appointmentDate = appointmentDate; }
    public LocalTime getStartTime() { return startTime; }
    public void setStartTime(LocalTime startTime) { this.startTime = startTime; }
    public ConsultationType getConsultationType() { return consultationType; }
    public void setConsultationType(ConsultationType consultationType) { this.consultationType = consultationType; }
    public AppointmentStatus getStatus() { return status; }
    public void setStatus(AppointmentStatus status) { this.status = status; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public Hospital getHospital() { return hospital; }
    public void setHospital(Hospital hospital) { this.hospital = hospital; }
    public AppointmentSlot getAppointmentSlot() { return appointmentSlot; }
    public void setAppointmentSlot(AppointmentSlot appointmentSlot) { this.appointmentSlot = appointmentSlot; }
    public DiagnosticService getDiagnosticService() { return diagnosticService; }
    public void setDiagnosticService(DiagnosticService diagnosticService) { this.diagnosticService = diagnosticService; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
