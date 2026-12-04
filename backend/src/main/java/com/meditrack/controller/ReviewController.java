package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.ReviewDtos.*;
import com.meditrack.model.ProviderTargetType;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.ReviewService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Patient reviews: public read, patient write, platform-admin flag. */
@RestController
@RequestMapping("/api/reviews")
@SecurityRequirement(name = "bearerAuth")
public class ReviewController {
    private final ReviewService reviews;
    private final UserRepository users;

    public ReviewController(ReviewService reviews, UserRepository users) {
        this.reviews = reviews; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<ReviewDto>>> list(@RequestParam ProviderTargetType targetType,
                                                             @RequestParam Long targetId) {
        return ResponseEntity.ok(ApiResponse.ok(reviews.listVisible(targetType, targetId)));
    }

    /** Flagged-review moderation queue (platform admin only). */
    @GetMapping("/flagged")
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<List<ReviewDto>>> flagged() {
        return ResponseEntity.ok(ApiResponse.ok(reviews.listFlagged()));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<ReviewDto>> create(@AuthenticationPrincipal UserDetails principal,
                                                         @Valid @RequestBody CreateReviewRequest req) {
        return ResponseEntity.ok(ApiResponse.ok("Review submitted.", reviews.create(current(principal), req)));
    }

    @PatchMapping("/{id}/flag")
    @PreAuthorize("hasRole('PLATFORM_ADMIN')")
    public ResponseEntity<ApiResponse<ReviewDto>> flag(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok("Review flagged.", reviews.flag(id)));
    }
}
