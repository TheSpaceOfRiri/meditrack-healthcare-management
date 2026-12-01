package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.model.AiExplanation;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.AiExplanationService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/ai")
@SecurityRequirement(name = "bearerAuth")
public class AiController {
    private final AiExplanationService ai;
    private final UserRepository users;

    public AiController(AiExplanationService ai, UserRepository users) {
        this.ai = ai; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> status() {
        return ResponseEntity.ok(Map.of(
                "configured", ai.isConfigured(),
                "message", ai.isConfigured()
                        ? "MediTrack AI is available."
                        : "MediTrack AI is not configured on this deployment. Set AI_API_KEY on the backend to enable AI explanations. The non-AI report viewer remains available."));
    }

    @PostMapping("/explain/{labReportId}")
    public ResponseEntity<?> explain(@AuthenticationPrincipal UserDetails principal,
                                     @PathVariable Long labReportId) {
        try {
            AiExplanation explanation = ai.explain(current(principal), labReportId);
            return ResponseEntity.ok(ApiResponse.ok(Map.of(
                    "explanation", explanation.getExplanation(),
                    "questions", java.util.Arrays.asList(explanation.getQuestionsForDoctor().split(";")),
                    "model", explanation.getModelUsed() == null ? "" : explanation.getModelUsed(),
                    "disclaimer", "This explanation is for information only. It does not diagnose, prescribe, "
                            + "or replace professional medical consultation. Discuss abnormal or concerning "
                            + "results with a qualified healthcare professional.")));
        } catch (IllegalStateException e) {
            // AI not configured (or provider unreachable): 503 with a clear message,
            // so the frontend can show the setup message + non-AI viewer.
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("status", 503, "error", "Service Unavailable", "message", e.getMessage()));
        }
    }

    @GetMapping("/explanations/{labReportId}")
    public ResponseEntity<ApiResponse<List<AiExplanation>>> history(@AuthenticationPrincipal UserDetails principal,
                                                                    @PathVariable Long labReportId) {
        return ResponseEntity.ok(ApiResponse.ok(ai.history(current(principal))));
    }
}
