package com.meditrack.repository;

import com.meditrack.model.OtpPurpose;
import com.meditrack.model.OtpVerification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface OtpVerificationRepository extends JpaRepository<OtpVerification, Long> {
    Optional<OtpVerification> findTopByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(String email, OtpPurpose purpose);
    List<OtpVerification> findByEmailAndPurposeOrderByCreatedAtDesc(String email, OtpPurpose purpose);
}
