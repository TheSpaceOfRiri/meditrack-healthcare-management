package com.meditrack.repository;

import com.meditrack.model.HospitalAdmin;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface HospitalAdminRepository extends JpaRepository<HospitalAdmin, Long> {
    List<HospitalAdmin> findByHospitalId(Long hospitalId);
    Optional<HospitalAdmin> findByUserId(Long userId);
}
