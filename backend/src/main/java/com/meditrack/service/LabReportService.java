package com.meditrack.service;

import com.meditrack.dto.CommonDtos.LabReportDto;
import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.ForbiddenException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Lab report uploads: PDF/JPG/JPEG/PNG only, 10 MB limit, extension + MIME
 * validation, randomized stored filename, files kept outside the web root.
 * Only the owning patient (or an authorized doctor) can view/download.
 */
@Service
public class LabReportService {
    private static final Set<String> ALLOWED_TYPES = Set.of("application/pdf", "image/jpeg", "image/png", "image/jpg");
    private static final Set<String> ALLOWED_EXT = Set.of("pdf", "jpg", "jpeg", "png");

    private final LabReportRepository labReports;
    private final PatientRepository patients;
    private final NotificationService notifications;
    private final AuditService audit;
    private final AuthorizationService authorization;
    private final Path uploadDir;
    private final long maxSizeBytes;

    public LabReportService(LabReportRepository labReports, PatientRepository patients,
                            NotificationService notifications, AuditService audit,
                            AuthorizationService authorization,
                            @Value("${app.upload.dir:uploads}") String uploadDir,
                            @Value("${app.upload.max-size-mb:10}") long maxSizeMb) throws IOException {
        this.labReports = labReports; this.patients = patients;
        this.notifications = notifications; this.audit = audit; this.authorization = authorization;
        this.uploadDir = Paths.get(uploadDir).toAbsolutePath().normalize();
        Files.createDirectories(this.uploadDir);
        this.maxSizeBytes = maxSizeMb * 1024 * 1024;
    }

    @Transactional
    public LabReportDto upload(User user, String testName, String category, LocalDate testDate, MultipartFile file) throws IOException {
        Patient patient = authorization.requirePatient(user);
        if (file == null || file.isEmpty()) throw new BadRequestException("Please choose a file to upload.");
        if (file.getSize() > maxSizeBytes) throw new BadRequestException("File is larger than the 10 MB limit.");
        String ext = extensionOf(file.getOriginalFilename());
        if (!ALLOWED_EXT.contains(ext) || !ALLOWED_TYPES.contains(file.getContentType())) {
            throw new BadRequestException("Only PDF, JPG, JPEG, and PNG files are allowed.");
        }
        String stored = UUID.randomUUID() + "." + ext;
        Path target = uploadDir.resolve(stored).normalize();
        if (!target.startsWith(uploadDir)) throw new BadRequestException("Invalid file path.");
        Files.copy(file.getInputStream(), target, StandardCopyOption.REPLACE_EXISTING);
        LabReport report = new LabReport();
        report.setPatient(patient);
        report.setTestName(testName);
        report.setCategory(category);
        report.setTestDate(testDate);
        report.setOriginalFileName(file.getOriginalFilename());
        report.setStoredFileName(stored);
        report.setContentType(file.getContentType());
        report.setFileSizeBytes(file.getSize());
        report = labReports.save(report);
        notifications.notify(user, "Lab report uploaded", "Your " + testName + " report was uploaded successfully.", "LAB_REPORT");
        audit.log(user.getEmail(), "PATIENT", "CREATE", "lab_report#" + report.getId(), "Uploaded " + testName);
        return toDto(report);
    }

    public List<LabReportDto> mine(User user) {
        Patient patient = authorization.requirePatient(user);
        return labReports.findByPatientIdOrderByTestDateDesc(patient.getId()).stream().map(LabReportService::toDto).toList();
    }

    public LabReportDto get(User user, Long id) {
        LabReport report = findAuthorized(user, id);
        return toDto(report);
    }

    public Resource download(User user, Long id) {
        LabReport report = findAuthorized(user, id);
        try {
            Path file = uploadDir.resolve(report.getStoredFileName()).normalize();
            if (!file.startsWith(uploadDir) || !Files.exists(file)) {
                throw new ResourceNotFoundException("Report file not found on the server.");
            }
            audit.log(user.getEmail(), user.getRole().name(), "VIEW", "lab_report#" + id + "/download", "Lab report downloaded");
            return new UrlResource(file.toUri());
        } catch (MalformedURLException e) {
            throw new ResourceNotFoundException("Report file not found on the server.");
        }
    }

    private LabReport findAuthorized(User user, Long id) {
        LabReport report = labReports.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Lab report not found."));
        if (user.getRole() == Role.PATIENT) {
            if (report.getPatient().getUser() == null || !report.getPatient().getUser().getId().equals(user.getId())) {
                throw new ForbiddenException("You can only access your own lab reports.");
            }
        } else if (user.getRole() == Role.DOCTOR) {
            authorization.requireDoctorAuthorized(user, report.getPatient().getId());
        } else {
            throw new ForbiddenException("Administrators do not have access to lab reports.");
        }
        return report;
    }

    private String extensionOf(String filename) {
        if (filename == null || !filename.contains(".")) return "";
        return filename.substring(filename.lastIndexOf('.') + 1).toLowerCase();
    }

    public static LabReportDto toDto(LabReport r) {
        return new LabReportDto(r.getId(), r.getTestName(), r.getCategory(), r.getTestDate(),
                r.getOriginalFileName(), "READY");
    }
}
