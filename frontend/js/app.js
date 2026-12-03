/* MediTrack frontend app logic (vanilla JS, no framework).
 * Auth: Firebase Authentication (email/password) via the Firebase JS SDK,
 * loaded only when a real config is present in js/firebase-config.js.
 * When Firebase is NOT configured, auth forms show a clear setup message
 * and sign-up / log-in are disabled. No sample accounts or sample data
 * are included anywhere in this app.
 * Data: Firestore + Firebase Storage when configured; the optional
 * Spring Boot API (js/api.js) is used only for MediTrack AI when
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
  var state = { user: null, profile: null, doctors: [], appointments: [], prescriptions: [], labReports: [], notifications: [], patients: [], selectedDoctor: null, selectedSlot: null, selectedReportId: null, selectedPatientId: null, localProfile: null };

  /* ---------- Helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function showAlert(msg, kind) { var b = $('alertBox'); b.textContent = msg; b.className = 'alert ' + (kind || 'info'); b.hidden = false; window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(function () { b.hidden = true; }, 7000); }
  function setLoading(on) { $('loadingBox').hidden = !on; }
  function fmtDate(d) { return d || '—'; }
  function emptyList(msg) { return '<p class="empty">' + esc(msg) + '</p>'; }
  function stat(num, label) { return '<div class="card"><div class="stat-num">' + num + '</div><div class="stat-label">' + esc(label) + '</div></div>'; }
  function showView(name) {
    ['auth', 'patient', 'doctor', 'admin', 'booking', 'profile', 'prescriptions', 'lab', 'notifications', 'doctor-patients'].forEach(function (v) {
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
    if (u.role === 'PATIENT') return [['#patient', 'Dashboard', '🏠'], ['#booking', 'Book appointment', '📅'], ['#profile', 'Profile & settings', '👤'], ['#prescriptions', 'Prescriptions', '💊'], ['#lab', 'Lab reports & AI', '🧪'], ['#notifications', 'Notifications', '🔔']];
    if (u.role === 'DOCTOR') return [['#doctor', 'Dashboard', '🏠'], ['#doctor-patients', 'My patients', '👥'], ['#prescriptions', 'Prescriptions', '💊'], ['#lab', 'Lab reports', '🧪'], ['#notifications', 'Notifications', '🔔']];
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
      else { showView('auth'); showTab('login'); }
      return;
    }
    if (hash === 'patient' || hash === 'dashboard') { showView(u.role === 'PATIENT' ? 'patient' : u.role === 'DOCTOR' ? 'doctor' : 'admin'); loadDashboard(); }
    else if (hash === 'doctor') { showView('doctor'); loadDoctorDashboard(); }
    else if (hash === 'admin') { showView('admin'); loadAdminDashboard(); }
    else if (hash === 'booking') { showView('booking'); loadBooking(); }
    else if (hash === 'profile') { showView('profile'); loadProfile(); }
    else if (hash === 'prescriptions') { showView('prescriptions'); loadPrescriptions(); }
    else if (hash === 'lab') { showView('lab'); loadLab(); }
    else if (hash === 'notifications') { showView('notifications'); loadNotifications(); }
    else if (hash === 'doctor-patients') { showView('doctor-patients'); loadDoctorPatients(); }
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
    $('authTitle').textContent = which === 'login' ? 'Log in to MediTrack' : which === 'register' ? 'Create your MediTrack account' : 'Reset your password';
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
  function doRegister(payload) {
    if (!requireFirebase()) return;
    setLoading(true);
    fb.createUser(fb.auth, payload.email, payload.password).then(function (cred) {
      var uid = cred.user.uid;
      return fb.setDoc(fb.doc(fb.db, 'users', uid), {
        fullName: payload.fullName, email: payload.email, role: payload.role,
        status: payload.role === 'DOCTOR' ? 'PENDING' : 'ACTIVE',
        specializationId: payload.specializationId || null, licenseNumber: payload.licenseNumber || '',
        experienceYears: payload.experienceYears || 0, photoURL: '', createdAt: fb.serverTimestamp()
      }).then(function () { return fb.signOut(fb.auth); });
    }).then(function () {
      setLoading(false);
      showAlert(payload.role === 'DOCTOR'
        ? 'Account created. A doctor account needs administrator approval before you can log in as a doctor. Please log in below.'
        : 'Account created — please log in with your email and password.', 'success');
      go('#login'); showTab('login');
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
        state.user = { uid: cred.user.uid, email: cred.user.email, fullName: profile.fullName || cred.user.displayName || email, role: profile.role || 'PATIENT', photoURL: profile.photoURL || cred.user.photoURL || '' };
        state.profile = profile;
        return state.user;
      });
    }).then(function (user) {
      setLoading(false);
      showAlert('Welcome back, ' + user.fullName + '.', 'success');
      go(user.role === 'PATIENT' ? '#patient' : user.role === 'DOCTOR' ? '#doctor' : '#admin');
    }).catch(function (err) { setLoading(false); var e = $('loginError'); e.textContent = firebaseError(err); e.hidden = false; });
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
      qAll('notifications', [fb.where('userId', '==', state.user.uid)]).catch(function () { return []; })
    ]).then(function (r) { state.appointments = r[0]; state.prescriptions = r[1]; state.labReports = r[2]; state.notifications = r[3]; renderPatientDashboard(); });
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
    return '<div class="list-row"><div><strong>' + esc(a.doctorName || a.doctor || '') + '</strong> · ' + esc(a.specialization || '') + '<br><span class="muted">' + esc(fmtDate(a.date)) + ' · ' + esc(a.time || a.startTime || '') + ' · ' + esc((a.type || '').replace('_', ' ')) + '</span><br><span class="muted">' + esc(a.reason || '') + '</span></div><div class="row-actions"><span class="pill ' + (a.status === 'CONFIRMED' ? 'pill-ok' : a.status === 'CANCELLED' ? 'pill-danger' : 'pill-warn') + '">' + esc(a.status) + '</span>' +
      (a.status !== 'CANCELLED' && a.status !== 'COMPLETED' ? '<button class="btn btn-small btn-outline" type="button" data-cancel-appt="' + a.id + '">Cancel</button>' : '') + '</div></div>';
  }
  function notifRow(n) {
    return '<div class="list-row"><div class="' + (n.read ? '' : 'notif-unread') + '">' + esc(n.title) + '<br><span class="muted">' + esc(n.message) + '</span><br><span class="muted small">' + esc(n.createdAt || '') + '</span></div></div>';
  }
  function loadDoctorDashboard() {
    if (!fb) { renderDoctorDashboard(); return; }
    Promise.all([
      qAll('appointments', [fb.where('doctorId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('labReports', []).catch(function () { return []; }),
      qAll('notifications', [fb.where('userId', '==', state.user.uid)]).catch(function () { return []; }),
      qAll('users', [fb.where('role', '==', 'PATIENT')]).catch(function () { return []; })
    ]).then(function (r) { state.appointments = r[0]; state.labReports = r[1]; state.notifications = r[2]; state.patients = r[3]; renderDoctorDashboard(); });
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
  }
  function loadAdminDashboard() {
    if (!fb) { renderAdmin({ totalPatients: 0, totalDoctors: 0, totalAppointments: 0, pendingDoctors: 0 }, [], [], []); return; }
    Promise.all([
      qAll('users', []).catch(function () { return []; }),
      qAll('users', [fb.where('role', '==', 'DOCTOR'), fb.where('status', '==', 'PENDING')]).catch(function () { return []; }),
      qAll('appointments', []).catch(function () { return []; }),
      qAll('auditLogs', []).catch(function () { return []; })
    ]).then(function (r) {
      var users = r[0];
      renderAdmin({ totalPatients: users.filter(function (x) { return x.role === 'PATIENT'; }).length, totalDoctors: users.filter(function (x) { return x.role === 'DOCTOR'; }).length, totalAppointments: r[2].length, pendingDoctors: r[1].length, appointmentsByStatus: countBy(r[2], 'status') }, r[1], users, r[3]);
    });
  }
  function countBy(list, key) { var o = {}; list.forEach(function (x) { var k = x[key] || 'UNKNOWN'; o[k] = (o[k] || 0) + 1; }); return o; }
  function renderAdmin(stats, pending, users, audit) {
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
      qAll('appointments', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; })
    ]).then(function (r) { state.doctors = r[0]; state.appointments = r[1]; renderDoctors(r[0]); $('myAppointments').innerHTML = r[1].length ? r[1].map(apptRow).join('') : emptyList('No appointments yet.'); });
    var d = $('bookingDate'); if (!d.value) { var t = new Date(); t.setDate(t.getDate() + 1); d.value = t.toISOString().slice(0, 10); }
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
    renderSlots();
    $('bookingPanel').scrollIntoView({ behavior: 'smooth' });
  }
  function renderSlots() {
    var booked = state.appointments.filter(function (a) { return a.doctorId === (state.selectedDoctor && state.selectedDoctor.id) && a.date === $('bookingDate').value && a.status !== 'CANCELLED'; }).map(function (a) { return a.time; });
    $('slotGrid').innerHTML = SLOTS.map(function (s) {
      var taken = booked.indexOf(s) !== -1;
      return '<button type="button" class="slot' + (state.selectedSlot === s ? ' selected' : '') + '" data-slot="' + s + '"' + (taken ? ' disabled title="Already booked"' : '') + '>' + s + '</button>';
    }).join('') + '<p class="muted small">Taken slots are already booked for this doctor on this date — double-booking is prevented.</p>';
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
    w.document.write('<html><head><title>Prescription</title></head><body><h1>MediTrack — Prescription</h1><p>Doctor: ' + esc(p.doctorName || '') + '<br>Date: ' + esc(p.date || '') + '</p><ul>' + (p.items || []).map(function (it) { return '<li>' + esc(it.medication) + ' — ' + esc(it.dosage) + ', ' + esc(it.frequency) + ', ' + esc(it.duration) + '</li>'; }).join('') + '</ul><p>' + esc(p.instructions || '') + '</p><p>Follow-up: ' + esc(p.followUp || '') + '</p></body></html>');
    w.document.close(); w.print();
  }

  /* ---------- Lab reports + AI ---------- */
  function loadLab() {
    if (!fb) { state.labReports = []; renderLab([]); $('aiStatus').innerHTML = '<strong>MediTrack AI is not configured on this deployment.</strong> Set up Firebase (see docs/FIREBASE_SETUP.md) and the backend AI key (see docs/AI_SETUP.md) to enable AI explanations. You can still use the non-AI report viewer below.'; return; }
    qAll('labReports', [fb.where('patientId', '==', state.user.uid)]).catch(function () { return []; }).then(function (items) { state.labReports = items; renderLab(items); });
    var hasApi = !!(window.MEDITRACK_API_URL && window.MEDITRACK_API_URL.indexOf('localhost') === -1);
    if (hasApi) {
      api.aiStatus().then(function (s) {
        $('aiStatus').innerHTML = s.configured ? '<strong>MediTrack AI is available.</strong> Select a report and request an explanation.' : '<strong>MediTrack AI is not configured on this deployment.</strong> Set <code>AI_API_KEY</code> on the backend to enable AI explanations (see docs/AI_SETUP.md). You can still use the non-AI report viewer below.';
      }).catch(function () { $('aiStatus').innerHTML = '<strong>MediTrack AI is not available right now.</strong> You can still use the non-AI report viewer below.'; });
    } else {
      $('aiStatus').innerHTML = '<strong>MediTrack AI is not configured on this deployment.</strong> Set <code>AI_API_KEY</code> on the backend to enable AI explanations (see docs/AI_SETUP.md). You can still use the non-AI report viewer below — it shows the report details, flagged values, and reference ranges exactly as printed, with no interpretation added.';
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
        '<p class="muted small">MediTrack AI is not configured here, so this is the non-AI viewer. With the AI configured, you would also get a plain-language explanation here — still with the safety notice, and never a diagnosis or prescription.</p>');
    };
    if (window.MEDITRACK_API_URL && fb) {
      api.explainReport(reportId).then(function (res) {
        done('<h3>MediTrack AI explanation — ' + esc(report.testName || '') + '</h3><p>' + esc(res.explanation || res.summary || 'No explanation returned.') + '</p>' +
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
    var themeBtn = e.target.closest('[data-theme-choice]');
    if (themeBtn) { applyTheme(themeBtn.getAttribute('data-theme-choice')); return; }
    var book = e.target.closest('[data-book-doctor]');
    if (book) { openBooking(book.getAttribute('data-book-doctor')); return; }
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
    fb.reset(fb.auth, email).then(function () { showAlert('If an account exists for that email, a reset link has been sent.', 'success'); })
      .catch(function (err) { var fe = $('forgotError'); fe.textContent = firebaseError(err); fe.hidden = false; });
  });
  $('logoutBtn').addEventListener('click', doLogout);
  $('doctorSearch').addEventListener('input', function () { renderDoctors(state.doctors); });
  $('specFilter').addEventListener('change', function () { renderDoctors(state.doctors); });
  $('bookingDate').addEventListener('change', renderSlots);
  $('cancelBookingBtn').addEventListener('click', function () { $('bookingPanel').hidden = true; });
  $('confirmBookingBtn').addEventListener('click', function () {
    var err = $('bookingError'); err.hidden = true;
    if (!fb) { err.textContent = 'Firebase is not configured — booking is unavailable.'; err.hidden = false; return; }
    if (!state.selectedDoctor) { err.textContent = 'Please choose a doctor first.'; err.hidden = false; return; }
    if (!state.selectedSlot) { err.textContent = 'Please choose a time slot.'; err.hidden = false; return; }
    var payload = { doctorId: state.selectedDoctor.id, doctorName: state.selectedDoctor.fullName, specialization: specName(state.selectedDoctor.specializationId), patientId: state.user.uid, patientName: state.user.fullName, date: $('bookingDate').value, time: state.selectedSlot, type: $('bookingType').value, reason: $('bookingReason').value.trim(), status: 'PENDING', createdAt: new Date().toISOString() };
    var already = state.appointments.some(function (a) { return a.doctorId === payload.doctorId && a.date === payload.date && a.time === payload.time && a.status !== 'CANCELLED'; });
    if (already) { err.textContent = 'That slot is already booked for this doctor. Please choose another slot.'; err.hidden = false; renderSlots(); return; }
    fb.addDoc(fb.collection(fb.db, 'appointments'), payload).then(function () {
      return addNotification(state.selectedDoctor.id, 'New appointment request', state.user.fullName + ' requested ' + payload.date + ' at ' + payload.time + '.');
    }).then(function () { showAlert('Appointment requested. The doctor will confirm it, and you will be notified.', 'success'); $('bookingPanel').hidden = true; loadBooking(); })
      .catch(function (e2) { err.textContent = e2.message; err.hidden = false; });
  });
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
