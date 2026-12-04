package com.meditrack.service;

import com.meditrack.exception.ForbiddenException;
import com.meditrack.model.*;
import com.meditrack.repository.AppointmentRepository;
import com.meditrack.repository.DoctorRepository;
import com.meditrack.repository.PatientRepository;
import org.springframework.stereotype.Service;

/**
 * Central ownership/authorization rules, enforced server-side:
 * - A patient may access only their own records.
 * - A doctor may access only patients they have an appointment with
 *   (any status except CANCELLED) or an explicit assignment.
 * - Admins never get record access through this service.
 */
@Service
public class AuthorizationService {
    private final PatientRepository patients;
    private final DoctorRepository doctors;
    private final AppointmentRepository appointments;

    public AuthorizationService(PatientRepository patients, DoctorRepository doctors,
                                AppointmentRepository appointments) {
        this.patients = patients; this.doctors = doctors; this.appointments = appointments;
    }

    public Patient requireOwnPatient(User user, Long patientId) {
        Patient patient = patients.findById(patientId)
                .orElseThrow(() -> new ForbiddenException("Patient record not found."));
        if (user.getRole() == Role.PATIENT) {
            if (patient.getUser() == null || !patient.getUser().getId().equals(user.getId())) {
                throw new ForbiddenException("You can only access your own records.");
            }
        } else if (user.getRole() == Role.DOCTOR) {
            requireDoctorAuthorized(user, patientId);
        } else {
            throw new ForbiddenException("Platform administrators do not have direct access to private medical records.");
        }
        return patient;
    }

    public void requireDoctorAuthorized(User doctorUser, Long patientId) {
        Doctor doctor = doctors.findByUserId(doctorUser.getId())
                .orElseThrow(() -> new ForbiddenException("Doctor profile not found."));
        boolean authorized = appointments.findByDoctorIdOrderByAppointmentDateAscStartTimeAsc(doctor.getId())
                .stream().anyMatch(a -> a.getPatient().getId().equals(patientId)
                        && a.getStatus() != AppointmentStatus.CANCELLED);
        if (!authorized) {
            throw new ForbiddenException("You are not authorized to view this patient's records.");
        }
    }

    public Doctor requireDoctor(User user) {
        return doctors.findByUserId(user.getId())
                .orElseThrow(() -> new ForbiddenException("Doctor profile not found."));
    }

    public Patient requirePatient(User user) {
        return patients.findByUserId(user.getId())
                .orElseThrow(() -> new ForbiddenException("Patient profile not found."));
    }
}
