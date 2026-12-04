package com.meditrack;

import com.meditrack.model.*;
import com.meditrack.repository.*;
import com.meditrack.service.AiChatClient;
import org.junit.jupiter.api.BeforeEach;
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
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

import static org.hamcrest.Matchers.closeTo;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 6 tests: AI discovery assistant. Same H2/MockMvc pattern as
 * HospitalDiscoveryApiTests. No real LLM call is ever made: the chat
 * client is replaced by a stub that records the prompt it was given and
 * returns a canned summary, so the tests can prove the summary path only
 * ever sees rows that came from the catalogue queries. The stub starts
 * unconfigured (the honest no-key state); individual tests opt into a
 * configured stub where the test needs it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:meditrack-phase6-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.flyway.enabled=false",
        "app.jwt.secret=test-secret-that-is-at-least-32-characters-long"
})
@Transactional
class AiDiscoveryApiTests {

    @TestConfiguration
    static class TestAiConfig {
        @Bean
        @Primary
        TestAiChatClient testAiChatClient() {
            return new TestAiChatClient();
        }
    }

    /** Stub model: records what it was asked to summarise, answers canned text. Never used outside tests. */
    static class TestAiChatClient implements AiChatClient {
        boolean configured = false;
        String summaryToReturn = null;
        String lastSystemPrompt;
        String lastUserPrompt;

        @Override
        public boolean isConfigured() {
            return configured;
        }

        @Override
        public String chat(String systemPrompt, String userPrompt) {
            lastSystemPrompt = systemPrompt;
            lastUserPrompt = userPrompt;
            return summaryToReturn;
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository users;

    @Autowired
    private DoctorRepository doctors;

    @Autowired
    private SpecializationRepository specializations;

    @Autowired
    private HospitalRepository hospitals;

    @Autowired
    private DoctorHospitalRepository affiliations;

    @Autowired
    private DiagnosticTestRepository tests;

    @Autowired
    private DiagnosticCentreRepository centres;

    @Autowired
    private DiagnosticServiceRepository services;

    @Autowired
    private TestAiChatClient aiClient;

    @BeforeEach
    void setUp() {
        aiClient.configured = false;
        aiClient.summaryToReturn = null;
        aiClient.lastSystemPrompt = null;
        aiClient.lastUserPrompt = null;

        Specialization cardiology = new Specialization();
        cardiology.setName("Cardiology");
        specializations.save(cardiology);

        Hospital hospital = new Hospital();
        hospital.setName("Test General Hospital");
        hospital.setType(HospitalType.HOSPITAL);
        hospital.setCity("Dhaka");
        hospital.setStatus(HospitalStatus.APPROVED);
        hospitals.save(hospital);

        // In-cap cardiologist: affiliation fee 1200 (at the 1500 cap).
        Doctor inCap = newDoctor("doctor6a@test.example", "Dr. Ayesha Rahman", cardiology, "1200.00");
        DoctorHospital dhA = new DoctorHospital();
        dhA.setDoctor(inCap);
        dhA.setHospital(hospital);
        dhA.setConsultationFee(new BigDecimal("1200.00"));
        dhA.setStatus(HospitalStatus.APPROVED);
        affiliations.save(dhA);

        // Above-cap cardiologist: affiliation fee 2000 — must be excluded
        // by the "under ৳1500" exit example.
        Doctor aboveCap = newDoctor("doctor6b@test.example", "Dr. Tanvir Hasan", cardiology, "2000.00");
        DoctorHospital dhB = new DoctorHospital();
        dhB.setDoctor(aboveCap);
        dhB.setHospital(hospital);
        dhB.setConsultationFee(new BigDecimal("2000.00"));
        dhB.setStatus(HospitalStatus.APPROVED);
        affiliations.save(dhB);

        DiagnosticTest cbc = new DiagnosticTest();
        cbc.setName("Complete Blood Count (CBC)");
        cbc.setCategory("Blood Test");
        tests.save(cbc);

        DiagnosticCentre centre = new DiagnosticCentre();
        centre.setName("Test Diagnostic Centre");
        centre.setCity("Dhaka");
        centre.setStatus(HospitalStatus.APPROVED);
        centres.save(centre);

        DiagnosticService service = new DiagnosticService();
        service.setDiagnosticCentre(centre);
        service.setDiagnosticTest(cbc);
        service.setPrice(new BigDecimal("600.00"));
        service.setAvailable(true);
        services.save(service);
    }

    @Test
    void noKeyConfiguredStillReturnsDeterministicResults() throws Exception {
        mockMvc.perform(post("/api/ai/discover")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"cardiologist in Dhaka\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.aiConfigured").value(false))
                .andExpect(jsonPath("$.data.aiSummary").value(nullValue()))
                .andExpect(jsonPath("$.data.doctors.length()").value(2))
                .andExpect(jsonPath("$.data.message").value(containsString("not configured")))
                .andExpect(jsonPath("$.data.message").value(containsString("plain search results")));
        assertNull(aiClient.lastUserPrompt, "no LLM call may happen when the key is not configured");
    }

    @Test
    void exitExampleReturnsOnlyDoctorsMatchingSpecialtyCityAndFeeCap() throws Exception {
        mockMvc.perform(post("/api/ai/discover")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"cardiologist in Dhaka under \u09F31500\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.intent.specialization").value("Cardiology"))
                .andExpect(jsonPath("$.data.intent.city").value("Dhaka"))
                .andExpect(jsonPath("$.data.intent.maxFee").value(closeTo(1500, 0.001)))
                .andExpect(jsonPath("$.data.doctors.length()").value(1))
                .andExpect(jsonPath("$.data.doctors[0].fullName").value("Dr. Ayesha Rahman"))
                .andExpect(jsonPath("$.data.doctors[0].consultationFee").value("1200.00"));
    }

    @Test
    void noMatchQueryReturnsHonestEmptyResult() throws Exception {
        mockMvc.perform(post("/api/ai/discover")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"oncologist in Sylhet under \u09F3500\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.doctors.length()").value(0))
                .andExpect(jsonPath("$.data.hospitals.length()").value(0))
                .andExpect(jsonPath("$.data.testPrices.length()").value(0))
                .andExpect(jsonPath("$.data.aiSummary").value(nullValue()))
                .andExpect(jsonPath("$.data.message").value(containsString("No providers match")));
    }

    @Test
    void diagnosisStyleQueryReturnsSafeRefusalAndNoAdvice() throws Exception {
        mockMvc.perform(post("/api/ai/discover")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"what is wrong with me, I have chest pain and fever\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.diagnosisRefusal").value(true))
                .andExpect(jsonPath("$.data.message").value(containsString("can't diagnose")))
                .andExpect(jsonPath("$.data.aiSummary").value(nullValue()))
                .andExpect(jsonPath("$.data.message").value(not(containsString("should take"))));
        assertNull(aiClient.lastUserPrompt, "a diagnosis-style query must never reach the model");
    }

    @Test
    void diagnosticTestQueryReturnsRealPrices() throws Exception {
        mockMvc.perform(post("/api/ai/discover")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"CBC test price in Dhaka\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.intent.testName").value("Complete Blood Count (CBC)"))
                .andExpect(jsonPath("$.data.testPrices.length()").value(1))
                .andExpect(jsonPath("$.data.testPrices[0].centreName").value("Test Diagnostic Centre"))
                .andExpect(jsonPath("$.data.testPrices[0].effectivePrice").value(closeTo(600, 0.001)));
    }

    @Test
    void stubbedAiSummaryReferencesOnlyProvidersInTheResults() throws Exception {
        aiClient.configured = true;
        aiClient.summaryToReturn = "Dr. Ayesha Rahman (Cardiology) in Dhaka charges \u09F31,200 "
                + "at Test General Hospital.";

        mockMvc.perform(post("/api/ai/discover")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"cardiologist in Dhaka under \u09F31500\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.aiConfigured").value(true))
                .andExpect(jsonPath("$.data.aiSummary").value(containsString("Ayesha Rahman")))
                .andExpect(jsonPath("$.data.aiSummary").value(not(containsString("Tanvir Hasan"))))
                .andExpect(jsonPath("$.data.doctors.length()").value(1));

        // The model was only ever shown the rows the catalogue returned:
        // the in-cap doctor is in the prompt, the above-cap one is not.
        assertNotNull(aiClient.lastUserPrompt);
        assertTrue(aiClient.lastUserPrompt.contains("Ayesha Rahman"));
        assertFalse(aiClient.lastUserPrompt.contains("Tanvir Hasan"),
                "the LLM prompt must be built only from retrieved rows");
        assertTrue(aiClient.lastSystemPrompt.contains("Do NOT add any provider"),
                "the system prompt must forbid inventing providers");
    }

    private Doctor newDoctor(String email, String fullName, Specialization spec, String fee) {
        User user = new User();
        user.setFullName(fullName);
        user.setEmail(email);
        user.setPasswordHash("test-hash");
        user.setRole(Role.DOCTOR);
        users.save(user);

        Doctor doctor = new Doctor();
        doctor.setUser(user);
        doctor.setSpecialization(spec);
        doctor.setLicenseNumber("LIC-PHASE6-" + email);
        doctor.setExperienceYears(10);
        doctor.setConsultationFee(new BigDecimal(fee));
        doctor.setStatus(DoctorStatus.APPROVED);
        return doctors.save(doctor);
    }
}
