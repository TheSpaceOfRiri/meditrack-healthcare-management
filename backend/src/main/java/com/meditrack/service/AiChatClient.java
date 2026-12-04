package com.meditrack.service;

/**
 * Small abstraction over the OpenAI-compatible chat-completions call, so
 * both AI features (lab explanations and discovery) share one call path
 * and tests can stub the model without ever making a real LLM call.
 * Implementations throw IllegalStateException when the key is not
 * configured or the provider cannot be reached — never a fake response.
 */
public interface AiChatClient {
    boolean isConfigured();

    String chat(String systemPrompt, String userPrompt);
}
