package com.meditrack.exception;

/** A rate limit, resend cooldown or hourly resend cap was hit. Maps to HTTP 429. */
public class TooManyRequestsException extends RuntimeException {
    public TooManyRequestsException(String message) { super(message); }
}
