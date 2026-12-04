package com.meditrack.dto;

import com.meditrack.dto.CommonDtos.DoctorDto;
import com.meditrack.dto.DiagnosticDtos.TestPriceDto;
import com.meditrack.dto.HospitalDtos.HospitalDto;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

/** CareBridge AI discovery assistant (Phase 6) DTOs. */
public class AiDtos {
    public record DiscoverRequest(@NotBlank @Size(max = 500) String query) {}

    /**
     * What the deterministic intent parser found in the query. Every field
     * comes from matching the query against the real catalogue vocabularies
     * (specializations, catalogue cities, fee numbers, test names) — never
     * from the language model.
     */
    public record DiscoverIntent(String specialization, Long specializationId, String city,
                                 BigDecimal maxFee, String testName, Long testId,
                                 String hospitalType, boolean emergencyOnly,
                                 boolean diagnosisConcern) {}

    /**
     * The discover response. The structured lists (doctors / hospitals /
     * testPrices) always come from real catalogue queries, never from the
     * model. aiSummary is a plain-language re-rank/summary of those rows
     * only, and is null when the AI key is not configured, when there is
     * nothing to summarise, or when the query asked for medical advice.
     */
    public record DiscoverResponse(String query, boolean aiConfigured, String aiSummary,
                                   String message, boolean diagnosisRefusal,
                                   DiscoverIntent intent, List<DoctorDto> doctors,
                                   List<HospitalDto> hospitals, List<TestPriceDto> testPrices) {}
}
