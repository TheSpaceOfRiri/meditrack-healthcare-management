package com.meditrack.repository;

import com.meditrack.model.AiExplanation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;
@Repository
public interface AiExplanationRepository extends JpaRepository<AiExplanation, Long> {
    Optional<AiExplanation> findTopByLabReportIdOrderByCreatedAtDesc(Long labReportId);
    List<AiExplanation> findByPatientIdOrderByCreatedAtDesc(Long patientId);
}
