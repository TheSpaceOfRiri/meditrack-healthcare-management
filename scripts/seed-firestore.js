// ============================================================================
// CareBridge Firestore seed — Phase 2 (2026-12-04).
//
// Writes SAMPLE catalogue data ONLY (the hospitals, diagnostic centres,
// tests and priced services in seed-firestore-carebridge.json) into
// Firestore project meditrack-3fd6f. Every document carries
// isSample: true and sampleLabel: "Sample" and must be shown as "Sample"
// in the UI. No users, no passwords, no patient data are written here.
//
// DOCTOR AFFILIATIONS ARE NOT SEEDED: doctorHospitals / schedules /
// appointmentSlots reference live doctor accounts (Firebase UIDs), which
// are not known here. Link doctors to hospitals in Phase 3, once the
// hospital-admin flows exist.
//
// Idempotent: fixed doc IDs, set-with-merge, safe to re-run.
//
// Usage (DO NOT RUN without a service account — the parent runs this):
//   export FIREBASE_SERVICE_ACCOUNT_JSON=/path/to/service-account.json
//   node scripts/seed-firestore.js
// Requires: npm install firebase-admin
// The service-account JSON must NEVER be committed to the repo.
// ============================================================================

const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

async function main() {
  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountPath) {
    console.error('ERROR: FIREBASE_SERVICE_ACCOUNT_JSON is not set. ' +
      'Set it to the path of a Firebase service-account JSON file and retry.');
    process.exit(1);
  }
  if (!fs.existsSync(serviceAccountPath)) {
    console.error(`ERROR: service-account file not found: ${serviceAccountPath}`);
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  const db = admin.firestore();

  const seedPath = path.join(__dirname, 'seed-firestore-carebridge.json');
  const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));

  const summary = {};
  for (const [collection, docs] of Object.entries(seed)) {
    let written = 0;
    for (const [docId, data] of Object.entries(docs)) {
      if (data.isSample !== true || data.sampleLabel !== 'Sample') {
        console.error(`ERROR: ${collection}/${docId} is missing the Sample label — refusing to write.`);
        process.exit(1);
      }
      await db.collection(collection).doc(docId).set(
        { ...data, createdAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true },
      );
      written += 1;
    }
    summary[collection] = written;
    console.log(`${collection}: wrote ${written} document(s)`);
  }

  const total = Object.values(summary).reduce((a, b) => a + b, 0);
  console.log(`Done. ${total} sample document(s) written across ${Object.keys(summary).length} collection(s).`);
  console.log('Note: doctorHospitals / schedules / appointmentSlots were NOT seeded — see the header comment.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
