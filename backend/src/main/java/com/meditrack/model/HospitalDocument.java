package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * A verification document submitted for hospital approval (e.g. trade
 * licence, registration certificate). Only the storage reference is kept
 * here — the file itself lives in Storage / on the backend host (see plan
 * §4: Cloud Storage is skipped until Blaze is enabled).
 */
@Entity
@Table(name = "hospital_documents", indexes = @Index(name = "idx_hd_hospital", columnList = "hospital_id"))
public class HospitalDocument {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hospital_id", nullable = false)
    private Hospital hospital;

    @Column(nullable = false, length = 60)
    private String documentType;

    @Column(length = 500)
    private String storageReference;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private HospitalDocumentStatus status = HospitalDocumentStatus.PENDING;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    private LocalDateTime updatedAt;

    @PreUpdate
    void onUpdate() { updatedAt = LocalDateTime.now(); }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Hospital getHospital() { return hospital; }
    public void setHospital(Hospital hospital) { this.hospital = hospital; }
    public String getDocumentType() { return documentType; }
    public void setDocumentType(String documentType) { this.documentType = documentType; }
    public String getStorageReference() { return storageReference; }
    public void setStorageReference(String storageReference) { this.storageReference = storageReference; }
    public HospitalDocumentStatus getStatus() { return status; }
    public void setStatus(HospitalDocumentStatus status) { this.status = status; }
    public User getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(User reviewedBy) { this.reviewedBy = reviewedBy; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
