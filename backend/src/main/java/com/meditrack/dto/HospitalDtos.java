package com.meditrack.dto;

import com.meditrack.model.HospitalStatus;
import com.meditrack.model.HospitalType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

/** Hospital discovery + management DTOs (Phase 3). */
public class HospitalDtos {
    public record HospitalDto(Long id, String name, String type, String address, String city, String district,
                              String phone, String email, String website, String description,
                              Integer establishedYear, Integer bedCount, boolean emergency,
                              String status, boolean verified, boolean isSample) {}

    /** One approved doctor affiliation, with the per-hospital fee. */
    public record DoctorAffiliationDto(Long doctorId, String doctorName, String specialization,
                                       Long specializationId, int experienceYears,
                                       String consultationFee, String status) {}

    public record HospitalDetailDto(HospitalDto hospital, List<DoctorAffiliationDto> doctors) {}

    public record CreateHospitalRequest(
            @NotBlank @Size(max = 200) String name,
            HospitalType type,
            @Size(max = 300) String address,
            @Size(max = 100) String city,
            @Size(max = 100) String district,
            @Size(max = 30) String phone,
            // Phase 7: email previously had only @Size — a non-email string
            // was accepted and stored. establishedYear / bedCount were
            // unbounded (e.g. a negative bed count was accepted).
            @Email @Size(max = 180) String email,
            @Size(max = 255) String website,
            @Size(max = 2000) String description,
            @Min(1800) @Max(2100) Integer establishedYear,
            @Min(0) Integer bedCount,
            Boolean emergency) {}

    public record UpdateHospitalRequest(
            @Size(max = 200) String name,
            HospitalType type,
            @Size(max = 300) String address,
            @Size(max = 100) String city,
            @Size(max = 100) String district,
            @Size(max = 30) String phone,
            @Size(max = 180) String email,
            @Size(max = 255) String website,
            @Size(max = 2000) String description,
            Integer establishedYear,
            Integer bedCount,
            Boolean emergency) {}

    /** One doctor–hospital affiliation, with the per-hospital fee. */
    public record AffiliationDto(Long id, Long doctorId, String doctorName, String specialization,
                                 Long hospitalId, String hospitalName,
                                 String consultationFee, String status) {}

    public record AddAffiliationRequest(
            @NotNull Long doctorId,
            @DecimalMin(value = "0.00", inclusive = true) BigDecimal consultationFee) {}

    public record UpdateAffiliationFeeRequest(
            @DecimalMin(value = "0.00", inclusive = true) BigDecimal consultationFee) {}

    public record SetVerifiedRequest(@NotNull Boolean verified) {}
}
