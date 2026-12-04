/* CareBridge API client for the optional self-hosted Spring Boot backend.
 * The Vercel frontend's primary auth is Firebase (see js/firebase-config.js
 * and js/app.js). This client is used only when window.MEDITRACK_API_URL is
 * set to a deployed Spring Boot API — e.g. http://localhost:8080/api
 * for local development. If the API is unreachable, callers must show
 * an error, never invented data.
 * No secrets are stored in this file. The JWT is kept in sessionStorage
 * (cleared on logout); it is never written to a cookie by this client.
 */
(function (global) {
  'use strict';

  var API_URL =
    global.MEDITRACK_API_URL ||
    (typeof document !== 'undefined' && document.querySelector('meta[name="meditrack-api-url"]')
      ? document.querySelector('meta[name="meditrack-api-url"]').getAttribute('content')
      : null) ||
    'http://localhost:8080/api';

  var TOKEN_KEY = 'meditrack_token';
  var USER_KEY = 'meditrack_user';

  function getToken() { try { return sessionStorage.getItem(TOKEN_KEY); } catch (e) { return window.__mtToken || null; } }
  function setToken(token) {
    if (token) { try { sessionStorage.setItem(TOKEN_KEY, token); } catch (e) { window.__mtToken = token; } }
    else { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { window.__mtToken = null; } }
  }
  function getUser() { try { var raw = sessionStorage.getItem(USER_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return window.__mtUser || null; } }
  function setUser(user) {
    if (user) { try { sessionStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (e) { window.__mtUser = user; } }
    else { try { sessionStorage.removeItem(USER_KEY); } catch (e) { window.__mtUser = null; } }
  }

  function request(path, options) {
    options = options || {};
    var headers = { 'Content-Type': 'application/json' };
    var token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    if (options.headers) Object.assign(headers, options.headers);
    return fetch(API_URL + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      if (res.status === 401) { setToken(null); setUser(null); var err = new Error('Your session has expired. Please log in again.'); err.status = 401; throw err; }
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
        if (!res.ok) {
          var message = (data && data.message) || (data && data.error) || ('Request failed (' + res.status + ')');
          var error = new Error(message); error.status = res.status; error.data = data; throw error;
        }
        return data;
      });
    });
  }

  function upload(path, formData) {
    var headers = {};
    var token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    return fetch(API_URL + path, { method: 'POST', headers: headers, body: formData })
      .then(function (res) {
        return res.text().then(function (text) {
          var data = null;
          try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
          if (!res.ok) { var err = new Error((data && data.message) || ('Upload failed (' + res.status + ')')); err.status = res.status; throw err; }
          return data;
        });
      });
  }

  function download(path, filename) {
    var headers = {};
    var token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    return fetch(API_URL + path, { headers: headers }).then(function (res) {
      if (!res.ok) throw new Error('Download failed (' + res.status + ')');
      return res.blob().then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a'); a.href = url; a.download = filename || 'download'; a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      });
    });
  }

  function qs(params) {
    if (!params) return '';
    var q = Object.keys(params).filter(function (k) { return params[k] !== '' && params[k] != null; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    return q ? '?' + q : '';
  }

  var api = {
    baseUrl: API_URL,
    getToken: getToken, setToken: setToken, getUser: getUser, setUser: setUser,
    request: request, upload: upload, download: download,
    health: function () { return request('/health'); },
    login: function (email, password) { return request('/auth/login', { method: 'POST', body: { email: email, password: password } }); },
    register: function (payload) { return request('/auth/register', { method: 'POST', body: payload }); },
    forgotPassword: function (email) { return request('/auth/forgot-password', { method: 'POST', body: { email: email } }); },
    resetPassword: function (token, newPassword) { return request('/auth/reset-password', { method: 'POST', body: { token: token, newPassword: newPassword } }); },
    logout: function () { setToken(null); setUser(null); return Promise.resolve(); },

    /* CareBridge OTP email verification (Phase 4). When the backend is not
     * reachable or answers 503, callers must show the not-configured state —
     * never pretend a code was sent. No response ever contains the code. */
    sendOtp: function (email, purpose) { return request('/auth/send-otp', { method: 'POST', body: { email: email, purpose: purpose } }); },
    verifyOtp: function (email, purpose, code) { return request('/auth/verify-otp', { method: 'POST', body: { email: email, purpose: purpose, code: code } }); },
    resendOtp: function (email, purpose) { return request('/auth/resend-otp', { method: 'POST', body: { email: email, purpose: purpose } }); },
    resetPasswordWithOtp: function (email, code, newPassword) { return request('/auth/reset-password-with-otp', { method: 'POST', body: { email: email, code: code, newPassword: newPassword } }); },
    verificationStatus: function (email, purpose) { return request('/auth/verification-status?email=' + encodeURIComponent(email) + '&purpose=' + encodeURIComponent(purpose)); },

    getSpecializations: function () { return request('/admin/specializations'); },
    listDoctors: function (params) {
      var q = params ? Object.keys(params).filter(function (k) { return params[k] !== '' && params[k] != null; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&') : '';
      return request('/doctors' + (q ? '?' + q : ''));
    },
    getDoctor: function (id) { return request('/doctors/' + id); },
    getDoctorSlots: function (id, date) { return request('/doctors/' + id + '/slots?date=' + encodeURIComponent(date)); },
    discoverDoctors: function (params) { return request('/doctors' + qs(params)); },

    /* CareBridge discovery (Phase 3): hospitals, diagnostics, reviews, saved. */
    listHospitals: function (params) { return request('/hospitals' + qs(params)); },
    getHospital: function (id) { return request('/hospitals/' + id); },
    createHospital: function (payload) { return request('/hospitals', { method: 'POST', body: payload }); },
    updateHospital: function (id, payload) { return request('/hospitals/' + id, { method: 'PATCH', body: payload }); },
    approveHospital: function (id) { return request('/hospitals/' + id + '/approve', { method: 'PATCH' }); },
    suspendHospital: function (id) { return request('/hospitals/' + id + '/suspend', { method: 'PATCH' }); },
    setHospitalVerified: function (id, verified) { return request('/hospitals/' + id + '/verified', { method: 'PATCH', body: { verified: verified } }); },
    /* CareBridge affiliations (Phase 5): a hospital admin may only touch
     * their own hospital; a platform admin any hospital. The backend
     * answers 403 for another hospital's id. On the live Firebase plane
     * the API may be unreachable — callers must say so, never pretend
     * the change was saved. */
    listHospitalDoctors: function (hospitalId) { return request('/hospitals/' + hospitalId + '/doctors'); },
    addHospitalDoctor: function (hospitalId, payload) { return request('/hospitals/' + hospitalId + '/doctors', { method: 'POST', body: payload }); },
    updateHospitalDoctorFee: function (hospitalId, doctorId, consultationFee) { return request('/hospitals/' + hospitalId + '/doctors/' + doctorId, { method: 'PATCH', body: { consultationFee: consultationFee } }); },
    removeHospitalDoctor: function (hospitalId, doctorId) { return request('/hospitals/' + hospitalId + '/doctors/' + doctorId, { method: 'DELETE' }); },
    listHospitalAppointments: function (hospitalId) { return request('/hospitals/' + hospitalId + '/appointments'); },
    createSchedule: function (payload) { return request('/schedules', { method: 'POST', body: payload }); },
    updateSchedule: function (id, payload) { return request('/schedules/' + id, { method: 'PATCH', body: payload }); },
    createDiagnosticService: function (payload) { return request('/diagnostics/services', { method: 'POST', body: payload }); },
    updateDiagnosticService: function (id, payload) { return request('/diagnostics/services/' + id, { method: 'PATCH', body: payload }); },
    listFlaggedReviews: function () { return request('/reviews/flagged'); },
    listDiagnosticTests: function (params) { return request('/diagnostics/tests' + qs(params)); },
    listDiagnosticCentres: function (params) { return request('/diagnostics/centres' + qs(params)); },
    listDiagnosticServices: function (params) { return request('/diagnostics/services' + qs(params)); },
    compareTestPrices: function (testId) { return request('/diagnostics/compare?testId=' + encodeURIComponent(testId)); },
    listReviews: function (targetType, targetId) { return request('/reviews?targetType=' + encodeURIComponent(targetType) + '&targetId=' + encodeURIComponent(targetId)); },
    createReview: function (payload) { return request('/reviews', { method: 'POST', body: payload }); },
    flagReview: function (id) { return request('/reviews/' + id + '/flag', { method: 'PATCH' }); },
    listSaved: function () { return request('/saved'); },
    toggleSaved: function (payload) { return request('/saved', { method: 'POST', body: payload }); },
    removeSaved: function (id) { return request('/saved/' + id, { method: 'DELETE' }); },

    createAppointment: function (payload) { return request('/appointments', { method: 'POST', body: payload }); },
    myAppointments: function () { return request('/appointments/mine'); },
    getAppointment: function (id) { return request('/appointments/' + id); },
    rescheduleAppointment: function (id, payload) { return request('/appointments/' + id + '/reschedule', { method: 'PATCH', body: payload }); },
    cancelAppointment: function (id) { return request('/appointments/' + id + '/cancel', { method: 'PATCH' }); },
    updateAppointmentStatus: function (id, status) { return request('/appointments/' + id + '/status', { method: 'PATCH', body: { status: status } }); },
    doctorAppointments: function () { return request('/appointments/doctor'); },

    getMyProfile: function () { return request('/patients/me'); },
    updateMyProfile: function (payload) { return request('/patients/me', { method: 'PATCH', body: payload }); },
    getPatient: function (id) { return request('/patients/' + id); },
    myPatients: function () { return request('/doctors/me/patients'); },
    searchMyPatients: function (q) { return request('/doctors/me/patients?q=' + encodeURIComponent(q || '')); },

    getMedicalRecord: function (patientId) { return request('/medical-records/patient/' + patientId); },
    addMedicalRecord: function (payload) { return request('/medical-records', { method: 'POST', body: payload }); },

    listPrescriptions: function (patientId) { return request('/prescriptions/patient/' + patientId); },
    myPrescriptions: function () { return request('/prescriptions/mine'); },
    getPrescription: function (id) { return request('/prescriptions/' + id); },
    createPrescription: function (payload) { return request('/prescriptions', { method: 'POST', body: payload }); },
    downloadPrescriptionPdf: function (id) { return download('/prescriptions/' + id + '/pdf', 'prescription-' + id + '.pdf'); },

    listLabReports: function () { return request('/lab-reports/mine'); },
    uploadLabReport: function (formData) { return upload('/lab-reports', formData); },
    getLabReport: function (id) { return request('/lab-reports/' + id); },
    downloadLabReport: function (id, filename) { return download('/lab-reports/' + id + '/download', filename || ('lab-report-' + id)); },

    aiStatus: function () { return request('/ai/status'); },
    explainReport: function (labReportId) { return request('/ai/explain/' + labReportId, { method: 'POST' }); },
    getExplanation: function (labReportId) { return request('/ai/explanations/' + labReportId); },
    /* CareBridge AI discovery assistant (Phase 6). Public endpoint: no
     * login is needed on the backend. When the backend is unreachable the
     * caller must fall back to a plain catalogue search — never invent
     * providers. The response is the ApiResponse wrapper; the discovery
     * result is in res.data. */
    discoverAi: function (query) { return request('/ai/discover', { method: 'POST', body: { query: query } }); },

    listNotifications: function () { return request('/notifications'); },
    markNotificationRead: function (id) { return request('/notifications/' + id + '/read', { method: 'PATCH' }); },
    markAllNotificationsRead: function () { return request('/notifications/read-all', { method: 'PATCH' }); },

    adminStats: function () { return request('/admin/stats'); },
    adminUsers: function () { return request('/admin/users'); },
    adminPendingDoctors: function () { return request('/admin/doctors/pending'); },
    approveDoctor: function (id) { return request('/admin/doctors/' + id + '/approve', { method: 'PATCH' }); },
    suspendDoctor: function (id) { return request('/admin/doctors/' + id + '/suspend', { method: 'PATCH' }); },
    adminAuditLogs: function () { return request('/admin/audit-logs'); },
    adminIssues: function () { return request('/admin/issues'); },
    createSpecialization: function (payload) { return request('/admin/specializations', { method: 'POST', body: payload }); }
  };

  global.MediTrackApi = api;
})(window);
