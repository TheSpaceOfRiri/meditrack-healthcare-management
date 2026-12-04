package com.meditrack;

import com.meditrack.dto.AppointmentDtos.AppointmentDto;
import com.meditrack.dto.AppointmentDtos.CreateAppointmentRequest;
import com.meditrack.exception.BadRequestException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import com.meditrack.service.AppointmentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Phase 0 tests for the appointment endpoints added in the CareBridge
 * migration: double-booking protection and GET /api/appointments/{id}
 * authorization. Runs against the same H2 in-memory setup as
 * MediTrackApplicationTests; Flyway is disabled here because the V1
 * migration is MySQL-only SQL.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:meditrack-appt-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect",
        "spring.flyway.enabled=false",
        "app.jwt.secret=test-secret-that-is-at-least-32-characters-long"
})
@Transactional
class AppointmentApiTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppointmentService appointments;

    @Autowired
    private UserRepository users;

    @Autowired
    private PatientRepository patients;

    @Autowired
    private DoctorRepository doctors;

    @Autowired
    private SpecializationRepository specializations;

    private User patientUser1;
    private User patientUser2;
    private User doctorUser;
    private User adminUser;
    private Doctor doctor;

    @BeforeEach
    void setUp() {
        Specialization cardiology = new Specialization();
        cardiology.setName("Cardiology");
        specializations.save(cardiology);

        doctorUser = newUser("doctor@test.example", "Dr. Test", Role.DOCTOR);
        doctor = new Doctor();
        doctor.setUser(doctorUser);
        doctor.setSpecialization(cardiology);
        doctor.setLicenseNumber("LIC-TEST-001");
        doctor.setExperienceYears(10);
        doctor.setConsultationFee(new BigDecimal("1200.00"));
        doctor.setStatus(DoctorStatus.APPROVED);
        doctors.save(doctor);

        patientUser1 = newUser("patient1@test.example", "Patient One", Role.PATIENT);
        newPatient(patientUser1);
        patientUser2 = newUser("patient2@test.example", "Patient Two", Role.PATIENT);
        newPatient(patientUser2);

        adminUser = newUser("admin@test.example", "Admin Test", Role.PLATFORM_ADMIN);
    }

    @Test
    void doubleBookingSameSlotIsRejected() {
        CreateAppointmentRequest req = new CreateAppointmentRequest(
                doctor.getId(), LocalDate.now().plusDays(1), LocalTime.of(10, 0),
                ConsultationType.IN_PERSON, "Checkup");
        AppointmentDto booked = appointments.book(patientUser1, req);
        assertNotNull(booked.id());

        // Same doctor, same date, same slot — must be rejected.
        assertThrows(BadRequestException.class, () -> appointments.book(patientUser1, req));
    }

    @Test
    void getAppointmentEnforcesOwnership() throws Exception {
        AppointmentDto booked = appointments.book(patientUser1, new CreateAppointmentRequest(
                doctor.getId(), LocalDate.now().plusDays(1), LocalTime.of(10, 0),
                ConsultationType.IN_PERSON, "Checkup"));
        String url = "/api/appointments/" + booked.id();

        // A different patient may not read someone else's appointment.
        mockMvc.perform(get(url).with(user(patientUser2.getEmail()).roles("PATIENT")))
                .andExpect(status().isForbidden());

        // The owning patient, the assigned doctor and an admin may read it.
        mockMvc.perform(get(url).with(user(patientUser1.getEmail()).roles("PATIENT")))
                .andExpect(status().isOk());
        mockMvc.perform(get(url).with(user(doctorUser.getEmail()).roles("DOCTOR")))
                .andExpect(status().isOk());
        mockMvc.perform(get(url).with(user(adminUser.getEmail()).roles("PLATFORM_ADMIN")))
                .andExpect(status().isOk());
    }

    private User newUser(String email, String fullName, Role role) {
        User user = new User();
        user.setFullName(fullName);
        user.setEmail(email);
        user.setPasswordHash("test-hash");
        user.setRole(role);
        return users.save(user);
    }

    private Patient newPatient(User user) {
        Patient patient = new Patient();
        patient.setUser(user);
        return patients.save(patient);
    }
}
