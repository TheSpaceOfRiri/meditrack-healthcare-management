package com.meditrack.config;

import com.meditrack.security.JwtAuthFilter;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.http.HttpMethod;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

import java.time.LocalDateTime;

/**
 * Stateless JWT security. Public: landing/auth/health + public doctor search
 * (profiles only, no medical data). Everything else requires a role, and
 * services re-check ownership — hiding a button is never the only control.
 *
 * Phase 7: unauthenticated requests to protected endpoints get a 401 JSON
 * body (and role denials a 403 JSON body) in the same shape as
 * GlobalExceptionHandler, never a redirect, an HTML page or an empty body.
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {
    private final JwtAuthFilter jwtAuthFilter;

    public SecurityConfig(JwtAuthFilter jwtAuthFilter) {
        this.jwtAuthFilter = jwtAuthFilter;
    }

    /** JSON error body matching GlobalExceptionHandler's {timestamp, status, error, message, path}. */
    private static String errorJson(int status, String error, String message, String path) {
        String safePath = path == null ? "" : path.replace("\\", "\\\\").replace("\"", "\\\"");
        String safeMessage = message == null ? "" : message.replace("\\", "\\\\").replace("\"", "\\\"");
        return "{\"timestamp\":\"" + LocalDateTime.now() + "\",\"status\":" + status
                + ",\"error\":\"" + error + "\",\"message\":\"" + safeMessage
                + "\",\"path\":\"" + safePath + "\"}";
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((request, response, authException) -> {
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.getWriter().write(errorJson(HttpServletResponse.SC_UNAUTHORIZED,
                            "Unauthorized", "Authentication required. Log in and retry with a valid token.",
                            request.getRequestURI()));
                })
                .accessDeniedHandler((request, response, accessException) -> {
                    response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.getWriter().write(errorJson(HttpServletResponse.SC_FORBIDDEN,
                            "Forbidden", "You do not have permission to access this resource.",
                            request.getRequestURI()));
                }))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/**", "/api/health").permitAll()
                .requestMatchers("/api/doctors/me/**").authenticated()
                .requestMatchers("/api/doctors", "/api/doctors/**").permitAll()
                // Phase 5: these GETs under otherwise-public prefixes are
                // role-scoped and must be matched BEFORE the permitAll lines
                // below — Spring Security uses the first matching rule.
                .requestMatchers(HttpMethod.GET, "/api/reviews/flagged").hasRole("PLATFORM_ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/hospitals/*/doctors", "/api/hospitals/*/appointments").hasAnyRole("HOSPITAL_ADMIN", "PLATFORM_ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/hospitals/**", "/api/diagnostics/**", "/api/reviews").permitAll()
                // Phase 6: AI discovery is public (catalogue data only, no
                // medical records) and the status check is public so the
                // frontend lab view can actually reach it. POST /explain
                // stays authenticated (it reads a patient's own lab report).
                .requestMatchers(HttpMethod.GET, "/api/ai/status").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/ai/discover").permitAll()
                .requestMatchers("/swagger-ui/**", "/v3/api-docs/**").permitAll()
                .requestMatchers("/api/admin/**").hasRole("PLATFORM_ADMIN")
                .anyRequest().authenticated())
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
            .headers(h -> h.frameOptions(f -> f.deny()));
        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }
}
