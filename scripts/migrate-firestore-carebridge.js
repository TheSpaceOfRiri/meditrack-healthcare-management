// ============================================================================
// CareBridge Firestore migration — Phase 2 (2026-12-04).
//
// Migrates the LIVE Firestore data (project meditrack-3fd6f) to the
// multi-hospital shape. ADDITIVE ONLY — this script NEVER deletes any
// document or field. It only renames the ADMIN role and adds new fields
// with defaults.
//
//   users:         role 'ADMIN' -> 'PLATFORM_ADMIN'; add emailVerified
//                  (true only if the matching Firebase Auth user's
//                  emailVerified is true, else false), firebaseUid = the
//                  doc id, status = 'ACTIVE' if missing.
//   appointments:  add hospitalId = null, slotId = null if missing.
//   labReports:    add diagnosticServiceId = null if missing.
//   notifications: add hospitalId = null if missing.
//
// Existing accounts are PRESERVED, including the real patient account
// rubidaoishe@gmail.com — it is only ever given the same additive fields
// as every other user doc, and the script logs a line confirming it.
//
// Usage (DO NOT RUN without a service account — the parent runs this):
//   export FIREBASE_SERVICE_ACCOUNT_JSON=/path/to/service-account.json
//   node scripts/migrate-firestore-carebridge.js            # dry run (default)
//   node scripts/migrate-firestore-carebridge.js --apply    # actually write
// Requires: npm install firebase-admin
// The service-account JSON must NEVER be committed to the repo.
// ============================================================================

const admin = require('firebase-admin');

const PROTECTED_EMAIL = 'rubidaoishe@gmail.com';

function parseArgs() {
  const apply = process.argv.includes('--apply');
  const dryRun = !apply;
  return { apply, dryRun };
}

async function main() {
  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountPath) {
    console.error('ERROR: FIREBASE_SERVICE_ACCOUNT_JSON is not set. ' +
      'Set it to the path of a Firebase service-account JSON file and retry.');
    process.exit(1);
  }
  const fs = require('fs');
  if (!fs.existsSync(serviceAccountPath)) {
    console.error(`ERROR: service-account file not found: ${serviceAccountPath}`);
    process.exit(1);
  }
  const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  const db = admin.firestore();
  const auth = admin.auth();

  const { apply, dryRun } = parseArgs();
  console.log(dryRun
    ? 'DRY RUN — no writes will be made. Pass --apply to write.'
    : 'APPLY MODE — writes will be made.');

  const summary = {};

  // --- users ---------------------------------------------------------------
  {
    const snap = await db.collection('users').get();
    let renamed = 0;
    let emailVerifiedSet = 0;
    let firebaseUidSet = 0;
    let statusSet = 0;
    let protectedSeen = false;
    for (const doc of snap.docs) {
      const data = doc.data();
      const updates = {};
      if (data.role === 'ADMIN') {
        updates.role = 'PLATFORM_ADMIN';
        renamed += 1;
      }
      if (data.emailVerified === undefined) {
        let verified = false;
        try {
          const userRecord = await auth.getUser(doc.id);
          verified = userRecord.emailVerified === true;
        } catch (err) {
          // No matching Firebase Auth user (e.g. a demo-seeded doc) — keep false.
          console.log(`  users/${doc.id}: no Firebase Auth user found (${err.code || err.message}) — emailVerified=false`);
        }
        updates.emailVerified = verified;
        emailVerifiedSet += 1;
      }
      if (data.firebaseUid === undefined) {
        updates.firebaseUid = doc.id;
        firebaseUidSet += 1;
      }
      if (data.status === undefined) {
        updates.status = 'ACTIVE';
        statusSet += 1;
      }
      if (data.email === PROTECTED_EMAIL) {
        protectedSeen = true;
        console.log(`  KEEPING ${PROTECTED_EMAIL} (users/${doc.id}): preserved, ` +
          `only additive fields applied (${Object.keys(updates).join(', ') || 'none needed'}).`);
      }
      if (apply && Object.keys(updates).length > 0) {
        await doc.ref.set(updates, { merge: true });
      }
    }
    summary.users = { total: snap.size, renamedAdminToPlatformAdmin: renamed, emailVerifiedSet, firebaseUidSet, statusSet, protectedAccountKept: protectedSeen };
    console.log(`users: ${snap.size} doc(s) — ${renamed} ADMIN -> PLATFORM_ADMIN, ` +
      `${emailVerifiedSet} emailVerified added, ${firebaseUidSet} firebaseUid added, ${statusSet} status added. ` +
      `Protected account ${PROTECTED_EMAIL} kept: ${protectedSeen}`);
  }

  // --- appointments ----------------------------------------------------------
  {
    const snap = await db.collection('appointments').get();
    let changed = 0;
    for (const doc of snap.docs) {
      const data = doc.data();
      const updates = {};
      if (data.hospitalId === undefined) updates.hospitalId = null;
      if (data.slotId === undefined) updates.slotId = null;
      if (Object.keys(updates).length > 0) {
        changed += 1;
        if (apply) await doc.ref.set(updates, { merge: true });
      }
    }
    summary.appointments = { total: snap.size, changed };
    console.log(`appointments: ${snap.size} doc(s) — ${changed} would gain hospitalId/slotId (null).`);
  }

  // --- labReports ------------------------------------------------------------
  {
    const snap = await db.collection('labReports').get();
    let changed = 0;
    for (const doc of snap.docs) {
      const data = doc.data();
      if (data.diagnosticServiceId === undefined) {
        changed += 1;
        if (apply) await doc.ref.set({ diagnosticServiceId: null }, { merge: true });
      }
    }
    summary.labReports = { total: snap.size, changed };
    console.log(`labReports: ${snap.size} doc(s) — ${changed} would gain diagnosticServiceId (null).`);
  }

  // --- notifications ---------------------------------------------------------
  {
    const snap = await db.collection('notifications').get();
    let changed = 0;
    for (const doc of snap.docs) {
      const data = doc.data();
      if (data.hospitalId === undefined) {
        changed += 1;
        if (apply) await doc.ref.set({ hospitalId: null }, { merge: true });
      }
    }
    summary.notifications = { total: snap.size, changed };
    console.log(`notifications: ${snap.size} doc(s) — ${changed} would gain hospitalId (null).`);
  }

  console.log(dryRun
    ? 'Dry run complete — nothing was written. Re-run with --apply to apply these changes.'
    : 'Migration applied.');
  console.log('Summary:', JSON.stringify(summary, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
