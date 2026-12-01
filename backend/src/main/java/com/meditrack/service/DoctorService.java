package com.meditrack.service;

import com.meditrack.dto.CommonDtos.DoctorDto;
import com.meditrack.model.DoctorStatus;
import com.meditrack.repository.DoctorRepository;
import org.springframework.stereotype.Service;

import java.util.List;

/** Public doctor search (profiles only — no medical data). */
@Service
public class DoctorService {
    private final DoctorRepository doctors;

    public DoctorService(DoctorRepository doctors) { this.doctors = doctors; }

    public List<DoctorDto> search(String query, Long specializationId) {
        List<com.meditrack.model.Doctor> list = specializationId != null
                ? doctors.findBySpecializationIdAndStatus(specializationId, DoctorStatus.APPROVED)
                : doctors.findByStatus(DoctorStatus.APPROVED);
        return list.stream()
                .filter(d -> query == null || query.isBlank()
                        || d.getUser().getFullName().toLowerCase().contains(query.toLowerCase()))
                .map(d -> new DoctorDto(d.getId(), d.getUser().getFullName(), d.getSpecialization().getName(),
                        d.getSpecialization().getId(), d.getExperienceYears(), d.getBio(),
                        d.getConsultationFee() == null ? null : d.getConsultationFee().toString(),
                        d.getStatus().name()))
                .toList();
    }

    public DoctorDto get(Long id) {
        var d = doctors.findById(id).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Doctor not found."));
        return new DoctorDto(d.getId(), d.getUser().getFullName(), d.getSpecialization().getName(),
                d.getSpecialization().getId(), d.getExperienceYears(), d.getBio(),
                d.getConsultationFee() == null ? null : d.getConsultationFee().toString(), d.getStatus().name());
    }
}
