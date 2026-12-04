package com.meditrack.service;

import com.meditrack.dto.CommonDtos.DoctorDto;
import com.meditrack.model.Doctor;
import com.meditrack.model.DoctorHospital;
import com.meditrack.model.DoctorStatus;
import com.meditrack.model.HospitalStatus;
import com.meditrack.repository.DoctorHospitalRepository;
import com.meditrack.repository.DoctorRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/** Public doctor search (profiles only — no medical data). */
@Service
public class DoctorService {
    private final DoctorRepository doctors;
    private final DoctorHospitalRepository affiliations;

    public DoctorService(DoctorRepository doctors, DoctorHospitalRepository affiliations) {
        this.doctors = doctors; this.affiliations = affiliations;
    }

    public List<DoctorDto> search(String query, Long specializationId) {
        return search(query, specializationId, null, null, null);
    }

    /**
     * Extended search (Phase 3). hospitalId / city match the doctor's
     * APPROVED affiliations; maxFee compares the lowest per-hospital fee
     * (falling back to the doctor's platform fee) — a doctor with no fee
     * anywhere is excluded when maxFee is set, rather than guessed at.
     */
    public List<DoctorDto> search(String query, Long specializationId, Long hospitalId,
                                  String city, BigDecimal maxFee) {
        List<Doctor> base = specializationId != null
                ? doctors.findBySpecializationIdAndStatus(specializationId, DoctorStatus.APPROVED)
                : doctors.findByStatus(DoctorStatus.APPROVED);
        List<DoctorDto> out = new ArrayList<>();
        for (Doctor d : base) {
            if (query != null && !query.isBlank()
                    && !d.getUser().getFullName().toLowerCase().contains(query.toLowerCase())) continue;
            List<DoctorHospital> dh = (hospitalId != null || (city != null && !city.isBlank()) || maxFee != null)
                    ? approvedAffiliations(d.getId()) : List.of();
            if (hospitalId != null
                    && dh.stream().noneMatch(x -> x.getHospital().getId().equals(hospitalId))) continue;
            if (city != null && !city.isBlank()
                    && dh.stream().noneMatch(x -> x.getHospital().getCity() != null
                            && x.getHospital().getCity().equalsIgnoreCase(city))) continue;
            if (maxFee != null) {
                BigDecimal fee = effectiveFee(d, dh);
                if (fee == null || fee.compareTo(maxFee) > 0) continue;
            }
            out.add(toDto(d));
        }
        return out;
    }

    public DoctorDto get(Long id) {
        var d = doctors.findById(id).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Doctor not found."));
        return toDto(d);
    }

    private List<DoctorHospital> approvedAffiliations(Long doctorId) {
        return affiliations.findByDoctorId(doctorId).stream()
                .filter(dh -> dh.getStatus() == HospitalStatus.APPROVED)
                .toList();
    }

    /** Lowest approved per-hospital fee, else the doctor's fallback fee, else null. */
    private BigDecimal effectiveFee(Doctor d, List<DoctorHospital> dh) {
        BigDecimal min = dh.stream()
                .map(DoctorHospital::getConsultationFee)
                .filter(f -> f != null)
                .min(BigDecimal::compareTo).orElse(null);
        return min != null ? min : d.getConsultationFee();
    }

    private static DoctorDto toDto(Doctor d) {
        return new DoctorDto(d.getId(), d.getUser().getFullName(), d.getSpecialization().getName(),
                d.getSpecialization().getId(), d.getExperienceYears(), d.getBio(),
                d.getConsultationFee() == null ? null : d.getConsultationFee().toString(),
                d.getStatus().name());
    }
}
