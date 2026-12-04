package com.meditrack.dto;

import com.meditrack.model.ProviderTargetType;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

/** Patient review DTOs (Phase 3). */
public class ReviewDtos {
    public record ReviewDto(Long id, String authorName, String targetType, Long targetId,
                            int rating, String comment, String status, LocalDateTime createdAt) {}

    public record CreateReviewRequest(
            @NotNull ProviderTargetType targetType,
            @NotNull Long targetId,
            @Min(1) @Max(5) int rating,
            @Size(max = 2000) String comment) {}
}
