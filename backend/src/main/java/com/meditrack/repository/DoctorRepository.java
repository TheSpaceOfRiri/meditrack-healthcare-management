package com.meditrack.repository;

import com.meditrack.model.Doctor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import com.meditrack.model.DoctorStatus;
import java.util.List;
import java.util.Optional;
@Repository
public interface DoctorRepository extends JpaRepository<Doctor, Long> {
    Optional<Doctor> findByUserId(Long userId);
    List<Doctor> findByStatus(DoctorStatus status);
    List<Doctor> findBySpecializationIdAndStatus(Long specializationId, DoctorStatus status);
    List<Doctor> findByStatusOrderByIdDesc(DoctorStatus status);
}
