package com.meditrack.repository;

import com.meditrack.model.DiagnosticTest;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface DiagnosticTestRepository extends JpaRepository<DiagnosticTest, Long> {
    List<DiagnosticTest> findByCategory(String category);
    List<DiagnosticTest> findByNameContainingIgnoreCase(String name);
}
