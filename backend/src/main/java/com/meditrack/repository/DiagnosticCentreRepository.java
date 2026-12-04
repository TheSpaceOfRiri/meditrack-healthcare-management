package com.meditrack.repository;

import com.meditrack.model.DiagnosticCentre;
import com.meditrack.model.HospitalStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface DiagnosticCentreRepository extends JpaRepository<DiagnosticCentre, Long> {
    List<DiagnosticCentre> findByStatus(HospitalStatus status);
    List<DiagnosticCentre> findByCity(String city);
    List<DiagnosticCentre> findByHospitalId(Long hospitalId);
}
