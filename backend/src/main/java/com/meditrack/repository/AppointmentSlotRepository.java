package com.meditrack.repository;

import com.meditrack.model.AppointmentSlot;
import com.meditrack.model.AppointmentSlotStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@Repository
public interface AppointmentSlotRepository extends JpaRepository<AppointmentSlot, Long> {
    List<AppointmentSlot> findByScheduleIdAndSlotDate(Long scheduleId, LocalDate slotDate);
    List<AppointmentSlot> findByScheduleIdAndSlotDateAndStatus(Long scheduleId, LocalDate slotDate, AppointmentSlotStatus status);
    boolean existsByScheduleIdAndSlotDateAndStartTimeAndStatusNot(Long scheduleId, LocalDate slotDate, LocalTime startTime, AppointmentSlotStatus status);
}
