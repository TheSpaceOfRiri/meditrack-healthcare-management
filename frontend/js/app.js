/* MediTrack frontend app logic (vanilla JS, no framework).
 * - Hash routing: #login, #register, #register-patient, #register-doctor,
 *   #patient, #doctor, #admin, #booking, #profile, #prescriptions, #lab, #notifications
 * - If the backend API is unreachable, the app switches to DEMO_MODE and uses
 *   clearly-labelled fictional demo data (see DEMO object). The "Demo data —
 *   API unreachable" badge is shown, and demo mode never pretends to be live.
 * - All buttons do something: every action either calls the API, changes view,
 *   shows a message, downloads a file, or opens the notification drawer.
 */
(function () {
  'use strict';
  var api = window.MediTrackApi;
  var DEMO_MODE = false;
  var state = { user: api.getUser(), doctors: [], appointments: [], prescriptions: [], labReports: [], notifications: [], selectedDoctor: null, selectedSlot: null, selectedReportId: null, selectedPatientId: null };

  /* ---------- Fictional demo data (labelled as such in the UI) ---------- */
  var DEMO = {
    users: [
      { id: 1, fullName: 'Tanvir Ahmed', email: 'patient@meditrack.example', role: 'PATIENT', password: 'Patient@123' },
      { id: 2, fullName: 'Dr. Ayesha Rahman', email: 'doctor@meditrack.example', role: 'DOCTOR', password: 'Doctor@123' },
      { id: 3, fullName: 'MediTrack Admin', email: 'admin@meditrack.example', role: 'ADMIN', password: 'Admin@123' }
    ],
    specializations: [
      { id: 1, name: 'Cardiology' }, { id: 2, name: 'General Medicine' }, { id: 3, name: 'Paediatrics' },
      { id: 4, name: 'Dermatology' }, { id: 5, name: 'Orthopaedics' }, { id: 6, name: 'Gynaecology' }
    ],
    doctors: [
      { id: 1, fullName: 'Dr. Ayesha Rahman', specialization: 'Cardiology', specializationId: 1, experienceYears: 12, consultationFee: 1200, rating: 4.9, bio: 'Consultant cardiologist. Heart health, hypertension, and preventive cardiology.', availableModes: ['IN_PERSON', 'ONLINE'] },
      { id: 2, fullName: 'Dr. Kamal Hossain', specialization: 'General Medicine', specializationId: 2, experienceYears: 9, consultationFee: 800, rating: 4.8, bio: 'General physician for everyday illness, diabetes, and thyroid care.', availableModes: ['IN_PERSON', 'ONLINE'] },
      { id: 3, fullName: 'Dr. Nusrat Jahan', specialization: 'Paediatrics', specializationId: 3, experienceYears: 8, consultationFee: 900, rating: 4.9, bio: 'Child health, vaccinations, and growth monitoring.', availableModes: ['IN_PERSON'] },
      { id: 4, fullName: 'Dr. Farhana Sultana', specialization: 'Dermatology', specializationId: 4, experienceYears: 7, consultationFee: 1000, rating: 4.7, bio: 'Skin, hair, and allergy care.', availableModes: ['IN_PERSON', 'ONLINE'] },
      { id: 5, fullName: 'Dr. Imran Chowdhury', specialization: 'Orthopaedics', specializationId: 5, experienceYears: 11, consultationFee: 1100, rating: 4.8, bio: 'Bone, joint, and sports-injury care.', availableModes: ['IN_PERSON'] },
      { id: 6, fullName: 'Dr. Sabrina Akter', specialization: 'Gynaecology', specializationId: 6, experienceYears: 10, consultationFee: 1100, rating: 4.9, bio: "Women's health and prenatal care.", availableModes: ['IN_PERSON', 'ONLINE'] }
    ],
    appointments: [
      { id: 1, doctorName: 'Dr. Ayesha Rahman', specialization: 'Cardiology', date: '2026-12-02', time: '10:30', type: 'IN_PERSON', status: 'CONFIRMED', reason: 'Follow-up — blood pressure review', patientName: 'Tanvir Ahmed' },
      { id: 2, doctorName: 'Dr. Kamal Hossain', specialization: 'General Medicine', date: '2026-12-05', time: '16:00', type: 'ONLINE', status: 'PENDING', reason: 'Fever for 3 days', patientName: 'Tanvir Ahmed' },
      { id: 3, doctorName: 'Dr. Ayesha Rahman', specialization: 'Cardiology', date: '2026-11-20', time: '11:00', type: 'IN_PERSON', status: 'COMPLETED', reason: 'Chest discomfort — check-up', patientName: 'Tanvir Ahmed' }
    ],
    prescriptions: [
      { id: 1, doctorName: 'Dr. Ayesha Rahman', date: '2026-11-20', items: [{ medication: 'Amlodipine', dosage: '5 mg', frequency: 'Once daily', duration: '30 days' }, { medication: 'Atorvastatin', dosage: '10 mg', frequency: 'Once daily at night', duration: '30 days' }], instructions: 'Take after meals. Monitor blood pressure weekly.', followUp: 'Review in 2 weeks with a fresh BP log.' }
    ],
    labReports: [
      { id: 1, testName: 'Complete Blood Count (CBC)', category: 'Blood Test', testDate: '2026-11-24', fileName: 'cbc-report.pdf', status: 'READY', flagged: [{ test: 'Haemoglobin', value: '13.8 g/dL', range: '13.0–17.0 g/dL', flag: 'Normal' }, { test: 'White blood cells', value: '7.2 ×10⁹/L', range: '4.0–11.0 ×10⁹/L', flag: 'Normal' }] },
      { id: 2, testName: 'HbA1c (Diabetes)', category: 'Diabetes', testDate: '2026-11-18', fileName: 'hba1c-report.pdf', status: 'READY', flagged: [{ test: 'HbA1c', value: '5.6%', range: 'Below 5.7% (non-diabetic)', flag: 'Normal' }] }
    ],
    notifications: [
      { id: 1, title: 'Appointment confirmed', message: 'Your appointment with Dr. Ayesha Rahman on 2 Dec 2026, 10:30 AM is confirmed.', read: false, createdAt: '2026-12-01 09:15' },
      { id: 2, title: 'New prescription', message: 'Dr. Ayesha Rahman issued a new prescription on 20 Nov 2026.', read: false, createdAt: '2026-11-20 12:05' },
      { id: 3, title: 'Lab report uploaded', message: 'Your CBC report was uploaded successfully.', read: true, createdAt: '2026-11-24 15:40' }
    ],
    emr: [
      { date: '2026-11-20', author: 'Dr. Ayesha Rahman', title: 'Consultation — Cardiology', notes: 'Blood pressure 138/86. No chest pain at rest. Continue current medication; review in 2 weeks.' },
      { date: '2026-10-05', author: 'Dr. Kamal Hossain', title: 'Consultation — General Medicine', notes: 'Seasonal flu symptoms resolved. Advised rest and fluids.' }
    ],
    patients: [
      { id: 1, fullName: 'Tanvir Ahmed', age: 34, bloodGroup: 'O+', allergies: 'Penicillin', conditions: 'Hypertension' },
      { id: 4, fullName: 'Rina Begum', age: 41, bloodGroup: 'A+', allergies: 'None known', conditions: 'Type 2 diabetes' },
      { id: 5, fullName: 'Sakib Hasan', age: 27, bloodGroup: 'B+', allergies: 'Peanuts', conditions: 'Asthma' }
    ]
  };
  var SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '15:00', '15:30', '16:00', '16:30', '17:00'];

  /* ---------- Helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function showAlert(msg, kind) { var b = $('alertBox'); b.textContent = msg; b.className = 'alert ' + (kind || 'info'); b.hidden = false; window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(function () { b.hidden = true; }, 6000); }
  function setLoading(on) { $('loadingBox').hidden = !on; }
  function showView(name) {
    ['auth', 'patient', 'doctor', 'admin', 'booking', 'profile', 'prescriptions', 'lab', 'notifications', 'doctor-patients'].forEach(function (v) {
      var el = $('view-' + v); if (el) el.hidden = (v !== name);
    });
    renderNav();
  }
  function fmtDate(d) { return d || '—'; }
  function emptyList(msg) { return '<p class="empty">' + esc(msg) + '</p>'; }

  /* Safe API wrapper: on network failure, switch to demo mode once. */
  function safe(promise, demoValue) {
    return promise.catch(function (err) {
      if (!DEMO_MODE && (err instanceof TypeError || (err && err.status === undefined))) {
        DEMO_MODE = true;
        $('demoBadge').hidden = false;
        showAlert('The backend API is unreachable, so this demo is running on clearly-labelled fictional demo data. Connect the backend to use live data.', 'info');
      }
      if (DEMO_MODE) return demoValue;
      throw err;
    });
  }

  /* ---------- Navigation ---------- */
  function renderNav() {
    var nav = $('appNav'); var u = state.user;
    var links = [];
    if (!u) { links = [['#login', 'Log in'], ['#register', 'Register']]; }
    else if (u.role === 'PATIENT') { links = [['#patient', 'Dashboard'], ['#booking', 'Book appointment'], ['#profile', 'Profile & records'], ['#prescriptions', 'Prescriptions'], ['#lab', 'Lab reports & AI'], ['#notifications', 'Notifications']]; }
    else if (u.role === 'DOCTOR') { links = [['#doctor', 'Dashboard'], ['#doctor-patients', 'My patients'], ['#prescriptions', 'Prescriptions'], ['#lab', 'Lab reports'], ['#notifications', 'Notifications']]; }
    else if (u.role === 'ADMIN') { links = [['#admin', 'Dashboard'], ['#notifications', 'Notifications']]; }
    nav.innerHTML = links.map(function (l) { return '<a href="app.html' + l[0] + '">' + esc(l[1]) + '</a>'; }).join('');
    $('userChip').hidden = !u;
    $('logoutBtn').hidden = !u;
    if (u) $('userChip').textContent = u.fullName + ' · ' + u.role.charAt(0) + u.role.slice(1).toLowerCase();
    updateNotifBadge();
  }
  function updateNotifBadge() {
    var unread = state.notifications.filter(function (n) { return !n.read; }).length;
    $('notifCount').textContent = unread;
    $('notifCount').style.display = unread ? '' : 'none';
  }

  /* ---------- Routing ---------- */
  function route() {
    var hash = (location.hash || '#login').replace('#', '');
    var u = state.user;
    if (!u) {
      if (hash === 'register' || hash === 'register-patient' || hash === 'register-doctor') { showView('auth'); showTab('register', hash === 'register-doctor'); }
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
  function go(hash) { location.hash = hash; }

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
      DEMO.specializations.forEach(function (s) { var o = document.createElement('option'); o.value = s.id; o.textContent = s.name; $('registerSpec').appendChild(o); });
    }
  }
  function doLogin(email, password) {
    setLoading(true);
    var attempt = api.login(email, password).then(function (res) {
      api.setToken(res.token); api.setUser(res.user); state.user = res.user; DEMO_MODE = false;
      return res.user;
    }).catch(function (err) {
      if (err instanceof TypeError) {
        var demo = DEMO.users.find(function (x) { return x.email === email && x.password === password; });
        if (demo) { DEMO_MODE = true; $('demoBadge').hidden = false; state.user = { id: demo.id, fullName: demo.fullName, email: demo.email, role: demo.role }; api.setUser(state.user); showAlert('Logged in with a fictional demo account (demo mode — the API is unreachable).', 'info'); return state.user; }
        throw new Error('Invalid email or password. (Demo mode: use a demo account from the panel.)');
      }
      throw err;
    });
    return attempt.then(function (user) {
      setLoading(false);
      showAlert('Welcome back, ' + user.fullName + '.', 'success');
      go(user.role === 'PATIENT' ? '#patient' : user.role === 'DOCTOR' ? '#doctor' : '#admin');
    }).catch(function (err) { setLoading(false); var e = $('loginError'); e.textContent = err.message; e.hidden = false; });
  }

  /* ---------- Dashboards ---------- */
  function loadDashboard() { if (state.user.role === 'PATIENT') loadPatientDashboard(); else if (state.user.role === 'DOCTOR') loadDoctorDashboard(); else loadAdminDashboard(); }

  function loadPatientDashboard() {
    if (DEMO_MODE || !api.getToken()) {
      state.appointments = DEMO.appointments; state.prescriptions = DEMO.prescriptions; state.labReports = DEMO.labReports; state.notifications = DEMO.notifications;
      renderPatientDashboard(); return;
    }
    Promise.all([safe(api.myAppointments(), DEMO.appointments), safe(api.myPrescriptions(), DEMO.prescriptions), safe(api.listLabReports(), DEMO.labReports), safe(api.listNotifications(), DEMO.notifications)])
      .then(function (r) { state.appointments = r[0]; state.prescriptions = r[1]; state.labReports = r[2]; state.notifications = r[3]; renderPatientDashboard(); });
  }
  function renderPatientDashboard() {
    $('patientGreeting').textContent = 'Welcome, ' + state.user.fullName.split(' ')[0];
    var upcoming = state.appointments.filter(function (a) { return a.status === 'CONFIRMED' || a.status === 'PENDING'; });
    $('patientStats').innerHTML =
      stat(upcoming.length, 'Upcoming appointments') + stat(state.prescriptions.length, 'Prescriptions') +
      stat(state.labReports.length, 'Lab reports') + stat(state.notifications.filter(function (n) { return !n.read; }).length, 'Unread notifications');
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
  function stat(num, label) { return '<div class="card"><div class="stat-num">' + num + '</div><div class="stat-label">' + esc(label) + '</div></div>'; }
  function apptRow(a) {
    return '<div class="list-row"><div><strong>' + esc(a.doctorName || a.doctor || '') + '</strong> · ' + esc(a.specialization || '') + '<br><span class="muted">' + esc(fmtDate(a.date)) + ' · ' + esc(a.time || a.startTime || '') + ' · ' + esc((a.type || '').replace('_', ' ')) + '</span><br><span class="muted">' + esc(a.reason || '') + '</span></div><div class="row-actions"><span class="pill ' + (a.status === 'CONFIRMED' ? 'pill-ok' : a.status === 'CANCELLED' ? 'pill-danger' : 'pill-warn') + '">' + esc(a.status) + '</span>' +
      (a.status !== 'CANCELLED' && a.status !== 'COMPLETED' ? '<button class="btn btn-small btn-outline" type="button" data-cancel-appt="' + a.id + '">Cancel</button>' : '') + '</div></div>';
  }
  function notifRow(n) {
    return '<div class="list-row"><div class="' + (n.read ? '' : 'notif-unread') + '">' + esc(n.title) + '<br><span class="muted">' + esc(n.message) + '</span><br><span class="muted small">' + esc(n.createdAt || '') + '</span></div></div>';
  }

  function loadDoctorDashboard() {
    if (DEMO_MODE || !api.getToken()) {
      state.appointments = DEMO.appointments; state.labReports = DEMO.labReports; state.notifications = DEMO.notifications; renderDoctorDashboard(); return;
    }
    Promise.all([safe(api.doctorAppointments(), DEMO.appointments), api.listLabReports().catch(function () { return []; }), safe(api.listNotifications(), DEMO.notifications)])
      .then(function (r) { state.appointments = r[0]; state.labReports = r[1]; state.notifications = r[2]; renderDoctorDashboard(); });
  }
  function renderDoctorDashboard() {
    $('doctorGreeting').textContent = 'Welcome, ' + state.user.fullName;
    var today = state.appointments.filter(function (a) { return a.status !== 'CANCELLED'; });
    $('doctorStats').innerHTML = stat(today.length, "Today's appointments") + stat(state.appointments.filter(function (a) { return a.status === 'PENDING'; }).length, 'Pending requests') + stat(DEMO.patients.length, 'My patients') + stat(state.labReports.length, 'Lab reports to review');
    $('doctorToday').innerHTML = today.length ? today.map(function (a) {
      return '<div class="list-row"><div><strong>' + esc(a.patientName || 'Patient') + '</strong><br><span class="muted">' + esc(a.time || '') + ' · ' + esc(a.reason || '') + ' · ' + esc((a.type || '').replace('_', ' ')) + '</span></div><div class="row-actions"><span class="pill ' + (a.status === 'CONFIRMED' ? 'pill-ok' : 'pill-warn') + '">' + esc(a.status) + '</span><button class="btn btn-small" type="button" data-complete-appt="' + a.id + '">Complete</button></div></div>';
    }).join('') : emptyList('No appointments today.');
    $('doctorRequests').innerHTML = state.appointments.filter(function (a) { return a.status === 'PENDING'; }).map(function (a) {
      return '<div class="list-row"><div><strong>' + esc(a.patientName || 'Patient') + '</strong><br><span class="muted">' + esc(fmtDate(a.date)) + ' · ' + esc(a.time || '') + ' · ' + esc(a.reason || '') + '</span></div><div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-confirm-appt="' + a.id + '">Confirm</button><button class="btn btn-small btn-outline" type="button" data-cancel-appt="' + a.id + '">Decline</button></div></div>';
    }).join('') || emptyList('No pending requests.');
    $('doctorPatientResults').innerHTML = DEMO.patients.map(function (p) {
      return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong><br><span class="muted">Age ' + p.age + ' · ' + esc(p.bloodGroup) + ' · ' + esc(p.conditions) + '</span></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>';
    }).join('');
    $('doctorLabReports').innerHTML = state.labReports.map(function (r) {
      return '<div class="list-row"><div><strong>' + esc(r.testName) + '</strong><br><span class="muted">' + esc(fmtDate(r.testDate)) + '</span></div><span class="pill pill-ok">' + esc(r.status || 'READY') + '</span></div>';
    }).join('') || emptyList('No lab reports to review.');
  }

  function loadAdminDashboard() {
    if (DEMO_MODE || !api.getToken()) {
      renderAdmin({ totalPatients: 128, totalDoctors: 24, totalAppointments: 342, pendingDoctors: 2, appointmentsByStatus: { CONFIRMED: 210, PENDING: 48, COMPLETED: 76, CANCELLED: 8 } },
        [{ id: 7, fullName: 'Dr. Mehedi Hasan', specialization: 'Cardiology', licenseNumber: 'BMDC-A-99120' }, { id: 8, fullName: 'Dr. Priya Das', specialization: 'Paediatrics', licenseNumber: 'BMDC-A-99131' }],
        DEMO.users, [{ id: 1, actor: 'admin@meditrack.example', action: 'VIEW', resource: 'audit_logs', createdAt: '2026-12-01 10:02' }, { id: 2, actor: 'doctor@meditrack.example', action: 'CREATE', resource: 'prescription #1', createdAt: '2026-11-20 12:05' }]);
      return;
    }
    Promise.all([safe(api.adminStats(), null), safe(api.adminPendingDoctors(), []), safe(api.adminUsers(), []), safe(api.adminAuditLogs(), [])])
      .then(function (r) { renderAdmin(r[0] || { totalPatients: 0, totalDoctors: 0, totalAppointments: 0, pendingDoctors: 0 }, r[1], r[2], r[3]); });
  }
  function renderAdmin(stats, pending, users, audit) {
    $('adminStats').innerHTML = stat(stats.totalPatients, 'Patients') + stat(stats.totalDoctors, 'Doctors') + stat(stats.totalAppointments, 'Appointments') + stat(stats.pendingDoctors, 'Pending doctor approvals');
    $('adminPendingDoctors').innerHTML = pending.length ? pending.map(function (d) {
      return '<div class="list-row"><div><strong>' + esc(d.fullName) + '</strong><br><span class="muted">' + esc(d.specialization || '') + ' · License ' + esc(d.licenseNumber || '—') + '</span></div><div class="row-actions"><button class="btn btn-small btn-primary" type="button" data-approve-doctor="' + d.id + '">Approve</button><button class="btn btn-small btn-outline" type="button" data-suspend-doctor="' + d.id + '">Reject</button></div></div>';
    }).join('') : emptyList('No pending doctor approvals.');
    $('adminUsers').innerHTML = users.length ? users.map(function (u) {
      return '<div class="list-row"><div><strong>' + esc(u.fullName) + '</strong><br><span class="muted">' + esc(u.email) + ' · ' + esc(u.role) + '</span></div></div>';
    }).join('') : emptyList('No users found.');
    $('adminApptStats').innerHTML = stats.appointmentsByStatus ? Object.keys(stats.appointmentsByStatus).map(function (k) { return '<div class="list-row"><div>' + esc(k) + '</div><strong>' + stats.appointmentsByStatus[k] + '</strong></div>'; }).join('') : emptyList('No appointment statistics yet.');
    $('adminAudit').innerHTML = audit.length ? audit.slice(0, 8).map(function (a) {
      return '<div class="list-row"><div><strong>' + esc(a.action) + '</strong> ' + esc(a.resource || '') + '<br><span class="muted">' + esc(a.actor || '') + ' · ' + esc(a.createdAt || '') + '</span></div></div>';
    }).join('') : emptyList('No audit entries yet.');
  }

  /* ---------- Booking ---------- */
  function loadBooking() {
    var specSel = $('specFilter');
    if (!specSel.options.length || specSel.options.length === 1) {
      DEMO.specializations.forEach(function (s) { var o = document.createElement('option'); o.value = s.id; o.textContent = s.name; specSel.appendChild(o); });
    }
    var render = function (list) { state.doctors = list; renderDoctors(list); };
    if (DEMO_MODE || !api.getToken()) render(DEMO.doctors);
    else safe(api.listDoctors(), DEMO.doctors).then(render);
    var mine = DEMO_MODE || !api.getToken() ? Promise.resolve(DEMO.appointments) : safe(api.myAppointments(), DEMO.appointments);
    mine.then(function (list) { state.appointments = list; $('myAppointments').innerHTML = list.length ? list.map(apptRow).join('') : emptyList('No appointments yet.'); });
    var d = $('bookingDate'); if (!d.value) { var t = new Date(); t.setDate(t.getDate() + 1); d.value = t.toISOString().slice(0, 10); }
  }
  function renderDoctors(list) {
    var q = ($('doctorSearch').value || '').toLowerCase();
    var spec = $('specFilter').value;
    var filtered = list.filter(function (doc) {
      return (!q || doc.fullName.toLowerCase().indexOf(q) !== -1) && (!spec || String(doc.specializationId) === spec);
    });
    $('doctorList').innerHTML = filtered.length ? filtered.map(function (doc) {
      return '<article class="card"><h3>' + esc(doc.fullName) + '</h3><p><span class="pill">' + esc(doc.specialization || '') + '</span> <span class="pill pill-ok">★ ' + (doc.rating || '—') + '</span></p><p class="muted">' + esc(doc.bio || '') + '</p><p class="muted small">' + (doc.experienceYears || 0) + ' years experience · Fee ৳' + (doc.consultationFee || '—') + ' · ' + ((doc.availableModes || ['IN_PERSON']).join(' / ').replace('_', ' ')) + '</p><button class="btn btn-primary btn-block" type="button" data-book-doctor="' + doc.id + '">Book appointment</button></article>';
    }).join('') : emptyList('No doctors match your search. Try a different name or specialization.');
  }
  function openBooking(doctorId) {
    state.selectedDoctor = state.doctors.find(function (d) { return d.id === Number(doctorId); }) || DEMO.doctors[0];
    state.selectedSlot = null;
    $('bookingDoctorName').textContent = 'Book with ' + state.selectedDoctor.fullName + ' — ' + state.selectedDoctor.specialization;
    $('bookingPanel').hidden = false;
    renderSlots();
    $('bookingPanel').scrollIntoView({ behavior: 'smooth' });
  }
  function renderSlots() {
    var booked = state.appointments.filter(function (a) { return a.doctorName === (state.selectedDoctor && state.selectedDoctor.fullName) && a.date === $('bookingDate').value; }).map(function (a) { return a.time; });
    $('slotGrid').innerHTML = SLOTS.map(function (s) {
      var taken = booked.indexOf(s) !== -1;
      return '<button type="button" class="slot' + (state.selectedSlot === s ? ' selected' : '') + '" data-slot="' + s + '"' + (taken ? ' disabled title="Already booked"' : '') + '>' + s + '</button>';
    }).join('') + '<p class="muted small">Crossed-out slots are already booked for this doctor on this date — double-booking is prevented.</p>';
  }

  /* ---------- Profile / EMR ---------- */
  function loadProfile() {
    if (DEMO_MODE || !api.getToken()) { renderEmr(DEMO.emr); fillProfile({ fullName: state.user.fullName, bloodGroup: 'O+', allergies: 'Penicillin', conditions: 'Hypertension' }); return; }
    safe(api.getMyProfile(), null).then(function (p) { if (p) fillProfile(p); });
    safe(api.getMedicalRecord(state.user.id), DEMO.emr).then(renderEmr);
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

  /* ---------- Prescriptions ---------- */
  function loadPrescriptions() {
    var isDoctor = state.user && state.user.role === 'DOCTOR';
    $('prescriptionFormCard').hidden = !isDoctor;
    if (isDoctor) {
      var sel = $('rxPatient');
      if (!sel.options.length) DEMO.patients.forEach(function (p) { var o = document.createElement('option'); o.value = p.id; o.textContent = p.fullName; sel.appendChild(o); });
      if (!$('rxItems').children.length) addRxItem();
    }
    var list = DEMO_MODE || !api.getToken() ? Promise.resolve(DEMO.prescriptions) : safe(api.myPrescriptions(), DEMO.prescriptions);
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
      b.onclick = function () {
        var id = b.getAttribute('data-rx');
        if (DEMO_MODE || !api.getToken()) { downloadDemoPdf(id); return; }
        api.downloadPrescriptionPdf(id).catch(function (err) { showAlert('PDF download failed: ' + err.message, 'error'); });
      };
    });
    document.querySelectorAll('[data-print-rx]').forEach(function (b) {
      b.onclick = function () { var id = b.getAttribute('data-print-rx'); var p = state.prescriptions.find(function (x) { return String(x.id) === String(id); }); if (p) { var w = window.open('', '_blank'); w.document.write('<html><head><title>Prescription</title></head><body><h1>MediTrack — Prescription</h1><p>Doctor: ' + esc(p.doctorName || '') + '<br>Date: ' + esc(p.date || '') + '</p><ul>' + (p.items || []).map(function (it) { return '<li>' + esc(it.medication) + ' — ' + esc(it.dosage) + ', ' + esc(it.frequency) + ', ' + esc(it.duration) + '</li>'; }).join('') + '</ul><p>' + esc(p.instructions || '') + '</p></body></html>'); w.document.close(); w.print(); } };
    });
  }
  function downloadDemoPdf(id) {
    var p = state.prescriptions.find(function (x) { return String(x.id) === String(id); }) || DEMO.prescriptions[0];
    var text = 'MediTrack — Prescription (DEMO)\nDoctor: ' + (p.doctorName || '') + '\nDate: ' + (p.date || '') + '\n\n' + (p.items || []).map(function (it) { return '- ' + it.medication + ' — ' + it.dosage + ', ' + it.frequency + ', ' + it.duration; }).join('\n') + '\n\nInstructions: ' + (p.instructions || '') + '\nFollow-up: ' + (p.followUp || '') + '\n\nDemo document — not a real prescription.';
    var blob = new Blob([text], { type: 'text/plain' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'prescription-' + id + '-demo.txt'; a.click();
    showAlert('Demo mode: a plain-text demo prescription was downloaded (the live app generates a real PDF).', 'info');
  }

  /* ---------- Lab reports + AI ---------- */
  function loadLab() {
    var list = DEMO_MODE || !api.getToken() ? Promise.resolve(DEMO.labReports) : safe(api.listLabReports(), DEMO.labReports);
    list.then(function (items) { state.labReports = items; renderLab(items); });
    var status = DEMO_MODE || !api.getToken() ? Promise.resolve({ configured: false }) : safe(api.aiStatus(), { configured: false });
    status.then(function (s) {
      $('aiStatus').innerHTML = s.configured
        ? '<strong>MediTrack AI is available.</strong> Select a report and request an explanation.'
        : '<strong>MediTrack AI is not configured on this deployment.</strong> Set <code>AI_API_KEY</code> on the backend to enable AI explanations (see docs/AI_SETUP.md). You can still use the non-AI report viewer below — it shows the report details, flagged values, and reference ranges exactly as printed, with no interpretation added.';
    });
  }
  function renderLab(items) {
    $('labList').innerHTML = items.length ? items.map(function (r) {
      return '<div class="list-row"><div><strong>' + esc(r.testName) + '</strong><br><span class="muted">' + esc(r.category || '') + ' · ' + esc(fmtDate(r.testDate)) + ' · ' + esc(r.fileName || '') + '</span></div><div class="row-actions"><button class="btn btn-small" type="button" data-explain="' + r.id + '">Explain with AI</button><button class="btn btn-small btn-outline" type="button" data-download-report="' + r.id + '">Download</button></div></div>';
    }).join('') : emptyList('No lab reports yet. Upload your first report with the form.');
    document.querySelectorAll('[data-explain]').forEach(function (b) {
      b.onclick = function () { explainReport(Number(b.getAttribute('data-explain'))); };
    });
    document.querySelectorAll('[data-download-report]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-download-report');
        if (DEMO_MODE || !api.getToken()) { showAlert('Demo mode: no file is stored for this fictional report. In the live app, your uploaded file downloads here.', 'info'); return; }
        var r = state.labReports.find(function (x) { return String(x.id) === String(id); });
        api.downloadLabReport(id, r && r.fileName).catch(function (err) { showAlert('Download failed: ' + err.message, 'error'); });
      };
    });
  }
  function explainReport(reportId) {
    state.selectedReportId = reportId;
    var report = state.labReports.find(function (r) { return r.id === reportId; }) || {};
    var box = $('aiResult'); box.hidden = false;
    box.innerHTML = '<p>Preparing an explanation for <strong>' + esc(report.testName || '') + '</strong>…</p>';
    var done = function (html) { box.innerHTML = html; box.scrollIntoView({ behavior: 'smooth' }); };
    if (DEMO_MODE || !api.getToken()) {
      var flagged = (report.flagged || []).map(function (f) { return '<li><strong>' + esc(f.test) + ':</strong> ' + esc(f.value) + ' (reference range: ' + esc(f.range) + ') — flagged as ' + esc(f.flag) + ' on the report.</li>'; }).join('');
      done('<h3>Non-AI report viewer — ' + esc(report.testName || '') + '</h3>' +
        '<p><strong>What this test measures:</strong> ' + esc(report.testName || '') + ' is a laboratory test whose name is printed on your report. The viewer below repeats only what the report itself says — it does not interpret the results.</p>' +
        '<p><strong>Values on the report:</strong></p><ul>' + (flagged || '<li>No extracted values available for this demo report.</li>') + '</ul>' +
        '<p><strong>Reference ranges:</strong> the ranges shown come from the report itself. Reference ranges vary between laboratories and patient circumstances — a value inside a range is not a guarantee of health, and a value outside it is not a diagnosis.</p>' +
        '<p><strong>Questions to ask your doctor:</strong></p><ul><li>What does this result mean for me, given my history?</li><li>Do any values need a repeat test or follow-up?</li><li>Is there anything I should do before my next visit?</li></ul>' +
        '<p class="muted small">MediTrack AI is not configured in demo mode, so this is the non-AI viewer. With the AI configured, you would also get a plain-language explanation here — still with the safety notice below, and never a diagnosis or prescription.</p>');
      return;
    }
    api.explainReport(reportId).then(function (res) {
      done('<h3>MediTrack AI explanation — ' + esc(report.testName || '') + '</h3><p>' + esc(res.explanation || res.summary || 'No explanation returned.') + '</p>' +
        (res.questions ? '<p><strong>Questions to ask your doctor:</strong></p><ul>' + res.questions.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="muted small">This explanation is for information only and does not replace professional medical consultation. Discuss abnormal or concerning results with a qualified healthcare professional.</p>');
    }).catch(function (err) {
      if (err.status === 503 || /not configured/i.test(err.message)) {
        done('<h3>Non-AI report viewer — ' + esc(report.testName || '') + '</h3><p>MediTrack AI is not configured on this deployment, so no AI explanation is available. The report details, flagged values, and reference ranges are shown in the report list above, exactly as printed on the report.</p>');
      } else { done('<p class="form-error">Could not generate an explanation: ' + esc(err.message) + '</p>'); }
    });
  }

  /* ---------- Notifications ---------- */
  function loadNotifications() {
    var list = DEMO_MODE || !api.getToken() ? Promise.resolve(DEMO.notifications) : safe(api.listNotifications(), DEMO.notifications);
    list.then(function (items) { state.notifications = items; renderNotifications(items); updateNotifBadge(); });
  }
  function renderNotifications(items) {
    $('notificationList').innerHTML = items.length ? items.map(notifRow).join('') : emptyList('No notifications yet.');
    $('notifDrawerList').innerHTML = items.slice(0, 6).map(notifRow).join('') || emptyList('No notifications yet.');
  }

  /* ---------- Doctor: patients ---------- */
  function loadDoctorPatients() {
    var render = function (list) {
      $('doctorPatientsList').innerHTML = list.length ? list.map(function (p) {
        return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong><br><span class="muted">Age ' + (p.age || '—') + ' · Blood group ' + esc(p.bloodGroup || '—') + ' · Allergies: ' + esc(p.allergies || 'None known') + ' · ' + esc(p.conditions || '') + '</span></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>';
      }).join('') : emptyList('No patients found.');
    };
    if (DEMO_MODE || !api.getToken()) render(DEMO.patients);
    else safe(api.myPatients(), DEMO.patients).then(render);
  }
  function viewPatientRecord(patientId) {
    state.selectedPatientId = Number(patientId);
    var p = DEMO.patients.find(function (x) { return x.id === Number(patientId); }) || { fullName: 'Patient' };
    $('doctorEmrTitle').textContent = 'Patient record — ' + p.fullName;
    $('doctorEmrCard').hidden = false;
    if (DEMO_MODE || !api.getToken()) { renderEmrInto($('doctorEmrView'), DEMO.emr); return; }
    safe(api.getMedicalRecord(patientId), DEMO.emr).then(function (r) { renderEmrInto($('doctorEmrView'), r); });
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
    if (t) { go('#' + t.getAttribute('data-go')); return; }
    var book = e.target.closest('[data-book-doctor]');
    if (book) { openBooking(book.getAttribute('data-book-doctor')); return; }
    var slot = e.target.closest('[data-slot]');
    if (slot && !slot.disabled) { state.selectedSlot = slot.getAttribute('data-slot'); renderSlots(); return; }
    var cancel = e.target.closest('[data-cancel-appt]');
    if (cancel) {
      var id = cancel.getAttribute('data-cancel-appt');
      if (DEMO_MODE || !api.getToken()) { state.appointments = state.appointments.map(function (a) { if (String(a.id) === String(id)) a.status = 'CANCELLED'; return a; }); showAlert('Appointment cancelled (demo mode). The patient and doctor would be notified in the live app.', 'success'); loadDashboard(); return; }
      api.cancelAppointment(id).then(function () { showAlert('Appointment cancelled. The patient and doctor have been notified.', 'success'); loadDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var confirm = e.target.closest('[data-confirm-appt]');
    if (confirm) {
      var cid = confirm.getAttribute('data-confirm-appt');
      if (DEMO_MODE || !api.getToken()) { state.appointments = state.appointments.map(function (a) { if (String(a.id) === String(cid)) a.status = 'CONFIRMED'; return a; }); showAlert('Appointment confirmed (demo mode).', 'success'); loadDoctorDashboard(); return; }
      api.updateAppointmentStatus(cid, 'CONFIRMED').then(function () { showAlert('Appointment confirmed.', 'success'); loadDoctorDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var complete = e.target.closest('[data-complete-appt]');
    if (complete) {
      var mid = complete.getAttribute('data-complete-appt');
      if (DEMO_MODE || !api.getToken()) { state.appointments = state.appointments.map(function (a) { if (String(a.id) === String(mid)) a.status = 'COMPLETED'; return a; }); showAlert('Appointment marked completed (demo mode).', 'success'); loadDoctorDashboard(); return; }
      api.updateAppointmentStatus(mid, 'COMPLETED').then(function () { showAlert('Appointment marked completed.', 'success'); loadDoctorDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var viewP = e.target.closest('[data-view-patient]');
    if (viewP) { viewPatientRecord(viewP.getAttribute('data-view-patient')); return; }
    var approve = e.target.closest('[data-approve-doctor]');
    if (approve) {
      var aid = approve.getAttribute('data-approve-doctor');
      if (DEMO_MODE || !api.getToken()) { showAlert('Doctor approved (demo mode).', 'success'); loadAdminDashboard(); return; }
      api.approveDoctor(aid).then(function () { showAlert('Doctor approved.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
    var suspend = e.target.closest('[data-suspend-doctor]');
    if (suspend) {
      var sid = suspend.getAttribute('data-suspend-doctor');
      if (DEMO_MODE || !api.getToken()) { showAlert('Doctor application rejected (demo mode).', 'success'); loadAdminDashboard(); return; }
      api.suspendDoctor(sid).then(function () { showAlert('Doctor suspended.', 'success'); loadAdminDashboard(); }).catch(function (err) { showAlert(err.message, 'error'); });
      return;
    }
  });

  /* ---------- Forms & controls ---------- */
  $('tabLogin').addEventListener('click', function () { showTab('login'); });
  $('tabRegister').addEventListener('click', function () { showTab('register'); });
  $('tabForgot').addEventListener('click', function () { showTab('forgot'); });
  $('registerRole').addEventListener('change', toggleDoctorFields);
  document.querySelectorAll('.demo-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      showTab('login');
      $('loginForm').email.value = b.getAttribute('data-email');
      $('loginForm').password.value = b.getAttribute('data-password');
      doLogin(b.getAttribute('data-email'), b.getAttribute('data-password'));
    });
  });
  $('loginForm').addEventListener('submit', function (e) { e.preventDefault(); $('loginError').hidden = true; doLogin(this.email.value.trim(), this.password.value); });
  $('registerForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = { fullName: this.fullName.value.trim(), email: this.email.value.trim(), password: this.password.value, role: this.role.value };
    if (payload.role === 'DOCTOR') { payload.specializationId = Number(this.specializationId.value); payload.licenseNumber = this.licenseNumber.value.trim(); payload.experienceYears = Number(this.experienceYears.value); }
    if (payload.password.length < 8) { var er = $('registerError'); er.textContent = 'Password must be at least 8 characters.'; er.hidden = false; return; }
    setLoading(true);
    api.register(payload).then(function () {
      setLoading(false);
      showAlert(payload.role === 'DOCTOR' ? 'Account created. A doctor account needs administrator approval before you can log in as a doctor.' : 'Account created. You can now log in.', 'success');
      showTab('login');
    }).catch(function (err) {
      setLoading(false);
      if (err instanceof TypeError) { showAlert('The API is unreachable, so registration was not saved (demo mode). Use a demo account to explore, or start the backend and try again.', 'error'); return; }
      var r = $('registerError'); r.textContent = err.message; r.hidden = false;
    });
  });
  $('forgotForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api.forgotPassword(this.email.value.trim()).then(function () { showAlert('If an account exists for that email, a reset link has been sent.', 'success'); })
      .catch(function (err) { if (err instanceof TypeError) showAlert('The API is unreachable, so no reset email was sent (demo mode).', 'error'); else showAlert('If an account exists for that email, a reset link has been sent.', 'success'); });
  });
  $('logoutBtn').addEventListener('click', function () { api.logout(); state.user = null; DEMO_MODE = false; $('demoBadge').hidden = true; showAlert('You have been logged out.', 'info'); go('#login'); });
  $('doctorSearch').addEventListener('input', function () { renderDoctors(state.doctors); });
  $('specFilter').addEventListener('change', function () { renderDoctors(state.doctors); });
  $('bookingDate').addEventListener('change', renderSlots);
  $('cancelBookingBtn').addEventListener('click', function () { $('bookingPanel').hidden = true; });
  $('confirmBookingBtn').addEventListener('click', function () {
    var err = $('bookingError'); err.hidden = true;
    if (!state.selectedDoctor) { err.textContent = 'Please choose a doctor first.'; err.hidden = false; return; }
    if (!state.selectedSlot) { err.textContent = 'Please choose a time slot.'; err.hidden = false; return; }
    var payload = { doctorId: state.selectedDoctor.id, date: $('bookingDate').value, startTime: state.selectedSlot, type: $('bookingType').value, reason: $('bookingReason').value.trim() };
    var already = state.appointments.some(function (a) { return a.doctorName === state.selectedDoctor.fullName && a.date === payload.date && a.time === payload.startTime && a.status !== 'CANCELLED'; });
    if (already) { err.textContent = 'That slot is already booked for this doctor. Please choose another slot.'; err.hidden = false; renderSlots(); return; }
    if (DEMO_MODE || !api.getToken()) {
      state.appointments.push({ id: Date.now(), doctorName: state.selectedDoctor.fullName, specialization: state.selectedDoctor.specialization, date: payload.date, time: payload.startTime, type: payload.type, status: 'PENDING', reason: payload.reason, patientName: state.user.fullName });
      state.notifications.unshift({ id: Date.now(), title: 'Appointment requested', message: 'Your appointment request with ' + state.selectedDoctor.fullName + ' on ' + payload.date + ' at ' + payload.startTime + ' was sent.', read: false, createdAt: new Date().toISOString().slice(0, 16).replace('T', ' ') });
      showAlert('Appointment requested (demo mode). The doctor will confirm it, and you will be notified.', 'success');
      $('bookingPanel').hidden = true; loadBooking(); return;
    }
    api.createAppointment(payload).then(function () { showAlert('Appointment booked. A confirmation notification has been sent.', 'success'); $('bookingPanel').hidden = true; loadBooking(); })
      .catch(function (e2) { err.textContent = e2.message; err.hidden = false; });
  });
  $('profileForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = { fullName: this.fullName.value.trim(), dateOfBirth: this.dateOfBirth.value, phone: this.phone.value.trim(), address: this.address.value.trim(), emergencyContact: this.emergencyContact.value.trim(), bloodGroup: this.bloodGroup.value, allergies: this.allergies.value.trim(), conditions: this.conditions.value.trim() };
    if (DEMO_MODE || !api.getToken()) { state.user.fullName = payload.fullName || state.user.fullName; showAlert('Profile updated (demo mode — not saved to a server).', 'success'); renderNav(); return; }
    api.updateMyProfile(payload).then(function () { showAlert('Profile updated.', 'success'); }).catch(function (err) { var pe = $('profileError'); pe.textContent = err.message; pe.hidden = false; });
  });
  $('rxAddItem').addEventListener('click', addRxItem);
  $('prescriptionForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var items = Array.prototype.map.call(document.querySelectorAll('.rx-item'), function (row) {
      return { medication: row.querySelector('[name="medication"]').value.trim(), dosage: row.querySelector('[name="dosage"]').value.trim(), frequency: row.querySelector('[name="frequency"]').value.trim(), duration: row.querySelector('[name="duration"]').value.trim() };
    }).filter(function (it) { return it.medication; });
    if (!items.length) { var xe = $('rxError'); xe.textContent = 'Add at least one medicine.'; xe.hidden = false; return; }
    var payload = { patientId: Number(this.patientId.value), items: items, instructions: this.instructions.value.trim(), followUp: this.followUp.value.trim() };
    if (DEMO_MODE || !api.getToken()) {
      DEMO.prescriptions.unshift({ id: Date.now(), doctorName: state.user.fullName, date: new Date().toISOString().slice(0, 10), items: items, instructions: payload.instructions, followUp: payload.followUp });
      showAlert('Prescription issued (demo mode). The patient has been notified.', 'success'); loadPrescriptions(); return;
    }
    api.createPrescription(payload).then(function () { showAlert('Prescription issued. The patient has been notified.', 'success'); loadPrescriptions(); }).catch(function (err) { var re = $('rxError'); re.textContent = err.message; re.hidden = false; });
  });
  $('labUploadForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var file = this.file.files[0]; var le = $('labError'); le.hidden = true;
    if (!file) { le.textContent = 'Please choose a file to upload.'; le.hidden = false; return; }
    var okTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    if (okTypes.indexOf(file.type) === -1 && !/\.(pdf|jpe?g|png)$/i.test(file.name)) { le.textContent = 'Only PDF, JPG, JPEG, and PNG files are allowed.'; le.hidden = false; return; }
    if (file.size > 10 * 1024 * 1024) { le.textContent = 'File is larger than the 10 MB limit.'; le.hidden = false; return; }
    if (DEMO_MODE || !api.getToken()) {
      state.labReports.unshift({ id: Date.now(), testName: this.testName.value.trim(), category: this.category.value, testDate: this.testDate.value, fileName: file.name, status: 'READY', flagged: [] });
      showAlert('Report uploaded (demo mode — the file was not stored on a server).', 'success'); loadLab(); return;
    }
    var fd = new FormData(); fd.append('testName', this.testName.value.trim()); fd.append('category', this.category.value); fd.append('testDate', this.testDate.value); fd.append('file', file);
    api.uploadLabReport(fd).then(function () { showAlert('Lab report uploaded.', 'success'); loadLab(); }).catch(function (err) { le.textContent = err.message; le.hidden = false; });
  });
  $('markAllReadBtn').addEventListener('click', function () {
    state.notifications.forEach(function (n) { n.read = true; });
    if (!DEMO_MODE && api.getToken()) api.markAllNotificationsRead().catch(function () { /* already marked locally */ });
    showAlert('All notifications marked as read.', 'success'); loadNotifications();
  });
  $('doctorPatientSearch').addEventListener('input', function () {
    var q = this.value.toLowerCase();
    var list = DEMO.patients.filter(function (p) { return p.fullName.toLowerCase().indexOf(q) !== -1; });
    $('doctorPatientResults').innerHTML = list.length ? list.map(function (p) { return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong><br><span class="muted">Age ' + p.age + ' · ' + esc(p.bloodGroup) + '</span></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>'; }).join('') : emptyList('No patients match that search.');
  });
  $('doctorPatientsSearch').addEventListener('input', function () {
    var q = this.value.toLowerCase();
    var list = DEMO.patients.filter(function (p) { return p.fullName.toLowerCase().indexOf(q) !== -1; });
    $('doctorPatientsList').innerHTML = list.length ? list.map(function (p) { return '<div class="list-row"><div><strong>' + esc(p.fullName) + '</strong></div><button class="btn btn-small btn-outline" type="button" data-view-patient="' + p.id + '">View record</button></div>'; }).join('') : emptyList('No patients match that search.');
  });
  $('consultNoteForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var notes = this.notes.value.trim(); if (!notes) return;
    if (DEMO_MODE || !api.getToken()) { DEMO.emr.unshift({ date: new Date().toISOString().slice(0, 10), author: state.user.fullName, title: 'Consultation note', notes: notes }); showAlert('Consultation note saved (demo mode).', 'success'); this.reset(); viewPatientRecord(state.selectedPatientId); return; }
    api.addMedicalRecord({ patientId: state.selectedPatientId, title: 'Consultation note', notes: notes }).then(function () { showAlert('Consultation note saved.', 'success'); e.target.reset(); viewPatientRecord(state.selectedPatientId); }).catch(function (err) { showAlert(err.message, 'error'); });
  });
  $('notifBtn').addEventListener('click', function () { $('notifDrawer').hidden = false; loadNotifications(); });
  $('notifClose').addEventListener('click', function () { $('notifDrawer').hidden = true; });
  $('notifViewAll').addEventListener('click', function () { $('notifDrawer').hidden = true; go('#notifications'); });

  /* ---------- Boot ---------- */
  window.addEventListener('hashchange', route);
  if (api.getToken()) { api.health().catch(function () { DEMO_MODE = true; $('demoBadge').hidden = false; }); }
  route();
})();
