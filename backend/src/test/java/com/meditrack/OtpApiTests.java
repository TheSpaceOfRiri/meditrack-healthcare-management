package com.meditrack;

import com.meditrack.model.OtpPurpose;
import com.meditrack.model.OtpVerification;
import com.meditrack.repository.OtpVerificationRepository;
import com.meditrack.service.EmailSender;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 4 tests: OTP email verification. Same H2/MockMvc pattern as
 * HospitalDiscoveryApiTests. No real email is ever sent: the SendGrid
 * sender is replaced by a stub that captures the code the way a test
 * inbox would (production code never logs or returns the code).
 * The test context loads with no SendGrid key and no Firebase service
 * account set — that is the honest not-configured state.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:meditrack-phase4-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.flyway.enabled=false",
        "app.jwt.secret=test-secret-that-is-at-least-32-characters-long"
})
@Transactional
class OtpApiTests {

    @TestConfiguration
    static class TestEmailConfig {
        @Bean
        @Primary
        TestEmailSender testEmailSender() {
            return new TestEmailSender();
        }
    }

    /** Test inbox: captures the code so the test can verify it. Never used outside tests. */
    static class TestEmailSender implements EmailSender {
        boolean configured = true;
        String lastCode;
        String lastEmail;

        @Override
        public boolean isConfigured() {
            return configured;
        }

        @Override
        public void sendOtpEmail(String email, String code, OtpPurpose purpose) {
            lastEmail = email;
            lastCode = code;
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private OtpVerificationRepository otps;

    @Autowired
    private TestEmailSender emailSender;

    @Test
    void sendOtpWithNoEmailServiceConfiguredReturns503() throws Exception {
        emailSender.configured = false;
        try {
            mockMvc.perform(post("/api/auth/send-otp")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"noconfig@test.example\",\"purpose\":\"REGISTRATION\"}"))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("not configured")));
        } finally {
            emailSender.configured = true;
        }
    }

    @Test
    void verifyWrongCodeReturns400AndIncrementsAttempts() throws Exception {
        String email = "wrong-code@test.example";
        sendOtp(email, "REGISTRATION");

        mockMvc.perform(post("/api/auth/verify-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\",\"code\":\"000000\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("4 attempts remaining")));

        OtpVerification record = latest(email, OtpPurpose.REGISTRATION);
        assertEquals(1, record.getAttempts());
        assertFalse(record.isUsed());
        // Only a BCrypt hash is stored — never the code itself.
        assertTrue(record.getCodeHash().startsWith("$2a$"));
        assertNotEquals(emailSender.lastCode, record.getCodeHash());
    }

    @Test
    void fiveWrongAttemptsExhaustsTheCode() throws Exception {
        String email = "exhausted@test.example";
        sendOtp(email, "REGISTRATION");
        String correctCode = emailSender.lastCode;

        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/auth/verify-otp")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\",\"code\":\"000000\"}"))
                    .andExpect(status().isBadRequest());
        }
        // Even the correct code is dead after 5 wrong attempts.
        mockMvc.perform(post("/api/auth/verify-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\",\"code\":\"" + correctCode + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void expiredCodeReturns400() throws Exception {
        String email = "expired@test.example";
        sendOtp(email, "REGISTRATION");
        String correctCode = emailSender.lastCode;

        OtpVerification record = latest(email, OtpPurpose.REGISTRATION);
        record.setExpiresAt(LocalDateTime.now().minusMinutes(1));
        otps.save(record);

        mockMvc.perform(post("/api/auth/verify-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\",\"code\":\"" + correctCode + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("expired")));
    }

    @Test
    void resendInside60SecondsReturns429() throws Exception {
        String email = "cooldown@test.example";
        sendOtp(email, "REGISTRATION");

        mockMvc.perform(post("/api/auth/resend-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\"}"))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void happyPathVerifiesAndNeverReturnsTheCode() throws Exception {
        String email = "happy@test.example";
        MvcResult sent = mockMvc.perform(post("/api/auth/send-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\"}"))
                .andExpect(status().isOk())
                .andReturn();
        String sentBody = sent.getResponse().getContentAsString();
        assertNotNull(emailSender.lastCode);
        assertEquals(6, emailSender.lastCode.length());
        assertFalse(sentBody.contains(emailSender.lastCode), "send-otp response must never contain the code");

        MvcResult verified = mockMvc.perform(post("/api/auth/verify-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\",\"code\":\"" + emailSender.lastCode + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verified").value(true))
                .andReturn();
        assertFalse(verified.getResponse().getContentAsString().contains(emailSender.lastCode),
                "verify-otp response must never contain the code");

        OtpVerification record = latest(email, OtpPurpose.REGISTRATION);
        assertTrue(record.isUsed());
        assertNotNull(record.getVerifiedAt());

        // A verified code is never reusable.
        mockMvc.perform(post("/api/auth/verify-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"REGISTRATION\",\"code\":\"" + emailSender.lastCode + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void resetPasswordWithOtpWithoutFirebaseAdminReturns503() throws Exception {
        String email = "reset@test.example";
        sendOtp(email, "PASSWORD_RESET");
        String correctCode = emailSender.lastCode;

        // No Firebase service account is set in this test context, so the
        // reset must fail honestly instead of inventing a password change.
        mockMvc.perform(post("/api/auth/reset-password-with-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"code\":\"" + correctCode
                                + "\",\"newPassword\":\"NewPassword123\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("not configured")));
    }

    private void sendOtp(String email, String purpose) throws Exception {
        mockMvc.perform(post("/api/auth/send-otp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"purpose\":\"" + purpose + "\"}"))
                .andExpect(status().isOk());
    }

    private OtpVerification latest(String email, OtpPurpose purpose) {
        return otps.findTopByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(email, purpose)
                .orElseGet(() -> otps.findByEmailAndPurposeOrderByCreatedAtDesc(email, purpose).get(0));
    }
}
