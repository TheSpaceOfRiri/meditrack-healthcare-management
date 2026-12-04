package com.meditrack.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/** A priced test offering at one diagnostic centre. Prices are in taka (৳). */
@Entity
@Table(name = "diagnostic_services",
    uniqueConstraints = @UniqueConstraint(name = "uk_centre_test",
        columnNames = {"diagnostic_centre_id", "diagnostic_test_id"}),
    indexes = {
        @Index(name = "idx_ds_centre", columnList = "diagnostic_centre_id"),
        @Index(name = "idx_ds_test", columnList = "diagnostic_test_id")
    })
public class DiagnosticService {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "diagnostic_centre_id", nullable = false)
    private DiagnosticCentre diagnosticCentre;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "diagnostic_test_id", nullable = false)
    private DiagnosticTest diagnosticTest;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal price;

    @Column(precision = 10, scale = 2)
    private BigDecimal discountPrice;

    @Column(nullable = false)
    private boolean available = true;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    private LocalDateTime updatedAt;

    @PreUpdate
    void onUpdate() { updatedAt = LocalDateTime.now(); }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public DiagnosticCentre getDiagnosticCentre() { return diagnosticCentre; }
    public void setDiagnosticCentre(DiagnosticCentre diagnosticCentre) { this.diagnosticCentre = diagnosticCentre; }
    public DiagnosticTest getDiagnosticTest() { return diagnosticTest; }
    public void setDiagnosticTest(DiagnosticTest diagnosticTest) { this.diagnosticTest = diagnosticTest; }
    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }
    public BigDecimal getDiscountPrice() { return discountPrice; }
    public void setDiscountPrice(BigDecimal discountPrice) { this.discountPrice = discountPrice; }
    public boolean isAvailable() { return available; }
    public void setAvailable(boolean available) { this.available = available; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
