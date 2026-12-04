package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/** A doctor or hospital a patient has saved for later. */
@Entity
@Table(name = "saved_providers",
    uniqueConstraints = @UniqueConstraint(name = "uk_saved_provider",
        columnNames = {"patient_id", "target_type", "target_id"}),
    indexes = @Index(name = "idx_saved_patient", columnList = "patient_id"))
public class SavedProvider {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "patient_id", nullable = false)
    private Patient patient;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ProviderTargetType targetType;

    @Column(nullable = false)
    private Long targetId;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Patient getPatient() { return patient; }
    public void setPatient(Patient patient) { this.patient = patient; }
    public ProviderTargetType getTargetType() { return targetType; }
    public void setTargetType(ProviderTargetType targetType) { this.targetType = targetType; }
    public Long getTargetId() { return targetId; }
    public void setTargetId(Long targetId) { this.targetId = targetId; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
