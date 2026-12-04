package com.meditrack.repository;

import com.meditrack.model.DoctorHospital;
import com.meditrack.model.HospitalStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface DoctorHospitalRepository extends JpaRepository<DoctorHospital, Long> {
    List<DoctorHospital> findByHospitalId(Long hospitalId);
    List<DoctorHospital> findByDoctorId(Long doctorId);
    Optional<DoctorHospital> findByDoctorIdAndHospitalId(Long doctorId, Long hospitalId);
    List<DoctorHospital> findByHospitalIdAndStatus(Long hospitalId, HospitalStatus status);
}
