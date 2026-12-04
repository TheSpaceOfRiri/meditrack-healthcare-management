package com.meditrack.repository;

import com.meditrack.model.DiagnosticService;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface DiagnosticServiceRepository extends JpaRepository<DiagnosticService, Long> {
    List<DiagnosticService> findByDiagnosticCentreId(Long diagnosticCentreId);
    List<DiagnosticService> findByDiagnosticTestId(Long diagnosticTestId);
    List<DiagnosticService> findByDiagnosticTestIdAndAvailableTrue(Long diagnosticTestId);
    Optional<DiagnosticService> findByDiagnosticCentreIdAndDiagnosticTestId(Long diagnosticCentreId, Long diagnosticTestId);
}
