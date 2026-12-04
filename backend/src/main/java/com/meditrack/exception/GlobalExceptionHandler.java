package com.meditrack.exception;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/** Consistent JSON error responses: {timestamp, status, error, message, path}. */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private ResponseEntity<Map<String, Object>> body(HttpStatus status, String message, HttpServletRequest req) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", LocalDateTime.now().toString());
        body.put("status", status.value());
        body.put("error", status.getReasonPhrase());
        body.put("message", message);
        body.put("path", req.getRequestURI());
        return ResponseEntity.status(status).body(body);
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<Map<String, Object>> notFound(ResourceNotFoundException e, HttpServletRequest req) {
        return body(HttpStatus.NOT_FOUND, e.getMessage(), req);
    }

    @ExceptionHandler({BadRequestException.class, DataIntegrityViolationException.class})
    public ResponseEntity<Map<String, Object>> badRequest(RuntimeException e, HttpServletRequest req) {
        String message = e instanceof DataIntegrityViolationException
                ? "That record conflicts with existing data (for example, the time slot is already booked)."
                : e.getMessage();
        return body(HttpStatus.BAD_REQUEST, message, req);
    }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<Map<String, Object>> forbidden(ForbiddenException e, HttpServletRequest req) {
        return body(HttpStatus.FORBIDDEN, e.getMessage(), req);
    }

    /**
     * A @PreAuthorize denial (Spring Security 6 throws
     * AuthorizationDeniedException, a subclass of AccessDeniedException)
     * is raised inside the DispatcherServlet, after the security filter
     * chain has finished — so the filter chain's access-denied handler
     * never sees it. Without this handler it fell through to the generic
     * 500 below; a denied role is a 403, not a server error.
     */
    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, Object>> accessDenied(AccessDeniedException e, HttpServletRequest req) {
        return body(HttpStatus.FORBIDDEN, "You do not have permission to access this resource.", req);
    }

    @ExceptionHandler(EmailNotConfiguredException.class)
    public ResponseEntity<Map<String, Object>> serviceUnavailable(EmailNotConfiguredException e, HttpServletRequest req) {
        return body(HttpStatus.SERVICE_UNAVAILABLE, e.getMessage(), req);
    }

    /**
     * Phase 7: a dependency the backend needs is not configured or cannot be
     * reached (CareBridge AI key missing, AI provider unreachable, OTP email
     * send failed, Firebase password reset failed). These are all thrown as
     * IllegalStateException with a curated, user-safe message by the services
     * that own them — never with an internal detail — so a 503 is the honest
     * status. The one exception is PrescriptionService PDF generation, which
     * throws a plain RuntimeException so a PDF failure stays a 500 here.
     */
    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, Object>> illegalState(IllegalStateException e, HttpServletRequest req) {
        return body(HttpStatus.SERVICE_UNAVAILABLE, e.getMessage(), req);
    }

    @ExceptionHandler(TooManyRequestsException.class)
    public ResponseEntity<Map<String, Object>> tooManyRequests(TooManyRequestsException e, HttpServletRequest req) {
        return body(HttpStatus.TOO_MANY_REQUESTS, e.getMessage(), req);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> validation(MethodArgumentNotValidException e, HttpServletRequest req) {
        String message = e.getBindingResult().getFieldErrors().stream()
                .map(err -> err.getField() + ": " + err.getDefaultMessage())
                .findFirst().orElse("Validation failed.");
        return body(HttpStatus.BAD_REQUEST, message, req);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> generic(Exception e, HttpServletRequest req) {
        return body(HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected error occurred. Please try again.", req);
    }
}
