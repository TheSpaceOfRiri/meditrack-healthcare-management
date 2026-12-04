package com.meditrack.service;

import com.meditrack.dto.AppointmentDtos.*;
import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.ForbiddenException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/**
 * Appointment booking with double-booking prevention:
 * 1) service check (existsByDoctorIdAndAppointmentDateAndStartTimeAndStatusNot),
 * 2) DB unique constraint uk_doctor_slot on (doctor, date, start_time),
 * 3) the whole booking runs in one transaction.
 * Cancelled slots are freed (the check ignores CANCELLED appointments).
 */
@Service
public class AppointmentService {
    private final AppointmentRepository appointments;
    private final PatientRepository patients;
    private final DoctorRepository doctors;
    private final AppointmentSlotRepository slots;
    private final HospitalRepository hospitals;
    private final DiagnosticServiceRepository diagnosticServices;
    private final NotificationService notifications;
    private final AuditService audit;

    public AppointmentService(AppointmentRepository appointments, PatientRepository patients,
                              DoctorRepository doctors, NotificationService notifications, AuditService audit,
                              AppointmentSlotRepository slots, HospitalRepository hospitals,
                              DiagnosticServiceRepository diagnosticServices) {
        this.appointments = appointments; this.patients = patients; this.doctors = doctors;
        this.notifications = notifications; this.audit = audit;
        this.slots = slots; this.hospitals = hospitals; this.diagnosticServices = diagnosticServices;
    }

    @Transactional
    public AppointmentDto book(User user, CreateAppointmentRequest req) {
        Patient patient = patients.findByUserId(user.getId())
                .orElseThrow(() -> new ForbiddenException("Patient profile not found."));
        Doctor doctor = doctors.findById(req.doctorId())
                .orElseThrow(() -> new ResourceNotFoundException("Doctor not found."));
        if (doctor.getStatus() != DoctorStatus.APPROVED) {
            throw new BadRequestException("This doctor is not currently accepting appointments.");
        }
        if (req.date().isBefore(LocalDate.now())) {
            throw new BadRequestException("Appointments cannot be booked in the past.");
        }
        if (appointments.existsByDoctorIdAndAppointmentDateAndStartTimeAndStatusNot(
                doctor.getId(), req.date(), req.startTime(), AppointmentStatus.CANCELLED)) {
            throw new BadRequestException("That time slot is already booked for this doctor. Please choose another slot.");
        }
        // Slot-based booking (Phase 3): when a slot id is given, claim that
        // slot in the same transaction. The uk_doctor_slot check above stays
        // as the fallback when no slot is given.
        AppointmentSlot slot = null;
        Hospital hospital = null;
        if (req.slotId() != null) {
            slot = slots.findById(req.slotId())
                    .orElseThrow(() -> new ResourceNotFoundException("Slot not found."));
            if (!slot.getSchedule().getDoctorHospital().getDoctor().getId().equals(doctor.getId())) {
                throw new BadRequestException("That slot does not belong to this doctor.");
            }
            if (slot.getStatus() != AppointmentSlotStatus.AVAILABLE) {
                throw new BadRequestException("That slot is no longer available. Please choose another slot.");
            }
            if (!slot.getSlotDate().equals(req.date()) || !slot.getStartTime().equals(req.startTime())) {
                throw new BadRequestException("The slot does not match the requested date and time.");
            }
            slot.setStatus(AppointmentSlotStatus.BOOKED);
            slots.save(slot);
            hospital = slot.getSchedule().getDoctorHospital().getHospital();
        } else if (req.hospitalId() != null) {
            hospital = hospitals.findById(req.hospitalId())
                    .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        }
        DiagnosticService diagnosticService = null;
        if (req.diagnosticServiceId() != null) {
            diagnosticService = diagnosticServices.findById(req.diagnosticServiceId())
                    .orElseThrow(() -> new ResourceNotFoundException("Diagnostic service not found."));
        }
        Appointment appt = new Appointment();
        appt.setPatient(patient);
        appt.setDoctor(doctor);
        appt.setAppointmentDate(req.date());
        appt.setStartTime(req.startTime());
        appt.setConsultationType(req.consultationType() == null ? ConsultationType.IN_PERSON : req.consultationType());
        appt.setStatus(AppointmentStatus.PENDING);
        appt.setReason(req.reason());
        appt.setHospital(hospital);
        appt.setAppointmentSlot(slot);
        appt.setDiagnosticService(diagnosticService);
        try {
            appt = appointments.save(appt);
        } catch (DataIntegrityViolationException e) {
            throw new BadRequestException("That time slot is already booked for this doctor. Please choose another slot.");
        }
        notifications.notify(doctor.getUser(), "New appointment request",
                patient.getUser().getFullName() + " requested an appointment on " + req.date() + " at " + req.startTime() + ".", "APPOINTMENT");
        notifications.notify(user, "Appointment requested",
                "Your appointment request with " + doctor.getUser().getFullName() + " on " + req.date() + " at " + req.startTime() + " was sent.", "APPOINTMENT");
        audit.log(user.getEmail(), user.getRole().name(), "CREATE", "appointment#" + appt.getId(), "Booked with doctor#" + doctor.getId());
        return toDto(appt);
    }

    @Transactional
    public AppointmentDto reschedule(User user, Long id, RescheduleRequest req) {
        Appointment appt = getOwned(user, id);
        if (appt.getStatus() == AppointmentStatus.CANCELLED || appt.getStatus() == AppointmentStatus.COMPLETED) {
            throw new BadRequestException("This appointment can no longer be rescheduled.");
        }
        if (appointments.existsByDoctorIdAndAppointmentDateAndStartTimeAndStatusNot(
                appt.getDoctor().getId(), req.date(), req.startTime(), AppointmentStatus.CANCELLED)) {
            throw new BadRequestException("That time slot is already booked for this doctor. Please choose another slot.");
        }
        appt.setAppointmentDate(req.date());
        appt.setStartTime(req.startTime());
        appt.setStatus(AppointmentStatus.PENDING);
        appt = appointments.save(appt);
        notifyBoth(appt, "Appointment rescheduled", "Your appointment was rescheduled to " + req.date() + " at " + req.startTime() + ".");
        return toDto(appt);
    }

    @Transactional
    public AppointmentDto cancel(User user, Long id) {
        Appointment appt = getOwned(user, id);
        if (appt.getStatus() == AppointmentStatus.CANCELLED) {
            throw new BadRequestException("This appointment is already cancelled.");
        }
        appt.setStatus(AppointmentStatus.CANCELLED);
        appt = appointments.save(appt);
        notifyBoth(appt, "Appointment cancelled", "The appointment on " + appt.getAppointmentDate() + " at " + appt.getStartTime() + " was cancelled.");
        return toDto(appt);
    }

    @Transactional
    public AppointmentDto updateStatus(User doctorUser, Long id, AppointmentStatus status) {
        Appointment appt = appointments.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Appointment not found."));
        Doctor doctor = doctors.findByUserId(doctorUser.getId())
                .orElseThrow(() -> new ForbiddenException("Doctor profile not found."));
        if (!appt.getDoctor().getId().equals(doctor.getId()) && doctorUser.getRole() != Role.PLATFORM_ADMIN) {
            throw new ForbiddenException("You can only update your own appointments.");
        }
        appt.setStatus(status);
        appt = appointments.save(appt);
        notifyBoth(appt, "Appointment " + status.name().toLowerCase(),
                "Your appointment on " + appt.getAppointmentDate() + " is now " + status.name().toLowerCase() + ".");
        return toDto(appt);
    }

    /**
     * Single-appointment read. Ownership is enforced by getOwned(): the
     * owning patient, the assigned doctor, or a PLATFORM_ADMIN may read it.
     */
    public AppointmentDto getById(User user, Long id) {
        return toDto(getOwned(user, id));
    }

    public List<AppointmentDto> myAppointments(User user) {
        if (user.getRole() == Role.DOCTOR) {
            Doctor doctor = doctors.findByUserId(user.getId()).orElseThrow(() -> new ForbiddenException("Doctor profile not found."));
            return appointments.findByDoctorIdOrderByAppointmentDateAscStartTimeAsc(doctor.getId()).stream().map(AppointmentService::toDto).toList();
        }
        Patient patient = patients.findByUserId(user.getId()).orElseThrow(() -> new ForbiddenException("Patient profile not found."));
        return appointments.findByPatientIdOrderByAppointmentDateDescStartTimeDesc(patient.getId()).stream().map(AppointmentService::toDto).toList();
    }

    public List<LocalTime> availableSlots(Long doctorId, LocalDate date) {
        List<LocalTime> all = List.of(
                LocalTime.of(9, 0), LocalTime.of(9, 30), LocalTime.of(10, 0), LocalTime.of(10, 30),
                LocalTime.of(11, 0), LocalTime.of(11, 30), LocalTime.of(15, 0), LocalTime.of(15, 30),
                LocalTime.of(16, 0), LocalTime.of(16, 30), LocalTime.of(17, 0));
        List<LocalTime> taken = appointments.findByDoctorIdAndAppointmentDateOrderByStartTimeAsc(doctorId, date).stream()
                .filter(a -> a.getStatus() != AppointmentStatus.CANCELLED)
                .map(Appointment::getStartTime).toList();
        return all.stream().filter(t -> !taken.contains(t)).toList();
    }

    private Appointment getOwned(User user, Long id) {
        Appointment appt = appointments.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Appointment not found."));
        if (user.getRole() == Role.PATIENT
                && (appt.getPatient().getUser() == null || !appt.getPatient().getUser().getId().equals(user.getId()))) {
            throw new ForbiddenException("You can only manage your own appointments.");
        }
        if (user.getRole() == Role.DOCTOR) {
            Doctor doctor = doctors.findByUserId(user.getId()).orElseThrow(() -> new ForbiddenException("Doctor profile not found."));
            if (!appt.getDoctor().getId().equals(doctor.getId())) {
                throw new ForbiddenException("You can only manage your own appointments.");
            }
        }
        return appt;
    }

    private void notifyBoth(Appointment appt, String title, String message) {
        notifications.notify(appt.getPatient().getUser(), title, message, "APPOINTMENT");
        notifications.notify(appt.getDoctor().getUser(), title, message, "APPOINTMENT");
    }

    public static AppointmentDto toDto(Appointment a) {
        return new AppointmentDto(a.getId(),
                a.getPatient().getUser().getFullName(),
                a.getDoctor().getUser().getFullName(),
                a.getDoctor().getSpecialization().getName(),
                a.getAppointmentDate(), a.getStartTime(), a.getConsultationType(),
                a.getStatus(), a.getReason());
    }
}
