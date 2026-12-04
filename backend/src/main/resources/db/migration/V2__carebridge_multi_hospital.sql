-- ============================================================================
-- Flyway V2 — CareBridge multi-hospital data model (Phase 2, 2026-12-04).
-- ADDITIVE ONLY: no DROP TABLE, no DELETE, no data loss.
-- Creates the new Hospital graph (hospitals, hospital_admins,
-- doctor_hospitals, schedules, appointment_slots, diagnostic_centres,
-- diagnostic_tests, diagnostic_services, reviews, saved_providers,
-- otp_verifications, hospital_documents) and adds the Phase 2 columns to
-- the existing tables. Must stay in sync with the JPA entities
-- (com.meditrack.model.*) — ddl-auto=validate checks them.
-- Existing rows are untouched except: users.role 'ADMIN' becomes
-- 'PLATFORM_ADMIN' (the old ADMIN role is removed by this migration).
-- ============================================================================

-- ---------------------------------------------------------------- users
-- UPDATE first: once the ENUM is narrowed, 'ADMIN' would no longer be a
-- legal value, so existing admin rows must be renamed before the MODIFY.
UPDATE users SET role = 'PLATFORM_ADMIN' WHERE role = 'ADMIN';

ALTER TABLE users
    MODIFY COLUMN role ENUM('PATIENT','DOCTOR','HOSPITAL_ADMIN','PLATFORM_ADMIN') NOT NULL,
    ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN email_verified_at DATETIME NULL,
    ADD COLUMN firebase_uid VARCHAR(128) NULL,
    ADD COLUMN phone VARCHAR(30) NULL;

-- ------------------------------------------------------------ hospitals
CREATE TABLE hospitals (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    type ENUM('HOSPITAL','DIAGNOSTIC_CENTRE') NOT NULL DEFAULT 'HOSPITAL',
    address VARCHAR(300) NULL,
    city VARCHAR(100) NULL,
    district VARCHAR(100) NULL,
    phone VARCHAR(30) NULL,
    email VARCHAR(180) NULL,
    website VARCHAR(255) NULL,
    description VARCHAR(2000) NULL,
    established_year INT NULL,
    bed_count INT NULL,
    emergency TINYINT(1) NOT NULL DEFAULT 0,
    status ENUM('PENDING','APPROVED','SUSPENDED','REJECTED') NOT NULL DEFAULT 'PENDING',
    verified TINYINT(1) NOT NULL DEFAULT 0,
    is_sample TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_hospitals_city (city),
    INDEX idx_hospitals_status (status),
    INDEX idx_hospitals_is_sample (is_sample)
) ENGINE=InnoDB;

-- ------------------------------------------------------- hospital_admins
CREATE TABLE hospital_admins (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE,
    hospital_id BIGINT NOT NULL,
    role_within_hospital VARCHAR(60) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ha_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_ha_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (id) ON DELETE CASCADE,
    INDEX idx_ha_hospital (hospital_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------- doctor_hospitals
CREATE TABLE doctor_hospitals (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    doctor_id BIGINT NOT NULL,
    hospital_id BIGINT NOT NULL,
    consultation_fee DECIMAL(10,2) NULL,
    status ENUM('PENDING','APPROVED','SUSPENDED','REJECTED') NOT NULL DEFAULT 'PENDING',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_dh_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE CASCADE,
    CONSTRAINT fk_dh_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (id) ON DELETE CASCADE,
    CONSTRAINT uk_doctor_hospital UNIQUE (doctor_id, hospital_id),
    INDEX idx_dh_doctor (doctor_id),
    INDEX idx_dh_hospital (hospital_id)
) ENGINE=InnoDB;

-- -------------------------------------------------------------- schedules
CREATE TABLE schedules (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    doctor_hospital_id BIGINT NOT NULL,
    weekday INT NOT NULL COMMENT 'ISO weekday 1-7 (Monday = 1, Sunday = 7)',
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    slot_duration_min INT NOT NULL DEFAULT 30,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_sched_dh FOREIGN KEY (doctor_hospital_id) REFERENCES doctor_hospitals (id) ON DELETE CASCADE,
    CONSTRAINT uk_schedule_pattern UNIQUE (doctor_hospital_id, weekday, start_time),
    INDEX idx_schedules_dh (doctor_hospital_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------- appointment_slots
CREATE TABLE appointment_slots (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    schedule_id BIGINT NOT NULL,
    slot_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    status ENUM('AVAILABLE','BOOKED','BLOCKED','CANCELLED') NOT NULL DEFAULT 'AVAILABLE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_slot_schedule FOREIGN KEY (schedule_id) REFERENCES schedules (id) ON DELETE CASCADE,
    CONSTRAINT uk_schedule_slot UNIQUE (schedule_id, slot_date, start_time),
    INDEX idx_slot_schedule_date (schedule_id, slot_date),
    INDEX idx_slot_status (status)
) ENGINE=InnoDB;

-- ---------------------------------------------------- diagnostic_centres
CREATE TABLE diagnostic_centres (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    hospital_id BIGINT NULL COMMENT 'NULL for a standalone centre',
    address VARCHAR(300) NULL,
    city VARCHAR(100) NULL,
    phone VARCHAR(30) NULL,
    status ENUM('PENDING','APPROVED','SUSPENDED','REJECTED') NOT NULL DEFAULT 'PENDING',
    is_sample TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_dc_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (id) ON DELETE SET NULL,
    INDEX idx_dc_city (city),
    INDEX idx_dc_status (status),
    INDEX idx_dc_hospital (hospital_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------- diagnostic_tests
CREATE TABLE diagnostic_tests (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(200) NOT NULL UNIQUE,
    category VARCHAR(100) NULL,
    description VARCHAR(1000) NULL,
    preparation_notes VARCHAR(1000) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_dt_category (category)
) ENGINE=InnoDB;

-- ---------------------------------------------------- diagnostic_services
CREATE TABLE diagnostic_services (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    diagnostic_centre_id BIGINT NOT NULL,
    diagnostic_test_id BIGINT NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    discount_price DECIMAL(10,2) NULL,
    available TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ds_centre FOREIGN KEY (diagnostic_centre_id) REFERENCES diagnostic_centres (id) ON DELETE CASCADE,
    CONSTRAINT fk_ds_test FOREIGN KEY (diagnostic_test_id) REFERENCES diagnostic_tests (id) ON DELETE CASCADE,
    CONSTRAINT uk_centre_test UNIQUE (diagnostic_centre_id, diagnostic_test_id),
    INDEX idx_ds_centre (diagnostic_centre_id),
    INDEX idx_ds_test (diagnostic_test_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- reviews
CREATE TABLE reviews (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    author_id BIGINT NOT NULL,
    target_type ENUM('HOSPITAL','DOCTOR') NOT NULL,
    target_id BIGINT NOT NULL,
    rating INT NOT NULL,
    comment VARCHAR(2000) NULL,
    status ENUM('VISIBLE','FLAGGED') NOT NULL DEFAULT 'VISIBLE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_review_author FOREIGN KEY (author_id) REFERENCES patients (id) ON DELETE CASCADE,
    CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5),
    INDEX idx_review_target (target_type, target_id),
    INDEX idx_review_author (author_id)
) ENGINE=InnoDB;

-- --------------------------------------------------------- saved_providers
CREATE TABLE saved_providers (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id BIGINT NOT NULL,
    target_type ENUM('HOSPITAL','DOCTOR') NOT NULL,
    target_id BIGINT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_saved_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE CASCADE,
    CONSTRAINT uk_saved_provider UNIQUE (patient_id, target_type, target_id),
    INDEX idx_saved_patient (patient_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------- otp_verifications
CREATE TABLE otp_verifications (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(180) NOT NULL,
    purpose ENUM('REGISTRATION','PASSWORD_RESET') NOT NULL,
    code_hash VARCHAR(255) NOT NULL COMMENT 'BCrypt hash of the 6-digit code — never the code itself',
    expires_at DATETIME NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    resend_count INT NOT NULL DEFAULT 0,
    last_sent_at DATETIME NULL,
    verified_at DATETIME NULL,
    used TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_otp_email (email),
    INDEX idx_otp_purpose (purpose)
) ENGINE=InnoDB;

-- ----------------------------------------------------- hospital_documents
CREATE TABLE hospital_documents (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    hospital_id BIGINT NOT NULL,
    document_type VARCHAR(60) NOT NULL,
    storage_reference VARCHAR(500) NULL,
    status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
    reviewed_by BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_hd_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (id) ON DELETE CASCADE,
    CONSTRAINT fk_hd_reviewed_by FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL,
    INDEX idx_hd_hospital (hospital_id)
) ENGINE=InnoDB;

-- ------------------------------------------------- columns on old tables
ALTER TABLE patients
    ADD COLUMN city VARCHAR(100) NULL,
    ADD COLUMN district VARCHAR(100) NULL;

ALTER TABLE specializations
    ADD COLUMN icon VARCHAR(60) NULL;

ALTER TABLE appointments
    ADD COLUMN hospital_id BIGINT NULL,
    ADD COLUMN appointment_slot_id BIGINT NULL,
    ADD COLUMN diagnostic_service_id BIGINT NULL,
    ADD CONSTRAINT fk_appt_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (id) ON DELETE SET NULL,
    ADD CONSTRAINT fk_appt_slot FOREIGN KEY (appointment_slot_id) REFERENCES appointment_slots (id) ON DELETE SET NULL,
    ADD CONSTRAINT fk_appt_diag_service FOREIGN KEY (diagnostic_service_id) REFERENCES diagnostic_services (id) ON DELETE SET NULL,
    ADD INDEX idx_appt_hospital (hospital_id);

ALTER TABLE lab_reports
    ADD COLUMN diagnostic_service_id BIGINT NULL,
    ADD CONSTRAINT fk_lab_diag_service FOREIGN KEY (diagnostic_service_id) REFERENCES diagnostic_services (id) ON DELETE SET NULL;

ALTER TABLE notifications
    ADD COLUMN hospital_id BIGINT NULL,
    ADD COLUMN related_type VARCHAR(30) NULL,
    ADD COLUMN related_id BIGINT NULL,
    ADD CONSTRAINT fk_notif_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (id) ON DELETE SET NULL;

ALTER TABLE audit_logs
    ADD COLUMN hospital_id BIGINT NULL,
    ADD CONSTRAINT fk_audit_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals (id) ON DELETE SET NULL;
