/* MediTrack API client.
 * Base URL: window.MEDITRACK_API_URL (set before this script in production),
 * otherwise the VITE_API_URL / MEDITRACK_API_URL build placeholder, otherwise
 * http://localhost:8080/api for local development.
 * No secrets are stored in this file. The JWT is kept in memory + sessionStorage
 * (cleared on logout); it is never written to a cookie by this client.
 * When the backend is unreachable, callers can fall back to the clearly-labelled
 * fictional demo data in app.js (DEMO_MODE). Demo mode never pretends to be live data.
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

    getSpecializations: function () { return request('/admin/specializations'); },
    listDoctors: function (params) {
      var q = params ? Object.keys(params).filter(function (k) { return params[k] !== '' && params[k] != null; }).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&') : '';
      return request('/doctors' + (q ? '?' + q : ''));
    },
    getDoctor: function (id) { return request('/doctors/' + id); },
    getDoctorSlots: function (id, date) { return request('/doctors/' + id + '/slots?date=' + encodeURIComponent(date)); },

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
