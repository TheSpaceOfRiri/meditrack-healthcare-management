package com.meditrack.repository;

import com.meditrack.model.Hospital;
import com.meditrack.model.HospitalStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface HospitalRepository extends JpaRepository<Hospital, Long> {
    List<Hospital> findByStatus(HospitalStatus status);
    List<Hospital> findByCity(String city);
    List<Hospital> findByStatusAndCity(HospitalStatus status, String city);
    List<Hospital> findByIsSample(boolean isSample);
}
