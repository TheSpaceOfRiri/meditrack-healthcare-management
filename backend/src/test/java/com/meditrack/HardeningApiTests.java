package com.meditrack;

import com.meditrack.model.Role;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 7 hardening tests: each test asserts a behaviour the Phase 7
 * hardening changed or guarantees — a validation failure that used to be a
 * 500, the JSON 401 for unauthenticated access, and the 503 mapping for an
 * unconfigured AI dependency. Same H2/MockMvc pattern as the other test
 * classes. No real AI key is set in this context (the honest
 * not-configured state).
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:meditrack-phase7-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.flyway.enabled=false",
        "app.jwt.secret=test-secret-that-is-at-least-32-characters-long"
})
@Transactional
class HardeningApiTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository users;

    @Test
    void medicalRecordWithoutPatientIdIs400() throws Exception {
        // Phase 7: patientId gained @NotNull. Before the fix a missing
        // patientId reached the service and failed with a 500; now the
        // request is rejected with a 400 naming the field.
        mockMvc.perform(post("/api/medical-records")
                        .with(user("doctor7@test.example").roles("DOCTOR"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Consultation note\",\"notes\":\"Patient is improving.\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("patientId")));
    }

    @Test
    void unauthenticatedRequestToProtectedEndpointIs401Json() throws Exception {
        // Phase 7: SecurityConfig now has an explicit JSON authentication
        // entry point — no redirect, no HTML page, no empty body.
        mockMvc.perform(get("/api/appointments/mine"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.error").value("Unauthorized"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Authentication required")));
    }

    @Test
    void explainWithoutAiKeyIs503() throws Exception {
        // Phase 7: the local try/catch in AiController was removed and
        // GlobalExceptionHandler now maps IllegalStateException to 503, so
        // the standard error body (with timestamp/status/path) is returned.
        // No AI key is set in this context, so explain() throws before it
        // ever looks up the lab report — any id works.
        User patient = newUser("patient7@test.example", "Patient Seven", Role.PATIENT);
        mockMvc.perform(post("/api/ai/explain/1")
                        .with(user(patient.getEmail()).roles("PATIENT")))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.error").value("Service Unavailable"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("not configured")));
    }

    @Test
    void hospitalWithInvalidEmailIs400() throws Exception {
        // Phase 7: hospital email gained @Email (it previously had only
        // @Size, so a non-email string was accepted and stored).
        mockMvc.perform(post("/api/hospitals")
                        .with(user("admin7@test.example").roles("PLATFORM_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Test General Hospital\",\"email\":\"not-an-email\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("email")));
    }

    private User newUser(String email, String fullName, Role role) {
        User user = new User();
        user.setFullName(fullName);
        user.setEmail(email);
        user.setPasswordHash("test-hash");
        user.setRole(role);
        return users.save(user);
    }
}
