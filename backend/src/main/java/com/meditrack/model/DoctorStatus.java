package com.meditrack.model;

/** Doctor onboarding state. Doctors must be APPROVED by an admin before
 *  they can practise on the platform. */
public enum DoctorStatus {
    PENDING, APPROVED, SUSPENDED, REJECTED
}
