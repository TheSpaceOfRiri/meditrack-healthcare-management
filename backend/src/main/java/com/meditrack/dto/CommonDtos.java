package com.meditrack.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

public class CommonDtos {
    public record DoctorDto(Long id, String fullName, String specialization, Long specializationId,
                            int experienceYears, String bio, String consultationFee, String status) {}

    public record PatientProfileDto(Long id, String fullName, String email, LocalDate dateOfBirth,
                                    String phone, String address, String emergencyContact,
                                    String bloodGroup, String allergies, String conditions) {}

    public record UpdateProfileRequest(String fullName, LocalDate dateOfBirth, String phone,
                                       String address, String emergencyContact, String bloodGroup,
                                       String allergies, String conditions) {}

    public record MedicalRecordDto(Long id, String title, String notes, String author, String createdAt) {}

    // Phase 7: patientId was unvalidated — a missing patientId reached
    // MedicalRecordService.add(), where findById(null) threw a 500. It is
    // now a 400 with a field error, like every other required id.
    public record CreateMedicalRecordRequest(@NotNull Long patientId, @NotBlank String title,
                                             @NotBlank String notes, String clinicalObservations) {}

    public record LabReportDto(Long id, String testName, String category, LocalDate testDate,
                               String fileName, String status) {}

    public record NotificationDto(Long id, String title, String message, String type,
                                  boolean read, String createdAt) {}

    public record SpecializationDto(Long id, String name, String description) {}

    public record CreateSpecializationRequest(@NotBlank String name, String description) {}
}
