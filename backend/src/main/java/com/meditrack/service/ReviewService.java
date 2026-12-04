package com.meditrack.service;

import com.meditrack.dto.ReviewDtos.*;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Patient reviews of hospitals and doctors. Only VISIBLE reviews are listed
 * publicly; a platform admin flags a review to hide it pending review.
 */
@Service
public class ReviewService {
    private final ReviewRepository reviews;
    private final HospitalRepository hospitals;
    private final DoctorRepository doctors;
    private final AuthorizationService authorization;

    public ReviewService(ReviewRepository reviews, HospitalRepository hospitals,
                         DoctorRepository doctors, AuthorizationService authorization) {
        this.reviews = reviews; this.hospitals = hospitals; this.doctors = doctors;
        this.authorization = authorization;
    }

    public List<ReviewDto> listVisible(ProviderTargetType targetType, Long targetId) {
        return reviews.findByTargetTypeAndTargetIdOrderByCreatedAtDesc(targetType, targetId).stream()
                .filter(r -> r.getStatus() == ReviewStatus.VISIBLE)
                .map(ReviewService::toDto).toList();
    }

    /** Flagged reviews, for the platform admin's moderation queue. */
    public List<ReviewDto> listFlagged() {
        return reviews.findAll().stream()
                .filter(r -> r.getStatus() == ReviewStatus.FLAGGED)
                .map(ReviewService::toDto).toList();
    }

    @Transactional
    public ReviewDto create(User user, CreateReviewRequest req) {
        Patient author = authorization.requirePatient(user);
        if (req.targetType() == ProviderTargetType.HOSPITAL && !hospitals.existsById(req.targetId())) {
            throw new ResourceNotFoundException("Hospital not found.");
        }
        if (req.targetType() == ProviderTargetType.DOCTOR && !doctors.existsById(req.targetId())) {
            throw new ResourceNotFoundException("Doctor not found.");
        }
        Review r = new Review();
        r.setAuthor(author);
        r.setTargetType(req.targetType());
        r.setTargetId(req.targetId());
        r.setRating(req.rating());
        r.setComment(req.comment());
        r.setStatus(ReviewStatus.VISIBLE);
        return toDto(reviews.save(r));
    }

    @Transactional
    public ReviewDto flag(Long id) {
        Review r = reviews.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Review not found."));
        r.setStatus(ReviewStatus.FLAGGED);
        return toDto(reviews.save(r));
    }

    public static ReviewDto toDto(Review r) {
        return new ReviewDto(r.getId(), r.getAuthor().getUser().getFullName(), r.getTargetType().name(),
                r.getTargetId(), r.getRating(), r.getComment(), r.getStatus().name(), r.getCreatedAt());
    }
}
