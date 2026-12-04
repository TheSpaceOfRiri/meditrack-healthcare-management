package com.meditrack;

import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 5 tests: hospital-admin scoping for affiliations, hospital
 * appointments, schedules and diagnostic services (own hospital only —
 * another hospital's id is a 403, never another hospital's data), plus
 * the platform-admin flagged-review queue and verified toggle.
 * Same H2/MockMvc pattern as HospitalDiscoveryApiTests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:meditrack-phase5-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.flyway.enabled=false",
        "app.jwt.secret=test-secret-that-is-at-least-32-characters-long"
})
@Transactional
class RoleDashboardsApiTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository users;

    @Autowired
    private PatientRepository patients;

    @Autowired
    private DoctorRepository doctors;

    @Autowired
    private SpecializationRepository specializations;

    @Autowired
    private HospitalRepository hospitals;

    @Autowired
    private HospitalAdminRepository hospitalAdmins;

    @Autowired
    private DoctorHospitalRepository affiliations;

    @Autowired
    private ScheduleRepository schedules;

    @Autowired
    private AppointmentRepository appointments;

    @Autowired
    private DiagnosticTestRepository tests;

    @Autowired
    private DiagnosticCentreRepository centres;

    @Autowired
    private DiagnosticServiceRepository services;

    @Autowired
    private ReviewRepository reviews;

    private User platformAdminUser;
    private User hospitalAdminAUser;
    private User hospitalAdminBUser;
    private User doctorUser;
    private User doctor2User;
    private Doctor doctor;
    private Doctor doctor2;
    private Patient patient;
    private Hospital hospitalA;
    private Hospital hospitalB;
    private DiagnosticCentre centreA;
    private DiagnosticCentre standaloneCentre;
    private DiagnosticTest cbc;

    @BeforeEach
    void setUp() {
        Specialization cardiology = new Specialization();
        cardiology.setName("Cardiology");
        specializations.save(cardiology);

        doctorUser = newUser("doctor5@test.example", "Dr. Phase Five", Role.DOCTOR);
        doctor = newDoctor(doctorUser, cardiology, "LIC-PHASE5-001");
        doctor2User = newUser("doctor5b@test.example", "Dr. Phase Five Two", Role.DOCTOR);
        doctor2 = newDoctor(doctor2User, cardiology, "LIC-PHASE5-002");

        User patientUser = newUser("patient5@test.example", "Patient Five", Role.PATIENT);
        patient = new Patient();
        patient.setUser(patientUser);
        patients.save(patient);

        platformAdminUser = newUser("platform5@test.example", "Platform Admin", Role.PLATFORM_ADMIN);

        hospitalA = newHospital("Hospital A");
        hospitalB = newHospital("Hospital B");

        hospitalAdminAUser = newUser("admin-a5@test.example", "Admin A", Role.HOSPITAL_ADMIN);
        linkAdmin(hospitalAdminAUser, hospitalA);
        hospitalAdminBUser = newUser("admin-b5@test.example", "Admin B", Role.HOSPITAL_ADMIN);
        linkAdmin(hospitalAdminBUser, hospitalB);

        DoctorHospital dh = new DoctorHospital();
        dh.setDoctor(doctor);
        dh.setHospital(hospitalA);
        dh.setConsultationFee(new BigDecimal("1000.00"));
        dh.setStatus(HospitalStatus.APPROVED);
        affiliations.save(dh);

        Appointment appt = new Appointment();
        appt.setPatient(patient);
        appt.setDoctor(doctor);
        appt.setAppointmentDate(LocalDate.now().plusDays(2));
        appt.setStartTime(LocalTime.of(10, 0));
        appt.setConsultationType(ConsultationType.IN_PERSON);
        appt.setStatus(AppointmentStatus.PENDING);
        appt.setReason("Checkup");
        appt.setHospital(hospitalA);
        appointments.save(appt);

        centreA = new DiagnosticCentre();
        centreA.setName("Centre A");
        centreA.setHospital(hospitalA);
        centreA.setCity("Dhaka");
        centreA.setStatus(HospitalStatus.APPROVED);
        centres.save(centreA);

        standaloneCentre = new DiagnosticCentre();
        standaloneCentre.setName("Standalone Centre");
        standaloneCentre.setCity("Dhaka");
        standaloneCentre.setStatus(HospitalStatus.APPROVED);
        centres.save(standaloneCentre);

        cbc = new DiagnosticTest();
        cbc.setName("Complete Blood Count (CBC)");
        cbc.setCategory("Blood Test");
        tests.save(cbc);

        Review flagged = new Review();
        flagged.setAuthor(patient);
        flagged.setTargetType(ProviderTargetType.HOSPITAL);
        flagged.setTargetId(hospitalA.getId());
        flagged.setRating(2);
        flagged.setComment("Needs improvement.");
        flagged.setStatus(ReviewStatus.FLAGGED);
        reviews.save(flagged);
    }

    @Test
    void hospitalAdminCanAddDoctorToOwnHospital() throws Exception {
        mockMvc.perform(post("/api/hospitals/" + hospitalA.getId() + "/doctors")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"doctorId\":" + doctor2.getId() + ",\"consultationFee\":900.00}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.doctorId").value(doctor2.getId()))
                .andExpect(jsonPath("$.data.consultationFee").value("900.00"));
    }

    @Test
    void hospitalAdminCannotAddDoctorToAnotherHospital() throws Exception {
        mockMvc.perform(post("/api/hospitals/" + hospitalB.getId() + "/doctors")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"doctorId\":" + doctor2.getId() + ",\"consultationFee\":900.00}"))
                .andExpect(status().isForbidden());
        assertTrue(affiliations.findByDoctorIdAndHospitalId(doctor2.getId(), hospitalB.getId()).isEmpty());
    }

    @Test
    void duplicateAffiliationIsRejectedWith400() throws Exception {
        mockMvc.perform(post("/api/hospitals/" + hospitalA.getId() + "/doctors")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"doctorId\":" + doctor.getId() + ",\"consultationFee\":1000.00}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void hospitalAdminCanUpdateFeeAtOwnHospitalOnly() throws Exception {
        mockMvc.perform(patch("/api/hospitals/" + hospitalA.getId() + "/doctors/" + doctor.getId())
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"consultationFee\":1500.00}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.consultationFee").value("1500.00"));

        mockMvc.perform(patch("/api/hospitals/" + hospitalB.getId() + "/doctors/" + doctor.getId())
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"consultationFee\":1500.00}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void hospitalAdminCanRemoveDoctorFromOwnHospital() throws Exception {
        mockMvc.perform(delete("/api/hospitals/" + hospitalA.getId() + "/doctors/" + doctor.getId())
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN")))
                .andExpect(status().isOk());
        assertTrue(affiliations.findByDoctorIdAndHospitalId(doctor.getId(), hospitalA.getId()).isEmpty());
    }

    @Test
    void hospitalAppointmentsAreScopedToOwnHospital() throws Exception {
        mockMvc.perform(get("/api/hospitals/" + hospitalA.getId() + "/appointments")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1));

        mockMvc.perform(get("/api/hospitals/" + hospitalA.getId() + "/appointments")
                        .with(user(hospitalAdminBUser.getEmail()).roles("HOSPITAL_ADMIN")))
                .andExpect(status().isForbidden());
    }

    @Test
    void scheduleCreateIsScopedToOwnHospital() throws Exception {
        Long dhId = affiliations.findByDoctorIdAndHospitalId(doctor.getId(), hospitalA.getId()).orElseThrow().getId();
        String body = "{\"doctorHospitalId\":" + dhId + ",\"weekday\":1,\"startTime\":\"09:00\",\"endTime\":\"13:00\",\"slotDurationMin\":30}";

        mockMvc.perform(post("/api/schedules")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.weekday").value(1));

        mockMvc.perform(post("/api/schedules")
                        .with(user(hospitalAdminBUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
    }

    @Test
    void diagnosticServiceCreateIsScopedToOwnCentres() throws Exception {
        String body = "{\"diagnosticCentreId\":" + centreA.getId() + ",\"diagnosticTestId\":" + cbc.getId()
                + ",\"price\":500.00,\"discountPrice\":400.00,\"available\":true}";
        mockMvc.perform(post("/api/diagnostics/services")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.price").value(500.00));

        // A standalone centre belongs to no hospital: hospital admin is refused…
        String standaloneBody = "{\"diagnosticCentreId\":" + standaloneCentre.getId() + ",\"diagnosticTestId\":" + cbc.getId()
                + ",\"price\":500.00,\"available\":true}";
        mockMvc.perform(post("/api/diagnostics/services")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(standaloneBody))
                .andExpect(status().isForbidden());

        // …but a platform admin may price it.
        mockMvc.perform(post("/api/diagnostics/services")
                        .with(user(platformAdminUser.getEmail()).roles("PLATFORM_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(standaloneBody))
                .andExpect(status().isOk());
    }

    @Test
    void flaggedReviewsArePlatformAdminOnly() throws Exception {
        mockMvc.perform(get("/api/reviews/flagged")
                        .with(user(platformAdminUser.getEmail()).roles("PLATFORM_ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1));

        mockMvc.perform(get("/api/reviews/flagged")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN")))
                .andExpect(status().isForbidden());
    }

    @Test
    void verifiedToggleIsPlatformAdminOnly() throws Exception {
        mockMvc.perform(patch("/api/hospitals/" + hospitalA.getId() + "/verified")
                        .with(user(hospitalAdminAUser.getEmail()).roles("HOSPITAL_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verified\":true}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/hospitals/" + hospitalA.getId() + "/verified")
                        .with(user(platformAdminUser.getEmail()).roles("PLATFORM_ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verified\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.verified").value(true));
    }

    private Doctor newDoctor(User user, Specialization spec, String license) {
        Doctor d = new Doctor();
        d.setUser(user);
        d.setSpecialization(spec);
        d.setLicenseNumber(license);
        d.setExperienceYears(10);
        d.setConsultationFee(new BigDecimal("1200.00"));
        d.setStatus(DoctorStatus.APPROVED);
        return doctors.save(d);
    }

    private Hospital newHospital(String name) {
        Hospital h = new Hospital();
        h.setName(name);
        h.setType(HospitalType.HOSPITAL);
        h.setCity("Dhaka");
        h.setStatus(HospitalStatus.APPROVED);
        return hospitals.save(h);
    }

    private void linkAdmin(User user, Hospital hospital) {
        HospitalAdmin link = new HospitalAdmin();
        link.setUser(user);
        link.setHospital(hospital);
        hospitalAdmins.save(link);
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
