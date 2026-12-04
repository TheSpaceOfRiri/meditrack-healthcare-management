package com.meditrack.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * A stored CareBridge AI explanation for one lab report. The explanation text
 * is generated server-side with safety constraints (see AiExplanationService)
 * and is always shown with a disclaimer in the UI.
 */
@Entity
@Table(name = "ai_explanations", indexes = @Index(name = "idx_ai_lab_report", columnList = "lab_report_id"))
public class AiExplanation {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "lab_report_id", nullable = false)
    private LabReport labReport;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "patient_id", nullable = false)
    private Patient patient;

    @Column(nullable = false, length = 8000)
    private String explanation;

    @Column(length = 4000)
    private String questionsForDoctor;

    @Column(length = 100)
    private String modelUsed;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public LabReport getLabReport() { return labReport; }
    public void setLabReport(LabReport labReport) { this.labReport = labReport; }
    public Patient getPatient() { return patient; }
    public void setPatient(Patient patient) { this.patient = patient; }
    public String getExplanation() { return explanation; }
    public void setExplanation(String explanation) { this.explanation = explanation; }
    public String getQuestionsForDoctor() { return questionsForDoctor; }
    public void setQuestionsForDoctor(String questionsForDoctor) { this.questionsForDoctor = questionsForDoctor; }
    public String getModelUsed() { return modelUsed; }
    public void setModelUsed(String modelUsed) { this.modelUsed = modelUsed; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
