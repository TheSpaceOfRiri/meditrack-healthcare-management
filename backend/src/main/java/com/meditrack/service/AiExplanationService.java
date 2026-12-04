package com.meditrack.service;

import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * CareBridge AI — plain-language lab report explanations via a real AI API,
 * called server-side only (the key never reaches the browser).
 * The chat call itself lives in AiChatClient (shared with the discovery
 * assistant); this service only owns the safety prompt, the ownership
 * checks and the stored explanations.
 *
 * Safety rules (enforced in the system prompt AND in the UI disclaimer):
 * - No diagnosis, no prescribing, no advice to change/stop medication.
 * - No uncertain interpretation presented as confirmed fact.
 * - Reference ranges vary between labs and patient circumstances.
 * - Advise discussing abnormal/concerning results with a clinician.
 * - If a report suggests a potentially urgent issue, advise prompt medical
 *   attention rather than attempting to manage it.
 * - The AI never replaces professional medical consultation.
 *
 * If no AI_API_KEY is configured, explain() throws a 503-style
 * IllegalStateException; GlobalExceptionHandler maps it to HTTP 503 and the
 * frontend shows the setup message + the non-AI report viewer instead.
 * There is deliberately NO fake/predefined "AI" response.
 */
@Service
public class AiExplanationService {
    public static final String SAFETY_PROMPT = "You are CareBridge AI, a health-information assistant. "
            + "Explain the laboratory report below in simple, plain English for a patient. "
            + "RULES YOU MUST FOLLOW: "
            + "Do NOT diagnose any disease or condition. "
            + "Do NOT prescribe, recommend, or suggest any medication, dose, or treatment. "
            + "Do NOT recommend changing, starting, or stopping any medication. "
            + "Do NOT present uncertain interpretations as confirmed medical facts; say when something is uncertain. "
            + "Explain what each test name measures, what values marked high or low mean in general terms, "
            + "and what the reference ranges on the report mean. "
            + "State clearly that reference ranges vary between laboratories and patient circumstances. "
            + "Advise the patient to discuss abnormal or concerning results with a qualified healthcare professional. "
            + "If any result suggests a potentially urgent issue, advise seeking prompt medical attention "
            + "rather than attempting to manage the situation. "
            + "End with 3 short questions the patient could ask their doctor. "
            + "Keep the explanation under 400 words, in simple language.";

    private final LabReportRepository labReports;
    private final AiExplanationRepository explanations;
    private final PatientRepository patients;
    private final AiChatClient chatClient;

    @Value("${app.ai.model:gpt-4o-mini}")
    private String model;

    public AiExplanationService(LabReportRepository labReports, AiExplanationRepository explanations,
                                PatientRepository patients, AiChatClient chatClient) {
        this.labReports = labReports; this.explanations = explanations; this.patients = patients;
        this.chatClient = chatClient;
    }

    public boolean isConfigured() {
        return chatClient.isConfigured();
    }

    @Transactional
    public AiExplanation explain(User user, Long labReportId) {
        if (!isConfigured()) {
            throw new IllegalStateException("CareBridge AI is not configured on this deployment. "
                    + "Set AI_API_KEY on the backend to enable AI explanations.");
        }
        LabReport report = labReports.findById(labReportId)
                .orElseThrow(() -> new ResourceNotFoundException("Lab report not found."));
        Patient patient = patients.findByUserId(user.getId())
                .orElseThrow(() -> new BadRequestException("Patient profile not found."));
        if (!report.getPatient().getId().equals(patient.getId())) {
            throw new BadRequestException("You can only request explanations for your own reports.");
        }
        // Reuse a recent explanation for the same report instead of re-calling the API.
        var existing = explanations.findTopByLabReportIdOrderByCreatedAtDesc(labReportId);
        if (existing.isPresent()) return existing.get();

        String reportText = "Test: " + report.getTestName() + " (" + report.getCategory() + "), "
                + "test date: " + report.getTestDate() + ", file: " + report.getOriginalFileName() + ". "
                + "Note: only the report metadata is available to the model in this deployment; "
                + "explain the test in general terms and ask the patient to check the printed values.";
        String explanation = chatClient.chat(SAFETY_PROMPT,
                "Please explain this laboratory report:\n" + reportText);
        AiExplanation saved = new AiExplanation();
        saved.setLabReport(report);
        saved.setPatient(patient);
        saved.setExplanation(explanation);
        saved.setQuestionsForDoctor("What does this result mean for me, given my history?;Do any values need a repeat test or follow-up?;Is there anything I should do before my next visit?");
        saved.setModelUsed(model);
        return explanations.save(saved);
    }

    public List<AiExplanation> history(User user) {
        Patient patient = patients.findByUserId(user.getId())
                .orElseThrow(() -> new BadRequestException("Patient profile not found."));
        return explanations.findByPatientIdOrderByCreatedAtDesc(patient.getId());
    }
}
