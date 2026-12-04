package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import java.time.LocalTime;

/**
 * A doctor's recurring weekly working pattern at one hospital.
 * weekday is ISO 1–7 (Monday = 1, Sunday = 7). Slots are generated from
 * these rows (Phase 3); this entity only describes the pattern.
 */
@Entity
@Table(name = "schedules",
    uniqueConstraints = @UniqueConstraint(name = "uk_schedule_pattern",
        columnNames = {"doctor_hospital_id", "weekday", "start_time"}),
    indexes = @Index(name = "idx_schedules_dh", columnList = "doctor_hospital_id"))
public class Schedule {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "doctor_hospital_id", nullable = false)
    private DoctorHospital doctorHospital;

    /** ISO weekday 1–7 (Monday = 1, Sunday = 7). */
    @Column(nullable = false)
    private int weekday;

    @Column(nullable = false)
    private LocalTime startTime;

    @Column(nullable = false)
    private LocalTime endTime;

    @Column(nullable = false)
    private int slotDurationMin = 30;

    @Column(nullable = false)
    private boolean active = true;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    private LocalDateTime updatedAt;

    @PreUpdate
    void onUpdate() { updatedAt = LocalDateTime.now(); }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public DoctorHospital getDoctorHospital() { return doctorHospital; }
    public void setDoctorHospital(DoctorHospital doctorHospital) { this.doctorHospital = doctorHospital; }
    public int getWeekday() { return weekday; }
    public void setWeekday(int weekday) { this.weekday = weekday; }
    public LocalTime getStartTime() { return startTime; }
    public void setStartTime(LocalTime startTime) { this.startTime = startTime; }
    public LocalTime getEndTime() { return endTime; }
    public void setEndTime(LocalTime endTime) { this.endTime = endTime; }
    public int getSlotDurationMin() { return slotDurationMin; }
    public void setSlotDurationMin(int slotDurationMin) { this.slotDurationMin = slotDurationMin; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
