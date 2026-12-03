package com.meditrack.service;

import com.meditrack.dto.CommonDtos.*;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** EMR: chronological entries with the authoring clinician recorded. */
@Service
public class MedicalRecordService {
    private final MedicalRecordRepository records;
    private final PatientRepository patients;
    private final AuditService audit;
    private final AuthorizationService authorization;

    public MedicalRecordService(MedicalRecordRepository records, PatientRepository patients,
                                AuditService audit, AuthorizationService authorization) {
        this.records = records; this.patients = patients; this.audit = audit; this.authorization = authorization;
    }

    /**
     * Single-record read. Access follows the same rules as forPatient():
     * the patient themself, or an authorized doctor; administrators are
     * refused access to private medical records (see AuthorizationService).
     */
    public MedicalRecordDto getById(User user, Long id) {
        MedicalRecord record = records.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Medical record not found."));
        authorization.requireOwnPatient(user, record.getPatient().getId());
        audit.log(user.getEmail(), user.getRole().name(), "VIEW", "medical_record#" + record.getId(),
                "Medical record viewed");
        return new MedicalRecordDto(record.getId(), record.getTitle(), record.getNotes(),
                record.getDoctor() == null ? "Patient" : record.getDoctor().getUser().getFullName(),
                record.getCreatedAt().toString());
    }

    public List<MedicalRecordDto> forPatient(User user, Long patientId) {
        Patient patient = authorization.requireOwnPatient(user, patientId);
        audit.log(user.getEmail(), user.getRole().name(), "VIEW", "medical_records:patient#" + patientId,
                "Medical records viewed");
        return records.findByPatientIdOrderByCreatedAtDesc(patient.getId()).stream()
                .map(r -> new MedicalRecordDto(r.getId(), r.getTitle(), r.getNotes(),
                        r.getDoctor() == null ? "Patient" : r.getDoctor().getUser().getFullName(),
                        r.getCreatedAt().toString())).toList();
    }

    @Transactional
    public MedicalRecordDto add(User doctorUser, CreateMedicalRecordRequest req) {
        Doctor doctor = authorization.requireDoctor(doctorUser);
        Patient patient = patients.findById(req.patientId())
                .orElseThrow(() -> new ResourceNotFoundException("Patient not found."));
        authorization.requireDoctorAuthorized(doctorUser, patient.getId());
        MedicalRecord record = new MedicalRecord();
        record.setPatient(patient);
        record.setDoctor(doctor);
        record.setTitle(req.title());
        record.setNotes(req.notes());
        record.setClinicalObservations(req.clinicalObservations());
        record = records.save(record);
        audit.log(doctorUser.getEmail(), "DOCTOR", "CREATE", "medical_record#" + record.getId(),
                "Consultation note added for patient#" + patient.getId());
        return new MedicalRecordDto(record.getId(), record.getTitle(), record.getNotes(),
                doctor.getUser().getFullName(), record.getCreatedAt().toString());
    }
}
