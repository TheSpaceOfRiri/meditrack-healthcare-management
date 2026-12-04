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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 3 tests: slot-based booking via the API (double-booking rejected
 * with 400, a slotId claim marks the slot BOOKED) and diagnostic price
 * comparison sorted cheapest first. Same H2 setup as AppointmentApiTests.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:meditrack-phase3-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.flyway.enabled=false",
        "app.jwt.secret=test-secret-that-is-at-least-32-characters-long"
})
@Transactional
class HospitalDiscoveryApiTests {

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
    private DoctorHospitalRepository affiliations;

    @Autowired
    private ScheduleRepository schedules;

    @Autowired
    private AppointmentSlotRepository slots;

    @Autowired
    private DiagnosticTestRepository tests;

    @Autowired
    private DiagnosticCentreRepository centres;

    @Autowired
    private DiagnosticServiceRepository services;

    private User patientUser;
    private Doctor doctor;
    private LocalDate slotDate;

    @BeforeEach
    void setUp() {
        Specialization cardiology = new Specialization();
        cardiology.setName("Cardiology");
        specializations.save(cardiology);

        User doctorUser = newUser("doctor3@test.example", "Dr. Phase Three", Role.DOCTOR);
        doctor = new Doctor();
        doctor.setUser(doctorUser);
        doctor.setSpecialization(cardiology);
        doctor.setLicenseNumber("LIC-PHASE3-001");
        doctor.setExperienceYears(12);
        doctor.setConsultationFee(new BigDecimal("1200.00"));
        doctor.setStatus(DoctorStatus.APPROVED);
        doctors.save(doctor);

        patientUser = newUser("patient3@test.example", "Patient Three", Role.PATIENT);
        Patient patient = new Patient();
        patient.setUser(patientUser);
        patients.save(patient);

        // A hospital + affiliation + schedule + one slot, two days out.
        slotDate = LocalDate.now().plusDays(2);
        Hospital hospital = new Hospital();
        hospital.setName("Test General Hospital");
        hospital.setType(HospitalType.HOSPITAL);
        hospital.setCity("Dhaka");
        hospital.setStatus(HospitalStatus.APPROVED);
        hospitals.save(hospital);

        DoctorHospital dh = new DoctorHospital();
        dh.setDoctor(doctor);
        dh.setHospital(hospital);
        dh.setConsultationFee(new BigDecimal("1000.00"));
        dh.setStatus(HospitalStatus.APPROVED);
        affiliations.save(dh);

        Schedule schedule = new Schedule();
        schedule.setDoctorHospital(dh);
        schedule.setWeekday(slotDate.getDayOfWeek().getValue());
        schedule.setStartTime(LocalTime.of(9, 0));
        schedule.setEndTime(LocalTime.of(13, 0));
        schedule.setSlotDurationMin(30);
        schedule.setActive(true);
        schedules.save(schedule);

        AppointmentSlot slot = new AppointmentSlot();
        slot.setSchedule(schedule);
        slot.setSlotDate(slotDate);
        slot.setStartTime(LocalTime.of(9, 0));
        slot.setEndTime(LocalTime.of(9, 30));
        slot.setStatus(AppointmentSlotStatus.AVAILABLE);
        slots.save(slot);
    }

    @Test
    void doubleBookingSameSlotIsRejectedWith400() throws Exception {
        String body = bookingJson(null, LocalDate.now().plusDays(1), "10:00");
        mockMvc.perform(post("/api/appointments")
                        .with(user(patientUser.getEmail()).roles("PATIENT"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());

        // Same doctor, same date, same slot — must be rejected.
        mockMvc.perform(post("/api/appointments")
                        .with(user(patientUser.getEmail()).roles("PATIENT"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    void bookingWithSlotIdClaimsTheSlot() throws Exception {
        AppointmentSlot slot = slots.findAll().get(0);
        assertEquals(AppointmentSlotStatus.AVAILABLE, slot.getStatus());

        String body = bookingJson(slot.getId(), slotDate, "09:00");
        mockMvc.perform(post("/api/appointments")
                        .with(user(patientUser.getEmail()).roles("PATIENT"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk());

        assertEquals(AppointmentSlotStatus.BOOKED, slots.findById(slot.getId()).orElseThrow().getStatus());

        // The same slot cannot be booked again.
        mockMvc.perform(post("/api/appointments")
                        .with(user(patientUser.getEmail()).roles("PATIENT"))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    void scheduleGeneratesSlotsForTheRightWeekday() {
        // Slot date is a weekday with a 09:00–13:00 / 30-min schedule.
        var generated = new com.meditrack.service.ScheduleService(schedules, affiliations, null, null)
                .generateSlots(affiliations.findAll().get(0).getId(), slotDate);
        assertEquals(8, generated.size());
        assertEquals(LocalTime.of(9, 0), generated.get(0));
        assertEquals(LocalTime.of(12, 30), generated.get(7));
    }

    @Test
    void diagnosticsCompareReturnsPricesSortedAscending() throws Exception {
        DiagnosticTest cbc = new DiagnosticTest();
        cbc.setName("Complete Blood Count (CBC)");
        cbc.setCategory("Blood Test");
        tests.save(cbc);

        DiagnosticCentre centreA = newCentre("Centre A");
        DiagnosticCentre centreB = newCentre("Centre B");

        // Centre A: list price 1000 with a 400 discount — effective 400, cheapest.
        DiagnosticService serviceA = new DiagnosticService();
        serviceA.setDiagnosticCentre(centreA);
        serviceA.setDiagnosticTest(cbc);
        serviceA.setPrice(new BigDecimal("1000.00"));
        serviceA.setDiscountPrice(new BigDecimal("400.00"));
        serviceA.setAvailable(true);
        services.save(serviceA);

        // Centre B: flat 500.
        DiagnosticService serviceB = new DiagnosticService();
        serviceB.setDiagnosticCentre(centreB);
        serviceB.setDiagnosticTest(cbc);
        serviceB.setPrice(new BigDecimal("500.00"));
        serviceB.setAvailable(true);
        services.save(serviceB);

        mockMvc.perform(get("/api/diagnostics/compare").param("testId", cbc.getId().toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].centreName").value("Centre A"))
                .andExpect(jsonPath("$.data[1].centreName").value("Centre B"));
    }

    private DiagnosticCentre newCentre(String name) {
        DiagnosticCentre centre = new DiagnosticCentre();
        centre.setName(name);
        centre.setCity("Dhaka");
        centre.setStatus(HospitalStatus.APPROVED);
        return centres.save(centre);
    }

    private String bookingJson(Long slotId, LocalDate date, String time) {
        return "{\"doctorId\":" + doctor.getId()
                + ",\"date\":\"" + date + "\""
                + ",\"startTime\":\"" + time + "\""
                + ",\"consultationType\":\"IN_PERSON\",\"reason\":\"Checkup\""
                + (slotId == null ? "" : ",\"slotId\":" + slotId)
                + "}";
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
