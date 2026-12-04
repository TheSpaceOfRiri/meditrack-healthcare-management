package com.meditrack.service;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.auth.AuthErrorCode;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseAuthException;
import com.google.firebase.auth.UserRecord;
import com.meditrack.exception.EmailNotConfiguredException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

/**
 * Firebase Admin SDK, initialised lazily from the service-account JSON
 * (env var FIREBASE_SERVICE_ACCOUNT_JSON) or file path
 * (FIREBASE_SERVICE_ACCOUNT_PATH). The FirebaseApp is only created when an
 * Admin-dependent operation is actually attempted, so the application
 * context loads and every other endpoint works with no service account.
 * When none is configured, Admin-dependent operations throw
 * EmailNotConfiguredException (HTTP 503) instead of inventing a result.
 * The service-account JSON is never logged and never committed.
 */
@Service
public class FirebaseAdminService {
    private final String serviceAccountJson;
    private final String serviceAccountPath;
    private volatile boolean initialized = false;
    private volatile boolean available = false;

    public FirebaseAdminService(@Value("${app.firebase.service-account-json:}") String serviceAccountJson,
                                @Value("${app.firebase.service-account-path:}") String serviceAccountPath) {
        this.serviceAccountJson = serviceAccountJson == null ? "" : serviceAccountJson.trim();
        this.serviceAccountPath = serviceAccountPath == null ? "" : serviceAccountPath.trim();
    }

    /** True when a service account was supplied (JSON env var or file path). */
    public boolean isConfigured() {
        return !serviceAccountJson.isBlank() || !serviceAccountPath.isBlank();
    }

    /** True when the Admin SDK was actually initialised successfully. */
    public boolean isAvailable() {
        ensureInitialized();
        return available;
    }

    private synchronized void ensureInitialized() {
        if (initialized) {
            return;
        }
        initialized = true;
        if (!isConfigured()) {
            return;
        }
        try (InputStream in = serviceAccountStream()) {
            FirebaseOptions options = FirebaseOptions.builder()
                    .setCredentials(GoogleCredentials.fromStream(in))
                    .build();
            if (FirebaseApp.getApps().isEmpty()) {
                FirebaseApp.initializeApp(options);
            }
            available = true;
        } catch (Exception e) {
            available = false;
        }
    }

    private InputStream serviceAccountStream() throws IOException {
        if (!serviceAccountJson.isBlank()) {
            return new ByteArrayInputStream(serviceAccountJson.getBytes(StandardCharsets.UTF_8));
        }
        return Files.newInputStream(Paths.get(serviceAccountPath));
    }

    /**
     * Change the Firebase Auth password for the user with this email.
     *
     * @return true when the Firebase user was found and updated, false when
     *         no Firebase user exists for the email (the caller may then
     *         update the local database record instead).
     * @throws EmailNotConfiguredException when no service account is set.
     * @throws FirebaseAuthException for any other Firebase failure.
     */
    public boolean updatePasswordByEmail(String email, String newPassword) throws FirebaseAuthException {
        ensureInitialized();
        if (!available) {
            throw new EmailNotConfiguredException(
                    "Password reset by code is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON or "
                            + "FIREBASE_SERVICE_ACCOUNT_PATH on the backend to enable it.");
        }
        try {
            UserRecord user = FirebaseAuth.getInstance().getUserByEmail(email);
            FirebaseAuth.getInstance().updateUser(
                    new UserRecord.UpdateRequest(user.getUid()).setPassword(newPassword));
            return true;
        } catch (FirebaseAuthException e) {
            if (e.getAuthErrorCode() == AuthErrorCode.USER_NOT_FOUND) {
                return false;
            }
            throw e;
        }
    }
}
