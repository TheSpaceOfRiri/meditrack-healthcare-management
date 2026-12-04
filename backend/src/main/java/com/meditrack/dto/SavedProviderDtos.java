package com.meditrack.dto;

import com.meditrack.model.ProviderTargetType;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDateTime;

/** Saved-provider DTOs (Phase 3). */
public class SavedProviderDtos {
    public record SavedProviderDto(Long id, String targetType, Long targetId, LocalDateTime createdAt) {}

    public record ToggleSavedRequest(@NotNull ProviderTargetType targetType, @NotNull Long targetId) {}

    /** Toggle result: saved=true when the provider was just saved (provider set),
     *  saved=false when it was just removed (provider null). */
    public record ToggleSavedResponse(boolean saved, SavedProviderDto provider) {}
}
