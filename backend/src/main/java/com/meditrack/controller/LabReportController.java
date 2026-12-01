package com.meditrack.controller;

import com.meditrack.dto.ApiResponse;
import com.meditrack.dto.CommonDtos.LabReportDto;
import com.meditrack.model.User;
import com.meditrack.repository.UserRepository;
import com.meditrack.service.LabReportService;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/lab-reports")
@SecurityRequirement(name = "bearerAuth")
public class LabReportController {
    private final LabReportService labReports;
    private final UserRepository users;

    public LabReportController(LabReportService labReports, UserRepository users) {
        this.labReports = labReports; this.users = users;
    }

    private User current(UserDetails principal) {
        return users.findByEmail(principal.getUsername()).orElseThrow(() -> new com.meditrack.exception.ResourceNotFoundException("Authenticated user not found."));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<LabReportDto>> upload(@AuthenticationPrincipal UserDetails principal,
                                                            @RequestParam String testName,
                                                            @RequestParam(required = false) String category,
                                                            @RequestParam LocalDate testDate,
                                                            @RequestParam("file") MultipartFile file) throws IOException {
        return ResponseEntity.ok(ApiResponse.ok("Lab report uploaded.",
                labReports.upload(current(principal), testName, category, testDate, file)));
    }

    @GetMapping("/mine")
    public ResponseEntity<ApiResponse<List<LabReportDto>>> mine(@AuthenticationPrincipal UserDetails principal) {
        return ResponseEntity.ok(ApiResponse.ok(labReports.mine(current(principal))));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<LabReportDto>> get(@AuthenticationPrincipal UserDetails principal,
                                                         @PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.ok(labReports.get(current(principal), id)));
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<Resource> download(@AuthenticationPrincipal UserDetails principal,
                                             @PathVariable Long id) {
        LabReportDto meta = labReports.get(current(principal), id);
        Resource resource = labReports.download(current(principal), id);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + meta.fileName() + "\"")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(resource);
    }
}
