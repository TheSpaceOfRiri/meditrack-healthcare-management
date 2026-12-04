package com.meditrack.dto;

import com.meditrack.model.AppointmentStatus;
import com.meditrack.model.ConsultationType;
import jakarta.validation.constraints.FutureOrPresent;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.LocalTime;

public class AppointmentDtos {
    public record CreateAppointmentRequest(
            @NotNull Long doctorId,
            @NotNull @FutureOrPresent LocalDate date,
            @NotNull LocalTime startTime,
            ConsultationType consultationType,
            @Size(max = 500) String reason,
            Long hospitalId,
            Long slotId,
            Long diagnosticServiceId) {
        /** Pre-Phase-3 callers: same request with no hospital/slot/service. */
        public CreateAppointmentRequest(Long doctorId, LocalDate date, LocalTime startTime,
                                        ConsultationType consultationType, String reason) {
            this(doctorId, date, startTime, consultationType, reason, null, null, null);
        }
    }

    public record RescheduleRequest(
            @NotNull @FutureOrPresent LocalDate date,
            @NotNull LocalTime startTime) {}

    public record UpdateStatusRequest(@NotNull AppointmentStatus status) {}

    public record AppointmentDto(Long id, String patientName, String doctorName, String specialization,
                                 LocalDate date, LocalTime startTime, ConsultationType type,
                                 AppointmentStatus status, String reason) {}
}
