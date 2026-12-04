package com.meditrack.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalTime;

/** Weekly schedule DTOs (Phase 5). weekday is ISO 1–7 (Monday = 1). */
public class ScheduleDtos {
    public record ScheduleDto(Long id, Long doctorHospitalId, Long doctorId, String doctorName,
                              Long hospitalId, String hospitalName,
                              int weekday, LocalTime startTime, LocalTime endTime,
                              int slotDurationMin, boolean active) {}

    public record CreateScheduleRequest(
            @NotNull Long doctorHospitalId,
            @NotNull @Min(1) @Max(7) Integer weekday,
            @NotNull LocalTime startTime,
            @NotNull LocalTime endTime,
            @Min(5) @Max(240) Integer slotDurationMin,
            Boolean active) {}

    public record UpdateScheduleRequest(
            @Min(1) @Max(7) Integer weekday,
            LocalTime startTime,
            LocalTime endTime,
            @Min(5) @Max(240) Integer slotDurationMin,
            Boolean active) {}
}
