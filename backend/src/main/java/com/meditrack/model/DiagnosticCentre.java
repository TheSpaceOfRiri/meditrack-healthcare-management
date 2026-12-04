package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * A diagnostic centre. It may belong to a hospital (hospital_id set) or
 * stand alone (hospital_id NULL, e.g. Popular Diagnostic Centre).
 */
@Entity
@Table(name = "diagnostic_centres", indexes = {
    @Index(name = "idx_dc_city", columnList = "city"),
    @Index(name = "idx_dc_status", columnList = "status"),
    @Index(name = "idx_dc_hospital", columnList = "hospital_id")
})
public class DiagnosticCentre {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 200)
    private String name;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hospital_id")
    private Hospital hospital;

    @Column(length = 300)
    private String address;

    @Column(length = 100)
    private String city;

    @Column(length = 30)
    private String phone;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private HospitalStatus status = HospitalStatus.PENDING;

    /** Sample catalogue row — clearly labelled, never presented as a real provider. */
    @Column(nullable = false)
    private boolean isSample = false;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    private LocalDateTime updatedAt;

    @PreUpdate
    void onUpdate() { updatedAt = LocalDateTime.now(); }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public Hospital getHospital() { return hospital; }
    public void setHospital(Hospital hospital) { this.hospital = hospital; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getCity() { return city; }
    public void setCity(String city) { this.city = city; }
    public String getPhone() { return phone; }
    public void setPhone(String phone) { this.phone = phone; }
    public HospitalStatus getStatus() { return status; }
    public void setStatus(HospitalStatus status) { this.status = status; }
    public boolean isSample() { return isSample; }
    public void setSample(boolean sample) { isSample = sample; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
