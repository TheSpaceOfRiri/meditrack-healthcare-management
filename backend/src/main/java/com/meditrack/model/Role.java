package com.meditrack.model;

/** User roles. Enforced server-side by Spring Security + service checks.
 *  ADMIN was renamed to PLATFORM_ADMIN in the CareBridge migration (Phase 2);
 *  HOSPITAL_ADMIN administers a single hospital. Neither admin role can be
 *  self-registered (see AuthService.register). */
public enum Role {
    PATIENT, DOCTOR, HOSPITAL_ADMIN, PLATFORM_ADMIN
}
