package com.meditrack.model;

/** User roles. Enforced server-side by Spring Security + service checks. */
public enum Role {
    PATIENT, DOCTOR, ADMIN
}
