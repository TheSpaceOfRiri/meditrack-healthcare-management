package com.meditrack.service;

import com.meditrack.config.JwtUtil;
import com.meditrack.dto.AuthDtos.*;
import com.meditrack.exception.BadRequestException;
import com.meditrack.exception.ResourceNotFoundException;
import com.meditrack.model.*;
import com.meditrack.repository.*;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Registration, login, and password reset. Passwords are BCrypt-hashed.
 * Doctor registration creates a PENDING doctor record — an admin must approve
 * it before the doctor can use doctor features.
 * Reset tokens are single-use, in-memory, and expire after 30 minutes.
 * (For production, persist them; the forgot-password response never reveals
 * whether an email exists.)
 */
@Service
public class AuthService {
    private final UserRepository users;
    private final PatientRepository patients;
    private final DoctorRepository doctors;
    private final SpecializationRepository specializations;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtUtil jwtUtil;

    private record ResetToken(String email, long expiresAt) {}
    private final ConcurrentHashMap<String, ResetToken> resetTokens = new ConcurrentHashMap<>();

    public AuthService(UserRepository users, PatientRepository patients, DoctorRepository doctors,
                       SpecializationRepository specializations, PasswordEncoder passwordEncoder,
                       AuthenticationManager authenticationManager, JwtUtil jwtUtil) {
        this.users = users; this.patients = patients; this.doctors = doctors;
        this.specializations = specializations; this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager; this.jwtUtil = jwtUtil;
    }

    @Transactional
    public UserDto register(RegisterRequest req) {
        if (users.existsByEmail(req.email())) {
            throw new BadRequestException("An account with this email already exists.");
        }
        Role role = req.role() == null ? Role.PATIENT : req.role();
        if (role == Role.HOSPITAL_ADMIN || role == Role.PLATFORM_ADMIN) {
            throw new BadRequestException("Administrator accounts cannot be self-registered.");
        }
        User user = new User();
        user.setFullName(req.fullName());
        user.setEmail(req.email());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setRole(role);
        user = users.save(user);

        if (role == Role.PATIENT) {
            Patient patient = new Patient();
            patient.setUser(user);
            patients.save(patient);
            user.setPatient(patient);
        } else {
            if (req.specializationId() == null || req.licenseNumber() == null || req.licenseNumber().isBlank()) {
                throw new BadRequestException("Doctors must provide a specialization and a license number.");
            }
            Specialization spec = specializations.findById(req.specializationId())
                    .orElseThrow(() -> new ResourceNotFoundException("Specialization not found."));
            Doctor doctor = new Doctor();
            doctor.setUser(user);
            doctor.setSpecialization(spec);
            doctor.setLicenseNumber(req.licenseNumber());
            doctor.setExperienceYears(req.experienceYears() == null ? 0 : req.experienceYears());
            doctor.setStatus(DoctorStatus.PENDING);
            doctors.save(doctor);
            user.setDoctor(doctor);
        }
        return toDto(user);
    }

    public AuthResponse login(LoginRequest req) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(req.email(), req.password()));
        User user = users.findByEmail(req.email())
                .orElseThrow(() -> new ResourceNotFoundException("User not found."));
        if (!user.isEnabled()) {
            throw new BadRequestException("This account is disabled. Please contact support.");
        }
        if (user.getRole() == Role.DOCTOR) {
            Doctor doctor = doctors.findByUserId(user.getId()).orElse(null);
            if (doctor != null && doctor.getStatus() != DoctorStatus.APPROVED) {
                throw new BadRequestException("Your doctor account is " + doctor.getStatus().name().toLowerCase()
                        + ". An administrator must approve it before you can log in as a doctor.");
            }
        }
        String token = jwtUtil.generateToken(user.getEmail(), user.getRole().name());
        return new AuthResponse(token, "Bearer", toDto(user));
    }

    public void forgotPassword(ForgotPasswordRequest req) {
        // Deliberately identical behaviour whether or not the email exists.
        users.findByEmail(req.email()).ifPresent(user -> {
            String token = UUID.randomUUID().toString();
            resetTokens.put(token, new ResetToken(user.getEmail(), System.currentTimeMillis() + 30 * 60 * 1000));
            // In production, email the reset link here (MailSender).
            // The token is never logged or returned: the OTP reset flow
            // (POST /api/auth/reset-password-with-otp) is the live path.
            System.out.println("[CareBridge] Password reset requested for " + user.getEmail());
        });
    }

    @Transactional
    public void resetPassword(ResetPasswordRequest req) {
        ResetToken token = resetTokens.remove(req.token());
        if (token == null || token.expiresAt() < System.currentTimeMillis()) {
            throw new BadRequestException("This reset link is invalid or has expired.");
        }
        User user = users.findByEmail(token.email())
                .orElseThrow(() -> new ResourceNotFoundException("User not found."));
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        users.save(user);
    }

    public static UserDto toDto(User user) {
        return new UserDto(user.getId(), user.getFullName(), user.getEmail(), user.getRole());
    }
}
