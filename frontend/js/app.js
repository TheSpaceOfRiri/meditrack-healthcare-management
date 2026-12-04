/* CareBridge frontend app logic (vanilla JS, no framework).
 * Auth: Firebase Authentication (email/password) via the Firebase JS SDK,
 * loaded only when a real config is present in js/firebase-config.js.
 * When Firebase is NOT configured, auth forms show a clear setup message
 * and sign-up / log-in are disabled. No sample accounts or sample data
 * are included anywhere in this app.
 * Data: Firestore + Firebase Storage when configured; the optional
 * Spring Boot API (js/api.js) is used only for CareBridge AI when
 * window.MEDITRACK_API_URL is set. Profile edits fall back to this
 * browser session (sessionStorage) with a clear note when Firebase
 * storage is unavailable.
 * Navigation: hamburger side menu + fixed bottom navigation on dashboards.
 * Theme: Light / Dark / Automatic, remembered in localStorage.
 */
(function () {
  'use strict';
  var api = window.MediTrackApi;
  var SPECIALIZATIONS = [
    { id: 1, name: 'Cardiology' }, { id: 2, name: 'Neurology' },
    { id: 3, name: 'Orthopedics' }, { id: 4, name: 'Pediatrics' },
    { id: 5, name: 'Gynecology' }, { id: 6, name: 'General Medicine' },
    { id: 7, name: 'Dermatology' }, { id: 8, name: 'Oncology' }
  ];
  var SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '15:00', '15:30', '16:00', '16:30', '17:00'];
  var DEFAULT_AVATAR = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'%3E%3Ccircle cx='18' cy='18' r='18' fill='%2349A6A0'/%3E%3Ccircle cx='18' cy='13' r='6' fill='white'/%3E%3Cpath d='M6 32c2-6 7-8 12-8s10 2 12 8' fill='white'/%3E%3C/svg%3E";

  var cfg = window.MEDITRACK_FIREBASE_CONFIG || {};
  var FIREBASE_READY = !!(cfg.apiKey && cfg.apiKey !== 'REPLACE-ME' && cfg.projectId && cfg.projectId !== 'REPLACE-ME');
  var fb = null; // { app, auth, db, storage, fns... } once the SDK loads
  var state = { user: null, profile: null, doctors: [], appointments: [], prescriptions: [], labReports: [], notifications: [], patients: [], selectedDoctor: null, selectedSlot: null, selectedReportId: null, selectedPatientId: null, localProfile: null,
    hospitals: [], diagnosticCentres: [], diagnosticTests: [], diagnosticServices: [], doctorHospitals: [], schedules: [], slotDocs: [], reviews: [], savedProviders: [], compareList: [], selectedHospitalId: null, selectedDoctorProfileId: null, selectedTestId: null, apptHistoryFilter: 'UPCOMING', pendingBookDoctorId: null,
    pendingVerificationEmail: null, pendingVerificationPassword: null, verifySentFor: null, forgotOtpEmail: null,
    myHospital: null, myAffiliations: [], mySchedules: [], myHospitalAppointments: [], myCentres: [], myServices: [], platformHospitals: [], flaggedReviews: [], doctorNames: {}, myDoctorAffiliations: [] };

  /* ---------- Helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function showAlert(msg, kind) { var b = $('alertBox'); b.textContent = msg; b.className = 'alert ' + (kind || 'info'); b.hidden = false; window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(function () { b.hidden = true; }, 7000); }
  function setLoading(on) { $('loadingBox').hidden = !on; }
  function fmtDate(d) { return d || '—'; }
  function emptyList(msg) { return '<p class="empty">' + esc(msg) + '</p>'; }
  function stat(num, label) { return '<div class="card"><div class="stat-num">' + num + '</div><div class="stat-label">' + esc(label) + '</div></div>'; }
  function showView(name) {
    ['auth', 'verify', 'patient', 'doctor', 'admin', 'booking', 'profile', 'prescriptions', 'lab', 'notifications', 'doctor-patients', 'discover-hospitals', 'hospital-detail', 'discover-doctors', 'doctor-profile', 'compare', 'diagnostics', 'compare-tests', 'saved', 'ai'].forEach(function (v) {
      var el = $('view-' + v); if (el) el.hidden = (v !== name);
    });
    renderNav();
  }
  function go(hash) { location.hash = hash; }

  /* ---------- Theme: Light / Dark / Automatic ---------- */
  var THEME_ORDER = ['auto', 'light', 'dark'];
  var THEME_LABELS = { auto: '🌙 Auto', light: '☀️ Light', dark: '🌙 Dark' };
  function currentTheme() { try { return localStorage.getItem('meditrack-theme') || 'auto'; } catch (e) { return 'auto'; } }
  function applyTheme(t) {
    try { localStorage.setItem('meditrack-theme', t); } catch (e) {}
    document.documentElement.setAttribute('data-theme', t);
    var btn = $('themeToggle'); if (btn) btn.textContent = THEME_LABELS[t] + ' Theme';
  }
  function cycleTheme() { var cur = currentTheme(); applyTheme(THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length]); }

  /* ---------- Firebase SDK (loaded only when configured) ---------- */
  function loadFirebase() {
    if (!FIREBASE_READY) return Promise.resolve(null);
    return Promise.all([
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js'),
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js')
    ]).then(function (mods) {
      var appMod = mods[0], authMod = mods[1], fsMod = mods[2], stMod = mods[3];
      var app = appMod.initializeApp(cfg);
      fb = {
        auth: authMod.getAuth(app), db: fsMod.getFirestore(app), storage: stMod.getStorage(app),
        createUser: authMod.createUserWithEmailAndPassword, signIn: authMod.signInWithEmailAndPassword,
        signOut: authMod.signOut, reset: authMod.sendPasswordResetEmail, onAuth: authMod.onAuthStateChanged,
        updateProfile: authMod.updateProfile,
        doc: fsMod.doc, setDoc: fsMod.setDoc, getDoc: fsMod.getDoc, updateDoc: fsMod.updateDoc,
        deleteDoc: fsMod.deleteDoc, runTransaction: fsMod.runTransaction,
        collection: fsMod.collection, addDoc: fsMod.addDoc, query: fsMod.query, where: fsMod.where,
        orderBy: fsMod.orderBy, getDocs: fsMod.getDocs, serverTimestamp: fsMod.serverTimestamp,
        ref: stMod.ref, uploadBytes: stMod.uploadBytes, getDownloadURL: stMod.getDownloadURL
      };
      return fb;
    }).catch(function (err) {
      showAlert('Firebase could not be loaded: ' + err.message, 'error');
      return null;
    });
  }
  function firebaseError(err) {
    var map = { 'auth/email-already-in-use': 'An account with this email already exists. Please log in instead.',
      'auth/invalid-email': 'Please enter a valid email address.',
      'auth/user-not-found': 'No account was found for this email.',
      'auth/wrong-password': 'Incorrect password. Please try again.',
      'auth/invalid-credential': 'Incorrect email or password. Please try again.',
      'auth/weak-password': 'Password must be at least 6 characters.',
      'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.' };
    return map[err && err.code] || (err && err.message) || 'Something went wrong. Please try again.';
  }

  /* ---------- Navigation: header + side menu + bottom nav ---------- */
  function navLinks() {
    var u = state.user;
    if (!u) return [['#login', 'Log in', '🔑'], ['#register', 'Register', '✏️']];
    if (u.role === 'PATIENT') return [['#patient', 'Dashboard', '🏠'], ['#booking', 'Book appointment', '📅'], ['#discover-hospitals', 'Find Hospitals', '🏥'], ['#discover-doctors', 'Find Doctors', '🩺'], ['#diagnostics', 'Diagnostics', '🔬'], ['#ai', 'Ask CareBridge AI', '✨'], ['#saved', 'Saved', '⭐'], ['#profile', 'Profile & settings', '👤'], ['#prescriptions', 'Prescriptions', '💊'], ['#lab', 'Lab reports & AI', '🧪'], ['#notifications', 'Notifications', '🔔']];
    if (u.role === 'DOCTOR') return [['#doctor', 'Dashboard', '🏠'], ['#doctor-patients', 'My patients', '👥'], ['#prescriptions', 'Prescriptions', '💊'], ['#lab', 'Lab reports', '🧪'], ['#notifications', 'Notifications', '🔔'], ['#profile', 'Profile & settings', '👤']];
    return [['#admin', 'Dashboard', '🏠'], ['#notifications', 'Notifications', '🔔'], ['#profile', 'Profile & settings', '👤']];
  }
  function renderNav() {
    var links = navLinks();
    var u = state.user;
    $('appNav').innerHTML = links.map(function (l) { return '<a href="app.html' + l[0] + '">' + esc(l[1]) + '</a>'; }).join('');
    $('sideNav').innerHTML = links.map(function (l) { return '<a href="app.html' + l[0] + '">' + esc(l[2] + ' ' + l[1]) + '</a>'; }).join('') +
      (u ? '<a href="app.html#profile">⚙️ Settings</a>' : '');
    $('sideLogout').hidden = !u;
    $('sideLogout').style.display = u ? 'block' : 'none';
    var bn = $('bottomNav');
    if (u) {
      document.body.classList.add('has-bottom-nav');
      bn.hidden = false;
      var bottom = links.slice(0, 4);
      bn.innerHTML = bottom.map(function (l) { return '<a href="app.html' + l[0] + '"><span class="bn-icon">' + esc(l[2]) + '</span>' + esc(l[1]) + '</a>'; }).join('');
    } else {
      document.body.classList.remove('has-bottom-nav');
      bn.hidden = true; bn.innerHTML = '';
    }
    $('menuBtn').hidden = !u;
    $('userChip').hidden = !u;
    $('logoutBtn').hidden = !u;
    if (u) {
      $('userChipName').textContent = u.fullName + ' · ' + u.role.charAt(0) + u.role.slice(1).toLowerCase();
      $('sideUserName').textContent = u.fullName;
      $('sideUserRole').textContent = u.email + ' · ' + u.role;
      setAvatars(u.photoURL || (state.localProfile && state.localProfile.photoURL) || DEFAULT_AVATAR);
    }
    updateNotifBadge();
  }
  function setAvatars(src) {
    ['headerAvatar', 'sideAvatar', 'profilePhotoPreview'].forEach(function (id) { var el = $(id); if (el) el.src = src || DEFAULT_AVATAR; });
  }
  function updateNotifBadge() {
    var unread = state.notifications.filter(function (n) { return !n.read; }).length;
    $('notifCount').textContent = unread;
    $('notifCount').style.display = unread ? '' : 'none';
  }
  function openSideMenu() { var m = $('sideMenu'); m.hidden = false; requestAnimationFrame(function () { m.classList.add('open'); }); }
  function closeSideMenu() { var m = $('sideMenu'); m.classList.remove('open'); setTimeout(function () { m.hidden = true; }, 200); }

  /* ---------- Routing ---------- */
  function route() {
    var hash = (location.hash || '#login').replace('#', '');
    var u = state.user;
    if (!u) {
      if (hash === 'register' || hash === 'register-patient' || hash === 'register-doctor') { showView('auth'); showTab('register', hash === 'register-doctor'); }
      else if (hash === 'forgot') { showView('auth'); showTab('forgot'); }
      else if (hash === 'verify') { showView('verify'); loadVerify(); }
      else { showView('auth'); showTab('login'); }
      return;
    }
    if (hash === 'patient' || hash === 'dashboard') { showView(u.role === 'PATIENT' ? 'patient' : u.role === 'DOCTOR' ? 'doctor' : 'admin'); loadDashboard(); }
    else if (hash === 'doctor') { showView('doctor'); loadDoctorDashboard(); }
    else if (hash === 'admin') { showView('admin'); loadAdminDashboard(); }
    else if (hash === 'booking') { showView('booking'); loadBooking(); }
    else if (hash === 'discover-hospitals') { showView('discover-hospitals'); loadHospitals(); }
    else if (hash === 'hospital-detail') { showView('hospital-detail'); loadHospitalDetail(); }
    else if (hash === 'discover-doctors') { showView('discover-doctors'); loadDiscoverDoctors(); }
    else if (hash === 'doctor-profile') { showView('doctor-profile'); loadDoctorProfile(); }
    else if (hash === 'compare') { showView('compare'); renderCompare(); }
    else if (hash === 'diagnostics') { showView('diagnostics'); loadDiagnostics(); }
    else if (hash === 'compare-tests') { showView('compare-tests'); loadCompareTests(); }
    else if (hash === 'ai') { showView('ai'); loadAiPage(); }
    else if (hash === 'saved') { showView('saved'); loadSaved(); }
    else if (hash === 'profile') { showView('profile'); loadProfile(); }
    else if (hash === 'prescriptions') { showView('prescriptions'); loadPrescriptions(); }
    else if (hash === 'lab') { showView('lab'); loadLab(); }
    else if (hash === 'notifications') { showView('notifications'); loadNotifications(); }
    else if (hash === 'doctor-patients') { showView('doctor-patients'); loadDoctorPatients(); }
    else if (hash === 'verify') { showView(u.role === 'PATIENT' ? 'patient' : u.role === 'DOCTOR' ? 'doctor' : 'admin'); loadDashboard(); }
    else if (hash === 'login' || hash === 'register') { showView(u.role === 'PATIENT' ? 'patient' : u.role === 'DOCTOR' ? 'doctor' : 'admin'); loadDashboard(); }
    else { showView('auth'); showTab('login'); }
  }

  /* ---------- Auth ---------- */
  function showTab(which, doctor) {
    $('tabLogin').classList.toggle('active', which === 'login');
    $('tabRegister').classList.toggle('active', which === 'register');
    $('tabForgot').classList.toggle('active', which === 'forgot');
    $('loginForm').hidden = which !== 'login';
    $('registerForm').hidden = which !== 'register';
    $('forgotForm').hidden = which !== 'forgot';
    $('forgotOtpForm').hidden = true;
    $('authTitle').textContent = which === 'login' ? 'Log in to CareBridge' : which === 'register' ? 'Create your CareBridge account' : 'Reset your password';
    if (which === 'register') { $('registerRole').value = doctor ? 'DOCTOR' : 'PATIENT'; toggleDoctorFields(); }
  }
  function toggleDoctorFields() {
    var isDoctor = $('registerRole').value === 'DOCTOR';
    $('doctorFields').hidden = !isDoctor;
    if (isDoctor && !$('registerSpec').options.length) {
      SPECIALIZATIONS.forEach(function (s) { var o = document.createElement('option'); o.value = s.id; o.textContent = s.name; $('registerSpec').appendChild(o); });
    }
  }
  function requireFirebase() {
    if (!FIREBASE_READY || !fb) { showAlert('Firebase is not configured yet — add your Firebase web config to js/firebase-config.js (see docs/FIREBASE_SETUP.md).', 'error'); return false; }
    return true;
  }
  /* ---------- Email verification (CareBridge Phase 4) ---------- */
  /* The verification code itself is never logged, never stored, and never
   * shown in any response. The password is kept only in memory (never in
   * storage) so that, after a successful verify, we can briefly sign back
   * in and clear the verificationPending marker on the users doc; it is
   * cleared as soon as verification finishes. */
  var NOT_CONFIGURED_MSG = 'Email verification is not available right now — the email service has not been set up yet. You can still log in once it is ready.';
  var resendTimer = null;
  function startResendCountdown(btn, labelEl, seconds) {
    if (resendTimer) { clearInterval(resendTimer); resendTimer = null; }
    var remaining = seconds;
    btn.disabled = true;
    var update = function () { if (labelEl) labelEl.textContent = remaining > 0 ? 'You can request a new code in ' + remaining + 's.' : ''; };
    update();
    resendTimer = setInterval(function () {
      remaining -= 1;
      if (remaining <= 0) { clearInterval(resendTimer); resendTimer = null; btn.disabled = false; update(); return; }
      update();
    }, 1000);
  }
  function loadVerify() {
    var email = state.pendingVerificationEmail || '';
    $('verifyEmail').value = email;
    $('verifyError').hidden = true;
    var info = $('verifyInfo');
    if (!email) {
      info.textContent = 'Enter the email address you registered with, then use Resend code below and we will send a 6-digit verification code to it.';
      info.hidden = false;
      return;
    }
    if (state.verifySentFor === email) {
      info.textContent = 'A 6-digit code was sent to ' + email + '. It expires in 10 minutes. Never share this code with anyone.';
      info.hidden = false;
      return;
    }
    info.textContent = 'Sending your verification code…';
    info.hidden = false;
    api.sendOtp(email, 'REGISTRATION').then(function () {
      state.verifySentFor = email;
      info.textContent = 'A 6-digit code was sent to ' + email + '. It expires in 10 minutes. Never share this code with anyone.';
      startResendCountdown($('verifyResendBtn'), $('verifyCountdown'), 60);
    }).catch(function (err) {
      if (err && (err.status === 503 || !err.status)) { info.textContent = NOT_CONFIGURED_MSG; }
      else { info.textContent = (err && err.message) || 'We could not send a verification code. Please try again.'; }
    });
  }
  function checkBackendVerified(email) {
    if (!api || !api.verificationStatus) return Promise.resolve(false);
    return api.verificationStatus(email, 'REGISTRATION').then(function (res) {
      return !!(res && res.data && res.data.verified);
    }).catch(function () { return false; });
  }
  function markEmailVerified(email) {
    // Clear verificationPending on the Firestore users doc. The backend
    // has already marked its own record verified; this keeps the live
    // Firebase plane in step so the login gate lets the user through.
    if (!fb) return Promise.resolve();
    var updateDoc = function (uid) { return fb.updateDoc(fb.doc(fb.db, 'users', uid), { emailVerified: true, verificationPending: false }); };
    if (fb.auth.currentUser) return updateDoc(fb.auth.currentUser.uid).catch(function () {});
    if (!state.pendingVerificationPassword) return Promise.resolve();
    return fb.signIn(fb.auth, email, state.pendingVerificationPassword)
      .then(function (cred) { return updateDoc(cred.user.uid); })
      .then(function () { return fb.signOut(fb.auth); })
      .catch(function () {});
  }
  function doRegister(payload) {
    if (!requireFirebase()) return;
    setLoading(true);
    fb.createUser(fb.auth, payload.email, payload.password).then(function (cred) {
      var uid = cred.user.uid;
      return fb.setDoc(fb.doc(fb.db, 'users', uid), {
        fullName: payload.fullName, email: payload.email, role: payload.role,
        status: payload.role === 'DOCTOR' ? 'PENDING' : 'ACTIVE',
        emailVerified: false, verificationPending: true,
        specializationId: payload.specializationId || null, licenseNumber: payload.licenseNumber || '',
        experienceYears: payload.experienceYears || 0, photoURL: '', createdAt: fb.serverTimestamp()
      }).then(function () { return fb.signOut(fb.auth); });
    }).then(function () {
      setLoading(false);
      state.pendingVerificationEmail = payload.email;
      state.pendingVerificationPassword = payload.password;
      showAlert(payload.role === 'DOCTOR'
        ? 'Account created. Enter the 6-digit code sent to your email to verify it. A doctor account also needs administrator approval before you can log in as a doctor.'
        : 'Account created. Enter the 6-digit code sent to your email to verify it.', 'success');
      go('#verify');
    }).catch(function (err) { setLoading(false); var e = $('registerError'); e.textContent = firebaseError(err); e.hidden = false; });
  }
  function doLogin(email, password) {
    if (!requireFirebase()) return;
    setLoading(true);
    fb.signIn(fb.auth, email, password).then(function (cred) {
      return fb.getDoc(fb.doc(fb.db, 'users', cred.user.uid)).then(function (snap) {
        var profile = snap.exists() ? snap.data() : {};
        if (profile.role === 'DOCTOR' && profile.status === 'PENDING') {
          return fb.signOut(fb.auth).then(function () { throw new Error('Your doctor account is pending administrator approval.'); });
        }
        if (profile.verificationPending === true) {
          // Only accounts created by the new registration flow carry this
          // marker. Existing accounts — including accounts created before
          // verification existed — never have it and pass through exactly
          // as before, even if emailVerified is false or absent.
          // If the backend already has this email verified (for example
          // the user verified in another tab), clear the marker now and
          // let them in; otherwise send them to the verify screen.
          return checkBackendVerified(email).then(function (verified) {
            if (!verified) {
              state.pendingVerificationEmail = email;
              state.pendingVerificationPassword = password;
              return fb.signOut(fb.auth).then(function () { throw new Error('VERIFY_REQUIRED'); });
            }
            return fb.updateDoc(fb.doc(fb.db, 'users', cred.user.uid), { emailVerified: true, verificationPending: false }).catch(function () {});
          }).then(function () {
            state.user = { uid: cred.user.uid, email: cred.user.email, fullName: profile.fullName || cred.user.displayName || email, role: profile.role || 'PATIENT', photoURL: profile.photoURL || cred.user.photoURL || '' };
            state.profile = profile;
            return state.user;
          });
        }
        state.user = { uid: cred.user.uid, email: cred.user.email, fullName: profile.fullName || cred.user.displayName || email, role: profile.role || 'PATIENT', photoURL: profile.photoURL || cred.user.photoURL || '' };
        state.profile = profile;
        return state.user;
      });
    }).then(function (user) {
      setLoading(false);
      showAlert('Welcome back, ' + user.fullName + '.', 'success');
      go(user.role === 'PATIENT' ? '#patient' : user.role === 'DOCTOR' ? '#doctor' : '#admin');
    }).catch(function (err) {
      setLoading(false);
      if (err && err.message === 'VERIFY_REQUIRED') { go('#verify'); return; }
      var e = $('loginError'); e.textContent = firebaseError(err); e.hidden = false;
    });
  }
  function doLogout() {
    var done = function () { state.user = null; state.profile = null; state.notifications = []; closeSideMenu(); showAlert('You have been logged out.', 'info'); go('#login'); };
    if (fb) fb.signOut(fb.auth).then(done).catch(done); else done();
  }

  /* ---------- Firestore helpers ---------- */
  function qAll(col, whereClauses) {
    var ref = fb.collection(fb.db, col);
    var q = whereClauses && whereClauses.length ? fb.query.apply(null, [ref].concat(whereClauses)) : ref;
    return fb.getDocs(q).then(function (snap) {
      var out = []; snap.forEach(function (d) { var v = d.data(); v.id = d.id; out.push(v); }); return out;
    });
  }
  function addNotification(userId, title, message) {
    if (!fb) return Promise.resolve();
    return fb.addDoc(fb.collection(fb.db, 'notifications'), { userId: userId, title: title, message: message, read: false, createdAt: new Date().toISOString() }).catch(function () {});
  }

  /* ---------- Dashboards ---------- */
  function loadDashboard() { if (state.user.role === 'PATIENT') loadPatientDashboard(); else if (state.user.role === 'DOCTOR') loadDoctorDashboard(); else loadAdminDashboard(); }
  function loadPatientDashboard() {
    if (!fb) { renderPatientDashboard(); return; }
    Promise.all([
      qAll('appointments', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('prescriptions', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('labReports', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('notifications', [fb.where('userId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('hospitals').catch(function () { return []; })
    ]).then(function (r) { state.appointments = r[0]; state.prescriptions = r[1]; state.labReports = r[2]; state.notifications = r[3]; state.hospitals = r[4]; renderPatientDashboard(); });
  }
  function renderPatientDashboard() {
    $('patientGreeting').textContent = 'Welcome, ' + (state.user ? state.user.fullName.split(' ')[0] : 'Patient');
    var upcoming = state.appointments.filter(function (a) { return a.status === 'CONFIRMED' || a.status === 'PENDING'; });
    $('patientStats').innerHTML = stat(upcoming.length, 'Upcoming appointments') + stat(state.prescriptions.length, 'Prescriptions') + stat(state.labReports.length, 'Lab reports') + stat(state.notifications.filter(function (n) { return !n.read; }).length, 'Unread notifications');
    $('patientUpcoming').innerHTML = upcoming.length ? upcoming.map(apptRow).join('') : emptyList('No upcoming appointments. Book one to get started.');
    $('patientPrescriptions').innerHTML = state.prescriptions.length ? state.prescriptions.slice(0, 3).map(function (p) {
      return '<div class="list-row"><div><strong>' + esc(p.doctorName || '') + '</strong><br><span class="muted">' + esc(fmtDate(p.date)) + ' · ' + (p.items || []).length + ' medicine(s)</span></div><button class="btn btn-small btn-outline" type="button" data-rx="' + p.id + '">PDF</button></div>';
    }).join('') : emptyList('No prescriptions yet.');
    $('patientLabReports').innerHTML = state.labReports.length ? state.labReports.slice(0, 3).map(function (r) {
      return '<div class="list-row"><div><strong>' + esc(r.testName) + '</strong><br><span class="muted">' + esc(r.category || '') + ' · ' + esc(fmtDate(r.testDate)) + '</span></div><span class="pill pill-ok">' + esc(r.status || 'READY') + '</span></div>';
    }).join('') : emptyList('No lab reports yet. Upload one from the Lab reports page.');
    $('patientNotifications').innerHTML = state.notifications.slice(0, 4).map(notifRow).join('') || emptyList('No notifications.');
    bindPdfButtons();
  }
  function apptRow(a) {
    var hosp = a.hospitalId ? hospitalName(a.hospitalId) : '';
    return '<div class="list-row"><div><strong>' + esc(a.doctorName || a.doctor || '') + '</strong> · ' + esc(a.specialization || '') + (hosp ? ' · ' + esc(hosp) : '') + '<br><span class="muted">' + esc(fmtDate(a.date)) + ' · ' + esc(a.time || a.startTime || '') + ' · ' + esc((a.type || '').replace('_', ' ')) + '</span><br><span class="muted">' + esc(a.reason || '') + '</span></div><div class="row-actions"><span class="pill ' + (a.status === 'CONFIRMED' ? 'pill-ok' : a.status === 'CANCELLED' ? 'pill-danger' : 'pill-warn') + '">' + esc(a.status) + '</span>' +
      (a.status !== 'CANCELLED' && a.status !== 'COMPLETED' ? '<button class="btn btn-small btn-outline" type="button" data-cancel-appt="' + a.id + '">Cancel</button>' : '') + '</div></div>';
  }
  function notifRow(n) {
    return '<div class="list-row"><div class="' + (n.read ? '' : 'notif-unread') + '">' + esc(n.title) + '<br><span class="muted">' + esc(n.message) + '</span><br><span class="muted small">' + esc(n.createdAt || '') + '</span></div></div>';
  }
  /* Doctor dashboard (Phase 5): scoped to this doctor only.
   * Patients = only patients with an appointment with this doctor (their
   * names are resolved one doc at a time, like loadDoctorPatients).
   * Lab reports = only reports whose doctorIds list contains this doctor
   * (array-contains — the Firestore rules allow exactly that read).
   * My hospitals / schedule come from this doctor's doctorHospitals links.
   * Appointment status updates (Confirm / Decline / Complete) still go
   * through updateDoc on appointments — the rules allow a doctor to update
   * their own appointments — and the backend AppointmentService.updateStatus
   * path is unchanged. */
  function loadDoctorDashboard() {
    if (!fb) { renderDoctorDashboard(); return; }
    var uid = state.user.uid;
    qAll('appointments', [fb.where('doctorId', '==', uid)]).catch(function () { return []; }).then(function (appts) {
      state.appointments = appts;
      var patientIds = [];
      appts.forEach(function (a) { if (a.patientId && patientIds.indexOf(a.patientId) === -1) patientIds.push(a.patientId); });
      return Promise.all([
        Promise.resolve(appts),
        qAll('labReports', [fb.where('doctorIds', 'array-contains', uid)]).catch(function () { return []; }),
        qAll('notifications', [fb.where('userId', '==', uid)]).catch(function () { return []; }),
        loadDoctorNames(patientIds).then(function () {
          return patientIds.map(function (id) { return { id: id, fullName: state.doctorNames[id] || 'Patient' }; });
        }),
        qAll('doctorHospitals', [fb.where('doctorId', '==', uid)]).catch(function () { return []; }),
        qAll('hospitals').catch(function () { return []; }),
        qAll('schedules').catch(function () { return []; })
      ]);
    }).then(function (r) {
      state.appointments = r[0]; state.labReports = r[1]; state.notifications = r[2]; state.patients = r[3];
      state.myDoctorAffiliations = r[4]; state.hospitals = r[5]; state.schedules = r[6];
      renderDoctorDashboard();
    });
  }
  /* Best-effort name lookup for user docs this role may read. A denied or
   * missing doc yields no entry — callers fall back to a plain label
   * instead of inventing a name. */
  function loadDoctorNames(ids) {
    if (!fb || !ids.length) return Promise.resolve({});
    return Promise.all(ids.map(function (id) {
      if (state.doctorNames[id]) return Promise.resolve();
      return fb.getDoc(fb.doc(fb.db, 'users', id)).then(function (s) {
        if (s.exists() && s.data().fullName) state.doctorNames[id] = s.data().fullName;
      }).catch(function () {});
    })).then(function () { return state.doctorNames; });
  }
  function renderDoctorDashboard() {
    $('doctorGreeting').textContent = 'Welcome, ' + (state.user ? state.user.fullName : 'Doctor');
    var today = state.appointments.filter(function (a) { return a.status !== 'CANCELLED'; });
    $('doctorStats').innerHTML = stat(today.length, "Today's appointments") + stat(state.appointments.filter(function (a) { return a.status === 'PENDING'; }).length, 'Pending requests') + stat(state.patients.length, 'My patients') + stat(state.labReports.length, 'Lab reports to review');
    $('doctorToday').innerHTML = today.length ? today.map(function (a) {
      return '<div class="list-row"><div><strong>' + esc(a.patientName || 'Patient') + '</strong><br><span class="muted">' + esc(a.time || '') + ' · ' + esc(a.reason || '') + ' · ' + esc((a.type || '').replace('_', ' ')) + '</span></div><div class="row-actions"><span class="pill ' + (a.status === 'CONFIRMED' ? 'pill-ok' : 'pill-warn') + '">' + esc(a.status) + '</span><button class="btn btn-small" type="button" data-complete-appt="' + a.id + '">Complete</button></div></div>';
    }).join('') : emptyList('No appointments today.');
    $('doctorRequests').innerHTML = state.appointments.filter(function (a) { return a.status === 'PENDING'; }).map(function (a) {
      return '<div class="list-row"><div><strong>' + esc(a.patientName || 'Patient') + '</strong><br><span class="muted">' + esc(fmtDate(a.date)) + ' · ' + esc(a.time || '') + ' · ' + esc(a.reason || '') + '</span></div><div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-confirm-appt="' + a.id + '">Confirm</button><button class="btn btn-small btn-outline" type="button" data-cancel-appt="' + a.id + '">Decline</button></div></div>';
    }).join('') || emptyList('No pending requests.');
    $('doctorPatientResults').innerHTML = state.patients.slice(0, 5).map(function (p) {
      return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong><br><span class="muted">' + esc(p.bloodGroup || '') + ' · ' + esc(p.conditions || '') + '</span></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>';
    }).join('') || emptyList('No patients yet.');
    $('doctorLabReports').innerHTML = state.labReports.slice(0, 5).map(function (r) {
      return '<div class="list-row"><div><strong>' + esc(r.testName) + '</strong><br><span class="muted">' + esc(fmtDate(r.testDate)) + '</span></div><span class="pill pill-ok">' + esc(r.status || 'READY') + '</span></div>';
    }).join('') || emptyList('No lab reports to review.');
    /* My hospitals: affiliations + hospital names (hospitals are readable
     * by any signed-in user). Fees come from the affiliation doc, else the
     * doctor's fallback fee, else "Fee on request" — never invented. */
    $('doctorHospitals').innerHTML = (state.myDoctorAffiliations || []).length ? state.myDoctorAffiliations.map(function (dh) {
      var h = state.hospitals.find(function (x) { return x.id === dh.hospitalId; }) || {};
      return '<div class="list-row"><div><strong>' + esc(h.name || 'Hospital') + '</strong>' + sampleBadge(h) + '<br><span class="muted">' + esc(h.city || '') + (h.address ? ' · ' + esc(h.address) : '') + ' · ' + esc(dh.status || '') + '</span></div><span class="pill">' + esc(feeText(dh.consultationFee != null ? dh.consultationFee : (state.profile && state.profile.consultationFee))) + '</span></div>';
    }).join('') : emptyList('No hospital affiliations yet. A hospital admin adds you to their hospital.');
    var dhIds = (state.myDoctorAffiliations || []).map(function (dh) { return dh.id; });
    var byDay = {};
    (state.schedules || []).forEach(function (s) {
      if (dhIds.indexOf(s.doctorHospitalId) === -1 || s.active === false) return;
      var key = Number(s.weekday);
      if (!byDay[key]) byDay[key] = [];
      byDay[key].push(s.startTime + '–' + s.endTime);
    });
    var days = Object.keys(byDay).map(Number).sort(function (a, b) { return a - b; });
    $('doctorSchedule').innerHTML = days.length ? days.map(function (wd) {
      return '<div class="list-row"><div><strong>' + esc(weekdayName(wd)) + '</strong></div><span>' + esc(byDay[wd].join(', ')) + '</span></div>';
    }).join('') : emptyList('No weekly schedule published yet.');
  }
  /* ---------- Admin dashboards (Phase 5) ---------- */
  /* Both admin roles land on #admin; the branch below gives each role only
   * its own data. A hospital admin sees only their own hospital
   * (hospitalId from their users doc); a platform admin keeps everything
   * renderAdmin did, plus hospital approval, hospital management, flagged
   * reviews and analytics. */
  function loadAdminDashboard() {
    if (state.user.role === 'HOSPITAL_ADMIN') { loadHospitalAdminDashboard(); return; }
    if (!fb) { renderAdmin({ totalPatients: 0, totalDoctors: 0, totalAppointments: 0, pendingDoctors: 0 }, [], [], []); renderPlatformExtras([], [], []); return; }
    Promise.all([
      qAll('users', []).catch(function () { return []; }),
      qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'PENDING')]).catch(function () { return []; }),
      qAll('appointments', []).catch(function () { return []; }),
      qAll('auditLogs', []).catch(function () { return []; }),
      qAll('hospitals').catch(function () { return []; }),
      qAll('reviews', [fb.where('status', '==', 'FLAGGED')]).catch(function () { return []; })
    ]).then(function (r) {
      var users = r[0];
      state.platformHospitals = r[4]; state.flaggedReviews = r[5];
      renderAdmin({ totalPatients: users.filter(function (x) { return x.role === 'PATIENT'; }).length, totalDoctors: users.filter(function (x) { return x.role === 'DOCTOR'; }).length, totalAppointments: r[2].length, pendingDoctors: r[1].length, appointmentsByStatus: countBy(r[2], 'status') }, r[1], users, r[3]);
      renderPlatformExtras(r[4], r[2], r[5]);
    });
  }
  function countBy(list, key) { var o = {}; list.forEach(function (x) { var k = x[key] || 'UNKNOWN'; o[k] = (o[k] || 0) + 1; }); return o; }
  function renderAdmin(stats, pending, users, audit) {
    $('adminHeading').textContent = 'Platform admin dashboard';
    $('adminSub').textContent = 'Platform overview and system management.';
    $('platformAdminSections').hidden = false;
    $('hospitalAdminSections').hidden = true;
    $('adminStats').innerHTML = stat(stats.totalPatients, 'Patients') + stat(stats.totalDoctors, 'Doctors') + stat(stats.totalAppointments, 'Appointments') + stat(stats.pendingDoctors, 'Pending doctor approvals');
    $('adminPendingDoctors').innerHTML = pending.length ? pending.map(function (d) {
      return '<div class="list-row"><div><strong>' + esc(d.fullName) + '</strong><br><span class="muted">' + esc(specName(d.specializationId)) + ' · License ' + esc(d.licenseNumber || '—') + '</span></div><div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-approve-doctor="' + d.id + '">Approve</button><button class="btn btn-small btn-outline" type="button" data-suspend-doctor="' + d.id + '">Reject</button></div></div>';
    }).join('') : emptyList('No pending doctor approvals.');
    $('adminUsers').innerHTML = users.length ? users.slice(0, 10).map(function (u) {
      return '<div class="list-row"><div><strong>' + esc(u.fullName) + '</strong><br><span class="muted">' + esc(u.email) + ' · ' + esc(u.role) + ' · ' + esc(u.status || '') + '</span></div></div>';
    }).join('') : emptyList('No users yet — register the first account to get started.');
    $('adminApptStats').innerHTML = stats.appointmentsByStatus ? Object.keys(stats.appointmentsByStatus).map(function (k) { return '<div class="list-row"><div>' + esc(k) + '</div><strong>' + stats.appointmentsByStatus[k] + '</strong></div>'; }).join('') : emptyList('No appointment statistics yet.');
    $('adminAudit').innerHTML = audit.length ? audit.slice(0, 8).map(function (a) {
      return '<div class="list-row"><div><strong>' + esc(a.action) + '</strong> ' + esc(a.resource || '') + '<br><span class="muted">' + esc(a.actor || '') + ' · ' + esc(a.createdAt || '') + '</span></div></div>';
    }).join('') : emptyList('No audit entries yet.');
  }
  /* Platform-admin extras: hospital approval queue (Firestore direct —
   * the rules allow a platform admin to update any hospitals doc), the
   * hospital list with verified toggles, flagged reviews, and analytics
   * counted client-side from the collections already fetched above. */
  function renderPlatformExtras(hospitals, appointments, flagged) {
    hospitals = hospitals || [];
    var pending = hospitals.filter(function (h) { return h.status === 'PENDING'; });
    $('adminPendingHospitals').innerHTML = pending.length ? pending.map(function (h) {
      return '<div class="list-row"><div><strong>' + esc(h.name) + '</strong>' + sampleBadge(h) + '<br><span class="muted">' + esc(h.city || '') + (h.address ? ' · ' + esc(h.address) : '') + '</span></div><div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-approve-hospital="' + h.id + '">Approve</button><button class="btn btn-small btn-outline" type="button" data-suspend-hospital="' + h.id + '">Suspend</button></div></div>';
    }).join('') : emptyList('No hospitals pending approval.');
    $('adminHospitals').innerHTML = hospitals.length ? hospitals.map(function (h) {
      return '<div class="list-row"><div><strong>' + esc(h.name) + '</strong>' + sampleBadge(h) + '<br><span class="muted">' + esc(h.status || '') + (h.verified ? ' · Verified' : ' · Not verified') + (h.city ? ' · ' + esc(h.city) : '') + '</span></div><div class="row-actions"><button class="btn btn-small btn-outline" type="button" data-toggle-verified="' + h.id + '" data-verified="' + (h.verified ? '1' : '0') + '">' + (h.verified ? 'Remove verified' : 'Mark verified') + '</button></div></div>';
    }).join('') : emptyList('No hospitals listed yet.');
    $('adminFlaggedReviews').innerHTML = (flagged || []).length ? flagged.map(function (r) {
      return '<div class="list-row"><div>' + stars(r.rating) + ' <strong>' + esc(r.authorName || 'Patient') + '</strong><br><span class="muted">' + esc(r.comment || '') + ' · ' + esc(r.targetType || '') + '</span></div><div class="row-actions"><button class="btn btn-small btn-outline" type="button" data-unflag-review="' + r.id + '">Mark visible again</button></div></div>';
    }).join('') : emptyList('No flagged reviews.');
    var byStatus = countBy(hospitals, 'status');
    var byHospital = countBy(appointments || [], 'hospitalId');
    var apptRows = Object.keys(byHospital).map(function (hid) {
      return '<div class="list-row"><div>' + esc(hospitalName(hid) || hid || 'No hospital') + '</div><strong>' + byHospital[hid] + '</strong></div>';
    }).join('');
    $('adminAnalytics').innerHTML =
      '<p class="muted small">Hospitals by status</p>' + (Object.keys(byStatus).length ? Object.keys(byStatus).map(function (k) { return '<div class="list-row"><div>' + esc(k) + '</div><strong>' + byStatus[k] + '</strong></div>'; }).join('') : emptyList('No hospitals to count yet.')) +
      '<p class="muted small" style="margin-top:12px">Appointments by hospital</p>' + (apptRows || emptyList('No appointments yet.'));
  }

  /* ---------- Hospital admin dashboard (Phase 5) ---------- */
  /* Live plane is Firestore direct (the Phase 2 rules allow a hospital
   * admin to update their own hospitals doc, their centres' services and
   * their schedules). Affiliations (doctorHospitals) are platform-admin
   * only in the rules, so adding / changing / removing a doctor goes
   * through the CareBridge API (see submitAffiliation) and says so
   * honestly when the API cannot be reached. */
  function loadHospitalAdminDashboard() {
    $('adminHeading').textContent = 'Hospital admin dashboard';
    $('adminSub').textContent = 'Your hospital only — doctors, schedules, appointments and diagnostic services.';
    $('platformAdminSections').hidden = true;
    $('hospitalAdminSections').hidden = false;
    var hospitalId = state.profile && state.profile.hospitalId;
    if (!fb) { renderHospitalAdmin(null, [], [], [], [], [], []); return; }
    if (!hospitalId) {
      $('adminStats').innerHTML = '';
      $('hospitalAdminProfile').innerHTML = emptyList('No hospital is linked to your account yet. Ask a platform admin to link your account to a hospital.');
      $('hospitalProfileForm').hidden = true;
      ['hospitalAdminDoctors', 'hospitalAdminSchedules', 'hospitalAdminAppointments', 'hospitalAdminServices'].forEach(function (id) { $(id).innerHTML = emptyList('No hospital linked yet.'); });
      return;
    }
    Promise.all([
      fb.getDoc(fb.doc(fb.db, 'hospitals', hospitalId)).then(function (s) { return s.exists() ? Object.assign(s.data(), { id: s.id }) : null; }).catch(function () { return null; }),
      qAll('doctorHospitals', [fb.where('hospitalId', '==', hospitalId)]).catch(function () { return []; }),
      qAll('schedules').catch(function () { return []; }),
      qAll('appointments', [fb.where('hospitalId', '==', hospitalId)]).catch(function () { return []; }),
      qAll('diagnosticCentres', [fb.where('hospitalId', '==', hospitalId)]).catch(function () { return []; }),
      qAll('diagnosticServices').catch(function () { return []; }),
      qAll('diagnosticTests').catch(function () { return []; }),
      qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'ACTIVE')]).catch(function () { return []; })
    ]).then(function (r) {
      state.myHospital = r[0]; state.myAffiliations = r[1]; state.schedules = r[2];
      state.myHospitalAppointments = r[3]; state.myCentres = r[4]; state.myServices = r[5];
      state.diagnosticTests = r[6]; state.doctors = r[7];
      var doctorIds = r[1].map(function (dh) { return dh.doctorId; });
      loadDoctorNames(doctorIds).then(function () { renderHospitalAdmin(r[0], r[1], r[2], r[3], r[4], r[5], r[7]); });
    });
  }
  function renderHospitalAdmin(hospital, affiliations, schedules, appointments, centres, services, doctors) {
    var appts = appointments || [];
    $('adminStats').innerHTML = stat(affiliations.length, 'Doctors at your hospital') + stat(appts.filter(function (a) { return a.status === 'PENDING' || a.status === 'CONFIRMED'; }).length, 'Active appointments') + stat(schedules.filter(function (s) { return affiliations.some(function (dh) { return dh.id === s.doctorHospitalId; }); }).length, 'Weekly schedules') + stat((centres || []).length, 'Diagnostic centres');
    if (!hospital) {
      $('hospitalAdminProfile').innerHTML = emptyList('Your hospital record could not be found. Ask a platform admin to check the hospital linked to your account.');
      $('hospitalProfileForm').hidden = true;
    } else {
      $('hospitalAdminProfile').innerHTML = '<p><strong>' + esc(hospital.name) + '</strong>' + sampleBadge(hospital) + ' <span class="pill">' + esc(hospital.status || '') + '</span>' + (hospital.verified ? ' <span class="pill pill-ok">Verified</span>' : '') + '</p><p class="muted">' + esc(hospital.address || '') + (hospital.city ? ' · ' + esc(hospital.city) : '') + (hospital.bedCount ? ' · ' + hospital.bedCount + ' beds' : '') + '</p><p class="muted">' + esc(hospital.phone || '') + (hospital.email ? ' · ' + esc(hospital.email) : '') + '</p>';
      fillHospitalProfileForm(hospital);
    }
    $('hospitalAdminDoctors').innerHTML = affiliations.length ? affiliations.map(function (dh) {
      var name = state.doctorNames[dh.doctorId] || (doctors || []).find(function (d) { return d.id === dh.doctorId; });
      var label = name ? (typeof name === 'string' ? name : name.fullName) : 'Doctor ' + String(dh.doctorId).slice(0, 8);
      var spec = (doctors || []).find(function (d) { return d.id === dh.doctorId; });
      return '<div class="list-row"><div><strong>' + esc(label) + '</strong>' + (spec ? ' <span class="muted">· ' + esc(specName(spec.specializationId)) + '</span>' : '') + '<br><span class="muted">' + esc(dh.status || '') + '</span></div><div class="row-actions"><label class="muted small">Fee (৳) <input type="number" min="0" step="1" style="width:90px" data-fee-input="' + dh.doctorId + '" value="' + (dh.consultationFee != null ? esc(dh.consultationFee) : '') + '" placeholder="On request"></label><button class="btn btn-small btn-primary" type="button" data-update-fee="' + dh.doctorId + '">Save fee</button><button class="btn btn-small btn-outline" type="button" data-remove-affiliation="' + dh.doctorId + '">Remove</button></div></div>';
    }).join('') : emptyList('No doctors at your hospital yet. Add one below.');
    fillAffiliationSelect(doctors || []);
    var mySchedules = schedules.filter(function (s) { return affiliations.some(function (dh) { return dh.id === s.doctorHospitalId; }); });
    $('hospitalAdminSchedules').innerHTML = mySchedules.length ? mySchedules.map(function (s) {
      var dh = affiliations.find(function (x) { return x.id === s.doctorHospitalId; }) || {};
      var label = state.doctorNames[dh.doctorId] || 'Doctor';
      return '<div class="list-row"><div><strong>' + esc(weekdayName(s.weekday)) + '</strong> ' + esc(s.startTime) + '–' + esc(s.endTime) + ' · ' + (s.slotDurationMin || 30) + ' min slots<br><span class="muted">' + esc(label) + ' · ' + (s.active === false ? 'Inactive' : 'Active') + '</span></div><div class="row-actions"><button class="btn btn-small btn-outline" type="button" data-toggle-schedule="' + s.id + '">' + (s.active === false ? 'Activate' : 'Deactivate') + '</button><button class="btn btn-small btn-outline" type="button" data-delete-schedule="' + s.id + '">Delete</button></div></div>';
    }).join('') : emptyList('No schedules yet. Add one below — patients can only book times inside a published schedule.');
    fillScheduleAffiliations(affiliations);
    $('hospitalAdminAppointments').innerHTML = appts.length ? appts.map(function (a) {
      return '<div class="list-row"><div><strong>' + esc(a.patientName || 'Patient') + '</strong> with ' + esc(a.doctorName || '') + '<br><span class="muted">' + esc(fmtDate(a.date)) + ' · ' + esc(a.time || '') + ' · ' + esc(a.reason || '') + '</span></div><span class="pill ' + (a.status === 'CONFIRMED' ? 'pill-ok' : a.status === 'CANCELLED' ? 'pill-danger' : 'pill-warn') + '">' + esc(a.status) + '</span></div>';
    }).join('') : emptyList('No appointments for your hospital yet.');
    var centreIds = (centres || []).map(function (c) { return c.id; });
    var mine = (services || []).filter(function (s) { return centreIds.indexOf(s.diagnosticCentreId) !== -1; });
    $('hospitalAdminServices').innerHTML = mine.length ? mine.map(function (s) {
      var test = (state.diagnosticTests || []).find(function (t) { return t.id === s.diagnosticTestId; }) || { name: 'Diagnostic test' };
      var centre = (centres || []).find(function (c) { return c.id === s.diagnosticCentreId; }) || {};
      return '<div class="list-row"><div><strong>' + esc(test.name) + '</strong>' + ((s.isSample || centre.isSample) ? ' <span class="pill pill-warn">Sample</span>' : '') + '<br><span class="muted">' + esc(centre.name || '') + ' · ' + (s.available === false ? 'Unavailable' : 'Available') + '</span></div><div class="row-actions">' + priceHtml(s) + '</div></div>';
    }).join('') : emptyList('No diagnostic services priced for your centres yet. Add one below.');
    fillDiagServiceSelects(centres || [], state.diagnosticTests || []);
  }
  function fillHospitalProfileForm(h) {
    var f = $('hospitalProfileForm');
    f.hidden = false;
    $('hpName').value = h.name || ''; $('hpAddress').value = h.address || ''; $('hpCity').value = h.city || '';
    $('hpPhone').value = h.phone || ''; $('hpEmail').value = h.email || ''; $('hpWebsite').value = h.website || '';
    $('hpDescription').value = h.description || ''; $('hpBedCount').value = h.bedCount != null ? h.bedCount : '';
    $('hpEmergency').checked = !!h.emergency;
  }
  function fillAffiliationSelect(doctors) {
    var sel = $('affDoctorSelect');
    sel.innerHTML = '<option value="">Choose a doctor…</option>' + doctors.map(function (d) { return '<option value="' + esc(d.id) + '">' + esc(d.fullName) + ' — ' + esc(specName(d.specializationId)) + '</option>'; }).join('');
  }
  function fillScheduleAffiliations(affiliations) {
    var sel = $('schedAffiliation');
    sel.innerHTML = affiliations.map(function (dh) {
      var label = state.doctorNames[dh.doctorId] || 'Doctor ' + String(dh.doctorId).slice(0, 8);
      return '<option value="' + esc(dh.id) + '">' + esc(label) + '</option>';
    }).join('');
  }
  function fillDiagServiceSelects(centres, tests) {
    $('dsCentre').innerHTML = centres.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>'; }).join('');
    $('dsTest').innerHTML = tests.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('');
  }
  /* Affiliation changes go through the backend API — the Firestore rules
   * allow only a platform admin to write doctorHospitals directly, so a
   * hospital admin must not write them from the client. If the API cannot
   * be reached, the change is not saved and the message says so plainly. */
  function apiUnavailableMessage() { return 'The CareBridge API is not reachable right now, so this change was not saved. Please try again once the API is available, or ask a platform admin to make the change.'; }
  function submitAffiliation(doctorId, fee) {
    var hospitalId = state.myHospital && state.myHospital.id;
    if (!hospitalId) { showAlert('No hospital is linked to your account yet.', 'error'); return; }
    if (!doctorId) { var e = $('affiliationError'); e.textContent = 'Choose a doctor, or paste the doctor\'s account ID.'; e.hidden = false; return; }
    api.addHospitalDoctor(hospitalId, { doctorId: doctorId, consultationFee: fee }).then(function () {
      showAlert('Doctor added to your hospital.', 'success');
      $('affiliationError').hidden = true;
      loadHospitalAdminDashboard();
    }).catch(function (err) { var e2 = $('affiliationError'); e2.textContent = (err && err.status) ? (err.message || apiUnavailableMessage()) : apiUnavailableMessage(); e2.hidden = false; });
  }
  function updateAffiliationFee(doctorId, fee) {
    var hospitalId = state.myHospital && state.myHospital.id;
    if (!hospitalId) return;
    api.updateHospitalDoctorFee(hospitalId, doctorId, fee).then(function () {
      showAlert('Consultation fee updated.', 'success'); loadHospitalAdminDashboard();
    }).catch(function (err) { showAlert((err && err.status) ? (err.message || apiUnavailableMessage()) : apiUnavailableMessage(), 'error'); });
  }
  function removeAffiliation(doctorId) {
    var hospitalId = state.myHospital && state.myHospital.id;
    if (!hospitalId) return;
    api.removeHospitalDoctor(hospitalId, doctorId).then(function () {
      showAlert('Doctor removed from your hospital.', 'success'); loadHospitalAdminDashboard();
    }).catch(function (err) { showAlert((err && err.status) ? (err.message || apiUnavailableMessage()) : apiUnavailableMessage(), 'error'); });
  }
  function specName(id) { var s = SPECIALIZATIONS.find(function (x) { return x.id === Number(id); }); return s ? s.name : ''; }

  /* ---------- Booking ---------- */
  function loadBooking() {
    var specSel = $('specFilter');
    if (!specSel.options.length || specSel.options.length === 1) {
      SPECIALIZATIONS.forEach(function (s) { var o = document.createElement('option'); o.value = s.id; o.textContent = s.name; specSel.appendChild(o); });
    }
    if (!fb) { state.doctors = []; renderDoctors([]); $('myAppointments').innerHTML = emptyList('Sign in with Firebase configured to see doctors and appointments.'); return; }
    Promise.all([
      qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'ACTIVE')]).catch(function () { return []; }),
      qAll('appointments', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('hospitals').catch(function () { return []; }),
      qAll('doctorHospitals').catch(function () { return []; }),
      qAll('schedules').catch(function () { return []; })
    ]).then(function (r) {
      state.doctors = r[0]; state.appointments = r[1]; state.hospitals = r[2];
      state.doctorHospitals = r[3]; state.schedules = r[4];
      renderDoctors(r[0]); renderMyAppointments();
      if (state.pendingBookDoctorId) { var id = state.pendingBookDoctorId; state.pendingBookDoctorId = null; openBooking(id); }
    });
    var d = $('bookingDate'); if (!d.value) { var t = new Date(); t.setDate(t.getDate() + 1); d.value = t.toISOString().slice(0, 10); }
  }
  /* Appointment history in the booking view, with Upcoming / Past / Cancelled filters. */
  function renderMyAppointments() {
    var today = new Date().toISOString().slice(0, 10);
    var f = state.apptHistoryFilter;
    var list = state.appointments.filter(function (a) {
      if (f === 'CANCELLED') return a.status === 'CANCELLED';
      if (f === 'PAST') return a.status !== 'CANCELLED' && (a.status === 'COMPLETED' || (a.date || '') < today);
      return a.status !== 'CANCELLED' && (a.date || '') >= today;
    });
    $('myAppointments').innerHTML = list.length ? list.map(apptRow).join('') : emptyList(f === 'CANCELLED' ? 'No cancelled appointments.' : f === 'PAST' ? 'No past appointments.' : 'No upcoming appointments. Book one to get started.');
    document.querySelectorAll('[data-appt-filter]').forEach(function (b) {
      b.className = 'btn btn-small' + (b.getAttribute('data-appt-filter') === f ? ' btn-primary' : ' btn-outline');
    });
  }
  function renderDoctors(list) {
    var q = ($('doctorSearch').value || '').toLowerCase();
    var spec = $('specFilter').value;
    var filtered = list.filter(function (doc) {
      return (!q || (doc.fullName || '').toLowerCase().indexOf(q) !== -1) && (!spec || String(doc.specializationId) === spec);
    });
    $('doctorList').innerHTML = filtered.length ? filtered.map(function (doc) {
      return '<article class="card"><h3>' + esc(doc.fullName) + '</h3><p><span class="pill">' + esc(specName(doc.specializationId)) + '</span></p><p class="muted">' + (doc.experienceYears || 0) + ' years experience · License ' + esc(doc.licenseNumber || '—') + '</p><button class="btn btn-primary btn-block" type="button" data-book-doctor="' + doc.id + '">Book appointment</button></article>';
    }).join('') : emptyList('No doctors found. Ask a doctor to register — an admin approves them before they appear here.');
  }
  function openBooking(doctorId) {
    state.selectedDoctor = state.doctors.find(function (d) { return d.id === doctorId; });
    if (!state.selectedDoctor) return;
    state.selectedSlot = null;
    $('bookingDoctorName').textContent = 'Book with ' + state.selectedDoctor.fullName + ' — ' + specName(state.selectedDoctor.specializationId);
    $('bookingPanel').hidden = false;
    loadDoctorSlotDocs().then(renderSlots);
    $('bookingPanel').scrollIntoView({ behavior: 'smooth' });
  }
  /* Slot documents for the selected doctor's schedules on the chosen date,
   * so BOOKED / BLOCKED slots show as taken. */
  function loadDoctorSlotDocs() {
    var doc = state.selectedDoctor;
    if (!doc || !fb) { state.slotDocs = []; return Promise.resolve(); }
    var dhIds = affiliationsFor(doc.id).map(function (dh) { return dh.id; });
    if (!dhIds.length) { state.slotDocs = []; return Promise.resolve(); }
    var schedIds = state.schedules.filter(function (s) { return dhIds.indexOf(s.doctorHospitalId) !== -1; }).map(function (s) { return s.id; });
    if (!schedIds.length) { state.slotDocs = []; return Promise.resolve(); }
    return qAll('appointmentSlots', [fb.where('scheduleId', 'in', schedIds.slice(0, 10)), fb.where('slotDate', '==', $('bookingDate').value)]).catch(function () { return []; }).then(function (list) { state.slotDocs = list; });
  }
  /* Schedule-aware slots: derive times from the doctor's schedules for the
   * chosen weekday; fall back to the fixed 11-slot day only when the doctor
   * has no schedule / affiliation (existing unaffiliated doctors). */
  function scheduleTimesFor(doctor, dateVal) {
    if (!doctor || !dateVal) return [];
    var day = new Date(dateVal + 'T00:00:00').getDay(); // 0 = Sunday
    var weekday = day === 0 ? 7 : day; // ISO 1–7, Monday = 1
    var dhIds = affiliationsFor(doctor.id).map(function (dh) { return dh.id; });
    var out = [];
    state.schedules.forEach(function (s) {
      if (dhIds.indexOf(s.doctorHospitalId) === -1 || Number(s.weekday) !== weekday || s.active === false) return;
      var cur = toMin(s.startTime), end = toMin(s.endTime), dur = Number(s.slotDurationMin) || 30;
      if (isNaN(cur) || isNaN(end) || dur <= 0) return;
      while (cur + dur <= end) { var t = fromMin(cur); if (out.indexOf(t) === -1) out.push(t); cur += dur; }
    });
    out.sort();
    return out;
  }
  function toMin(t) { var p = String(t || '').split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function fromMin(m) { var h = Math.floor(m / 60), mm = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm; }
  function renderSlots() {
    var dateVal = $('bookingDate').value;
    var times = scheduleTimesFor(state.selectedDoctor, dateVal);
    var list = times.length ? times : SLOTS;
    var booked = state.appointments.filter(function (a) { return a.doctorId === (state.selectedDoctor && state.selectedDoctor.id) && a.date === dateVal && a.status !== 'CANCELLED'; }).map(function (a) { return a.time; });
    var slotTaken = {};
    state.slotDocs.forEach(function (sd) { if (sd.status && sd.status !== 'AVAILABLE') slotTaken[sd.startTime] = true; });
    $('slotGrid').innerHTML = list.map(function (s) {
      var taken = booked.indexOf(s) !== -1 || !!slotTaken[s];
      return '<button type="button" class="slot' + (state.selectedSlot === s ? ' selected' : '') + '" data-slot="' + s + '"' + (taken ? ' disabled title="Already booked"' : '') + '>' + s + '</button>';
    }).join('') + '<p class="muted small">' + (times.length ? 'Times shown are this doctor’s scheduled hours for the selected day.' : 'This doctor has no published schedule yet, so standard times are shown.') + ' Taken slots are already booked for this doctor on this date — double-booking is prevented.</p>';
  }

  /* ---------- CareBridge discovery (Phase 3) ---------- */
  /* All fees and prices shown here come from Firestore (doctorHospitals /
   * diagnosticServices). Nothing is invented: a missing fee is shown as
   * "Fee on request", and empty collections render honest empty states. */
  function fmtMoney(v) { if (v == null || v === '') return null; var n = Number(v); if (isNaN(n)) return null; return '৳' + n.toLocaleString('en-US'); }
  function feeText(fee) { var m = fmtMoney(fee); return m == null ? 'Fee on request' : m; }
  function sampleBadge(item) { return item && item.isSample ? ' <span class="pill pill-warn">Sample</span>' : ''; }
  function stars(r) { var n = Math.round(r || 0); var s = ''; for (var i = 0; i < 5; i++) s += i < n ? '★' : '☆'; return '<span class="stars">' + s + '</span>'; }
  function avgRating(list) { if (!list || !list.length) return null; var sum = 0; list.forEach(function (r) { sum += Number(r.rating) || 0; }); return sum / list.length; }
  function hospitalName(id) { var h = state.hospitals.find(function (x) { return x.id === id; }); return h ? h.name : ''; }
  function affiliationsFor(doctorId) { return state.doctorHospitals.filter(function (dh) { return dh.doctorId === doctorId; }); }
  function weekdayName(n) { return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][Number(n) - 1] || ''; }
  function effPrice(s) { if (s.price == null) return null; return Number(s.discountPrice != null ? s.discountPrice : s.price); }
  function priceHtml(s) {
    var eff = effPrice(s);
    if (eff == null) return '<span class="muted">Price on request</span>';
    if (s.discountPrice != null && Number(s.discountPrice) < Number(s.price)) {
      return '<span><s class="muted">' + esc(fmtMoney(s.price)) + '</s> <strong>' + esc(fmtMoney(s.discountPrice)) + '</strong></span>';
    }
    return '<strong>' + esc(fmtMoney(s.price)) + '</strong>';
  }
  function fillCityOptions(sel, list) {
    if (!sel) return;
    var cities = []; list.forEach(function (h) { if (h.city && cities.indexOf(h.city) === -1) cities.push(h.city); });
    cities.sort();
    var cur = sel.value;
    sel.innerHTML = '<option value="">All cities</option>' + cities.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
    sel.value = cur;
  }
  function fillSelectOptions(sel, list, allLabel) {
    if (!sel) return;
    var cur = sel.value;
    sel.innerHTML = '<option value="">' + esc(allLabel) + '</option>' + list.map(function (x) { return '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>'; }).join('');
    sel.value = cur;
  }
  /* Lowest listed fee for a doctor across affiliations, else the doctor's
   * own fallback fee, else null. City is the first affiliation's city. */
  function doctorFees(doctorId) {
    var min = null, city = null;
    affiliationsFor(doctorId).forEach(function (dh) {
      var fee = dh.consultationFee;
      if (fee != null && fee !== '' && (min == null || Number(fee) < Number(min))) min = fee;
      if (!city) { var h = state.hospitals.find(function (x) { return x.id === dh.hospitalId; }); if (h && h.city) city = h.city; }
    });
    if (min == null) {
      var d = state.doctors.find(function (x) { return x.id === doctorId; });
      if (d && d.consultationFee != null && d.consultationFee !== '') min = d.consultationFee;
    }
    return { min: min, city: city };
  }
  function loadSavedState() {
    if (!fb || !state.user) { state.savedProviders = []; return Promise.resolve([]); }
    return qAll('savedProviders', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }).then(function (list) { state.savedProviders = list; return list; });
  }
  function isSaved(kind, id) { return state.savedProviders.some(function (s) { return s.targetType === kind && String(s.targetId) === String(id); }); }
  function refreshDiscovery() {
    var hash = (location.hash || '').replace('#', '');
    if (hash === 'discover-hospitals') renderHospitals();
    else if (hash === 'discover-doctors') renderDiscoverDoctors();
    else if (hash === 'hospital-detail') loadHospitalDetail();
    else if (hash === 'doctor-profile') loadDoctorProfile();
    else if (hash === 'compare') renderCompare();
    else if (hash === 'saved') loadSaved();
  }

  /* ----- Hospitals ----- */
  function loadHospitals() {
    if (!fb) { state.hospitals = []; renderHospitals(); return; }
    Promise.all([
      qAll('hospitals').catch(function () { return []; }),
      loadSavedState()
    ]).then(function (r) {
      state.hospitals = r[0];
      fillCityOptions($('hospitalCityFilter'), r[0]);
      renderHospitals();
    });
  }
  function renderHospitals() {
    var q = ($('hospitalSearch').value || '').toLowerCase();
    var city = $('hospitalCityFilter').value;
    var type = $('hospitalTypeFilter').value;
    var emergOnly = $('hospitalEmergencyFilter').checked;
    var filtered = state.hospitals.filter(function (h) {
      return (!q || (h.name || '').toLowerCase().indexOf(q) !== -1 || (h.address || '').toLowerCase().indexOf(q) !== -1)
        && (!city || h.city === city) && (!type || h.type === type) && (!emergOnly || h.emergency);
    });
    $('hospitalList').innerHTML = filtered.length ? filtered.map(hospitalCard).join('') : emptyList(state.hospitals.length ? 'No hospitals match those filters.' : 'No hospitals listed yet. Hospitals will appear here once they are added to CareBridge.');
  }
  function hospitalCard(h) {
    return '<article class="card"><h3>' + esc(h.name) + '</h3><p><span class="pill">' + esc(h.type === 'DIAGNOSTIC_CENTRE' ? 'Diagnostic centre' : 'Hospital') + '</span>' + (h.emergency ? ' <span class="pill pill-danger">Emergency</span>' : '') + (h.verified ? ' <span class="pill pill-ok">Verified</span>' : '') + sampleBadge(h) + '</p><p class="muted">' + esc(h.address || '') + (h.city ? ' · ' + esc(h.city) : '') + (h.bedCount ? ' · ' + h.bedCount + ' beds' : '') + '</p><p class="muted">' + esc(h.phone || '') + '</p><div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-open-hospital="' + h.id + '">View details</button><button class="btn btn-small btn-outline" type="button" data-compare-hospital="' + h.id + '">Add to compare</button><button class="btn btn-small btn-outline" type="button" data-save-target="HOSPITAL:' + h.id + '">' + (isSaved('HOSPITAL', h.id) ? 'Saved ✓' : 'Save') + '</button></div></article>';
  }
  function openHospital(id) { state.selectedHospitalId = id; go('#hospital-detail'); }
  function loadHospitalDetail() {
    var id = state.selectedHospitalId;
    if (!id) { $('hospitalDetail').innerHTML = emptyList('Choose a hospital from Find Hospitals first.'); $('hospitalDoctors').innerHTML = ''; $('hospitalServices').innerHTML = ''; $('hospitalReviews').innerHTML = ''; return; }
    if (!fb) { $('hospitalDetail').innerHTML = emptyList('Sign in with Firebase configured to see hospital details.'); return; }
    $('hospitalReviewForm').hidden = !(state.user && state.user.role === 'PATIENT');
    Promise.all([
      fb.getDoc(fb.doc(fb.db, 'hospitals', id)).then(function (s) { return s.exists() ? Object.assign(s.data(), { id: s.id }) : null; }).catch(function () { return null; }),
      qAll('doctorHospitals', [fb.where('hospitalId', '==', id)]).catch(function () { return []; }),
      qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'ACTIVE')]).catch(function () { return []; }),
      qAll('diagnosticCentres', [fb.where('hospitalId', '==', id)]).catch(function () { return []; }),
      qAll('diagnosticServices').catch(function () { return []; }),
      qAll('diagnosticTests').catch(function () { return []; }),
      loadReviews('HOSPITAL', id)
    ]).then(function (r) {
      var h = r[0];
      if (!h) { $('hospitalDetail').innerHTML = emptyList('This hospital could not be found.'); return; }
      if (!state.hospitals.some(function (x) { return x.id === h.id; })) state.hospitals.push(h);
      r[1].forEach(function (dh) { if (!state.doctorHospitals.some(function (x) { return x.id === dh.id; })) state.doctorHospitals.push(dh); });
      state.doctors = r[2];
      renderHospitalDetail(h, r[1], r[2], r[3], r[4], r[5], r[6]);
    });
  }
  function renderHospitalDetail(h, affiliations, doctors, centres, services, tests, reviewList) {
    $('hospitalDetail').innerHTML = '<article class="card"><h2>' + esc(h.name) + '</h2><p><span class="pill">' + esc(h.type === 'DIAGNOSTIC_CENTRE' ? 'Diagnostic centre' : 'Hospital') + '</span>' + (h.emergency ? ' <span class="pill pill-danger">Emergency</span>' : '') + (h.verified ? ' <span class="pill pill-ok">Verified</span>' : '') + sampleBadge(h) + '</p>' +
      '<p class="muted">' + esc(h.address || '') + (h.city ? ' · ' + esc(h.city) : '') + (h.district ? ' · ' + esc(h.district) : '') + '</p>' +
      '<p class="muted">' + (h.phone ? 'Phone: ' + esc(h.phone) + '<br>' : '') + (h.email ? 'Email: ' + esc(h.email) + '<br>' : '') + (h.website ? 'Website: <a href="' + esc(h.website) + '" target="_blank" rel="noopener">' + esc(h.website) + '</a>' : '') + '</p>' +
      (h.description ? '<p>' + esc(h.description) + '</p>' : '') +
      '<p class="muted small">' + (h.bedCount ? h.bedCount + ' beds · ' : '') + (h.establishedYear ? 'Established ' + h.establishedYear : '') + '</p>' +
      '<div class="row-actions"><button class="btn btn-small btn-outline" type="button" data-save-target="HOSPITAL:' + h.id + '">' + (isSaved('HOSPITAL', h.id) ? 'Saved ✓' : 'Save') + '</button><button class="btn btn-small btn-outline" type="button" data-compare-hospital="' + h.id + '">Add to compare</button></div></article>';
    $('hospitalDoctors').innerHTML = affiliations.length ? affiliations.map(function (dh) {
      var d = doctors.find(function (x) { return x.id === dh.doctorId; }) || { fullName: 'Doctor' };
      return '<div class="list-row"><div><strong>' + esc(d.fullName) + '</strong><br><span class="muted">' + esc(specName(d.specializationId)) + ' · ' + (d.experienceYears || 0) + ' years experience</span></div><div class="row-actions"><span class="pill">' + esc(feeText(dh.consultationFee)) + '</span><button class="btn btn-small btn-outline" type="button" data-open-doctor="' + dh.doctorId + '">View profile</button><button class="btn btn-small btn-primary" type="button" data-book-doctor="' + dh.doctorId + '">Book</button></div></div>';
    }).join('') : emptyList('No doctors listed for this hospital yet.');
    var centreIds = centres.map(function (c) { return c.id; });
    var offered = services.filter(function (s) { return centreIds.indexOf(s.diagnosticCentreId) !== -1 && s.available !== false; });
    $('hospitalServices').innerHTML = offered.length ? offered.map(function (s) {
      var test = tests.find(function (t) { return t.id === s.diagnosticTestId; }) || { name: 'Diagnostic test' };
      var centre = centres.find(function (c) { return c.id === s.diagnosticCentreId; }) || {};
      return '<div class="list-row"><div><strong>' + esc(test.name) + '</strong>' + ((s.isSample || centre.isSample) ? ' <span class="pill pill-warn">Sample</span>' : '') + '<br><span class="muted">' + esc(centre.name || '') + '</span></div><div class="row-actions">' + priceHtml(s) + '</div></div>';
    }).join('') : emptyList('No diagnostic services listed for this hospital yet.');
    renderReviewsInto($('hospitalReviews'), reviewList);
  }

  /* ----- Doctors ----- */
  function loadDiscoverDoctors() {
    if (!fb) { state.doctors = []; renderDiscoverDoctors(); return; }
    Promise.all([
      qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'ACTIVE')]).catch(function () { return []; }),
      qAll('doctorHospitals').catch(function () { return []; }),
      qAll('hospitals').catch(function () { return []; }),
      loadSavedState()
    ]).then(function (r) {
      state.doctors = r[0]; state.doctorHospitals = r[1]; state.hospitals = r[2];
      var specSel = $('discoverSpecFilter');
      if (specSel.options.length <= 1) SPECIALIZATIONS.forEach(function (s) { var o = document.createElement('option'); o.value = s.id; o.textContent = s.name; specSel.appendChild(o); });
      fillSelectOptions($('discoverHospitalFilter'), state.hospitals, 'All hospitals');
      fillCityOptions($('discoverCityFilter'), state.hospitals);
      renderDiscoverDoctors();
    });
  }
  function renderDiscoverDoctors() {
    var q = ($('discoverDoctorSearch').value || '').toLowerCase();
    var spec = $('discoverSpecFilter').value;
    var hospId = $('discoverHospitalFilter').value;
    var city = $('discoverCityFilter').value;
    var maxFee = $('discoverMaxFee').value ? Number($('discoverMaxFee').value) : null;
    var filtered = state.doctors.filter(function (doc) {
      if (q && (doc.fullName || '').toLowerCase().indexOf(q) === -1) return false;
      if (spec && String(doc.specializationId) !== spec) return false;
      if (hospId && !affiliationsFor(doc.id).some(function (dh) { return dh.hospitalId === hospId; })) return false;
      if (city) {
        var cities = affiliationsFor(doc.id).map(function (dh) { var h = state.hospitals.find(function (x) { return x.id === dh.hospitalId; }); return h ? h.city : null; });
        if (cities.indexOf(city) === -1) return false;
      }
      if (maxFee != null && !isNaN(maxFee)) {
        var f = doctorFees(doc.id).min;
        if (f == null || Number(f) > maxFee) return false;
      }
      return true;
    });
    $('discoverDoctorList').innerHTML = filtered.length ? filtered.map(discoverDoctorCard).join('') : emptyList(state.doctors.length ? 'No doctors match those filters.' : 'No doctors listed yet. Doctors appear here once they register and are approved.');
  }
  function discoverDoctorCard(doc) {
    var fees = doctorFees(doc.id);
    var affs = affiliationsFor(doc.id).map(function (dh) {
      var h = state.hospitals.find(function (x) { return x.id === dh.hospitalId; });
      return (h ? h.name : 'Hospital') + ' — ' + feeText(dh.consultationFee);
    });
    return '<article class="card"><h3>' + esc(doc.fullName) + '</h3><p><span class="pill">' + esc(specName(doc.specializationId)) + '</span></p><p class="muted">' + (doc.experienceYears || 0) + ' years experience · License ' + esc(doc.licenseNumber || '—') + '</p>' +
      (affs.length ? '<p class="muted small">' + esc(affs.join(' · ')) + '</p>' : '<p class="muted small">No hospital affiliation listed yet — ' + esc(feeText(doc.consultationFee)) + '.</p>') +
      '<p><strong>' + esc(fees.min == null ? 'Fee on request' : fmtMoney(fees.min)) + '</strong></p>' +
      '<div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-book-doctor="' + doc.id + '">Book appointment</button><button class="btn btn-small btn-outline" type="button" data-open-doctor="' + doc.id + '">View profile</button><button class="btn btn-small btn-outline" type="button" data-compare-doctor="' + doc.id + '">Add to compare</button><button class="btn btn-small btn-outline" type="button" data-save-target="DOCTOR:' + doc.id + '">' + (isSaved('DOCTOR', doc.id) ? 'Saved ✓' : 'Save') + '</button></div></article>';
  }
  function openDoctorProfile(id) { state.selectedDoctorProfileId = id; go('#doctor-profile'); }
  function loadDoctorProfile() {
    var id = state.selectedDoctorProfileId;
    if (!id) { $('doctorProfile').innerHTML = emptyList('Choose a doctor from Find Doctors first.'); $('doctorProfileAffiliations').innerHTML = ''; $('doctorProfileSchedule').innerHTML = ''; $('doctorProfileReviews').innerHTML = ''; return; }
    if (!fb) { $('doctorProfile').innerHTML = emptyList('Sign in with Firebase configured to see doctor profiles.'); return; }
    $('doctorReviewForm').hidden = !(state.user && state.user.role === 'PATIENT');
    Promise.all([
      fb.getDoc(fb.doc(fb.db, 'users', id)).then(function (s) { return s.exists() ? Object.assign(s.data(), { id: s.id }) : null; }).catch(function () { return null; }),
      qAll('doctorHospitals', [fb.where('doctorId', '==', id)]).catch(function () { return []; }),
      qAll('hospitals').catch(function () { return []; }),
      qAll('schedules').catch(function () { return []; }),
      loadReviews('DOCTOR', id)
    ]).then(function (r) {
      var d = r[0];
      if (!d) { $('doctorProfile').innerHTML = emptyList('This doctor could not be found.'); return; }
      r[1].forEach(function (dh) { if (!state.doctorHospitals.some(function (x) { return x.id === dh.id; })) state.doctorHospitals.push(dh); });
      state.hospitals = r[2]; state.schedules = r[3];
      if (!state.doctors.some(function (x) { return x.id === d.id; })) state.doctors.push(d);
      renderDoctorProfile(d, r[1], r[2], r[3], r[4]);
    });
  }
  function renderDoctorProfile(d, affiliations, hospitals, schedules, reviewList) {
    var fees = doctorFees(d.id);
    $('doctorProfile').innerHTML = '<article class="card"><h2>' + esc(d.fullName) + '</h2><p><span class="pill">' + esc(specName(d.specializationId)) + '</span></p>' +
      '<p class="muted">' + (d.experienceYears || 0) + ' years experience · License ' + esc(d.licenseNumber || '—') + '</p>' +
      (d.bio ? '<p>' + esc(d.bio) + '</p>' : '') +
      '<p><strong>' + esc(fees.min == null ? 'Fee on request' : fmtMoney(fees.min)) + '</strong> <span class="muted small">— lowest listed fee across hospitals</span></p>' +
      '<div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-book-doctor="' + d.id + '">Book appointment</button><button class="btn btn-small btn-outline" type="button" data-save-target="DOCTOR:' + d.id + '">' + (isSaved('DOCTOR', d.id) ? 'Saved ✓' : 'Save') + '</button><button class="btn btn-small btn-outline" type="button" data-compare-doctor="' + d.id + '">Add to compare</button></div></article>';
    $('doctorProfileAffiliations').innerHTML = affiliations.length ? affiliations.map(function (dh) {
      var h = hospitals.find(function (x) { return x.id === dh.hospitalId; }) || { name: 'Hospital' };
      return '<div class="list-row"><div><strong>' + esc(h.name) + '</strong>' + sampleBadge(h) + '<br><span class="muted">' + esc(h.city || '') + (h.address ? ' · ' + esc(h.address) : '') + '</span></div><span class="pill">' + esc(feeText(dh.consultationFee)) + '</span></div>';
    }).join('') : emptyList('No hospital affiliation listed yet — contact the hospital for fees.');
    var dhIds = affiliations.map(function (dh) { return dh.id; });
    var byDay = {};
    schedules.forEach(function (s) {
      if (dhIds.indexOf(s.doctorHospitalId) === -1 || s.active === false) return;
      var key = Number(s.weekday);
      if (!byDay[key]) byDay[key] = [];
      byDay[key].push(s.startTime + '–' + s.endTime);
    });
    var days = Object.keys(byDay).map(Number).sort(function (a, b) { return a - b; });
    $('doctorProfileSchedule').innerHTML = days.length ? days.map(function (wd) {
      return '<div class="list-row"><div><strong>' + esc(weekdayName(wd)) + '</strong></div><span>' + esc(byDay[wd].join(', ')) + '</span></div>';
    }).join('') : emptyList('No weekly schedule published yet.');
    renderReviewsInto($('doctorProfileReviews'), reviewList);
  }

  /* ----- Compare (up to 3 providers, in-memory only) ----- */
  function addToCompare(kind, id) {
    if (state.compareList.some(function (c) { return c.kind === kind && String(c.id) === String(id); })) { showAlert('Already in your comparison.', 'info'); return; }
    if (state.compareList.length >= 3) { showAlert('You can compare up to 3 providers at a time. Remove one first.', 'error'); return; }
    state.compareList.push({ kind: kind, id: id });
    showAlert('Added to comparison. Open Compare from the menu to see it side by side.', 'success');
  }
  function renderCompare() {
    if (!fb) { $('compareTable').innerHTML = emptyList('Sign in with Firebase configured to compare providers.'); return; }
    var need = [];
    if (!state.hospitals.length) need.push(qAll('hospitals').catch(function () { return []; }).then(function (l) { state.hospitals = l; }));
    if (!state.doctors.length) need.push(qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'ACTIVE')]).catch(function () { return []; }).then(function (l) { state.doctors = l; }));
    if (!state.doctorHospitals.length) need.push(qAll('doctorHospitals').catch(function () { return []; }).then(function (l) { state.doctorHospitals = l; }));
    Promise.all(need).then(renderCompareTable);
  }
  function renderCompareTable() {
    if (!state.compareList.length) { $('compareTable').innerHTML = emptyList('Nothing to compare yet. Add hospitals or doctors from the discovery pages.'); return; }
    var targets = state.compareList.map(function (c) { return loadReviews(c.kind, c.id).catch(function () { return []; }); });
    Promise.all(targets).then(function (reviewLists) {
      var cols = state.compareList.map(function (c, i) { return compareColumn(c, reviewLists[i]); });
      var rows = [
        ['Type', cols.map(function (c) { return c.type; })],
        ['City', cols.map(function (c) { return c.city; })],
        ['Fee', cols.map(function (c) { return c.fee; })],
        ['Experience / beds', cols.map(function (c) { return c.exp; })],
        ['Rating', cols.map(function (c) { return c.ratingHtml; })]
      ];
      var html = '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="border:1px solid var(--border);padding:8px;text-align:left"></th>' + cols.map(function (c) { return '<th style="border:1px solid var(--border);padding:8px;text-align:left">' + esc(c.name) + (c.sample ? ' <span class="pill pill-warn">Sample</span>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
        rows.map(function (r, i) { return '<tr><th style="border:1px solid var(--border);padding:8px;text-align:left;vertical-align:top">' + esc(r[0]) + '</th>' + r[1].map(function (cell) { return '<td style="border:1px solid var(--border);padding:8px;vertical-align:top">' + (i === 4 ? cell : esc(cell)) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '<tr><th style="border:1px solid var(--border);padding:8px;text-align:left"></th>' + cols.map(function (c) { return '<td style="border:1px solid var(--border);padding:8px">' + c.actionsHtml + '</td>'; }).join('') + '</tr>' +
        '</tbody></table></div>';
      $('compareTable').innerHTML = html;
    });
  }
  function compareColumn(c, reviewList) {
    var visible = (reviewList || []).filter(function (r) { return r.status !== 'FLAGGED'; });
    var avg = avgRating(visible);
    var ratingHtml = avg == null ? 'No reviews yet' : avg.toFixed(1) + ' / 5 ' + stars(avg) + ' (' + visible.length + ')';
    if (c.kind === 'HOSPITAL') {
      var h = state.hospitals.find(function (x) { return x.id === c.id; }) || { name: 'Hospital' };
      return { name: h.name || 'Hospital', type: h.type === 'DIAGNOSTIC_CENTRE' ? 'Diagnostic centre' : 'Hospital', city: h.city || '—', fee: '—', exp: h.bedCount ? String(h.bedCount) + ' beds' : '—', ratingHtml: ratingHtml, sample: !!h.isSample,
        actionsHtml: '<button class="btn btn-small btn-primary" type="button" data-open-hospital="' + c.id + '">View</button> <button class="btn btn-small btn-outline" type="button" data-remove-compare="HOSPITAL:' + c.id + '">Remove</button>' };
    }
    var d = state.doctors.find(function (x) { return x.id === c.id; }) || { fullName: 'Doctor' };
    var fees = doctorFees(c.id);
    return { name: d.fullName || 'Doctor', type: specName(d.specializationId) || '—', city: fees.city || '—', fee: fees.min == null ? 'Fee on request' : fmtMoney(fees.min), exp: (d.experienceYears || 0) + ' years', ratingHtml: ratingHtml, sample: false,
      actionsHtml: '<button class="btn btn-small btn-primary" type="button" data-open-doctor="' + c.id + '">View</button> <button class="btn btn-small btn-outline" type="button" data-remove-compare="DOCTOR:' + c.id + '">Remove</button>' };
  }

  /* ----- Diagnostics ----- */
  function loadDiagnostics() {
    if (!fb) { state.diagnosticTests = []; renderDiagnostics(); return; }
    Promise.all([
      qAll('diagnosticTests').catch(function () { return []; }),
      qAll('diagnosticCentres').catch(function () { return []; }),
      qAll('diagnosticServices').catch(function () { return []; })
    ]).then(function (r) {
      state.diagnosticTests = r[0]; state.diagnosticCentres = r[1]; state.diagnosticServices = r[2];
      var cats = [];
      r[0].forEach(function (t) { if (t.category && cats.indexOf(t.category) === -1) cats.push(t.category); });
      cats.sort();
      var sel = $('diagCategoryFilter');
      var cur = sel.value;
      sel.innerHTML = '<option value="">All categories</option>' + cats.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
      sel.value = cur;
      renderDiagnostics();
    });
  }
  function renderDiagnostics() {
    var q = ($('diagSearch').value || '').toLowerCase();
    var cat = $('diagCategoryFilter').value;
    var filtered = state.diagnosticTests.filter(function (t) {
      return (!q || (t.name || '').toLowerCase().indexOf(q) !== -1) && (!cat || t.category === cat);
    });
    $('diagTestList').innerHTML = filtered.length ? filtered.map(function (t) {
      var count = 0, cheapest = null;
      state.diagnosticServices.forEach(function (s) {
        if (s.diagnosticTestId === t.id && s.available !== false) { count++; var e = effPrice(s); if (e != null && (cheapest == null || e < cheapest)) cheapest = e; }
      });
      return '<article class="card"><h3>' + esc(t.name) + '</h3><p><span class="pill">' + esc(t.category || 'Diagnostic test') + '</span>' + sampleBadge(t) + '</p>' +
        (t.description ? '<p class="muted">' + esc(t.description) + '</p>' : '') +
        (t.preparationNotes ? '<p class="muted small">Preparation: ' + esc(t.preparationNotes) + '</p>' : '') +
        '<p class="muted small">' + (count ? count + ' centre(s) offer this test' + (cheapest != null ? ' · from ' + esc(fmtMoney(cheapest)) : '') : 'No centre price listed yet.') + '</p>' +
        '<button class="btn btn-primary btn-block" type="button" data-compare-test="' + t.id + '">Compare prices</button></article>';
    }).join('') : emptyList(state.diagnosticTests.length ? 'No tests match that search.' : 'No diagnostic tests listed yet. Tests will appear here once they are added to CareBridge.');
  }
  function loadCompareTests() {
    if (!fb) { $('compareTestList').innerHTML = emptyList('Sign in with Firebase configured to compare test prices.'); return; }
    var ensure = [];
    if (!state.diagnosticTests.length) ensure.push(qAll('diagnosticTests').catch(function () { return []; }).then(function (l) { state.diagnosticTests = l; }));
    if (!state.diagnosticCentres.length) ensure.push(qAll('diagnosticCentres').catch(function () { return []; }).then(function (l) { state.diagnosticCentres = l; }));
    if (!state.diagnosticServices.length) ensure.push(qAll('diagnosticServices').catch(function () { return []; }).then(function (l) { state.diagnosticServices = l; }));
    Promise.all(ensure).then(function () {
      var sel = $('compareTestSelect');
      sel.innerHTML = state.diagnosticTests.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('');
      if (state.selectedTestId) sel.value = state.selectedTestId;
      if (!sel.value && state.diagnosticTests.length) sel.value = state.diagnosticTests[0].id;
      renderCompareTests();
    });
  }
  function renderCompareTests() {
    var testId = $('compareTestSelect').value;
    state.selectedTestId = testId || null;
    var test = state.diagnosticTests.find(function (t) { return t.id === testId; });
    if (!test) { $('compareTestList').innerHTML = emptyList('Choose a diagnostic test to compare prices.'); return; }
    var rows = state.diagnosticServices.filter(function (s) { return s.diagnosticTestId === testId && s.available !== false; })
      .map(function (s) { return { service: s, centre: state.diagnosticCentres.find(function (c) { return c.id === s.diagnosticCentreId; }) }; })
      .filter(function (x) { return x.centre; })
      .sort(function (a, b) { return effPrice(a.service) - effPrice(b.service); });
    $('compareTestList').innerHTML = '<h3>' + esc(test.name) + '</h3><p class="muted">Prices from the diagnostic catalogue, cheapest first. Discount prices are shown where a centre lists one.</p>' + (rows.length ? rows.map(function (x) {
      return '<div class="list-row"><div><strong>' + esc(x.centre.name) + '</strong>' + ((x.service.isSample || x.centre.isSample) ? ' <span class="pill pill-warn">Sample</span>' : '') + '<br><span class="muted">' + esc(x.centre.address || '') + (x.centre.city ? ' · ' + esc(x.centre.city) : '') + (x.centre.phone ? ' · ' + esc(x.centre.phone) : '') + '</span></div><div class="row-actions">' + priceHtml(x.service) + '</div></div>';
    }).join('') : emptyList('No centre offers this test yet.'));
  }

  /* ----- AI discovery assistant (Phase 6) ----- */
  /* The backend (POST /api/ai/discover) does the same deterministic
   * parsing server-side; this client-side version exists only so the page
   * still works when the backend cannot be reached. Both search the real
   * catalogue only — nothing is invented, and a missing fee is always
   * "Fee on request". Backend ids are MySQL ids, Firestore ids are UIDs:
   * where a result matches a Firestore provider by name, the Firestore
   * id is used so the detail links open the real profile; otherwise the
   * detail page shows its honest not-found message. */
  function loadAiPage() {
    if (!fb) { state.hospitals = []; state.doctors = []; state.doctorHospitals = []; state.diagnosticTests = []; state.diagnosticServices = []; state.diagnosticCentres = []; return; }
    Promise.all([
      qAll('hospitals').catch(function () { return []; }),
      qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'ACTIVE')]).catch(function () { return []; }),
      qAll('doctorHospitals').catch(function () { return []; }),
      qAll('diagnosticTests').catch(function () { return []; }),
      qAll('diagnosticServices').catch(function () { return []; }),
      qAll('diagnosticCentres').catch(function () { return []; })
    ]).then(function (r) {
      state.hospitals = r[0]; state.doctors = r[1]; state.doctorHospitals = r[2];
      state.diagnosticTests = r[3]; state.diagnosticServices = r[4]; state.diagnosticCentres = r[5];
    });
  }
  function runAiSearch(query) {
    var q = (query || '').trim();
    var err = $('aiError');
    if (!q) { err.textContent = 'Type what you are looking for first.'; err.hidden = false; return; }
    err.hidden = true;
    $('aiMessage').hidden = true; $('aiSummary').hidden = true;
    $('aiResults').innerHTML = '<p class="empty">Searching CareBridge…</p>';
    api.discoverAi(q).then(function (res) {
      var data = (res && res.data) ? res.data : res;
      renderAiResults(data || { message: 'CareBridge AI did not return a result.', doctors: [], hospitals: [], testPrices: [] });
    }).catch(function () { renderAiFallback(q); });
  }
  function aiResolveId(list, name, key) {
    var m = (list || []).find(function (x) { return ((x[key] || '').toLowerCase()) === ((name || '').toLowerCase()); });
    return m ? m.id : null;
  }
  function renderAiResults(data) {
    var msg = $('aiMessage');
    msg.hidden = false;
    msg.innerHTML = '<p>' + esc(data.message || 'Here are the matching providers from the CareBridge catalogue.') + '</p>';
    var sum = $('aiSummary');
    if (data.aiSummary) {
      sum.hidden = false;
      sum.innerHTML = '<h2>CareBridge AI summary</h2><p>' + esc(data.aiSummary) + '</p><p class="muted small">Summary only — the providers, fees and prices below come from the CareBridge catalogue.</p>';
    } else sum.hidden = true;
    var doctors = (data.doctors || []).map(function (d) {
      var fid = aiResolveId(state.doctors, d.fullName, 'fullName');
      return fid ? Object.assign({}, d, { id: fid }) : d;
    });
    var hospitals = (data.hospitals || []).map(function (h) {
      var fid = aiResolveId(state.hospitals, h.name, 'name');
      return fid ? Object.assign({}, h, { id: fid }) : h;
    });
    var prices = data.testPrices || [];
    var html = '';
    if (doctors.length) html += '<div class="card"><h2>Doctors</h2><div class="doctor-grid">' + doctors.map(aiDoctorCard).join('') + '</div></div>';
    if (hospitals.length) html += '<div class="card"><h2>Hospitals</h2><div class="doctor-grid">' + hospitals.map(hospitalCard).join('') + '</div></div>';
    if (prices.length) {
      var testName = (data.intent && data.intent.testName) || 'Diagnostic test';
      var testId = aiResolveId(state.diagnosticTests, testName, 'name');
      html += '<div class="card"><h2>' + esc(testName) + ' — prices</h2>' + prices.map(aiPriceRow).join('') +
        (testId ? '<div class="row-actions"><button class="btn btn-small btn-outline" type="button" data-compare-test="' + testId + '">Compare all prices</button></div>' : '') + '</div>';
    }
    if (!html) html = emptyList('No matching providers to show.');
    $('aiResults').innerHTML = html;
  }
  function aiDoctorCard(d) {
    var spec = d.specialization || specName(d.specializationId) || '';
    return '<article class="card"><h3>' + esc(d.fullName || 'Doctor') + '</h3><p><span class="pill">' + esc(spec) + '</span></p><p class="muted">' + (d.experienceYears || 0) + ' years experience</p>' +
      (d.bio ? '<p>' + esc(d.bio) + '</p>' : '') +
      '<p><strong>' + esc(feeText(d.consultationFee)) + '</strong></p>' +
      '<div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-book-doctor="' + d.id + '">Book appointment</button><button class="btn btn-small btn-outline" type="button" data-open-doctor="' + d.id + '">View profile</button></div></article>';
  }
  function aiPriceRow(p) {
    var price = p.effectivePrice != null ? fmtMoney(p.effectivePrice) : (p.price != null ? fmtMoney(p.price) : null);
    var list = (p.discountPrice != null && p.price != null && Number(p.discountPrice) < Number(p.price)) ? '<s class="muted">' + esc(fmtMoney(p.price)) + '</s> ' : '';
    return '<div class="list-row"><div><strong>' + esc(p.centreName || 'Centre') + '</strong>' + (p.isSample ? ' <span class="pill pill-warn">Sample</span>' : '') + '<br><span class="muted">' + esc(p.centreCity || '') + (p.centrePhone ? ' · ' + esc(p.centrePhone) : '') + '</span></div><div class="row-actions">' + (price ? list + '<strong>' + esc(price) + '</strong>' : '<span class="muted">Price on request</span>') + '</div></div>';
  }
  /* Client-side plain search used only when the backend cannot be reached.
   * Mirrors the backend's deterministic parsing (specialization stem,
   * catalogue cities, fee numbers, test names/codes, hospital type,
   * emergency, diagnosis phrases) over the Firestore catalogue. */
  var AI_DIAGNOSIS_WORDS = ['what is wrong', "what's wrong", 'diagnos', 'symptom', 'should i take', 'should i stop', 'what medicine', 'which medicine', 'treatment', 'cure for', 'prescrib', 'i have ', 'i feel ', 'fever', 'headache', 'chest pain', 'stomach pain', 'cough', 'rash', 'vomit', 'dizz', 'bleed', 'swelling', 'sore throat'];
  function aiLooksLikeDiagnosis(lower) { return AI_DIAGNOSIS_WORDS.some(function (w) { return lower.indexOf(w) !== -1; }); }
  function aiSpecStem(name) {
    var n = (name || '').toLowerCase();
    if (n.slice(-5) === 'ology' || n.slice(-7) === 'iatrics' || n.slice(-3) === 'ics') return n.slice(0, -1);
    return n;
  }
  function aiParseFee(lower) {
    var re = /(?:\u09f3|tk\.?|bdt|taka)\s*([\d,]+)|([\d,]+)\s*(?:\u09f3|tk\.?|bdt|taka)|(?:under|below|less than|up to|at most|max(?:imum)?)\s*(?:\u09f3|tk\.?|bdt|taka)?\s*([\d,]+)/g;
    var min = null, m;
    while ((m = re.exec(lower)) !== null) {
      var raw = m[1] || m[2] || m[3];
      if (!raw) continue;
      var n = Number(raw.replace(/,/g, ''));
      if (!isNaN(n) && (min == null || n < min)) min = n;
    }
    return min;
  }
  function renderAiFallback(q) {
    var lower = q.toLowerCase();
    var spec = null;
    SPECIALIZATIONS.forEach(function (s) { if (!spec && (lower.indexOf(s.name.toLowerCase()) !== -1 || lower.indexOf(aiSpecStem(s.name)) !== -1)) spec = s; });
    var cities = [];
    state.hospitals.forEach(function (h) { if (h.city && cities.indexOf(h.city) === -1) cities.push(h.city); });
    var city = null;
    cities.forEach(function (c) { if (!city && lower.indexOf(c.toLowerCase()) !== -1) city = c; });
    var maxFee = aiParseFee(lower);
    var test = null;
    state.diagnosticTests.forEach(function (t) {
      if (test) return;
      var name = (t.name || '').toLowerCase();
      if (lower.indexOf(name) !== -1) { test = t; return; }
      var abbr = (t.name || '').match(/\(([^)]+)\)/);
      if (abbr && lower.indexOf(abbr[1].toLowerCase()) !== -1) test = t;
    });
    var type = null, emergency = lower.indexOf('emergency') !== -1;
    if (lower.indexOf('diagnostic centre') !== -1 || lower.indexOf('diagnostic center') !== -1) type = 'DIAGNOSTIC_CENTRE';
    else if (lower.indexOf('hospital') !== -1) type = 'HOSPITAL';
    var structured = !!(spec || city || maxFee != null || test || type || emergency);
    var doctorIntent = !!(spec || city || maxFee != null);
    var hospitalIntent = !!(city || type || emergency);
    var doctors = [];
    if (!structured) {
      doctors = state.doctors.filter(function (doc) { return (doc.fullName || '').toLowerCase().indexOf(lower) !== -1; });
    } else if (doctorIntent) {
      doctors = state.doctors.filter(function (doc) {
        if (spec && String(doc.specializationId) !== String(spec.id)) return false;
        if (city) {
          var cs = affiliationsFor(doc.id).map(function (dh) { var h = state.hospitals.find(function (x) { return x.id === dh.hospitalId; }); return h ? h.city : null; });
          if (cs.indexOf(city) === -1) return false;
        }
        if (maxFee != null) { var f = doctorFees(doc.id).min; if (f == null || Number(f) > maxFee) return false; }
        return true;
      });
    }
    var hospitals = [];
    if (!structured) {
      hospitals = state.hospitals.filter(function (h) { return (h.name || '').toLowerCase().indexOf(lower) !== -1; });
    } else if (hospitalIntent) {
      hospitals = state.hospitals.filter(function (h) {
        return (!city || h.city === city) && (!type || h.type === type) && (!emergency || h.emergency);
      });
    }
    var prices = [];
    if (test) {
      prices = state.diagnosticServices.filter(function (s) { return s.diagnosticTestId === test.id && s.available !== false; }).map(function (s) {
        var centre = state.diagnosticCentres.find(function (c) { return c.id === s.diagnosticCentreId; }) || {};
        return { centreId: centre.id || null, centreName: centre.name || 'Centre', centreCity: centre.city || '', centrePhone: centre.phone || '', price: s.price, discountPrice: s.discountPrice, effectivePrice: effPrice(s), available: s.available !== false, isSample: !!(s.isSample || centre.isSample) };
      }).sort(function (a, b) { return (a.effectivePrice == null ? 1e12 : a.effectivePrice) - (b.effectivePrice == null ? 1e12 : b.effectivePrice); });
    }
    var diagnosis = aiLooksLikeDiagnosis(lower);
    var message;
    if (!doctors.length && !hospitals.length && !prices.length) {
      message = diagnosis
        ? "CareBridge AI can't diagnose or advise on treatment — here are specialists you can consult. No matching providers were found for the search part of your question — try widening the fee, another city, or another specialty."
        : 'CareBridge AI is unavailable right now. No providers in the CareBridge catalogue match that search — try a specialty such as Cardiology, a city such as Dhaka, a fee limit, or a test name such as CBC.';
    } else {
      message = diagnosis
        ? "CareBridge AI can't diagnose or advise on treatment — here are specialists you can consult. CareBridge AI is unavailable right now, so these are plain search results from the CareBridge catalogue."
        : 'CareBridge AI is unavailable right now, so here are plain search results from the CareBridge catalogue — no AI summary.';
    }
    renderAiResults({ message: message, aiConfigured: false, aiSummary: null, diagnosisRefusal: diagnosis,
      intent: { specialization: spec ? spec.name : null, specializationId: spec ? spec.id : null, city: city, maxFee: maxFee, testName: test ? test.name : null, testId: test ? test.id : null, hospitalType: type, emergencyOnly: emergency, diagnosisConcern: diagnosis },
      doctors: doctors.slice(0, 10), hospitals: hospitals.slice(0, 10), testPrices: prices.slice(0, 10) });
  }

  /* ----- Saved providers ----- */
  function loadSaved() {
    if (!fb) { $('savedList').innerHTML = emptyList('Sign in with Firebase configured to see saved providers.'); return; }
    Promise.all([
      qAll('savedProviders', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('hospitals').catch(function () { return []; }),
      qAll('users', [fb.where('role', '==', 'DOCTOR')]).catch(function () { return []; })
    ]).then(function (r) {
      state.savedProviders = r[0]; state.hospitals = r[1]; state.doctors = r[2];
      renderSaved();
    });
  }
  function renderSaved() {
    if (!state.savedProviders.length) { $('savedList').innerHTML = emptyList('Nothing saved yet. Save hospitals or doctors from the discovery pages and they will appear here.'); return; }
    $('savedList').innerHTML = state.savedProviders.map(function (s) {
      var name = '', sub = '', openBtn = '';
      if (s.targetType === 'HOSPITAL') {
        var h = state.hospitals.find(function (x) { return x.id === s.targetId; });
        name = h ? h.name : 'Hospital'; sub = h ? (h.city || '') + (h.address ? ' · ' + h.address : '') : '';
        openBtn = '<button class="btn btn-small btn-primary" type="button" data-open-hospital="' + s.targetId + '">View</button>';
      } else {
        var d = state.doctors.find(function (x) { return x.id === s.targetId; });
        name = d ? d.fullName : 'Doctor'; sub = d ? specName(d.specializationId) : '';
        openBtn = '<button class="btn btn-small btn-primary" type="button" data-open-doctor="' + s.targetId + '">View</button>';
      }
      return '<div class="list-row"><div><strong>' + esc(name) + '</strong> <span class="pill">' + esc(s.targetType === 'HOSPITAL' ? 'Hospital' : 'Doctor') + '</span><br><span class="muted">' + esc(sub) + '</span></div><div class="row-actions">' + openBtn + '<button class="btn btn-small btn-outline" type="button" data-unsave="' + s.id + '">Remove</button></div></div>';
    }).join('');
  }
  function toggleSaved(kind, id) {
    if (!fb) { showAlert('Firebase is not configured — saving is unavailable.', 'error'); return; }
    var existing = state.savedProviders.find(function (s) { return s.targetType === kind && String(s.targetId) === String(id); });
    var done = function (msg) { loadSavedState().then(refreshDiscovery); showAlert(msg, 'success'); };
    if (existing) {
      fb.deleteDoc(fb.doc(fb.db, 'savedProviders', existing.id)).then(function () { done('Removed from saved.'); }).catch(function (err) { showAlert(err.message, 'error'); });
    } else {
      fb.addDoc(fb.collection(fb.db, 'savedProviders'), { patientId: state.user.uid, targetType: kind, targetId: id, createdAt: new Date().toISOString() }).then(function () { done('Saved. Find it under Saved in the menu.'); }).catch(function (err) { showAlert(err.message, 'error'); });
    }
  }

  /* ----- Reviews ----- */
  function loadReviews(targetType, targetId) {
    if (!fb) return Promise.resolve([]);
    return qAll('reviews', [fb.where('targetType', '==', targetType), fb.where('targetId', '==', targetId)]).catch(function () { return []; });
  }
  function renderReviewsInto(el, list) {
    if (!el) return;
    var visible = (list || []).filter(function (r) { return r.status !== 'FLAGGED'; });
    var avg = avgRating(visible);
    el.innerHTML = (avg == null ? '<p class="muted">No reviews yet.</p>' : '<p><strong>Average rating: ' + avg.toFixed(1) + ' / 5</strong> ' + stars(avg) + ' · ' + visible.length + ' review(s)</p>') +
      visible.map(function (r) {
        return '<div class="list-row"><div>' + stars(r.rating) + ' <strong>' + esc(r.authorName || 'Patient') + '</strong><br><span class="muted">' + esc(r.comment || '') + '</span></div></div>';
      }).join('');
  }
  function submitReview(kind, targetId, ratingSel, commentInput, errEl, onDone) {
    var rating = Number(ratingSel.value);
    var comment = commentInput.value.trim();
    errEl.hidden = true;
    if (!rating || rating < 1 || rating > 5) { errEl.textContent = 'Please choose a rating from 1 to 5.'; errEl.hidden = false; return; }
    if (!comment) { errEl.textContent = 'Please write a short review.'; errEl.hidden = false; return; }
    if (!fb) { errEl.textContent = 'Firebase is not configured — reviews cannot be submitted.'; errEl.hidden = false; return; }
    fb.addDoc(fb.collection(fb.db, 'reviews'), { authorId: state.user.uid, authorName: state.user.fullName, targetType: kind, targetId: targetId, rating: rating, comment: comment, status: 'visible', createdAt: new Date().toISOString() })
      .then(function () { commentInput.value = ''; showAlert('Thank you — your review was submitted.', 'success'); if (onDone) onDone(); })
      .catch(function (e2) { errEl.textContent = e2.message; errEl.hidden = false; });
  }

  /* ---------- Profile / settings (real-time photo) ---------- */
  function loadProfile() {
    $('settingsNote').hidden = !!fb;
    var p = state.profile || state.localProfile || {};
    fillProfile(p);
    setAvatars(p.photoURL || (state.localProfile && state.localProfile.photoURL) || DEFAULT_AVATAR);
    if (!fb) { renderEmr([]); return; }
    qAll('medicalRecords', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }).then(renderEmr);
  }
  function fillProfile(p) {
    var f = $('profileForm');
    if (p.fullName) f.fullName.value = p.fullName; if (p.dateOfBirth) f.dateOfBirth.value = p.dateOfBirth;
    if (p.phone) f.phone.value = p.phone; if (p.address) f.address.value = p.address;
    if (p.emergencyContact) f.emergencyContact.value = p.emergencyContact;
    if (p.bloodGroup) f.bloodGroup.value = p.bloodGroup; if (p.allergies) f.allergies.value = p.allergies;
    if (p.conditions) f.conditions.value = p.conditions;
  }
  function renderEmr(records) {
    $('emrView').innerHTML = (records && records.length) ? records.map(function (r) {
      return '<div class="list-row"><div><strong>' + esc(r.title || r.type || 'Record') + '</strong><br><span class="muted">' + esc(fmtDate(r.date || r.createdAt)) + ' · ' + esc(r.author || r.doctorName || '') + '</span><p>' + esc(r.notes || r.description || '') + '</p></div></div>';
    }).join('') : emptyList('No medical history recorded yet.');
  }
  function handlePhotoFile(file) {
    if (!file) return;
    var okTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (okTypes.indexOf(file.type) === -1 && !/\.(jpe?g|png|webp)$/i.test(file.name)) { showAlert('Only JPG, PNG, or WebP photos are allowed.', 'error'); return; }
    if (file.size > 5 * 1024 * 1024) { showAlert('Photo is larger than the 5 MB limit.', 'error'); return; }
    var reader = new FileReader();
    reader.onload = function (e) {
      var dataUrl = e.target.result;
      setAvatars(dataUrl); // real-time: header, side menu and profile update immediately
      state.localProfile = Object.assign({}, state.localProfile, { photoURL: dataUrl });
      try { sessionStorage.setItem('meditrack-local-photo', dataUrl); } catch (err) { /* session storage full — photo still shows this session */ }
      if (fb && state.user) {
        var storageRef = fb.ref(fb.storage, 'profile-photos/' + state.user.uid + '/' + Date.now() + '-' + file.name);
        fb.uploadBytes(storageRef, file).then(function () { return fb.getDownloadURL(storageRef); }).then(function (url) {
          setAvatars(url);
          return fb.updateDoc(fb.doc(fb.db, 'users', state.user.uid), { photoURL: url });
        }).then(function () { showAlert('Profile photo updated.', 'success'); }).catch(function (err) { showAlert('Photo shows locally for now — upload failed: ' + err.message, 'error'); });
      } else {
        showAlert('Photo updated for this browser session. It is not saved to a server yet — Firebase is not configured.', 'info');
      }
    };
    reader.readAsDataURL(file);
  }

  /* ---------- Prescriptions ---------- */
  function loadPrescriptions() {
    var isDoctor = state.user && state.user.role === 'DOCTOR';
    $('prescriptionFormCard').hidden = !isDoctor;
    if (isDoctor) {
      var sel = $('rxPatient');
      if (!sel.options.length) {
        qAll('users', [fb.where('role', '==', 'PATIENT')]).catch(function () { return []; }).then(function (list) {
          list.forEach(function (p) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.fullName; sel.appendChild(o); });
        });
      }
      if (!$('rxItems').children.length) addRxItem();
    }
    if (!fb) { state.prescriptions = []; renderPrescriptions([]); return; }
    var list = isDoctor
      ? qAll('prescriptions', [fb.where('doctorId', '==', state.user.uid)]).catch(function () { return []; })
      : qAll('prescriptions', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; });
    list.then(function (items) { state.prescriptions = items; renderPrescriptions(items); });
  }
  function renderPrescriptions(items) {
    $('prescriptionList').innerHTML = items.length ? items.map(function (p) {
      return '<article class="card" style="margin-bottom:14px"><h3>Prescription — ' + esc(fmtDate(p.date)) + '</h3><p class="muted">Issued by ' + esc(p.doctorName || '') + '</p><ul>' + (p.items || []).map(function (it) { return '<li><strong>' + esc(it.medication) + '</strong> — ' + esc(it.dosage) + ', ' + esc(it.frequency) + ', ' + esc(it.duration) + '</li>'; }).join('') + '</ul><p>' + esc(p.instructions || '') + '</p><p class="muted small">Follow-up: ' + esc(p.followUp || '—') + '</p><div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-rx="' + p.id + '">Download PDF</button><button class="btn btn-small btn-outline" type="button" data-print-rx="' + p.id + '">Print</button></div></article>';
    }).join('') : emptyList('No prescriptions yet.');
    bindPdfButtons();
  }
  function addRxItem() {
    var div = document.createElement('div'); div.className = 'rx-item';
    div.innerHTML = '<label>Medicine <input type="text" name="medication" required placeholder="e.g. Amoxicillin"></label><label>Dosage <input type="text" name="dosage" required placeholder="e.g. 500 mg"></label><label>Frequency <input type="text" name="frequency" required placeholder="e.g. Twice daily"></label><label>Duration <input type="text" name="duration" required placeholder="e.g. 7 days"></label>';
    $('rxItems').appendChild(div);
  }
  function bindPdfButtons() {
    document.querySelectorAll('[data-rx]').forEach(function (b) {
      b.onclick = function () { printPrescription(b.getAttribute('data-rx')); };
    });
    document.querySelectorAll('[data-print-rx]').forEach(function (b) {
      b.onclick = function () { printPrescription(b.getAttribute('data-print-rx')); };
    });
  }
  function printPrescription(id) {
    var p = state.prescriptions.find(function (x) { return String(x.id) === String(id); });
    if (!p) return;
    var w = window.open('', '_blank');
    w.document.write('<html><head><title>Prescription</title></head><body><h1>CareBridge — Prescription</h1><p>Doctor: ' + esc(p.doctorName || '') + '<br>Date: ' + esc(p.date || '') + '</p><ul>' + (p.items || []).map(function (it) { return '<li>' + esc(it.medication) + ' — ' + esc(it.dosage) + ', ' + esc(it.frequency) + ', ' + esc(it.duration) + '</li>'; }).join('') + '</ul><p>' + esc(p.instructions || '') + '</p><p>Follow-up: ' + esc(p.followUp || '') + '</p></body></html>');
    w.document.close(); w.print();
  }

  /* ---------- Lab reports + AI ---------- */
  function loadLab() {
    if (!fb) { state.labReports = []; renderLab([]); $('aiStatus').innerHTML = '<strong>CareBridge AI is not configured on this deployment.</strong> Set up Firebase (see docs/FIREBASE_SETUP.md) and the backend AI key (see docs/AI_SETUP.md) to enable AI explanations. You can still use the non-AI report viewer below.'; return; }
    qAll('labReports', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }).then(function (items) { state.labReports = items; renderLab(items); });
    var hasApi = !!(window.MEDITRACK_API_URL && window.MEDITRACK_API_URL.indexOf('localhost') === -1);
    if (hasApi) {
      api.aiStatus().then(function (s) {
        $('aiStatus').innerHTML = s.configured ? '<strong>CareBridge AI is available.</strong> Select a report and request an explanation.' : '<strong>CareBridge AI is not configured on this deployment.</strong> Set <code>AI_API_KEY</code> on the backend to enable AI explanations (see docs/AI_SETUP.md). You can still use the non-AI report viewer below.';
      }).catch(function () { $('aiStatus').innerHTML = '<strong>CareBridge AI is not available right now.</strong> You can still use the non-AI report viewer below.'; });
    } else {
      $('aiStatus').innerHTML = '<strong>CareBridge AI is not configured on this deployment.</strong> Set <code>AI_API_KEY</code> on the backend to enable AI explanations (see docs/AI_SETUP.md). You can still use the non-AI report viewer below — it shows the report details, flagged values, and reference ranges exactly as printed, with no interpretation added.';
    }
  }
  function renderLab(items) {
    $('labList').innerHTML = items.length ? items.map(function (r) {
      return '<div class="list-row"><div><strong>' + esc(r.testName) + '</strong><br><span class="muted">' + esc(r.category || '') + ' · ' + esc(fmtDate(r.testDate)) + ' · ' + esc(r.fileName || '') + '</span></div><div class="row-actions"><button class="btn btn-small" type="button" data-explain="' + r.id + '">Explain with AI</button></div></div>';
    }).join('') : emptyList('No lab reports yet. Upload your first report with the form.');
    document.querySelectorAll('[data-explain]').forEach(function (b) {
      b.onclick = function () { explainReport(b.getAttribute('data-explain')); };
    });
  }
  var TEST_NOTES = {
    'Complete Blood Count (CBC)': 'A CBC measures red blood cells, white blood cells, haemoglobin, and platelets. It is commonly used to check overall blood health.',
    'HbA1c (Diabetes)': 'HbA1c reflects average blood sugar over about 2–3 months. It is commonly used in diabetes care and monitoring.',
    'Thyroid': 'Thyroid tests measure hormones that control metabolism. Reference ranges vary by laboratory.'
  };
  function explainReport(reportId) {
    var report = state.labReports.find(function (r) { return String(r.id) === String(reportId); }) || {};
    var box = $('aiResult'); box.hidden = false;
    box.innerHTML = '<p>Preparing an explanation for <strong>' + esc(report.testName || '') + '</strong>…</p>';
    var done = function (html) { box.innerHTML = html; box.scrollIntoView({ behavior: 'smooth' }); };
    var nonAi = function () {
      done('<h3>Non-AI report viewer — ' + esc(report.testName || '') + '</h3>' +
        '<p><strong>What this test measures:</strong> ' + esc(TEST_NOTES[report.testName] || (report.testName || '') + ' is a laboratory test whose name is printed on your report. The viewer below repeats only what the report itself says — it does not interpret the results.') + '</p>' +
        '<p><strong>Reference ranges:</strong> the ranges shown on the report itself apply. Reference ranges vary between laboratories and patient circumstances — a value inside a range is not a guarantee of health, and a value outside it is not a diagnosis.</p>' +
        '<p><strong>Questions to ask your doctor:</strong></p><ul><li>What does this result mean for me, given my history?</li><li>Do any values need a repeat test or follow-up?</li><li>Is there anything I should do before my next visit?</li></ul>' +
        '<p class="muted small">CareBridge AI is not configured here, so this is the non-AI viewer. With the AI configured, you would also get a plain-language explanation here — still with the safety notice, and never a diagnosis or prescription.</p>');
    };
    if (window.MEDITRACK_API_URL && fb) {
      api.explainReport(reportId).then(function (res) {
        done('<h3>CareBridge AI explanation — ' + esc(report.testName || '') + '</h3><p>' + esc(res.explanation || res.summary || 'No explanation returned.') + '</p>' +
          (res.questions ? '<p><strong>Questions to ask your doctor:</strong></p><ul>' + res.questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>' : '') +
          '<p class="muted small">This explanation is for information only and does not replace professional medical consultation. Discuss abnormal or concerning results with a qualified healthcare professional.</p>');
      }).catch(function () { nonAi(); });
    } else { nonAi(); }
  }

  /* ---------- Notifications ---------- */
  function loadNotifications() {
    if (!fb) { state.notifications = []; renderNotifications([]); return; }
    qAll('notifications', [fb.where('userId', '==', state.user.uid)]).catch(function () { return []; }).then(function (items) { state.notifications = items; renderNotifications(items); updateNotifBadge(); });
  }
  function renderNotifications(items) {
    $('notificationList').innerHTML = items.length ? items.map(notifRow).join('') : emptyList('No notifications yet.');
    $('notifDrawerList').innerHTML = items.slice(0, 6).map(notifRow).join('') || emptyList('No notifications yet.');
  }

  /* ---------- Doctor: patients ---------- */
  function loadDoctorPatients() {
    if (!fb) { $('doctorPatientsList').innerHTML = emptyList('Sign in with Firebase configured to see your patients.'); return; }
    qAll('appointments', [fb.where('doctorId', '==', state.user.uid)]).catch(function () { return []; }).then(function (appts) {
      var ids = []; appts.forEach(function (a) { if (a.patientId && ids.indexOf(a.patientId) === -1) ids.push(a.patientId); });
      if (!ids.length) { $('doctorPatientsList').innerHTML = emptyList('No patients yet. Patients appear here once they book with you.'); return; }
      Promise.all(ids.map(function (id) { return fb.getDoc(fb.doc(fb.db, 'users', id)).then(function (s) { var v = s.exists() ? s.data() : {}; v.id = id; return v; }).catch(function () { return { id: id, fullName: 'Patient' }; }); })).then(function (list) {
        state.patients = list;
        $('doctorPatientsList').innerHTML = list.map(function (p) {
          return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong><br><span class="muted">Blood group ' + esc(p.bloodGroup || '—') + ' · Allergies: ' + esc(p.allergies || 'None known') + ' · ' + esc(p.conditions || '') + '</span></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>';
        }).join('');
      });
    });
  }
  function viewPatientRecord(patientId) {
    state.selectedPatientId = patientId;
    var p = state.patients.find(function (x) { return x.id === patientId; }) || { fullName: 'Patient' };
    $('doctorEmrTitle').textContent = 'Patient record — ' + p.fullName;
    $('doctorEmrCard').hidden = false;
    if (!fb) { renderEmrInto($('doctorEmrView'), []); return; }
    qAll('medicalRecords', [fb.where('patientId', '==', patientId)]).catch(function () { return []; }).then(function (r) { renderEmrInto($('doctorEmrView'), r); });
    $('doctorEmrCard').scrollIntoView({ behavior: 'smooth' });
  }
  function renderEmrInto(el, records) {
    el.innerHTML = (records && records.length) ? records.map(function (r) {
      return '<div class="list-row"><div><strong>' + esc(r.title || 'Record') + '</strong><br><span class="muted">' + esc(fmtDate(r.date || r.createdAt)) + ' · ' + esc(r.author || '') + '</span><p>' + esc(r.notes || '') + '</p></div></div>';
    }).join('') : emptyList('No records for this patient.');
  }

  /* ---------- Global click delegation ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go]');
    if (t) { closeSideMenu(); go('#' + t.getAttribute('data-go')); return; }
    var aiEx = e.target.closest('[data-ai-example]');
    if (aiEx) { var ex = aiEx.getAttribute('data-ai-example'); $('aiQuery').value = ex; runAiSearch(ex); return; }
    var themeBtn = e.target.closest('[data-theme-choice]');
    if (themeBtn) { applyTheme(themeBtn.getAttribute('data-theme-choice')); return; }
    var openH = e.target.closest('[data-open-hospital]');
    if (openH) { openHospital(openH.getAttribute('data-open-hospital')); return; }
    var openD = e.target.closest('[data-open-doctor]');
    if (openD) { openDoctorProfile(openD.getAttribute('data-open-doctor')); return; }
    var cmpH = e.target.closest('[data-compare-hospital]');
    if (cmpH) { addToCompare('HOSPITAL', cmpH.getAttribute('data-compare-hospital')); return; }
    var cmpD = e.target.closest('[data-compare-doctor]');
    if (cmpD) { addToCompare('DOCTOR', cmpD.getAttribute('data-compare-doctor')); return; }
    var cmpT = e.target.closest('[data-compare-test]');
    if (cmpT) { state.selectedTestId = cmpT.getAttribute('data-compare-test'); go('#compare-tests'); return; }
    var saveT = e.target.closest('[data-save-target]');
    if (saveT) { var sp = saveT.getAttribute('data-save-target').split(':'); toggleSaved(sp[0], sp[1]); return; }
    var rmCmp = e.target.closest('[data-remove-compare]');
    if (rmCmp) { var rp = rmCmp.getAttribute('data-remove-compare').split(':'); state.compareList = state.compareList.filter(function (c) { return !(c.kind === rp[0] && String(c.id) === rp[1]); }); renderCompare(); return; }
    var apptF = e.target.closest('[data-appt-filter]');
    if (apptF) { state.apptHistoryFilter = apptF.getAttribute('data-appt-filter'); renderMyAppointments(); return; }
    var unsave = e.target.closest('[data-unsave]');
    if (unsave) { var sid = unsave.getAttribute('data-unsave'); if (fb) fb.deleteDoc(fb.doc(fb.db, 'savedProviders', sid)).then(function () { showAlert('Removed from saved.', 'success'); loadSaved(); }).catch(function (err) { showAlert(err.message, 'error'); }); return; }
    var book = e.target.closest('[data-book-doctor]');
    if (book) {
      var bookId = book.getAttribute('data-book-doctor');
      if ((location.hash || '').replace('#', '') !== 'booking') { state.pendingBookDoctorId = bookId; go('#booking'); }
      else { openBooking(bookId); }
      return;
    }
    var slot = e.target.closest('[data-slot]');
    if (slot && !slot.disabled) { state.selectedSlot = slot.getAttribute('data-slot'); renderSlots(); return; }
    var cancel = e.target.closest('[data-cancel-appt]');
    if (cancel) {
      var id = cancel.getAttribute('data-cancel-appt');
      if (!fb) { showAlert('Firebase is not configured — appointments cannot be changed.', 'error'); return; }
      fb.updateDoc(fb.doc(fb.db, 'appointments', id), { status: 'CANCELLED' }).then(function () { showAlert('Appointment cancelled. The patient and doctor have been notified.', 'success'); loadDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var confirm = e.target.closest('[data-confirm-appt]');
    if (confirm) {
      var cid = confirm.getAttribute('data-confirm-appt');
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'appointments', cid), { status: 'CONFIRMED' }).then(function () { showAlert('Appointment confirmed.', 'success'); loadDoctorDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var complete = e.target.closest('[data-complete-appt]');
    if (complete) {
      var mid = complete.getAttribute('data-complete-appt');
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'appointments', mid), { status: 'COMPLETED' }).then(function () { showAlert('Appointment marked completed.', 'success'); loadDoctorDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var viewP = e.target.closest('[data-view-patient]');
    if (viewP) { viewPatientRecord(viewP.getAttribute('data-view-patient')); return; }
    var approve = e.target.closest('[data-approve-doctor]');
    if (approve) {
      var aid = approve.getAttribute('data-approve-doctor');
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'users', aid), { status: 'ACTIVE' }).then(function () { showAlert('Doctor approved.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var suspend = e.target.closest('[data-suspend-doctor]');
    if (suspend) {
      var sid = suspend.getAttribute('data-suspend-doctor');
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'users', sid), { status: 'SUSPENDED' }).then(function () { showAlert('Doctor application rejected.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    /* Phase 5 — platform admin: hospital approval / verified toggle /
     * flagged-review restore (Firestore direct; the rules allow a
     * platform admin to update hospitals and reviews). */
    var approveH = e.target.closest('[data-approve-hospital]');
    if (approveH) {
      var hid = approveH.getAttribute('data-approve-hospital');
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'hospitals', hid), { status: 'APPROVED' }).then(function () { showAlert('Hospital approved.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var suspendH = e.target.closest('[data-suspend-hospital]');
    if (suspendH) {
      var hid2 = suspendH.getAttribute('data-suspend-hospital');
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'hospitals', hid2), { status: 'SUSPENDED' }).then(function () { showAlert('Hospital suspended.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var toggleV = e.target.closest('[data-toggle-verified]');
    if (toggleV) {
      var hid3 = toggleV.getAttribute('data-toggle-verified');
      var wasVerified = toggleV.getAttribute('data-verified') === '1';
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'hospitals', hid3), { verified: !wasVerified }).then(function () { showAlert(wasVerified ? 'Verified mark removed.' : 'Hospital marked verified.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var unflag = e.target.closest('[data-unflag-review]');
    if (unflag) {
      var rid = unflag.getAttribute('data-unflag-review');
      if (!fb) return;
      fb.updateDoc(fb.doc(fb.db, 'reviews', rid), { status: 'visible' }).then(function () { showAlert('Review marked visible again.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    /* Phase 5 — hospital admin: affiliation fee / removal go through the
     * API (see submitAffiliation); schedules and their active flag are
     * Firestore direct (rules allow the owning hospital admin). */
    var updFee = e.target.closest('[data-update-fee]');
    if (updFee) {
      var feeDoctorId = updFee.getAttribute('data-update-fee');
      var feeInput = document.querySelector('[data-fee-input="' + feeDoctorId + '"]');
      var feeVal = feeInput && feeInput.value !== '' ? Number(feeInput.value) : null;
      if (feeVal != null && (isNaN(feeVal) || feeVal < 0)) { showAlert('Enter a fee of ৳0 or more, or leave it blank for "Fee on request".', 'error'); return; }
      updateAffiliationFee(feeDoctorId, feeVal);
      return;
    }
    var rmAff = e.target.closest('[data-remove-affiliation]');
    if (rmAff) { removeAffiliation(rmAff.getAttribute('data-remove-affiliation')); return; }
    var toggleSched = e.target.closest('[data-toggle-schedule]');
    if (toggleSched) {
      var schedId = toggleSched.getAttribute('data-toggle-schedule');
      var sched = state.schedules.find(function (s) { return String(s.id) === String(schedId); });
      if (!fb || !sched) return;
      fb.updateDoc(fb.doc(fb.db, 'schedules', schedId), { active: sched.active === false }).then(function () { showAlert('Schedule updated.', 'success'); loadHospitalAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var delSched = e.target.closest('[data-delete-schedule]');
    if (delSched) {
      var schedId2 = delSched.getAttribute('data-delete-schedule');
      if (!fb) return;
      fb.deleteDoc(fb.doc(fb.db, 'schedules', schedId2)).then(function () { showAlert('Schedule deleted.', 'success'); loadHospitalAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
  });

  /* ---------- Forms & controls ---------- */
  $('themeToggle').addEventListener('click', cycleTheme);
  $('sideLogout').addEventListener('click', function (e) { e.preventDefault(); doLogout(); });
  $('menuBtn').addEventListener('click', openSideMenu);
  $('sideMenuClose').addEventListener('click', closeSideMenu);
  $('tabLogin').addEventListener('click', function () { showTab('login'); });
  $('tabRegister').addEventListener('click', function () { showTab('register'); });
  $('tabForgot').addEventListener('click', function () { showTab('forgot'); });
  $('registerRole').addEventListener('change', toggleDoctorFields);
  $('loginForm').addEventListener('submit', function (e) { e.preventDefault(); $('loginError').hidden = true; doLogin(this.email.value.trim(), this.password.value); });
  $('registerForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = { fullName: this.fullName.value.trim(), email: this.email.value.trim(), password: this.password.value, role: this.role.value };
    if (payload.role === 'DOCTOR') { payload.specializationId = Number(this.specializationId.value); payload.licenseNumber = this.licenseNumber.value.trim(); payload.experienceYears = Number(this.experienceYears.value); }
    if (payload.password.length < 8) { var er = $('registerError'); er.textContent = 'Password must be at least 8 characters.'; er.hidden = false; return; }
    doRegister(payload);
  });
  $('forgotForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!requireFirebase()) return;
    var email = this.email.value.trim();
    var fe = $('forgotError'); fe.hidden = true;
    setLoading(true);
    api.sendOtp(email, 'PASSWORD_RESET').then(function () {
      setLoading(false);
      state.forgotOtpEmail = email;
      $('forgotForm').hidden = true;
      $('forgotOtpForm').hidden = false;
      $('forgotOtpInfo').textContent = 'A 6-digit code was sent to ' + email + '. It expires in 10 minutes. Never share this code with anyone.';
      $('forgotOtpInfo').hidden = false;
      startResendCountdown($('forgotResendBtn'), $('forgotCountdown'), 60);
    }).catch(function (err) {
      setLoading(false);
      if (err && (err.status === 503 || !err.status)) {
        // Email codes are not set up (or the backend cannot be reached):
        // fall back to the existing Firebase reset link so recovery keeps
        // working, and say so plainly.
        fb.reset(fb.auth, email).then(function () { showAlert('Email codes are not set up yet, so a reset link has been sent instead.', 'success'); })
          .catch(function (err2) { fe.textContent = firebaseError(err2); fe.hidden = false; });
      } else {
        fe.textContent = (err && err.message) || 'We could not send a verification code. Please try again.';
        fe.hidden = false;
      }
    });
  });
  $('forgotOtpForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var code = $('forgotCode').value.trim();
    var newPassword = $('forgotNewPassword').value;
    var err = $('forgotOtpError'); err.hidden = true;
    if (!/^\d{6}$/.test(code)) { err.textContent = 'Enter the 6-digit code sent to your email.'; err.hidden = false; return; }
    if (newPassword.length < 8) { err.textContent = 'New password must be at least 8 characters.'; err.hidden = false; return; }
    setLoading(true);
    api.resetPasswordWithOtp(state.forgotOtpEmail, code, newPassword).then(function () {
      setLoading(false);
      state.forgotOtpEmail = null;
      $('forgotOtpForm').hidden = true;
      $('forgotForm').hidden = false;
      showAlert('Your password has been reset. Please log in with your new password.', 'success');
      go('#login'); showTab('login');
    }).catch(function (err2) {
      setLoading(false);
      if (err2 && err2.status === 503) {
        // The code service is not set up after all: fall back to the reset link.
        fb.reset(fb.auth, state.forgotOtpEmail).then(function () { showAlert('Email codes are not set up yet, so a reset link has been sent instead.', 'success'); })
          .catch(function (err3) { err.textContent = firebaseError(err3); err.hidden = false; });
        return;
      }
      err.textContent = (err2 && err2.message) || 'Password reset failed. Please try again.';
      err.hidden = false;
    });
  });
  $('forgotResendBtn').addEventListener('click', function () {
    var err = $('forgotOtpError'); err.hidden = true;
    if (!state.forgotOtpEmail) { err.textContent = 'Enter your email address first.'; err.hidden = false; return; }
    api.resendOtp(state.forgotOtpEmail, 'PASSWORD_RESET').then(function () {
      $('forgotOtpInfo').textContent = 'A new 6-digit code was sent to ' + state.forgotOtpEmail + '. It expires in 10 minutes. Never share this code with anyone.';
      startResendCountdown($('forgotResendBtn'), $('forgotCountdown'), 60);
    }).catch(function (err2) { err.textContent = (err2 && err2.message) || 'We could not resend the code. Please try again.'; err.hidden = false; });
  });
  $('forgotBackBtn').addEventListener('click', function () {
    state.forgotOtpEmail = null;
    $('forgotOtpForm').hidden = true;
    $('forgotForm').hidden = false;
  });
  $('verifyForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var email = $('verifyEmail').value.trim();
    var code = $('verifyCode').value.trim();
    var err = $('verifyError'); err.hidden = true;
    if (!/^\d{6}$/.test(code)) { err.textContent = 'Enter the 6-digit code sent to your email.'; err.hidden = false; return; }
    setLoading(true);
    api.verifyOtp(email, 'REGISTRATION', code).then(function () {
      return markEmailVerified(email);
    }).then(function () {
      setLoading(false);
      state.pendingVerificationEmail = null;
      state.pendingVerificationPassword = null;
      state.verifySentFor = null;
      showAlert('Email verified — please log in.', 'success');
      go('#login'); showTab('login');
    }).catch(function (err2) {
      setLoading(false);
      if (err2 && err2.status === 503) { $('verifyInfo').textContent = NOT_CONFIGURED_MSG; $('verifyInfo').hidden = false; return; }
      err.textContent = (err2 && err2.message) || 'Verification failed. Please try again.';
      err.hidden = false;
    });
  });
  $('verifyResendBtn').addEventListener('click', function () {
    var email = $('verifyEmail').value.trim();
    var err = $('verifyError'); err.hidden = true;
    if (!email) { err.textContent = 'Enter your email address first.'; err.hidden = false; return; }
    api.resendOtp(email, 'REGISTRATION').then(function () {
      state.verifySentFor = email;
      state.pendingVerificationEmail = email;
      $('verifyInfo').textContent = 'A new 6-digit code was sent to ' + email + '. It expires in 10 minutes. Never share this code with anyone.';
      $('verifyInfo').hidden = false;
      startResendCountdown($('verifyResendBtn'), $('verifyCountdown'), 60);
    }).catch(function (err2) {
      if (err2 && (err2.status === 503 || !err2.status)) { $('verifyInfo').textContent = NOT_CONFIGURED_MSG; $('verifyInfo').hidden = false; return; }
      err.textContent = (err2 && err2.message) || 'We could not resend the code. Please try again.';
      err.hidden = false;
    });
  });
  $('verifyGoLoginBtn').addEventListener('click', function () { go('#login'); showTab('login'); });
  $('logoutBtn').addEventListener('click', doLogout);
  $('doctorSearch').addEventListener('input', function () { renderDoctors(state.doctors); });
  $('specFilter').addEventListener('change', function () { renderDoctors(state.doctors); });
  $('hospitalSearch').addEventListener('input', renderHospitals);
  $('hospitalCityFilter').addEventListener('change', renderHospitals);
  $('hospitalTypeFilter').addEventListener('change', renderHospitals);
  $('hospitalEmergencyFilter').addEventListener('change', renderHospitals);
  $('discoverDoctorSearch').addEventListener('input', renderDiscoverDoctors);
  $('discoverSpecFilter').addEventListener('change', renderDiscoverDoctors);
  $('discoverHospitalFilter').addEventListener('change', renderDiscoverDoctors);
  $('discoverCityFilter').addEventListener('change', renderDiscoverDoctors);
  $('discoverMaxFee').addEventListener('input', renderDiscoverDoctors);
  $('diagSearch').addEventListener('input', renderDiagnostics);
  $('diagCategoryFilter').addEventListener('change', renderDiagnostics);
  $('compareTestSelect').addEventListener('change', renderCompareTests);
  $('aiSearchForm').addEventListener('submit', function (e) { e.preventDefault(); runAiSearch($('aiQuery').value); });
  $('compareClearBtn').addEventListener('click', function () { state.compareList = []; renderCompare(); });
  $('hospitalReviewForm').addEventListener('submit', function (e) { e.preventDefault(); submitReview('HOSPITAL', state.selectedHospitalId, $('hospitalReviewRating'), $('hospitalReviewComment'), $('hospitalReviewError'), loadHospitalDetail); });
  $('doctorReviewForm').addEventListener('submit', function (e) { e.preventDefault(); submitReview('DOCTOR', state.selectedDoctorProfileId, $('doctorReviewRating'), $('doctorReviewComment'), $('doctorReviewError'), loadDoctorProfile); });
  $('bookingDate').addEventListener('change', function () { loadDoctorSlotDocs().then(renderSlots); });
  $('cancelBookingBtn').addEventListener('click', function () { $('bookingPanel').hidden = true; });
  $('confirmBookingBtn').addEventListener('click', function () {
    var err = $('bookingError'); err.hidden = true;
    if (!fb) { err.textContent = 'Firebase is not configured — booking is unavailable.'; err.hidden = false; return; }
    if (!state.selectedDoctor) { err.textContent = 'Please choose a doctor first.'; err.hidden = false; return; }
    if (!state.selectedSlot) { err.textContent = 'Please choose a time slot.'; err.hidden = false; return; }
    var doctor = state.selectedDoctor;
    var dateVal = $('bookingDate').value;
    var timeVal = state.selectedSlot;
    var payload = { doctorId: doctor.id, doctorName: doctor.fullName, specialization: specName(doctor.specializationId), patientId: state.user.uid, patientName: state.user.fullName, date: dateVal, time: timeVal, type: $('bookingType').value, reason: $('bookingReason').value.trim(), status: 'PENDING', createdAt: new Date().toISOString() };
    var dh = affiliationsFor(doctor.id)[0];
    payload.hospitalId = dh ? dh.hospitalId : null;
    payload.slotId = null;
    var slotDoc = null;
    state.slotDocs.forEach(function (sd) { if (sd.startTime === timeVal && sd.slotDate === dateVal) slotDoc = sd; });
    if (slotDoc) payload.slotId = slotDoc.id;
    // Fast path (client-side): the transaction below is the authority.
    var already = state.appointments.some(function (a) { return a.doctorId === payload.doctorId && a.date === payload.date && a.time === payload.time && a.status !== 'CANCELLED'; });
    if (already) { err.textContent = 'That slot is already booked for this doctor. Please choose another slot.'; err.hidden = false; renderSlots(); return; }
    var apptsRef = fb.collection(fb.db, 'appointments');
    // Transactional booking. The slot claim IS the double-booking lock:
    // when a slot doc exists for this doctor/date/time, the transaction
    // reads it, requires AVAILABLE, and marks it BOOKED (naming the
    // caller as bookedBy) in the same transaction that creates the
    // appointment. Two concurrent claims contend and only one wins;
    // the loser sees BOOKED and gets SLOT_TAKEN. The transaction
    // deliberately does NOT query appointments: that would read other
    // patients' appointments, which the Firestore rules rightly forbid.
    // For a doctor with no slot doc (unaffiliated — schedule not yet
    // linked), there is no slot lock; booking then relies on the
    // client-side fast path above plus the doctor confirming, exactly
    // as before Phase 3.
    fb.runTransaction(fb.db, function (tx) {
      if (slotDoc) {
        var slotRef = fb.doc(fb.db, 'appointmentSlots', slotDoc.id);
        return tx.get(slotRef).then(function (s) {
          if (!s.exists() || s.data().status !== 'AVAILABLE') throw new Error('SLOT_TAKEN');
          tx.update(slotRef, { status: 'BOOKED', bookedBy: state.user.uid, bookedAt: new Date().toISOString() });
          tx.set(fb.doc(apptsRef), payload);
        });
      }
      tx.set(fb.doc(apptsRef), payload);
      return Promise.resolve();
    }).then(function () {
      return addNotification(doctor.id, 'New appointment request', state.user.fullName + ' requested ' + payload.date + ' at ' + payload.time + '.');
    }).then(function () { showAlert('Appointment requested. The doctor will confirm it, and you will be notified.', 'success'); $('bookingPanel').hidden = true; loadBooking(); })
      .catch(function (e2) {
        if (e2 && e2.message === 'SLOT_TAKEN') { err.textContent = 'That slot is already booked for this doctor. Please choose another slot.'; err.hidden = false; renderSlots(); return; }
        if (e2 && (e2.code === 'permission-denied' || (e2.message && e2.message.indexOf('permission-denied') !== -1) || (e2.message && e2.message.indexOf('Missing or insufficient permissions') !== -1))) {
          // The amended Firestore rules allow the slot-claim transaction,
          // but until they are published the live rules may still deny
          // it, so fall back to the previous booking path rather than
          // blocking the patient. See docs/CAREBRIDGE_MIGRATION_PLAN.md.
          fallbackBooking(payload, err);
          return;
        }
        err.textContent = e2.message; err.hidden = false;
      });
  });
  /* Previous booking path, kept as the fallback while the amended
   * Firestore rules (patient slot claim) are not yet published. */
  function fallbackBooking(payload, errEl) {
    fb.addDoc(fb.collection(fb.db, 'appointments'), payload).then(function () {
      return addNotification(state.selectedDoctor.id, 'New appointment request', state.user.fullName + ' requested ' + payload.date + ' at ' + payload.time + '.');
    }).then(function () { showAlert('Appointment requested. The doctor will confirm it, and you will be notified.', 'success'); $('bookingPanel').hidden = true; loadBooking(); })
      .catch(function (e2) { errEl.textContent = e2.message; errEl.hidden = false; });
  }
  $('profilePhotoInput').addEventListener('change', function () { handlePhotoFile(this.files[0]); });
  $('profileForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = { fullName: this.fullName.value.trim(), dateOfBirth: this.dateOfBirth.value, phone: this.phone.value.trim(), address: this.address.value.trim(), emergencyContact: this.emergencyContact.value.trim(), bloodGroup: this.bloodGroup.value, allergies: this.allergies.value.trim(), conditions: this.conditions.value.trim() };
    state.localProfile = Object.assign({}, state.localProfile, payload);
    if (state.user) state.user.fullName = payload.fullName || state.user.fullName;
    renderNav();
    if (fb && state.user) {
      fb.updateDoc(fb.doc(fb.db, 'users', state.user.uid), payload).then(function () { showAlert('Profile updated.', 'success'); }).catch(function (err) { showAlert('Profile saved in this browser session only — ' + err.message, 'error'); });
    } else {
      try { sessionStorage.setItem('meditrack-local-profile', JSON.stringify(state.localProfile)); } catch (err) {}
      showAlert('Profile updated for this browser session. It is not saved to a server yet — Firebase is not configured.', 'info');
    }
  });
  /* ---------- Hospital admin forms (Phase 5) ---------- */
  /* Hospital profile + schedules + diagnostic services are Firestore
   * direct (rules allow the owning hospital admin). Affiliations go
   * through the API (see submitAffiliation). */
  $('hospitalProfileForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('hospitalProfileError'); err.hidden = true;
    var hospitalId = state.myHospital && state.myHospital.id;
    if (!fb || !hospitalId) { err.textContent = 'Your hospital record could not be found. Ask a platform admin to check the hospital linked to your account.'; err.hidden = false; return; }
    var name = $('hpName').value.trim();
    if (!name) { err.textContent = 'Hospital name is required.'; err.hidden = false; return; }
    var bedCount = $('hpBedCount').value === '' ? null : Number($('hpBedCount').value);
    if (bedCount != null && (isNaN(bedCount) || bedCount < 0)) { err.textContent = 'Bed count must be 0 or more.'; err.hidden = false; return; }
    fb.updateDoc(fb.doc(fb.db, 'hospitals', hospitalId), {
      name: name, address: $('hpAddress').value.trim(), city: $('hpCity').value.trim(),
      phone: $('hpPhone').value.trim(), email: $('hpEmail').value.trim(), website: $('hpWebsite').value.trim(),
      description: $('hpDescription').value.trim(), bedCount: bedCount, emergency: $('hpEmergency').checked
    }).then(function () { showAlert('Hospital profile updated.', 'success'); loadHospitalAdminDashboard(); })
      .catch(function (err2) { err.textContent = err2.message; err.hidden = false; });
  });
  $('affiliationForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var typedId = $('affDoctorId').value.trim();
    var doctorId = typedId || $('affDoctorSelect').value;
    var feeVal = $('affFee').value === '' ? null : Number($('affFee').value);
    if (feeVal != null && (isNaN(feeVal) || feeVal < 0)) { var e2 = $('affiliationError'); e2.textContent = 'Enter a fee of ৳0 or more, or leave it blank for "Fee on request".'; e2.hidden = false; return; }
    submitAffiliation(doctorId, feeVal);
  });
  $('scheduleForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('scheduleError'); err.hidden = true;
    if (!fb) { err.textContent = 'Firebase is not configured — schedules cannot be saved.'; err.hidden = false; return; }
    var dhId = $('schedAffiliation').value;
    var weekday = Number($('schedWeekday').value);
    var start = $('schedStart').value, end = $('schedEnd').value;
    var duration = Number($('schedDuration').value) || 30;
    if (!dhId) { err.textContent = 'Add a doctor to your hospital before adding a schedule.'; err.hidden = false; return; }
    if (!start || !end || start >= end) { err.textContent = 'End time must be after start time.'; err.hidden = false; return; }
    if (duration < 5 || duration > 240) { err.textContent = 'Slot length must be between 5 and 240 minutes.'; err.hidden = false; return; }
    fb.addDoc(fb.collection(fb.db, 'schedules'), { doctorHospitalId: dhId, weekday: weekday, startTime: start, endTime: end, slotDurationMin: duration, active: true, createdAt: new Date().toISOString() })
      .then(function () { showAlert('Schedule added.', 'success'); loadHospitalAdminDashboard(); })
      .catch(function (err2) { err.textContent = err2.message; err.hidden = false; });
  });
  $('diagServiceForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('dsError'); err.hidden = true;
    if (!fb) { err.textContent = 'Firebase is not configured — diagnostic services cannot be saved.'; err.hidden = false; return; }
    var centreId = $('dsCentre').value, testId = $('dsTest').value;
    var price = $('dsPrice').value === '' ? null : Number($('dsPrice').value);
    var discount = $('dsDiscount').value === '' ? null : Number($('dsDiscount').value);
    if (!centreId || !testId) { err.textContent = 'Choose a diagnostic centre and a test first.'; err.hidden = false; return; }
    if (price == null || isNaN(price) || price < 0) { err.textContent = 'Enter a price of ৳0 or more.'; err.hidden = false; return; }
    if (discount != null && (isNaN(discount) || discount < 0)) { err.textContent = 'Discount price must be ৳0 or more.'; err.hidden = false; return; }
    var existing = state.myServices.find(function (s) { return s.diagnosticCentreId === centreId && s.diagnosticTestId === testId; });
    var payload = { diagnosticCentreId: centreId, diagnosticTestId: testId, price: price, discountPrice: discount, available: $('dsAvailable').checked };
    var done = function () { showAlert('Priced test saved.', 'success'); loadHospitalAdminDashboard(); };
    var failed = function (err2) { err.textContent = err2.message; err.hidden = false; };
    if (existing) fb.updateDoc(fb.doc(fb.db, 'diagnosticServices', existing.id), payload).then(done).catch(failed);
    else fb.addDoc(fb.collection(fb.db, 'diagnosticServices'), payload).then(done).catch(failed);
  });
  $('rxAddItem').addEventListener('click', addRxItem);
  $('prescriptionForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!fb) { var xe0 = $('rxError'); xe0.textContent = 'Firebase is not configured — prescriptions cannot be issued.'; xe0.hidden = false; return; }
    var items = Array.prototype.map.call(document.querySelectorAll('.rx-item'), function (row) {
      return { medication: row.querySelector('[name="medication"]').value.trim(), dosage: row.querySelector('[name="dosage"]').value.trim(), frequency: row.querySelector('[name="frequency"]').value.trim(), duration: row.querySelector('[name="duration"]').value.trim() };
    }).filter(function (it) { return it.medication; });
    if (!items.length) { var xe = $('rxError'); xe.textContent = 'Add at least one medicine.'; xe.hidden = false; return; }
    var patientSel = this.patientId.options[this.patientId.selectedIndex];
    var payload = { patientId: this.patientId.value, patientName: patientSel ? patientSel.textContent : '', doctorId: state.user.uid, doctorName: state.user.fullName, date: new Date().toISOString().slice(0, 10), items: items, instructions: this.instructions.value.trim(), followUp: this.followUp.value.trim() };
    fb.addDoc(fb.collection(fb.db, 'prescriptions'), payload).then(function () {
      return addNotification(payload.patientId, 'New prescription', state.user.fullName + ' issued a new prescription.');
    }).then(function () { showAlert('Prescription issued. The patient has been notified.', 'success'); loadPrescriptions(); }).catch(function (err) { var re = $('rxError'); re.textContent = err.message; re.hidden = false; });
  });
  $('labUploadForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var file = this.file.files[0]; var le = $('labError'); le.hidden = true;
    if (!file) { le.textContent = 'Please choose a file to upload.'; le.hidden = false; return; }
    var okTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    if (okTypes.indexOf(file.type) === -1 && !/\.(pdf|jpe?g|png)$/i.test(file.name)) { le.textContent = 'Only PDF, JPG, JPEG, and PNG files are allowed.'; le.hidden = false; return; }
    if (file.size > 10 * 1024 * 1024) { le.textContent = 'File is larger than the 10 MB limit.'; le.hidden = false; return; }
    if (!fb) { le.textContent = 'Firebase is not configured — lab reports cannot be uploaded yet.'; le.hidden = false; return; }
    var meta = { testName: this.testName.value.trim(), category: this.category.value, testDate: this.testDate.value, fileName: file.name, patientId: state.user.uid, status: 'READY', createdAt: new Date().toISOString() };
    var storageRef = fb.ref(fb.storage, 'lab-reports/' + state.user.uid + '/' + Date.now() + '-' + file.name);
    fb.uploadBytes(storageRef, file).then(function () { return fb.addDoc(fb.collection(fb.db, 'labReports'), meta); })
      .then(function () { showAlert('Lab report uploaded.', 'success'); loadLab(); }).catch(function (err) { le.textContent = err.message; le.hidden = false; });
  });
  $('markAllReadBtn').addEventListener('click', function () {
    state.notifications.forEach(function (n) { n.read = true; });
    if (fb) {
      Promise.all(state.notifications.map(function (n) { return fb.updateDoc(fb.doc(fb.db, 'notifications', n.id), { read: true }).catch(function () {}); })).then(function () { loadNotifications(); });
    } else loadNotifications();
    showAlert('All notifications marked as read.', 'success');
  });
  $('doctorPatientSearch').addEventListener('input', function () {
    var q = this.value.toLowerCase();
    var list = state.patients.filter(function (p) { return (p.fullName || '').toLowerCase().indexOf(q) !== -1; });
    $('doctorPatientResults').innerHTML = list.length ? list.map(function (p) { return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong><br><span class="muted">' + esc(p.bloodGroup || '') + '</span></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>'; }).join('') : emptyList('No patients match that search.');
  });
  $('doctorPatientsSearch').addEventListener('input', function () {
    var q = this.value.toLowerCase();
    var list = state.patients.filter(function (p) { return (p.fullName || '').toLowerCase().indexOf(q) !== -1; });
    $('doctorPatientsList').innerHTML = list.length ? list.map(function (p) { return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>'; }).join('') : emptyList('No patients match that search.');
  });
  $('consultNoteForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var notes = this.notes.value.trim(); if (!notes || !fb) return;
    fb.addDoc(fb.collection(fb.db, 'medicalRecords'), { patientId: state.selectedPatientId, title: 'Consultation note', notes: notes, author: state.user.fullName, date: new Date().toISOString().slice(0, 10), createdAt: new Date().toISOString() })
      .then(function () { showAlert('Consultation note saved.', 'success'); e.target.reset(); viewPatientRecord(state.selectedPatientId); }).catch(function (err) { showAlert(err.message, 'error'); });
  });
  $('notifBtn').addEventListener('click', function () { $('notifDrawer').hidden = false; loadNotifications(); });
  $('notifClose').addEventListener('click', function () { $('notifDrawer').hidden = true; });
  $('notifViewAll').addEventListener('click', function () { $('notifDrawer').hidden = true; go('#notifications'); });

  /* ---------- Boot ---------- */
  applyTheme(currentTheme());
  try {
    var savedPhoto = sessionStorage.getItem('meditrack-local-photo');
    if (savedPhoto) setAvatars(savedPhoto);
    var savedProfile = sessionStorage.getItem('meditrack-local-profile');
    if (savedProfile) state.localProfile = JSON.parse(savedProfile);
  } catch (err) {}
  $('firebaseSetupBanner').hidden = FIREBASE_READY;
  window.addEventListener('hashchange', route);
  if (FIREBASE_READY) {
    loadFirebase().then(function (loaded) {
      if (!loaded) { route(); return; }
      fb.onAuth(fb.auth, function (firebaseUser) {
        if (!firebaseUser) { state.user = null; state.profile = null; route(); return; }
        fb.getDoc(fb.doc(fb.db, 'users', firebaseUser.uid)).then(function (snap) {
          var profile = snap.exists() ? snap.data() : {};
          state.user = { uid: firebaseUser.uid, email: firebaseUser.email, fullName: profile.fullName || firebaseUser.displayName || firebaseUser.email, role: profile.role || 'PATIENT', photoURL: profile.photoURL || firebaseUser.photoURL || '' };
          state.profile = profile;
          route();
        }).catch(function () { route(); });
      });
    });
  }
  route();
})();
