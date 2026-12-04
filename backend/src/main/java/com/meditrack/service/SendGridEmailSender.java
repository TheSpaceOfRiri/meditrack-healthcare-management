package com.meditrack.service;

import com.meditrack.exception.EmailNotConfiguredException;
import com.meditrack.model.OtpPurpose;
import com.sendgrid.Method;
import com.sendgrid.Request;
import com.sendgrid.Response;
import com.sendgrid.SendGrid;
import com.sendgrid.helpers.mail.Mail;
import com.sendgrid.helpers.mail.objects.Content;
import com.sendgrid.helpers.mail.objects.Email;
import com.sendgrid.helpers.mail.objects.Personalization;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * OTP email delivery via SendGrid (free tier, 100 emails/day).
 *
 * Honest not-configured behaviour: when SENDGRID_API_KEY (or the sender
 * address) is absent, isConfigured() is false and sendOtpEmail() throws
 * EmailNotConfiguredException — the code is never simulated as sent. The
 * SendGrid client is constructed lazily inside sendOtpEmail() only, so the
 * application context loads and all other endpoints work with no key set.
 * The code is never logged.
 */
@Service
public class SendGridEmailSender implements EmailSender {
    private final String apiKey;
    private final String fromEmail;

    public SendGridEmailSender(@Value("${app.sendgrid.api-key:}") String apiKey,
                               @Value("${app.sendgrid.from-email:}") String fromEmail) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.fromEmail = fromEmail == null ? "" : fromEmail.trim();
    }

    @Override
    public boolean isConfigured() {
        return !apiKey.isBlank() && !fromEmail.isBlank();
    }

    @Override
    public void sendOtpEmail(String email, String code, OtpPurpose purpose) {
        if (!isConfigured()) {
            throw new EmailNotConfiguredException(
                    "Email service not configured. Set SENDGRID_API_KEY and SENDGRID_FROM_EMAIL on the backend to enable email verification.");
        }
        String subject = purpose == OtpPurpose.PASSWORD_RESET
                ? "Your CareBridge password reset code"
                : "Your CareBridge verification code";
        String action = purpose == OtpPurpose.PASSWORD_RESET
                ? "reset your CareBridge password"
                : "verify your CareBridge email address";
        String text = "Hello,\n\nYour CareBridge verification code is: " + code + "\n\n"
                + "Enter this code to " + action + ". The code expires in 10 minutes.\n\n"
                + "Never share this code with anyone. CareBridge will never ask for it.\n\n"
                + "If you did not request this code, you can safely ignore this email.\n";
        String html = "<p>Hello,</p>"
                + "<p>Your CareBridge verification code is:</p>"
                + "<p style=\"font-size:28px;font-weight:bold;letter-spacing:4px;\">" + code + "</p>"
                + "<p>Enter this code to " + action + ". The code expires in 10 minutes.</p>"
                + "<p><strong>Never share this code with anyone. CareBridge will never ask for it.</strong></p>"
                + "<p>If you did not request this code, you can safely ignore this email.</p>";
        try {
            Mail mail = new Mail();
            mail.setFrom(new Email(fromEmail, "CareBridge"));
            mail.setSubject(subject);
            Personalization personalization = new Personalization();
            personalization.addTo(new Email(email));
            mail.addPersonalization(personalization);
            mail.addContent(new Content("text/plain", text));
            mail.addContent(new Content("text/html", html));
            Request request = new Request();
            request.setMethod(Method.POST);
            request.setEndpoint("mail/send");
            request.setBody(mail.build());
            Response response = new SendGrid(apiKey).api(request);
            if (response.getStatusCode() < 200 || response.getStatusCode() >= 300) {
                throw new IllegalStateException("Email provider rejected the verification email (status "
                        + response.getStatusCode() + "). Please try again later.");
            }
        } catch (EmailNotConfiguredException e) {
            throw e;
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("The verification email could not be sent. Please try again later.", e);
        }
    }
}
