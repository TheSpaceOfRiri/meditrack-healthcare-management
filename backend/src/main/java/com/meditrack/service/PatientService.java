package com.meditrack.service;

import com.meditrack.dto.CommonDtos.*;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.Patient;
import com.meditrack.model.User;
import com.meditrack.repository.PatientRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PatientService {
    private final PatientRepository patients;
    private final AuthorizationService authorization;

    public PatientService(PatientRepository patients, AuthorizationService authorization) {
        this.patients = patients; this.authorization = authorization;
    }

    public PatientProfileDto me(User user) {
        Patient p = authorization.requirePatient(user);
        return toDto(p);
    }

    @Transactional
    public PatientProfileDto updateMe(User user, UpdateProfileRequest req) {
        Patient p = authorization.requirePatient(user);
        if (req.fullName() != null && !req.fullName().isBlank()) p.getUser().setFullName(req.fullName());
        if (req.dateOfBirth() != null) p.setDateOfBirth(req.dateOfBirth());
        if (req.phone() != null) p.setPhone(req.phone());
        if (req.address() != null) p.setAddress(req.address());
        if (req.emergencyContact() != null) p.setEmergencyContact(req.emergencyContact());
        if (req.bloodGroup() != null) p.setBloodGroup(req.bloodGroup());
        if (req.allergies() != null) p.setAllergies(req.allergies());
        if (req.conditions() != null) p.setExistingConditions(req.conditions());
        return toDto(patients.save(p));
    }

    public PatientProfileDto get(User user, Long patientId) {
        Patient p = authorization.requireOwnPatient(user, patientId);
        return toDto(p);
    }

    public static PatientProfileDto toDto(Patient p) {
        return new PatientProfileDto(p.getId(), p.getUser().getFullName(), p.getUser().getEmail(),
                p.getDateOfBirth(), p.getPhone(), p.getAddress(), p.getEmergencyContact(),
                p.getBloodGroup(), p.getAllergies(), p.getExistingConditions());
    }
}
