package com.meditrack.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;

/** Diagnostic catalogue + price-comparison DTOs (Phase 3). Prices are in taka. */
public class DiagnosticDtos {
    public record DiagnosticTestDto(Long id, String name, String category, String description,
                                    String preparationNotes) {}

    public record DiagnosticCentreDto(Long id, String name, Long hospitalId, String hospitalName,
                                      String address, String city, String phone,
                                      String status, boolean isSample) {}

    public record DiagnosticServiceDto(Long id, Long centreId, String centreName,
                                       Long testId, String testName,
                                       BigDecimal price, BigDecimal discountPrice, boolean available) {}

    /**
     * One centre's price for a test, for the price-comparison view.
     * effectivePrice is discountPrice when present, else price; the compare
     * endpoint returns these sorted by effectivePrice ascending.
     */
    public record TestPriceDto(Long centreId, String centreName, String centreCity, String centrePhone,
                               BigDecimal price, BigDecimal discountPrice, BigDecimal effectivePrice,
                               boolean available, boolean isSample) {}

    public record CreateDiagnosticServiceRequest(
            @NotNull Long diagnosticCentreId,
            @NotNull Long diagnosticTestId,
            @NotNull @DecimalMin(value = "0.00", inclusive = true) BigDecimal price,
            @DecimalMin(value = "0.00", inclusive = true) BigDecimal discountPrice,
            Boolean available) {}

    public record UpdateDiagnosticServiceRequest(
            @DecimalMin(value = "0.00", inclusive = true) BigDecimal price,
            @DecimalMin(value = "0.00", inclusive = true) BigDecimal discountPrice,
            Boolean available) {}
}
