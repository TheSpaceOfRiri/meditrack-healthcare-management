package com.meditrack.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;

/**
 * OpenAI-compatible chat-completions client (the same env vars the lab
 * explainer has always used: AI_API_KEY / AI_API_URL / AI_MODEL).
 * The key lives server-side only and is never returned to the browser.
 * When no key is configured, chat() throws IllegalStateException and
 * callers fall back to plain (non-AI) behaviour — never a fake reply.
 */
@Service
public class OpenAiChatClient implements AiChatClient {
    private final RestTemplate restTemplate = new RestTemplate();

    @Value("${app.ai.api-key:}")
    private String apiKey;

    @Value("${app.ai.api-url:https://api.openai.com/v1/chat/completions}")
    private String apiUrl;

    @Value("${app.ai.model:gpt-4o-mini}")
    private String model;

    @Override
    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank();
    }

    @Override
    public String chat(String systemPrompt, String userPrompt) {
        if (!isConfigured()) {
            throw new IllegalStateException("CareBridge AI is not configured on this deployment. "
                    + "Set AI_API_KEY on the backend to enable AI summaries.");
        }
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(apiKey);
        Map<String, Object> body = Map.of(
                "model", model,
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userPrompt)),
                "temperature", 0.3);
        HttpEntity<Map<String, Object>> request = new HttpEntity<>(body, headers);
        try {
            Map<?, ?> response = restTemplate.postForObject(apiUrl, request, Map.class);
            if (response == null) {
                throw new IllegalStateException("The AI provider could not be reached. Please try again later.");
            }
            List<?> choices = (List<?>) response.get("choices");
            if (choices == null || choices.isEmpty()) {
                throw new IllegalStateException("The AI provider could not be reached. Please try again later.");
            }
            Map<?, ?> first = (Map<?, ?>) choices.get(0);
            if (first == null) {
                throw new IllegalStateException("The AI provider could not be reached. Please try again later.");
            }
            Map<?, ?> message = (Map<?, ?>) first.get("message");
            if (message == null || message.get("content") == null) {
                throw new IllegalStateException("The AI provider could not be reached. Please try again later.");
            }
            return String.valueOf(message.get("content"));
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("The AI provider could not be reached. Please try again later.", e);
        }
    }
}
