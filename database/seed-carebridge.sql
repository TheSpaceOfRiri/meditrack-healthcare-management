-- ============================================================================
-- CareBridge — SAMPLE catalogue seed ONLY (Phase 2, 2026-12-04).
-- Apply AFTER the V2 Flyway migration, on a MySQL database that already has
-- the V1 schema + database/seed.sql applied (doctor_hospitals below links
-- the existing seed doctors with ids 1-3):
--   mysql -u root -p meditrack < database/seed-carebridge.sql
--
-- SAMPLE DATA — every hospital/centre row below is labelled Sample
-- (is_sample = 1) and must be shown as "Sample" in the UI. The names are
-- real Dhaka providers used as realistic examples; addresses, phone
-- numbers, bed counts and fees are plausible, NOT verified live, and must
-- be confirmed with each provider before they are presented as real.
-- No users, no passwords, no patients and no real patient data are seeded
-- here — catalogue rows only. Re-runnable: ON DUPLICATE KEY UPDATE.
-- ============================================================================

USE meditrack;

-- Hospitals / diagnostic centres (type DIAGNOSTIC_CENTRE for the
-- diagnostics-only providers). All rows are Sample (is_sample = 1).
INSERT INTO hospitals (id, name, type, address, city, district, phone, email, website, description, established_year, bed_count, emergency, status, verified, is_sample) VALUES
(1, 'Square Hospital', 'HOSPITAL', '18/F Bir Uttam Qazi Nuruzzaman Sarak, Panthapath, Dhaka 1205', 'Dhaka', 'Dhaka', '+880 2-8144400', 'info@squarehospital.com', 'https://squarehospital.com', 'Sample — tertiary care hospital in Panthapath, Dhaka.', 2006, 400, 1, 'APPROVED', 1, 1),
(2, 'Evercare Hospital Dhaka', 'HOSPITAL', 'Plot 81, Block E, Bashundhara R/A, Dhaka 1229', 'Dhaka', 'Dhaka', '+880 2-55037242', 'info@evercarebd.com', 'https://evercarebd.com', 'Sample — tertiary care hospital in Bashundhara, Dhaka.', 2005, 450, 1, 'APPROVED', 1, 1),
(3, 'United Hospital', 'HOSPITAL', 'Plot 15, Road 71, Gulshan 2, Dhaka 1212', 'Dhaka', 'Dhaka', '+880 2-8836000', 'info@uhl.com.bd', 'https://uhl.com.bd', 'Sample — multi-specialty hospital in Gulshan, Dhaka.', 2006, 500, 1, 'APPROVED', 1, 1),
(4, 'Popular Diagnostic Centre', 'DIAGNOSTIC_CENTRE', 'House 16, Road 2, Dhanmondi R/A, Dhaka 1205', 'Dhaka', 'Dhaka', '+880 2-9612008', 'info@populardiagnostic.com', 'https://populardiagnostic.com', 'Sample — diagnostic centre in Dhanmondi, Dhaka.', 1983, NULL, 0, 'APPROVED', 1, 1),
(5, 'Ibn Sina Diagnostic & Imaging Centre', 'DIAGNOSTIC_CENTRE', 'House 48, Road 9/A, Dhanmondi R/A, Dhaka 1205', 'Dhaka', 'Dhaka', '+880 2-58155858', 'info@ibnsinatrust.com', 'https://ibnsinatrust.com', 'Sample — diagnostic and imaging centre in Dhanmondi, Dhaka.', 1980, NULL, 0, 'APPROVED', 1, 1),
(6, 'LabAid Diagnostic', 'DIAGNOSTIC_CENTRE', 'House 1, Road 4, Mirpur 1, Dhaka 1216', 'Dhaka', 'Dhaka', '+880 2-58050090', 'info@labaidgroup.com', 'https://labaidgroup.com', 'Sample — diagnostic centre in Mirpur, Dhaka.', 1992, NULL, 0, 'APPROVED', 1, 1),
(7, 'Bangladesh Specialized Hospital', 'HOSPITAL', '21 Shyamoli, Mirpur Road, Dhaka 1207', 'Dhaka', 'Dhaka', '+880 2-58156441', 'info@bsh.com.bd', 'https://bsh.com.bd', 'Sample — specialized hospital in Shyamoli, Dhaka.', 2010, 300, 1, 'APPROVED', 1, 1)
ON DUPLICATE KEY UPDATE name = VALUES(name), is_sample = 1;

-- Diagnostic centres (the hospital-linked one + the three standalone ones)
INSERT INTO diagnostic_centres (id, name, hospital_id, address, city, phone, status, is_sample) VALUES
(1, 'Square Hospital Diagnostic Centre', 1, '18/F Bir Uttam Qazi Nuruzzaman Sarak, Panthapath, Dhaka 1205', 'Dhaka', '+880 2-8144400', 'APPROVED', 1),
(2, 'Popular Diagnostic Centre', NULL, 'House 16, Road 2, Dhanmondi R/A, Dhaka 1205', 'Dhaka', '+880 2-9612008', 'APPROVED', 1),
(3, 'Ibn Sina Diagnostic & Imaging Centre', NULL, 'House 48, Road 9/A, Dhanmondi R/A, Dhaka 1205', 'Dhaka', '+880 2-58155858', 'APPROVED', 1),
(4, 'LabAid Diagnostic', NULL, 'House 1, Road 4, Mirpur 1, Dhaka 1216', 'Dhaka', '+880 2-58050090', 'APPROVED', 1)
ON DUPLICATE KEY UPDATE name = VALUES(name), is_sample = 1;

-- Diagnostic tests
INSERT INTO diagnostic_tests (id, name, category, description, preparation_notes) VALUES
(1, 'Complete Blood Count (CBC)', 'Blood Test', 'Measures red cells, white cells and platelets.', 'No fasting required.'),
(2, 'HbA1c', 'Diabetes', 'Average blood sugar over the past 2-3 months.', 'No fasting required.'),
(3, 'Lipid Profile', 'Lipid', 'Total cholesterol, LDL, HDL and triglycerides.', 'Fast for 9-12 hours before the test.'),
(4, 'TSH', 'Thyroid', 'Thyroid stimulating hormone level.', 'No fasting required; morning sample preferred.'),
(5, 'ECG', 'Cardiology', 'Records the electrical activity of the heart.', 'No preparation needed.'),
(6, 'USG Whole Abdomen', 'Imaging', 'Ultrasound scan of the abdomen.', 'Fast for 6-8 hours; drink water before the scan.'),
(7, 'X-Ray Chest', 'Imaging', 'Chest X-ray for lungs and heart.', 'No preparation needed; remove metal objects.'),
(8, 'Fasting Blood Sugar', 'Diabetes', 'Blood sugar after an overnight fast.', 'Fast for 8-12 hours overnight.'),
(9, 'Serum Creatinine', 'Kidney', 'Kidney function marker.', 'No fasting required.'),
(10, 'Urine R/E', 'Urine', 'Routine urine examination.', 'First morning urine sample preferred.')
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- Priced test offerings per centre (prices in taka; vary by centre so
-- price comparison has something to compare). A few rows carry a
-- discount_price; the rest are NULL.
INSERT INTO diagnostic_services (diagnostic_centre_id, diagnostic_test_id, price, discount_price, available) VALUES
(1, 1, 900.00, 800.00, 1), (1, 2, 1400.00, NULL, 1), (1, 3, 1600.00, NULL, 1), (1, 4, 1200.00, NULL, 1), (1, 5, 600.00, NULL, 1),
(1, 6, 2500.00, NULL, 1), (1, 7, 800.00, NULL, 1), (1, 8, 300.00, NULL, 1), (1, 9, 700.00, NULL, 1), (1, 10, 400.00, NULL, 1),
(2, 1, 600.00, NULL, 1), (2, 2, 1000.00, 900.00, 1), (2, 3, 1200.00, NULL, 1), (2, 4, 900.00, NULL, 1), (2, 5, 400.00, NULL, 1),
(2, 6, 1800.00, NULL, 1), (2, 7, 600.00, NULL, 1), (2, 8, 200.00, NULL, 1), (2, 9, 500.00, NULL, 1), (2, 10, 300.00, NULL, 1),
(3, 1, 650.00, NULL, 1), (3, 2, 1100.00, NULL, 1), (3, 3, 1300.00, NULL, 1), (3, 4, 950.00, NULL, 1), (3, 5, 450.00, NULL, 1),
(3, 6, 2000.00, 1800.00, 1), (3, 7, 650.00, NULL, 1), (3, 8, 250.00, NULL, 1), (3, 9, 550.00, NULL, 1), (3, 10, 350.00, NULL, 1),
(4, 1, 500.00, NULL, 1), (4, 2, 900.00, NULL, 1), (4, 3, 1000.00, 900.00, 1), (4, 4, 800.00, NULL, 1), (4, 5, 300.00, NULL, 1),
(4, 6, 1500.00, NULL, 1), (4, 7, 500.00, NULL, 1), (4, 8, 150.00, NULL, 1), (4, 9, 400.00, NULL, 1), (4, 10, 250.00, NULL, 1)
ON DUPLICATE KEY UPDATE price = VALUES(price), discount_price = VALUES(discount_price), available = VALUES(available);

-- Doctor <-> hospital affiliations with per-hospital fees (taka).
-- Links the existing seed doctors (ids 1-3 from database/seed.sql).
-- Doctor 3 is PENDING in the seed, so its affiliations are PENDING too.
INSERT INTO doctor_hospitals (id, doctor_id, hospital_id, consultation_fee, status) VALUES
(1, 1, 1, 1500.00, 'APPROVED'),
(2, 1, 2, 2000.00, 'APPROVED'),
(3, 1, 3, 1800.00, 'APPROVED'),
(4, 2, 1, 800.00, 'APPROVED'),
(5, 2, 7, 1000.00, 'APPROVED'),
(6, 3, 3, 1200.00, 'PENDING'),
(7, 3, 2, 1500.00, 'PENDING')
ON DUPLICATE KEY UPDATE consultation_fee = VALUES(consultation_fee), status = VALUES(status);

-- Weekly schedules for every affiliation above: Saturday-Thursday,
-- 09:00-13:00 and 16:00-20:00, 30-minute slots.
INSERT INTO schedules (doctor_hospital_id, weekday, start_time, end_time, slot_duration_min, active) VALUES
(1, 6, '09:00:00', '13:00:00', 30, 1),
(1, 6, '16:00:00', '20:00:00', 30, 1),
(1, 7, '09:00:00', '13:00:00', 30, 1),
(1, 7, '16:00:00', '20:00:00', 30, 1),
(1, 1, '09:00:00', '13:00:00', 30, 1),
(1, 1, '16:00:00', '20:00:00', 30, 1),
(1, 2, '09:00:00', '13:00:00', 30, 1),
(1, 2, '16:00:00', '20:00:00', 30, 1),
(1, 3, '09:00:00', '13:00:00', 30, 1),
(1, 3, '16:00:00', '20:00:00', 30, 1),
(1, 4, '09:00:00', '13:00:00', 30, 1),
(1, 4, '16:00:00', '20:00:00', 30, 1),
(2, 6, '09:00:00', '13:00:00', 30, 1),
(2, 6, '16:00:00', '20:00:00', 30, 1),
(2, 7, '09:00:00', '13:00:00', 30, 1),
(2, 7, '16:00:00', '20:00:00', 30, 1),
(2, 1, '09:00:00', '13:00:00', 30, 1),
(2, 1, '16:00:00', '20:00:00', 30, 1),
(2, 2, '09:00:00', '13:00:00', 30, 1),
(2, 2, '16:00:00', '20:00:00', 30, 1),
(2, 3, '09:00:00', '13:00:00', 30, 1),
(2, 3, '16:00:00', '20:00:00', 30, 1),
(2, 4, '09:00:00', '13:00:00', 30, 1),
(2, 4, '16:00:00', '20:00:00', 30, 1),
(3, 6, '09:00:00', '13:00:00', 30, 1),
(3, 6, '16:00:00', '20:00:00', 30, 1),
(3, 7, '09:00:00', '13:00:00', 30, 1),
(3, 7, '16:00:00', '20:00:00', 30, 1),
(3, 1, '09:00:00', '13:00:00', 30, 1),
(3, 1, '16:00:00', '20:00:00', 30, 1),
(3, 2, '09:00:00', '13:00:00', 30, 1),
(3, 2, '16:00:00', '20:00:00', 30, 1),
(3, 3, '09:00:00', '13:00:00', 30, 1),
(3, 3, '16:00:00', '20:00:00', 30, 1),
(3, 4, '09:00:00', '13:00:00', 30, 1),
(3, 4, '16:00:00', '20:00:00', 30, 1),
(4, 6, '09:00:00', '13:00:00', 30, 1),
(4, 6, '16:00:00', '20:00:00', 30, 1),
(4, 7, '09:00:00', '13:00:00', 30, 1),
(4, 7, '16:00:00', '20:00:00', 30, 1),
(4, 1, '09:00:00', '13:00:00', 30, 1),
(4, 1, '16:00:00', '20:00:00', 30, 1),
(4, 2, '09:00:00', '13:00:00', 30, 1),
(4, 2, '16:00:00', '20:00:00', 30, 1),
(4, 3, '09:00:00', '13:00:00', 30, 1),
(4, 3, '16:00:00', '20:00:00', 30, 1),
(4, 4, '09:00:00', '13:00:00', 30, 1),
(4, 4, '16:00:00', '20:00:00', 30, 1),
(5, 6, '09:00:00', '13:00:00', 30, 1),
(5, 6, '16:00:00', '20:00:00', 30, 1),
(5, 7, '09:00:00', '13:00:00', 30, 1),
(5, 7, '16:00:00', '20:00:00', 30, 1),
(5, 1, '09:00:00', '13:00:00', 30, 1),
(5, 1, '16:00:00', '20:00:00', 30, 1),
(5, 2, '09:00:00', '13:00:00', 30, 1),
(5, 2, '16:00:00', '20:00:00', 30, 1),
(5, 3, '09:00:00', '13:00:00', 30, 1),
(5, 3, '16:00:00', '20:00:00', 30, 1),
(5, 4, '09:00:00', '13:00:00', 30, 1),
(5, 4, '16:00:00', '20:00:00', 30, 1),
(6, 6, '09:00:00', '13:00:00', 30, 1),
(6, 6, '16:00:00', '20:00:00', 30, 1),
(6, 7, '09:00:00', '13:00:00', 30, 1),
(6, 7, '16:00:00', '20:00:00', 30, 1),
(6, 1, '09:00:00', '13:00:00', 30, 1),
(6, 1, '16:00:00', '20:00:00', 30, 1),
(6, 2, '09:00:00', '13:00:00', 30, 1),
(6, 2, '16:00:00', '20:00:00', 30, 1),
(6, 3, '09:00:00', '13:00:00', 30, 1),
(6, 3, '16:00:00', '20:00:00', 30, 1),
(6, 4, '09:00:00', '13:00:00', 30, 1),
(6, 4, '16:00:00', '20:00:00', 30, 1),
(7, 6, '09:00:00', '13:00:00', 30, 1),
(7, 6, '16:00:00', '20:00:00', 30, 1),
(7, 7, '09:00:00', '13:00:00', 30, 1),
(7, 7, '16:00:00', '20:00:00', 30, 1),
(7, 1, '09:00:00', '13:00:00', 30, 1),
(7, 1, '16:00:00', '20:00:00', 30, 1),
(7, 2, '09:00:00', '13:00:00', 30, 1),
(7, 2, '16:00:00', '20:00:00', 30, 1),
(7, 3, '09:00:00', '13:00:00', 30, 1),
(7, 3, '16:00:00', '20:00:00', 30, 1),
(7, 4, '09:00:00', '13:00:00', 30, 1),
(7, 4, '16:00:00', '20:00:00', 30, 1)
ON DUPLICATE KEY UPDATE start_time = VALUES(start_time), end_time = VALUES(end_time);
