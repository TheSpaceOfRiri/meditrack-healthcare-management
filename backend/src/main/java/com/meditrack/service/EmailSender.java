package com.meditrack.service;

import com.meditrack.model.OtpPurpose;

/**
 * Sends OTP emails. The only implementation is SendGrid; the code is passed
 * to the sender and never logged or stored anywhere except as a BCrypt hash
 * in the database (see OtpService). A test may substitute a stub bean.
 */
public interface EmailSender {
    /** True only when the provider is actually configured (key + sender address present). */
    boolean isConfigured();

    /** Send the 6-digit code to the given address. Throws EmailNotConfiguredException when not configured. */
    void sendOtpEmail(String email, String code, OtpPurpose purpose);
}
