package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * A user who administers one hospital. A user is the admin of at most one
 * hospital (user_id is unique); the platform admin assigns them.
 */
@Entity
@Table(name = "hospital_admins", indexes = @Index(name = "idx_ha_hospital", columnList = "hospital_id"))
public class HospitalAdmin {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "hospital_id", nullable = false)
    private Hospital hospital;

    @Column(length = 60)
    private String roleWithinHospital;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public Hospital getHospital() { return hospital; }
    public void setHospital(Hospital hospital) { this.hospital = hospital; }
    public String getRoleWithinHospital() { return roleWithinHospital; }
    public void setRoleWithinHospital(String roleWithinHospital) { this.roleWithinHospital = roleWithinHospital; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
