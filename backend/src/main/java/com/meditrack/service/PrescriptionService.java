package com.meditrack.service;

import java.awt.Color;
import com.lowagie.text.*;
import com.lowagie.text.pdf.PdfWriter;
import com.meditrack.dto.PrescriptionDtos.*;
import com.meditrack.exception.ForbiddenException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.util.List;

/**
 * Prescriptions are created ONLY by authorized doctors, for patients they are
 * authorized to treat. There is no automatic prescribing system.
 * PDF generation uses OpenPDF and runs server-side.
 */
@Service
public class PrescriptionService {
    private final PrescriptionRepository prescriptions;
    private final PatientRepository patients;
    private final DoctorRepository doctors;
    private final NotificationService notifications;
    private final AuditService audit;
    private final AuthorizationService authorization;

    public PrescriptionService(PrescriptionRepository prescriptions, PatientRepository patients,
                               DoctorRepository doctors, NotificationService notifications,
                               AuditService audit, AuthorizationService authorization) {
        this.prescriptions = prescriptions; this.patients = patients; this.doctors = doctors;
        this.notifications = notifications; this.audit = audit; this.authorization = authorization;
    }

    @Transactional
    public PrescriptionDto create(User doctorUser, CreatePrescriptionRequest req) {
        Doctor doctor = authorization.requireDoctor(doctorUser);
        if (doctor.getStatus() != DoctorStatus.APPROVED) {
            throw new ForbiddenException("Only approved doctors can issue prescriptions.");
        }
        Patient patient = patients.findById(req.patientId())
                .orElseThrow(() -> new ResourceNotFoundException("Patient not found."));
        authorization.requireDoctorAuthorized(doctorUser, patient.getId());
        Prescription rx = new Prescription();
        rx.setPatient(patient);
        rx.setDoctor(doctor);
        rx.setInstructions(req.instructions());
        rx.setFollowUpRecommendation(req.followUp());
        if (req.appointmentId() != null) {
            // Appointment linkage is validated by the caller owning the appointment.
        }
        for (var item : req.items()) {
            PrescriptionItem pi = new PrescriptionItem();
            pi.setMedicationName(item.medication());
            pi.setDosage(item.dosage());
            pi.setFrequency(item.frequency());
            pi.setDuration(item.duration());
            rx.addItem(pi);
        }
        rx = prescriptions.save(rx);
        notifications.notify(patient.getUser(), "New prescription",
                doctor.getUser().getFullName() + " issued a new prescription.", "PRESCRIPTION");
        audit.log(doctorUser.getEmail(), "DOCTOR", "CREATE", "prescription#" + rx.getId(),
                "Issued for patient#" + patient.getId());
        return toDto(rx);
    }

    public List<PrescriptionDto> forPatient(User user, Long patientId) {
        Patient patient = authorization.requireOwnPatient(user, patientId);
        return prescriptions.findByPatientIdOrderByPrescriptionDateDesc(patient.getId()).stream().map(PrescriptionService::toDto).toList();
    }

    public PrescriptionDto get(User user, Long id) {
        Prescription rx = prescriptions.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Prescription not found."));
        authorization.requireOwnPatient(user, rx.getPatient().getId());
        return toDto(rx);
    }

    /** Generates the prescription PDF. Only the owning patient or the issuing doctor may download it. */
    public byte[] generatePdf(User user, Long id) {
        Prescription rx = prescriptions.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Prescription not found."));
        authorization.requireOwnPatient(user, rx.getPatient().getId());
        audit.log(user.getEmail(), user.getRole().name(), "VIEW", "prescription#" + id + "/pdf", "Prescription PDF downloaded");
        try {
            Document doc = new Document(PageSize.A4, 48, 48, 48, 48);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            PdfWriter.getInstance(doc, out);
            doc.open();
            Font title = new Font(Font.HELVETICA, 20, Font.BOLD, new Color(37, 99, 166));
            Font heading = new Font(Font.HELVETICA, 13, Font.BOLD, new Color(23, 50, 77));
            Font body = new Font(Font.HELVETICA, 11, Font.NORMAL);
            doc.add(new Paragraph("CareBridge — Prescription", title));
            doc.add(new Paragraph("Smart Healthcare Management Platform", body));
            doc.add(new Paragraph(" "));
            doc.add(new Paragraph("Doctor: " + rx.getDoctor().getUser().getFullName()
                    + " (" + rx.getDoctor().getSpecialization().getName() + ")", heading));
            doc.add(new Paragraph("Patient: " + rx.getPatient().getUser().getFullName(), body));
            doc.add(new Paragraph("Date: " + rx.getPrescriptionDate(), body));
            doc.add(new Paragraph(" "));
            doc.add(new Paragraph("Medications", heading));
            for (PrescriptionItem item : rx.getItems()) {
                doc.add(new Paragraph("- " + item.getMedicationName() + " — " + item.getDosage()
                        + ", " + item.getFrequency() + ", for " + item.getDuration(), body));
            }
            doc.add(new Paragraph(" "));
            if (rx.getInstructions() != null) doc.add(new Paragraph("Instructions: " + rx.getInstructions(), body));
            if (rx.getFollowUpRecommendation() != null) doc.add(new Paragraph("Follow-up: " + rx.getFollowUpRecommendation(), body));
            doc.add(new Paragraph(" "));
            doc.add(new Paragraph("This prescription was issued by an authorized doctor on CareBridge. "
                    + "It is a demonstration document with fictional data and does not replace professional medical advice.", body));
            doc.close();
            return out.toByteArray();
        } catch (Exception e) {
            // Deliberately a plain RuntimeException, NOT IllegalStateException:
            // GlobalExceptionHandler maps IllegalStateException to 503 (a
            // dependency not configured / unreachable), while a PDF failure
            // is a plain 500. The generic handler returns a fixed message,
            // so no internal detail leaks to the client.
            throw new RuntimeException("Could not generate prescription PDF.", e);
        }
    }

    public static PrescriptionDto toDto(Prescription rx) {
        return new PrescriptionDto(rx.getId(),
                rx.getPatient().getUser().getFullName(),
                rx.getDoctor().getUser().getFullName(),
                rx.getPrescriptionDate(),
                rx.getItems().stream().map(i -> new PrescriptionItemDto(
                        i.getMedicationName(), i.getDosage(), i.getFrequency(), i.getDuration())).toList(),
                rx.getInstructions(), rx.getFollowUpRecommendation());
    }
}
