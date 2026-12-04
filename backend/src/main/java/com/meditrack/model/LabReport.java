package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "lab_reports", indexes = @Index(name = "idx_lab_patient", columnList = "patient_id"))
public class LabReport {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "patient_id", nullable = false)
    private Patient patient;

    /** Doctor the report was shared with, if any. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "doctor_id")
    private Doctor doctor;

    @Column(nullable = false, length = 200)
    private String testName;

    @Column(length = 100)
    private String category;

    @Column(nullable = false)
    private LocalDate testDate;

    /** Original filename as uploaded (for display/download). */
    @Column(nullable = false, length = 255)
    private String originalFileName;

    /** Randomized server-side filename under app.upload.dir — never user-controlled. */
    @Column(nullable = false, length = 255)
    private String storedFileName;

    @Column(nullable = false, length = 100)
    private String contentType;

    @Column(nullable = false)
    private long fileSizeBytes;

    /** The booked diagnostic service this report belongs to, if any. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "diagnostic_service_id")
    private DiagnosticService diagnosticService;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Patient getPatient() { return patient; }
    public void setPatient(Patient patient) { this.patient = patient; }
    public Doctor getDoctor() { return doctor; }
    public void setDoctor(Doctor doctor) { this.doctor = doctor; }
    public String getTestName() { return testName; }
    public void setTestName(String testName) { this.testName = testName; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public LocalDate getTestDate() { return testDate; }
    public void setTestDate(LocalDate testDate) { this.testDate = testDate; }
    public String getOriginalFileName() { return originalFileName; }
    public void setOriginalFileName(String originalFileName) { this.originalFileName = originalFileName; }
    public String getStoredFileName() { return storedFileName; }
    public void setStoredFileName(String storedFileName) { this.storedFileName = storedFileName; }
    public String getContentType() { return contentType; }
    public void setContentType(String contentType) { this.contentType = contentType; }
    public long getFileSizeBytes() { return fileSizeBytes; }
    public void setFileSizeBytes(long fileSizeBytes) { this.fileSizeBytes = fileSizeBytes; }
    public DiagnosticService getDiagnosticService() { return diagnosticService; }
    public void setDiagnosticService(DiagnosticService diagnosticService) { this.diagnosticService = diagnosticService; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
