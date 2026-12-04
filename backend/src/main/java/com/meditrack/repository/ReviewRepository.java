package com.meditrack.repository;

import com.meditrack.model.ProviderTargetType;
import com.meditrack.model.Review;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface ReviewRepository extends JpaRepository<Review, Long> {
    List<Review> findByTargetTypeAndTargetIdOrderByCreatedAtDesc(ProviderTargetType targetType, Long targetId);
    List<Review> findByAuthorId(Long authorId);
}
