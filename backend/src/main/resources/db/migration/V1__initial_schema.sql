-- ============================================================================
-- Flyway V1 baseline — the MediTrack schema as of 2026-12-04.
-- This file mirrors database/schema.sql exactly (only this header differs).
-- Existing databases skip V1 as the baseline (baseline-on-migrate=true);
-- fresh databases are built from this migration.
-- NEVER edit this file after it has run anywhere — add a new V__ migration.
-- ============================================================================

-- ============================================================================
-- MediTrack — MySQL 8 schema
-- Database: meditrack | Engine: InnoDB | Charset: utf8mb4
-- Apply:  mysql -u root -p < database/schema.sql
-- Then (demo environments only): mysql -u root -p meditrack < database/seed.sql
-- All data in seed.sql is fictional demo data. No real patient information.
-- ============================================================================

CREATE DATABASE IF NOT EXISTS meditrack
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE meditrack;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS ai_explanations;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS lab_reports;
DROP TABLE IF EXISTS prescription_items;
DROP TABLE IF EXISTS prescriptions;
DROP TABLE IF EXISTS diagnoses;
DROP TABLE IF EXISTS medical_records;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS doctors;
DROP TABLE IF EXISTS patients;
DROP TABLE IF EXISTS specializations;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------- users
CREATE TABLE users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(180) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL COMMENT 'BCrypt hash only — never plain text',
    role ENUM('PATIENT','DOCTOR','ADMIN') NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_email (email)
) ENGINE=InnoDB;

-- ------------------------------------------------------- specializations
CREATE TABLE specializations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(500) NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- patients
CREATE TABLE patients (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE,
    date_of_birth DATE NULL,
    phone VARCHAR(30) NULL,
    address VARCHAR(300) NULL,
    emergency_contact VARCHAR(200) NULL,
    blood_group VARCHAR(5) NULL,
    allergies VARCHAR(500) NULL,
    existing_conditions VARCHAR(1000) NULL,
    medical_history_summary VARCHAR(2000) NULL,
    CONSTRAINT fk_patients_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------- doctors
CREATE TABLE doctors (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE,
    specialization_id BIGINT NOT NULL,
    license_number VARCHAR(60) NOT NULL UNIQUE,
    experience_years INT NOT NULL DEFAULT 0,
    bio VARCHAR(1000) NULL,
    consultation_fee DECIMAL(10,2) NULL,
    status ENUM('PENDING','APPROVED','SUSPENDED','REJECTED') NOT NULL DEFAULT 'PENDING',
    CONSTRAINT fk_doctors_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_doctors_specialization FOREIGN KEY (specialization_id) REFERENCES specializations (id),
    INDEX idx_doctors_specialization (specialization_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------ appointments
-- uk_doctor_slot is the last line of defence against double-booking:
-- the same doctor cannot hold two non-cancelled appointments at the same
-- date + start time. The service layer checks first; this constraint makes
-- a race fail cleanly instead of creating a double booking.
CREATE TABLE appointments (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id BIGINT NOT NULL,
    doctor_id BIGINT NOT NULL,
    appointment_date DATE NOT NULL,
    start_time TIME NOT NULL,
    consultation_type ENUM('IN_PERSON','ONLINE') NOT NULL DEFAULT 'IN_PERSON',
    status ENUM('PENDING','CONFIRMED','COMPLETED','CANCELLED','NO_SHOW') NOT NULL DEFAULT 'PENDING',
    reason VARCHAR(500) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE CASCADE,
    CONSTRAINT fk_appt_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE CASCADE,
    CONSTRAINT uk_doctor_slot UNIQUE (doctor_id, appointment_date, start_time),
    INDEX idx_appt_patient (patient_id),
    INDEX idx_appt_doctor_date (doctor_id, appointment_date)
) ENGINE=InnoDB;

-- --------------------------------------------------------- medical_records
CREATE TABLE medical_records (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id BIGINT NOT NULL,
    doctor_id BIGINT NULL COMMENT 'Authoring clinician; NULL for patient-entered notes',
    title VARCHAR(200) NOT NULL,
    notes VARCHAR(4000) NOT NULL,
    clinical_observations VARCHAR(2000) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_mr_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE CASCADE,
    CONSTRAINT fk_mr_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE SET NULL,
    INDEX idx_mr_patient (patient_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------- diagnoses
CREATE TABLE diagnoses (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id BIGINT NOT NULL,
    doctor_id BIGINT NULL,
    medical_record_id BIGINT NULL,
    diagnosis VARCHAR(300) NOT NULL,
    icd_code VARCHAR(20) NULL,
    diagnosed_on DATE NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_diag_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE CASCADE,
    CONSTRAINT fk_diag_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE SET NULL,
    CONSTRAINT fk_diag_record FOREIGN KEY (medical_record_id) REFERENCES medical_records (id) ON DELETE SET NULL,
    INDEX idx_diag_patient (patient_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------ prescriptions
CREATE TABLE prescriptions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id BIGINT NOT NULL,
    doctor_id BIGINT NOT NULL,
    appointment_id BIGINT NULL,
    prescription_date DATE NOT NULL,
    instructions VARCHAR(1000) NULL,
    follow_up_recommendation VARCHAR(1000) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rx_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE CASCADE,
    CONSTRAINT fk_rx_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE CASCADE,
    CONSTRAINT fk_rx_appointment FOREIGN KEY (appointment_id) REFERENCES appointments (id) ON DELETE SET NULL,
    INDEX idx_rx_patient (patient_id)
) ENGINE=InnoDB;

CREATE TABLE prescription_items (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    prescription_id BIGINT NOT NULL,
    medication_name VARCHAR(200) NOT NULL,
    dosage VARCHAR(60) NOT NULL,
    frequency VARCHAR(100) NOT NULL,
    duration VARCHAR(60) NOT NULL,
    notes VARCHAR(500) NULL,
    CONSTRAINT fk_rxi_prescription FOREIGN KEY (prescription_id) REFERENCES prescriptions (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------------- lab_reports
CREATE TABLE lab_reports (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id BIGINT NOT NULL,
    doctor_id BIGINT NULL COMMENT 'Doctor the report was shared with, if any',
    test_name VARCHAR(200) NOT NULL,
    category VARCHAR(100) NULL,
    test_date DATE NOT NULL,
    original_file_name VARCHAR(255) NOT NULL,
    stored_file_name VARCHAR(255) NOT NULL COMMENT 'Randomized server-side filename',
    content_type VARCHAR(100) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_lab_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE CASCADE,
    CONSTRAINT fk_lab_doctor FOREIGN KEY (doctor_id) REFERENCES doctors (id) ON DELETE SET NULL,
    INDEX idx_lab_patient (patient_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------- ai_explanations
CREATE TABLE ai_explanations (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    lab_report_id BIGINT NOT NULL,
    patient_id BIGINT NOT NULL,
    explanation VARCHAR(8000) NOT NULL,
    questions_for_doctor VARCHAR(4000) NULL,
    model_used VARCHAR(100) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ai_lab_report FOREIGN KEY (lab_report_id) REFERENCES lab_reports (id) ON DELETE CASCADE,
    CONSTRAINT fk_ai_patient FOREIGN KEY (patient_id) REFERENCES patients (id) ON DELETE CASCADE,
    INDEX idx_ai_lab_report (lab_report_id)
) ENGINE=InnoDB;

-- ------------------------------------------------------------ notifications
CREATE TABLE notifications (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    message VARCHAR(1000) NOT NULL,
    type VARCHAR(60) NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    INDEX idx_notif_user (user_id)
) ENGINE=InnoDB;

-- --------------------------------------------------------------- audit_logs
CREATE TABLE audit_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    actor_email VARCHAR(180) NOT NULL,
    actor_role VARCHAR(20) NOT NULL,
    action VARCHAR(60) NOT NULL,
    resource VARCHAR(200) NOT NULL,
    details VARCHAR(1000) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_created (created_at)
) ENGINE=InnoDB;
