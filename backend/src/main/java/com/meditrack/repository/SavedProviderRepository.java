package com.meditrack.repository;

import com.meditrack.model.ProviderTargetType;
import com.meditrack.model.SavedProvider;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface SavedProviderRepository extends JpaRepository<SavedProvider, Long> {
    List<SavedProvider> findByPatientId(Long patientId);
    Optional<SavedProvider> findByPatientIdAndTargetTypeAndTargetId(Long patientId, ProviderTargetType targetType, Long targetId);
    boolean existsByPatientIdAndTargetTypeAndTargetId(Long patientId, ProviderTargetType targetType, Long targetId);
}
