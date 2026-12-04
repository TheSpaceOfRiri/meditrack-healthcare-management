package com.meditrack.model;

/**
 * Approval state shared by hospitals, diagnostic centres and
 * doctor–hospital affiliations. New providers start PENDING and must be
 * APPROVED by a platform admin before they appear in discovery.
 */
public enum HospitalStatus {
    PENDING, APPROVED, SUSPENDED, REJECTED
}
