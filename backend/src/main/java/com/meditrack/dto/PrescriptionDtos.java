package com.meditrack.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;

public class PrescriptionDtos {
    public record PrescriptionItemRequest(
            @NotBlank String medication, @NotBlank String dosage,
            @NotBlank String frequency, @NotBlank String duration) {}

    public record CreatePrescriptionRequest(
            @NotNull Long patientId,
            Long appointmentId,
            @NotEmpty @Valid List<PrescriptionItemRequest> items,
            String instructions, String followUp) {}

    public record PrescriptionItemDto(String medication, String dosage, String frequency, String duration) {}

    public record PrescriptionDto(Long id, String patientName, String doctorName, LocalDate date,
                                  List<PrescriptionItemDto> items, String instructions, String followUp) {}
}
