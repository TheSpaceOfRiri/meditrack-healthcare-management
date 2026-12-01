-- ============================================================================
-- MediTrack — fictional demo seed data ONLY.
-- Apply after schema.sql, demo environments only:
--   mysql -u root -p meditrack < database/seed.sql
-- No real patient information. All names, emails, and records are invented.
--
-- IMPORTANT — PASSWORDS:
-- The password_hash values below are BCrypt PLACEHOLDERS
-- ('$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH') and will NOT log in.
-- Before using the demo accounts, generate real BCrypt hashes for the demo
-- passwords and replace the placeholders, e.g. with the backend:
--   new BCryptPasswordEncoder().encode("Patient@123")
-- or a one-off Java/BCrypt tool. Demo accounts (after hashing):
--   patient@meditrack.example / Patient@123
--   doctor@meditrack.example  / Doctor@123
--   admin@meditrack.example   / Admin@123
-- Never commit a real hash that corresponds to a password used anywhere else.
-- ============================================================================

USE meditrack;

-- Specializations
INSERT INTO specializations (id, name, description) VALUES
(1, 'Cardiology', 'Heart health, hypertension, and preventive cardiology.'),
(2, 'General Medicine', 'Everyday illness, diabetes, and thyroid care.'),
(3, 'Paediatrics', 'Child health, vaccinations, and growth monitoring.'),
(4, 'Dermatology', 'Skin, hair, and allergy care.'),
(5, 'Orthopaedics', 'Bone, joint, and sports-injury care.'),
(6, 'Gynaecology', 'Women''s health and prenatal care.')
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- Users (password_hash = placeholder — replace with a real BCrypt hash; see header)
INSERT INTO users (id, full_name, email, password_hash, role, enabled) VALUES
(1, 'Tanvir Ahmed',  'patient@meditrack.example', '$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH', 'PATIENT', 1),
(2, 'Dr. Ayesha Rahman', 'doctor@meditrack.example', '$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH', 'DOCTOR', 1),
(3, 'MediTrack Admin', 'admin@meditrack.example',  '$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH', 'ADMIN', 1),
(4, 'Rina Begum', 'rina.begum@example.invalid', '$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH', 'PATIENT', 1),
(5, 'Dr. Kamal Hossain', 'kamal.hossain@example.invalid', '$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH', 'DOCTOR', 1),
(6, 'Dr. Mehedi Hasan', 'mehedi.hasan@example.invalid', '$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH', 'DOCTOR', 1)
ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);

-- Patients
INSERT INTO patients (id, user_id, date_of_birth, phone, address, emergency_contact, blood_group, allergies, existing_conditions, medical_history_summary) VALUES
(1, 1, '1992-03-14', '+880 1711-000001', 'Dhanmondi, Dhaka', 'Rina Begum — +880 1711-000002', 'O+', 'Penicillin', 'Hypertension', 'Hypertension diagnosed 2024; on regular follow-up.'),
(2, 4, '1985-07-02', '+880 1711-000002', 'Uttara, Dhaka', 'Tanvir Ahmed — +880 1711-000001', 'A+', 'None known', 'Type 2 diabetes', 'Type 2 diabetes, diet-controlled with periodic HbA1c checks.')
ON DUPLICATE KEY UPDATE user_id = VALUES(user_id);

-- Doctors (id 6 is PENDING — for testing the admin approval flow)
INSERT INTO doctors (id, user_id, specialization_id, license_number, experience_years, bio, consultation_fee, status) VALUES
(1, 2, 1, 'BMDC-A-12345', 12, 'Consultant cardiologist. Heart health, hypertension, and preventive cardiology.', 1200.00, 'APPROVED'),
(2, 5, 2, 'BMDC-A-12346', 9, 'General physician for everyday illness, diabetes, and thyroid care.', 800.00, 'APPROVED'),
(3, 6, 1, 'BMDC-A-99120', 6, 'Junior cardiologist awaiting admin approval.', 1000.00, 'PENDING')
ON DUPLICATE KEY UPDATE license_number = VALUES(license_number);

-- Appointments (dates are illustrative demo dates)
INSERT INTO appointments (id, patient_id, doctor_id, appointment_date, start_time, consultation_type, status, reason) VALUES
(1, 1, 1, '2026-12-02', '10:30:00', 'IN_PERSON', 'CONFIRMED', 'Follow-up — blood pressure review'),
(2, 1, 2, '2026-12-05', '16:00:00', 'ONLINE', 'PENDING', 'Fever for 3 days'),
(3, 1, 1, '2026-11-20', '11:00:00', 'IN_PERSON', 'COMPLETED', 'Chest discomfort — check-up'),
(4, 2, 2, '2026-12-03', '09:30:00', 'IN_PERSON', 'CONFIRMED', 'Diabetes follow-up')
ON DUPLICATE KEY UPDATE status = VALUES(status);

-- Medical records
INSERT INTO medical_records (id, patient_id, doctor_id, title, notes, clinical_observations) VALUES
(1, 1, 1, 'Consultation — Cardiology', 'Blood pressure 138/86. No chest pain at rest. Continue current medication; review in 2 weeks.', 'BP 138/86, pulse 78, no murmurs.'),
(2, 1, 2, 'Consultation — General Medicine', 'Seasonal flu symptoms resolved. Advised rest and fluids.', 'Afebrile, throat clear.')
ON DUPLICATE KEY UPDATE title = VALUES(title);

-- Diagnoses
INSERT INTO diagnoses (id, patient_id, doctor_id, medical_record_id, diagnosis, icd_code, diagnosed_on) VALUES
(1, 1, 1, 1, 'Essential (primary) hypertension', 'I10', '2024-05-10'),
(2, 2, 2, NULL, 'Type 2 diabetes mellitus', 'E11', '2023-08-19')
ON DUPLICATE KEY UPDATE diagnosis = VALUES(diagnosis);

-- Prescriptions
INSERT INTO prescriptions (id, patient_id, doctor_id, appointment_id, prescription_date, instructions, follow_up_recommendation) VALUES
(1, 1, 1, 3, '2026-11-20', 'Take after meals. Monitor blood pressure weekly.', 'Review in 2 weeks with a fresh BP log.')
ON DUPLICATE KEY UPDATE instructions = VALUES(instructions);

INSERT INTO prescription_items (id, prescription_id, medication_name, dosage, frequency, duration) VALUES
(1, 1, 'Amlodipine', '5 mg', 'Once daily', '30 days'),
(2, 1, 'Atorvastatin', '10 mg', 'Once daily at night', '30 days')
ON DUPLICATE KEY UPDATE medication_name = VALUES(medication_name);

-- Lab reports (file rows only — no real files are shipped; upload real files via the app)
INSERT INTO lab_reports (id, patient_id, doctor_id, test_name, category, test_date, original_file_name, stored_file_name, content_type, file_size_bytes) VALUES
(1, 1, 1, 'Complete Blood Count (CBC)', 'Blood Test', '2026-11-24', 'cbc-report.pdf', 'demo-cbc-report.pdf', 'application/pdf', 48210),
(2, 1, 2, 'HbA1c (Diabetes)', 'Diabetes', '2026-11-18', 'hba1c-report.pdf', 'demo-hba1c-report.pdf', 'application/pdf', 39120)
ON DUPLICATE KEY UPDATE test_name = VALUES(test_name);

-- Notifications
INSERT INTO notifications (id, user_id, title, message, type, is_read) VALUES
(1, 1, 'Appointment confirmed', 'Your appointment with Dr. Ayesha Rahman on 2 Dec 2026, 10:30 AM is confirmed.', 'APPOINTMENT', 0),
(2, 1, 'New prescription', 'Dr. Ayesha Rahman issued a new prescription on 20 Nov 2026.', 'PRESCRIPTION', 0),
(3, 1, 'Lab report uploaded', 'Your CBC report was uploaded successfully.', 'LAB_REPORT', 1),
(4, 2, 'New appointment request', 'Tanvir Ahmed requested an appointment on 2 Dec 2026 at 10:30 AM.', 'APPOINTMENT', 0)
ON DUPLICATE KEY UPDATE title = VALUES(title);

-- Audit log (seed entries showing the audit trail format)
INSERT INTO audit_logs (actor_email, actor_role, action, resource, details) VALUES
('doctor@meditrack.example', 'DOCTOR', 'CREATE', 'prescription#1', 'Issued for patient#1'),
('admin@meditrack.example', 'ADMIN', 'VIEW', 'audit_logs', 'Admin dashboard viewed');
