package com.meditrack.service;

import com.meditrack.dto.ScheduleDtos.*;
import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.ForbiddenException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.AppointmentSlotStatus;
import com.meditrack.model.AppointmentStatus;
import com.meditrack.model.DoctorHospital;
import com.meditrack.model.HospitalAdmin;
import com.meditrack.model.Role;
import com.meditrack.model.Schedule;
import com.meditrack.model.User;
import com.meditrack.repository.AppointmentRepository;
import com.meditrack.repository.AppointmentSlotRepository;
import com.meditrack.repository.DoctorHospitalRepository;
import com.meditrack.repository.HospitalAdminRepository;
import com.meditrack.repository.ScheduleRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Slot generation from a doctor's weekly schedules at one hospital.
 * generateSlots derives start times from the active schedules matching the
 * date's weekday; listAvailableSlots subtracts booked appointments and
 * BOOKED/BLOCKED slot documents. A doctor with no affiliation at the
 * hospital has no generated slots (the caller falls back to the fixed
 * 11-slot day for unaffiliated doctors).
 */
@Service
public class ScheduleService {
    private final ScheduleRepository schedules;
    private final DoctorHospitalRepository affiliations;
    private final AppointmentRepository appointments;
    private final AppointmentSlotRepository slots;
    private final HospitalAdminRepository hospitalAdmins;

    public ScheduleService(ScheduleRepository schedules, DoctorHospitalRepository affiliations,
                           AppointmentRepository appointments, AppointmentSlotRepository slots) {
        this(schedules, affiliations, appointments, slots, null);
    }

    /** Spring uses this constructor (the 4-arg one above is kept so the
     * existing slot-generation test can construct the service directly). */
    @Autowired
    public ScheduleService(ScheduleRepository schedules, DoctorHospitalRepository affiliations,
                           AppointmentRepository appointments, AppointmentSlotRepository slots,
                           HospitalAdminRepository hospitalAdmins) {
        this.schedules = schedules; this.affiliations = affiliations;
        this.appointments = appointments; this.slots = slots;
        this.hospitalAdmins = hospitalAdmins;
    }

    public boolean hasAffiliation(Long doctorId, Long hospitalId) {
        return affiliations.findByDoctorIdAndHospitalId(doctorId, hospitalId).isPresent();
    }

    /** Start times for one doctor-hospital affiliation on one date. */
    public List<LocalTime> generateSlots(Long doctorHospitalId, LocalDate date) {
        int weekday = date.getDayOfWeek().getValue(); // ISO 1–7, Monday = 1
        List<LocalTime> out = new ArrayList<>();
        for (Schedule s : schedules.findByDoctorHospitalIdAndActiveTrue(doctorHospitalId)) {
            if (s.getWeekday() != weekday) continue;
            int duration = s.getSlotDurationMin() > 0 ? s.getSlotDurationMin() : 30;
            LocalTime t = s.getStartTime();
            while (!t.plusMinutes(duration).isAfter(s.getEndTime())) {
                if (!out.contains(t)) out.add(t);
                t = t.plusMinutes(duration);
            }
        }
        out.sort(LocalTime::compareTo);
        return out;
    }

    /** Generated times minus booked appointments minus BOOKED/BLOCKED slot docs. */
    public List<LocalTime> listAvailableSlots(Long doctorId, Long hospitalId, LocalDate date) {
        var dh = affiliations.findByDoctorIdAndHospitalId(doctorId, hospitalId).orElse(null);
        if (dh == null) return List.of();
        List<LocalTime> generated = generateSlots(dh.getId(), date);
        if (generated.isEmpty()) return generated;
        Set<LocalTime> taken = new HashSet<>();
        appointments.findByDoctorIdAndAppointmentDateOrderByStartTimeAsc(doctorId, date).stream()
                .filter(a -> a.getStatus() != AppointmentStatus.CANCELLED)
                .forEach(a -> taken.add(a.getStartTime()));
        for (Schedule s : schedules.findByDoctorHospitalIdAndActiveTrue(dh.getId())) {
            slots.findByScheduleIdAndSlotDate(s.getId(), date).stream()
                    .filter(slot -> slot.getStatus() == AppointmentSlotStatus.BOOKED
                            || slot.getStatus() == AppointmentSlotStatus.BLOCKED)
                    .forEach(slot -> taken.add(slot.getStartTime()));
        }
        return generated.stream().filter(t -> !taken.contains(t)).toList();
    }

    // -- Schedule create / update (Phase 5) --------------------------------
    // A hospital admin may only manage schedules of affiliations at their
    // own hospital; a platform admin any schedule. Passing another
    // hospital's affiliation id is a 403.

    @Transactional
    public ScheduleDto create(User user, CreateScheduleRequest req) {
        DoctorHospital dh = affiliations.findById(req.doctorHospitalId())
                .orElseThrow(() -> new ResourceNotFoundException("Affiliation not found."));
        requireManageable(user, dh);
        validateTimes(req.weekday(), req.startTime(), req.endTime(), req.slotDurationMin());
        boolean duplicate = schedules.findByDoctorHospitalId(dh.getId()).stream()
                .anyMatch(s -> s.getWeekday() == req.weekday() && s.getStartTime().equals(req.startTime()));
        if (duplicate) {
            throw new BadRequestException("A schedule already exists for this doctor on that weekday at that start time.");
        }
        Schedule s = new Schedule();
        s.setDoctorHospital(dh);
        s.setWeekday(req.weekday());
        s.setStartTime(req.startTime());
        s.setEndTime(req.endTime());
        s.setSlotDurationMin(req.slotDurationMin() != null ? req.slotDurationMin() : 30);
        s.setActive(req.active() == null || req.active());
        return toDto(schedules.save(s));
    }

    @Transactional
    public ScheduleDto update(User user, Long id, UpdateScheduleRequest req) {
        Schedule s = schedules.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Schedule not found."));
        requireManageable(user, s.getDoctorHospital());
        int weekday = req.weekday() != null ? req.weekday() : s.getWeekday();
        java.time.LocalTime start = req.startTime() != null ? req.startTime() : s.getStartTime();
        java.time.LocalTime end = req.endTime() != null ? req.endTime() : s.getEndTime();
        validateTimes(weekday, start, end, req.slotDurationMin());
        s.setWeekday(weekday);
        s.setStartTime(start);
        s.setEndTime(end);
        if (req.slotDurationMin() != null) s.setSlotDurationMin(req.slotDurationMin());
        if (req.active() != null) s.setActive(req.active());
        return toDto(schedules.save(s));
    }

    private void validateTimes(Integer weekday, java.time.LocalTime start,
                               java.time.LocalTime end, Integer slotDurationMin) {
        if (weekday == null || weekday < 1 || weekday > 7) {
            throw new BadRequestException("Weekday must be 1 (Monday) to 7 (Sunday).");
        }
        if (start == null || end == null || !end.isAfter(start)) {
            throw new BadRequestException("End time must be after start time.");
        }
        if (slotDurationMin != null && (slotDurationMin < 5 || slotDurationMin > 240)) {
            throw new BadRequestException("Slot length must be between 5 and 240 minutes.");
        }
    }

    private void requireManageable(User user, DoctorHospital dh) {
        if (user.getRole() == Role.PLATFORM_ADMIN) return;
        if (user.getRole() == Role.HOSPITAL_ADMIN && hospitalAdmins != null) {
            HospitalAdmin link = hospitalAdmins.findByUserId(user.getId()).orElse(null);
            if (link != null && link.getHospital().getId().equals(dh.getHospital().getId())) return;
        }
        throw new ForbiddenException("You can only manage schedules at your own hospital.");
    }

    public static ScheduleDto toDto(Schedule s) {
        DoctorHospital dh = s.getDoctorHospital();
        return new ScheduleDto(s.getId(), dh.getId(), dh.getDoctor().getId(),
                dh.getDoctor().getUser().getFullName(), dh.getHospital().getId(),
                dh.getHospital().getName(), s.getWeekday(), s.getStartTime(), s.getEndTime(),
                s.getSlotDurationMin(), s.isActive());
    }
}
