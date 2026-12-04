package com.meditrack.repository;

import com.meditrack.model.Schedule;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface ScheduleRepository extends JpaRepository<Schedule, Long> {
    List<Schedule> findByDoctorHospitalIdAndActiveTrue(Long doctorHospitalId);
    List<Schedule> findByDoctorHospitalId(Long doctorHospitalId);
}
