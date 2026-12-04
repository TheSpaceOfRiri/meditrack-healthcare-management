package com.meditrack.service;

import com.meditrack.dto.DiagnosticDtos.*;
import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.ForbiddenException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.DiagnosticCentre;
import com.meditrack.model.DiagnosticService;
import com.meditrack.model.HospitalAdmin;
import com.meditrack.model.HospitalStatus;
import com.meditrack.model.Role;
import com.meditrack.model.User;
import com.meditrack.repository.DiagnosticCentreRepository;
import com.meditrack.repository.DiagnosticServiceRepository;
import com.meditrack.repository.DiagnosticTestRepository;
import com.meditrack.repository.HospitalAdminRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;

/**
 * Public diagnostic catalogue: tests, centres, priced services, and the
 * price-comparison view (services for one test, cheapest first).
 * Only APPROVED centres are listed publicly.
 */
@Service
public class DiagnosticCatalogService {
    private final DiagnosticTestRepository tests;
    private final DiagnosticCentreRepository centres;
    private final DiagnosticServiceRepository services;
    private final HospitalAdminRepository hospitalAdmins;

    public DiagnosticCatalogService(DiagnosticTestRepository tests, DiagnosticCentreRepository centres,
                                    DiagnosticServiceRepository services,
                                    HospitalAdminRepository hospitalAdmins) {
        this.tests = tests; this.centres = centres; this.services = services;
        this.hospitalAdmins = hospitalAdmins;
    }

    public List<DiagnosticTestDto> listTests(String category, String q) {
        List<com.meditrack.model.DiagnosticTest> list;
        if (category != null && !category.isBlank()) {
            list = tests.findByCategory(category);
        } else if (q != null && !q.isBlank()) {
            list = tests.findByNameContainingIgnoreCase(q);
        } else {
            list = tests.findAll();
        }
        return list.stream()
                .filter(t -> q == null || q.isBlank() || t.getName().toLowerCase().contains(q.toLowerCase()))
                .map(t -> new DiagnosticTestDto(t.getId(), t.getName(), t.getCategory(),
                        t.getDescription(), t.getPreparationNotes()))
                .toList();
    }

    public List<DiagnosticCentreDto> listCentres(String city) {
        List<com.meditrack.model.DiagnosticCentre> list = city != null && !city.isBlank()
                ? centres.findByCity(city)
                : centres.findAll();
        return list.stream()
                .filter(c -> c.getStatus() == HospitalStatus.APPROVED)
                .map(c -> new DiagnosticCentreDto(c.getId(), c.getName(),
                        c.getHospital() == null ? null : c.getHospital().getId(),
                        c.getHospital() == null ? null : c.getHospital().getName(),
                        c.getAddress(), c.getCity(), c.getPhone(), c.getStatus().name(), c.isSample()))
                .toList();
    }

    public List<DiagnosticServiceDto> listServices(Long testId, Long centreId) {
        List<DiagnosticService> list;
        if (centreId != null) {
            list = services.findByDiagnosticCentreId(centreId);
        } else if (testId != null) {
            list = services.findByDiagnosticTestId(testId);
        } else {
            list = services.findAll();
        }
        return list.stream().map(DiagnosticCatalogService::toServiceDto).toList();
    }

    /** Priced offers for one test, cheapest effective price first. */
    public List<TestPriceDto> comparePrices(Long testId) {
        tests.findById(testId).orElseThrow(() -> new ResourceNotFoundException("Diagnostic test not found."));
        return services.findByDiagnosticTestIdAndAvailableTrue(testId).stream()
                .map(s -> {
                    BigDecimal effective = s.getDiscountPrice() != null ? s.getDiscountPrice() : s.getPrice();
                    return new TestPriceDto(s.getDiagnosticCentre().getId(), s.getDiagnosticCentre().getName(),
                            s.getDiagnosticCentre().getCity(), s.getDiagnosticCentre().getPhone(),
                            s.getPrice(), s.getDiscountPrice(), effective, s.isAvailable(),
                            s.getDiagnosticCentre().isSample());
                })
                .sorted(Comparator.comparing(TestPriceDto::effectivePrice))
                .toList();
    }

    private static DiagnosticServiceDto toServiceDto(DiagnosticService s) {
        return new DiagnosticServiceDto(s.getId(), s.getDiagnosticCentre().getId(),
                s.getDiagnosticCentre().getName(), s.getDiagnosticTest().getId(),
                s.getDiagnosticTest().getName(), s.getPrice(), s.getDiscountPrice(), s.isAvailable());
    }

    // -- Priced-service create / update (Phase 5) ---------------------------
    // A hospital admin may only price tests at centres belonging to their
    // own hospital; a standalone centre (no hospital) is platform-admin
    // only. A discount price above the list price is rejected.

    @Transactional
    public DiagnosticServiceDto createService(User user, CreateDiagnosticServiceRequest req) {
        DiagnosticCentre centre = centres.findById(req.diagnosticCentreId())
                .orElseThrow(() -> new ResourceNotFoundException("Diagnostic centre not found."));
        requireManageableCentre(user, centre);
        com.meditrack.model.DiagnosticTest test = tests.findById(req.diagnosticTestId())
                .orElseThrow(() -> new ResourceNotFoundException("Diagnostic test not found."));
        validatePrices(req.price(), req.discountPrice());
        if (services.findByDiagnosticCentreIdAndDiagnosticTestId(centre.getId(), test.getId()).isPresent()) {
            throw new BadRequestException("This centre already lists a price for that test. Update it instead.");
        }
        DiagnosticService s = new DiagnosticService();
        s.setDiagnosticCentre(centre);
        s.setDiagnosticTest(test);
        s.setPrice(req.price());
        s.setDiscountPrice(req.discountPrice());
        s.setAvailable(req.available() == null || req.available());
        return toServiceDto(services.save(s));
    }

    @Transactional
    public DiagnosticServiceDto updateService(User user, Long id, UpdateDiagnosticServiceRequest req) {
        DiagnosticService s = services.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Diagnostic service not found."));
        requireManageableCentre(user, s.getDiagnosticCentre());
        BigDecimal price = req.price() != null ? req.price() : s.getPrice();
        BigDecimal discount = req.discountPrice() != null ? req.discountPrice() : s.getDiscountPrice();
        validatePrices(price, discount);
        if (req.price() != null) s.setPrice(req.price());
        if (req.discountPrice() != null) s.setDiscountPrice(req.discountPrice());
        if (req.available() != null) s.setAvailable(req.available());
        return toServiceDto(services.save(s));
    }

    private void validatePrices(BigDecimal price, BigDecimal discount) {
        if (price == null || price.compareTo(BigDecimal.ZERO) < 0) {
            throw new BadRequestException("Price must be 0 or more.");
        }
        if (discount != null && (discount.compareTo(BigDecimal.ZERO) < 0 || discount.compareTo(price) > 0)) {
            throw new BadRequestException("Discount price must be between 0 and the list price.");
        }
    }

    private void requireManageableCentre(User user, DiagnosticCentre centre) {
        if (user.getRole() == Role.PLATFORM_ADMIN) return;
        if (user.getRole() == Role.HOSPITAL_ADMIN && centre.getHospital() != null) {
            HospitalAdmin link = hospitalAdmins.findByUserId(user.getId()).orElse(null);
            if (link != null && link.getHospital().getId().equals(centre.getHospital().getId())) return;
        }
        throw new ForbiddenException("You can only manage diagnostic services at your own hospital's centres.");
    }
}
