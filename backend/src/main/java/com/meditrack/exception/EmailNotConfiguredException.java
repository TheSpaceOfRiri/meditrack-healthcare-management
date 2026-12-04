package com.meditrack.exception;

/** The email service (SendGrid) or Firebase Admin SDK is not configured. Maps to HTTP 503. */
public class EmailNotConfiguredException extends RuntimeException {
    public EmailNotConfiguredException(String message) { super(message); }
}
