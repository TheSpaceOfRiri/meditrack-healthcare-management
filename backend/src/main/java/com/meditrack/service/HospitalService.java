package com.meditrack.service;

import com.meditrack.dto.AppointmentDtos.AppointmentDto;
import com.meditrack.dto.HospitalDtos.*;
import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.ForbiddenException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Hospital discovery (public) and management (hospital / platform admins).
 * A HOSPITAL_ADMIN may only manage their own hospital; a PLATFORM_ADMIN may
 * manage any hospital and is the only role that can approve or suspend one.
 */
@Service
public class HospitalService {
    private final HospitalRepository hospitals;
    private final HospitalAdminRepository hospitalAdmins;
    private final DoctorHospitalRepository affiliations;
    private final DoctorRepository doctors;
    private final AppointmentRepository appointments;

    public HospitalService(HospitalRepository hospitals, HospitalAdminRepository hospitalAdmins,
                           DoctorHospitalRepository affiliations, DoctorRepository doctors,
                           AppointmentRepository appointments) {
        this.hospitals = hospitals; this.hospitalAdmins = hospitalAdmins; this.affiliations = affiliations;
        this.doctors = doctors; this.appointments = appointments;
    }

    /** Public discovery. Defaults to APPROVED only; an explicit status param overrides the default. */
    public List<HospitalDto> list(String q, String city, HospitalStatus status, HospitalType type) {
        HospitalStatus effective = status != null ? status : HospitalStatus.APPROVED;
        List<Hospital> list = city != null && !city.isBlank()
                ? hospitals.findByStatusAndCity(effective, city)
                : hospitals.findByStatus(effective);
        return list.stream()
                .filter(h -> type == null || h.getType() == type)
                .filter(h -> q == null || q.isBlank() || h.getName().toLowerCase().contains(q.toLowerCase()))
                .map(HospitalService::toDto).toList();
    }

    public HospitalDetailDto getDetail(Long id) {
        Hospital h = hospitals.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        List<DoctorAffiliationDto> doctors = affiliations.findByHospitalIdAndStatus(id, HospitalStatus.APPROVED).stream()
                .map(dh -> new DoctorAffiliationDto(dh.getDoctor().getId(), dh.getDoctor().getUser().getFullName(),
                        dh.getDoctor().getSpecialization().getName(), dh.getDoctor().getSpecialization().getId(),
                        dh.getDoctor().getExperienceYears(),
                        dh.getConsultationFee() == null ? null : dh.getConsultationFee().toString(),
                        dh.getStatus().name()))
                .toList();
        return new HospitalDetailDto(toDto(h), doctors);
    }

    @Transactional
    public HospitalDto create(User user, CreateHospitalRequest req) {
        if (user.getRole() == Role.HOSPITAL_ADMIN && hospitalAdmins.findByUserId(user.getId()).isPresent()) {
            throw new BadRequestException("You already administer a hospital.");
        }
        Hospital h = new Hospital();
        h.setName(req.name());
        h.setType(req.type() == null ? HospitalType.HOSPITAL : req.type());
        h.setAddress(req.address());
        h.setCity(req.city());
        h.setDistrict(req.district());
        h.setPhone(req.phone());
        h.setEmail(req.email());
        h.setWebsite(req.website());
        h.setDescription(req.description());
        h.setEstablishedYear(req.establishedYear());
        h.setBedCount(req.bedCount());
        h.setEmergency(req.emergency() != null && req.emergency());
        h.setStatus(HospitalStatus.PENDING);
        h.setVerified(false);
        h = hospitals.save(h);
        if (user.getRole() == Role.HOSPITAL_ADMIN) {
            HospitalAdmin link = new HospitalAdmin();
            link.setUser(user);
            link.setHospital(h);
            hospitalAdmins.save(link);
        }
        return toDto(h);
    }

    @Transactional
    public HospitalDto update(User user, Long id, UpdateHospitalRequest req) {
        Hospital h = hospitals.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        requireManageable(user, h);
        if (req.name() != null) h.setName(req.name());
        if (req.type() != null) h.setType(req.type());
        if (req.address() != null) h.setAddress(req.address());
        if (req.city() != null) h.setCity(req.city());
        if (req.district() != null) h.setDistrict(req.district());
        if (req.phone() != null) h.setPhone(req.phone());
        if (req.email() != null) h.setEmail(req.email());
        if (req.website() != null) h.setWebsite(req.website());
        if (req.description() != null) h.setDescription(req.description());
        if (req.establishedYear() != null) h.setEstablishedYear(req.establishedYear());
        if (req.bedCount() != null) h.setBedCount(req.bedCount());
        if (req.emergency() != null) h.setEmergency(req.emergency());
        return toDto(hospitals.save(h));
    }

    @Transactional
    public HospitalDto approve(User user, Long id) {
        requirePlatformAdmin(user);
        Hospital h = hospitals.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        h.setStatus(HospitalStatus.APPROVED);
        return toDto(hospitals.save(h));
    }

    @Transactional
    public HospitalDto suspend(User user, Long id) {
        requirePlatformAdmin(user);
        Hospital h = hospitals.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        h.setStatus(HospitalStatus.SUSPENDED);
        return toDto(hospitals.save(h));
    }

    /** Platform admin only: mark a hospital verified (or remove the mark). */
    @Transactional
    public HospitalDto setVerified(User user, Long id, boolean verified) {
        requirePlatformAdmin(user);
        Hospital h = hospitals.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        h.setVerified(verified);
        return toDto(hospitals.save(h));
    }

    // -- Doctor–hospital affiliations (Phase 5) ---------------------------
    // A hospital admin may only touch their own hospital — passing another
    // hospital's id is a 403, never another hospital's data. A platform
    // admin may manage any hospital. New affiliations are APPROVED: the
    // hospital admin vouches for a doctor at their own hospital.

    public List<AffiliationDto> listAffiliations(User user, Long hospitalId) {
        Hospital h = hospitals.findById(hospitalId)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        requireManageable(user, h);
        return affiliations.findByHospitalId(hospitalId).stream().map(HospitalService::toAffiliationDto).toList();
    }

    @Transactional
    public AffiliationDto addDoctor(User user, Long hospitalId, AddAffiliationRequest req) {
        Hospital h = hospitals.findById(hospitalId)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        requireManageable(user, h);
        Doctor doctor = doctors.findById(req.doctorId())
                .orElseThrow(() -> new ResourceNotFoundException("Doctor not found."));
        if (doctor.getStatus() != DoctorStatus.APPROVED) {
            throw new BadRequestException("Only approved doctors can be added to a hospital.");
        }
        if (affiliations.findByDoctorIdAndHospitalId(doctor.getId(), hospitalId).isPresent()) {
            throw new BadRequestException("This doctor is already affiliated with the hospital.");
        }
        DoctorHospital dh = new DoctorHospital();
        dh.setDoctor(doctor);
        dh.setHospital(h);
        dh.setConsultationFee(req.consultationFee());
        dh.setStatus(HospitalStatus.APPROVED);
        return toAffiliationDto(affiliations.save(dh));
    }

    @Transactional
    public AffiliationDto updateAffiliationFee(User user, Long hospitalId, Long doctorId,
                                               UpdateAffiliationFeeRequest req) {
        Hospital h = hospitals.findById(hospitalId)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        requireManageable(user, h);
        DoctorHospital dh = affiliations.findByDoctorIdAndHospitalId(doctorId, hospitalId)
                .orElseThrow(() -> new ResourceNotFoundException("Affiliation not found."));
        dh.setConsultationFee(req.consultationFee());
        return toAffiliationDto(affiliations.save(dh));
    }

    @Transactional
    public void removeAffiliation(User user, Long hospitalId, Long doctorId) {
        Hospital h = hospitals.findById(hospitalId)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        requireManageable(user, h);
        DoctorHospital dh = affiliations.findByDoctorIdAndHospitalId(doctorId, hospitalId)
                .orElseThrow(() -> new ResourceNotFoundException("Affiliation not found."));
        affiliations.delete(dh);
    }

    /** Appointments at one hospital, scoped to the hospital's own admin. */
    public List<AppointmentDto> listAppointments(User user, Long hospitalId) {
        Hospital h = hospitals.findById(hospitalId)
                .orElseThrow(() -> new ResourceNotFoundException("Hospital not found."));
        requireManageable(user, h);
        return appointments.findByHospitalIdOrderByAppointmentDateDescStartTimeDesc(hospitalId).stream()
                .map(AppointmentService::toDto).toList();
    }

    private static AffiliationDto toAffiliationDto(DoctorHospital dh) {
        return new AffiliationDto(dh.getId(), dh.getDoctor().getId(),
                dh.getDoctor().getUser().getFullName(),
                dh.getDoctor().getSpecialization().getName(),
                dh.getHospital().getId(), dh.getHospital().getName(),
                dh.getConsultationFee() == null ? null : dh.getConsultationFee().toString(),
                dh.getStatus().name());
    }

    private void requireManageable(User user, Hospital h) {
        if (user.getRole() == Role.PLATFORM_ADMIN) return;
        if (user.getRole() == Role.HOSPITAL_ADMIN) {
            HospitalAdmin link = hospitalAdmins.findByUserId(user.getId())
                    .orElseThrow(() -> new ForbiddenException("You do not administer a hospital."));
            if (link.getHospital().getId().equals(h.getId())) return;
        }
        throw new ForbiddenException("You can only manage your own hospital.");
    }

    private void requirePlatformAdmin(User user) {
        if (user.getRole() != Role.PLATFORM_ADMIN) {
            throw new ForbiddenException("Only a platform admin can do this.");
        }
    }

    public static HospitalDto toDto(Hospital h) {
        return new HospitalDto(h.getId(), h.getName(), h.getType().name(), h.getAddress(), h.getCity(),
                h.getDistrict(), h.getPhone(), h.getEmail(), h.getWebsite(), h.getDescription(),
                h.getEstablishedYear(), h.getBedCount(), h.isEmergency(), h.getStatus().name(),
                h.isVerified(), h.isSample());
    }
}
