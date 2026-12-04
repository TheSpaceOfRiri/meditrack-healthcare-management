package com.meditrack.repository;

import com.meditrack.model.Appointment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import com.meditrack.model.AppointmentStatus;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
@Repository
public interface AppointmentRepository extends JpaRepository<Appointment, Long> {
    boolean existsByDoctorIdAndAppointmentDateAndStartTimeAndStatusNot(Long doctorId, LocalDate date, LocalTime startTime, AppointmentStatus status);
    List<Appointment> findByPatientIdOrderByAppointmentDateDescStartTimeDesc(Long patientId);
    List<Appointment> findByDoctorIdOrderByAppointmentDateAscStartTimeAsc(Long doctorId);
    List<Appointment> findByDoctorIdAndAppointmentDateOrderByStartTimeAsc(Long doctorId, LocalDate date);
    List<Appointment> findByHospitalIdOrderByAppointmentDateDescStartTimeDesc(Long hospitalId);
    List<Appointment> findByDoctorUserEmailOrderByAppointmentDateAscStartTimeAsc(String email);
    boolean existsByDoctorIdAndPatientId(Long doctorId, Long patientId);
    long countByStatus(AppointmentStatus status);
}
