package com.meditrack.controller;

import com.meditrack.dto.AiDtos.DiscoverRequest;
import com.meditrack.dto.AiDtos.DiscoverResponse;
import com.meditrack.dto.ApiResponse;
import com.meditrack.model.AiExplanation;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.AiDiscoveryService;
import com.meditrack.service.AiExplanationService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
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
    private final AiDiscoveryService discovery;
    private final UserRepository users;

    public AiController(AiExplanationService ai, AiDiscoveryService discovery, UserRepository users) {
        this.ai = ai; this.discovery = discovery; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> status() {
        return ResponseEntity.ok(Map.of(
                "configured", ai.isConfigured(),
                "message", ai.isConfigured()
                        ? "CareBridge AI is available."
                        : "CareBridge AI is not configured on this deployment. Set AI_API_KEY on the backend to enable AI explanations. The non-AI report viewer remains available."));
    }

    /**
     * CareBridge AI discovery assistant (Phase 6). Public — like the other
     * discovery GETs, it returns catalogue data only and no medical records,
     * so no login is needed. POST /explain below stays authenticated.
     * Rate-limited per IP in AiDiscoveryService (429 when exceeded).
     */
    @PostMapping("/discover")
    public ResponseEntity<ApiResponse<DiscoverResponse>> discover(@Valid @RequestBody DiscoverRequest req,
                                                                  HttpServletRequest httpReq) {
        return ResponseEntity.ok(ApiResponse.ok(discovery.discover(req.query(), httpReq.getRemoteAddr())));
    }

    @PostMapping("/explain/{labReportId}")
    public ResponseEntity<?> explain(@AuthenticationPrincipal UserDetails principal,
                                     @PathVariable Long labReportId) {
        // AI not configured (or provider unreachable): AiExplanationService
        // throws IllegalStateException, which GlobalExceptionHandler maps to
        // 503 with the standard JSON error body — the frontend shows the
        // setup message + non-AI viewer on a 503.
        AiExplanation explanation = ai.explain(current(principal), labReportId);
        return ResponseEntity.ok(ApiResponse.ok(Map.of(
                "explanation", explanation.getExplanation(),
                "questions", java.util.Arrays.asList(explanation.getQuestionsForDoctor().split(";")),
                "model", explanation.getModelUsed() == null ? "" : explanation.getModelUsed(),
                "disclaimer", "This explanation is for information only. It does not diagnose, prescribe, "
                        + "or replace professional medical consultation. Discuss abnormal or concerning "
                        + "results with a qualified healthcare professional.")));
    }

    @GetMapping("/explanations/{labReportId}")
    public ResponseEntity<ApiResponse<List<AiExplanation>>> history(@AuthenticationPrincipal UserDetails principal,
                                                                    @PathVariable Long labReportId) {
        return ResponseEntity.ok(ApiResponse.ok(ai.history(current(principal))));
    }
}
