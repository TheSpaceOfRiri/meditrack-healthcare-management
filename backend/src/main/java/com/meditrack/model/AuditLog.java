package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/** Immutable record of sensitive access/changes (who, what, when, which role). */
@Entity
@Table(name = "audit_logs", indexes = @Index(name = "idx_audit_created", columnList = "created_at"))
public class AuditLog {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 180)
    private String actorEmail;

    @Column(nullable = false, length = 20)
    private String actorRole;

    @Column(nullable = false, length = 60)
    private String action;

    @Column(nullable = false, length = 200)
    private String resource;

    @Column(length = 1000)
    private String details;

    /** Hospital this audit entry concerns, if any (hospital-scoped audit). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hospital_id")
    private Hospital hospital;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public AuditLog() {}
    public AuditLog(String actorEmail, String actorRole, String action, String resource, String details) {
        this.actorEmail = actorEmail; this.actorRole = actorRole;
        this.action = action; this.resource = resource; this.details = details;
    }

    public Long getId() { return id; }
    public String getActorEmail() { return actorEmail; }
    public String getActorRole() { return actorRole; }
    public String getAction() { return action; }
    public String getResource() { return resource; }
    public String getDetails() { return details; }
    public Hospital getHospital() { return hospital; }
    public void setHospital(Hospital hospital) { this.hospital = hospital; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
