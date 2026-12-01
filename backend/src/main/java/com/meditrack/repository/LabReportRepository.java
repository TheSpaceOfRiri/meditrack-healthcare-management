package com.meditrack.repository;

import com.meditrack.model.LabReport;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
@Repository
public interface LabReportRepository extends JpaRepository<LabReport, Long> {
    List<LabReport> findByPatientIdOrderByTestDateDesc(Long patientId);
    List<LabReport> findByDoctorIdOrderByTestDateDesc(Long doctorId);
}
