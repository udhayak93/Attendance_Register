async function request(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (res.status === 204) return null;

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error || 'Request failed');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res;
}

export const api = {
  getSession: () => request('/api/auth/session'),
  getAuthStatus: () => request('/api/auth/status'),
  setupAdmin: (payload) =>
    request('/api/auth/setup', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/auth/me'),
  changePassword: (payload) =>
    request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDashboard: () => request('/api/dashboard'),

  getEmployees: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.includeInactive) qs.set('includeInactive', 'true');
    if (params.search) qs.set('search', params.search);
    if (params.department) qs.set('department', params.department);
    return request(`/api/employees?${qs.toString()}`);
  },
  createEmployee: (payload) =>
    request('/api/employees', { method: 'POST', body: JSON.stringify(payload) }),
  updateEmployee: (id, payload) =>
    request(`/api/employees/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  toggleEmployeeStatus: (id, is_active) =>
    request(`/api/employees/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active }),
    }),
  deleteEmployee: (id, force = false) =>
    request(`/api/employees/${id}${force ? '?force=true' : ''}`, {
      method: 'DELETE',
    }),

  getDailyAttendance: (date) =>
    request(`/api/attendance/daily?date=${encodeURIComponent(date)}`),
  markAttendance: (payload) =>
    request('/api/attendance/mark', { method: 'PUT', body: JSON.stringify(payload) }),
  bulkMarkAttendance: (payload) =>
    request('/api/attendance/bulk', { method: 'POST', body: JSON.stringify(payload) }),
  getAuditLogs: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.employeeId) qs.set('employeeId', String(params.employeeId));
    if (params.date) qs.set('date', params.date);
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    if (params.limit) qs.set('limit', String(params.limit));
    return request(`/api/attendance/audit?${qs.toString()}`);
  },

  getMonthlyAttendance: (year, month) =>
    request(`/api/attendance/monthly?year=${year}&month=${month}`),

  getLeaves: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.employeeId) qs.set('employeeId', String(params.employeeId));
    return request(`/api/leaves?${qs.toString()}`);
  },
  createLeave: (payload) =>
    request('/api/leaves', { method: 'POST', body: JSON.stringify(payload) }),
  updateLeaveStatus: (id, status) =>
    request(`/api/leaves/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  getReportPreview: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, String(v));
    });
    return request(`/api/reports/preview?${qs.toString()}`);
  },
  getReportExportUrl: (format, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, String(v));
    });
    return `/api/reports/export/${format}?${qs.toString()}`;
  },

  getSettings: () => request('/api/settings'),
  updateSettings: (payload) =>
    request('/api/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  updateHrViewer: (payload) =>
    request('/api/settings/hr-viewer', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  addHoliday: (payload) =>
    request('/api/holidays', { method: 'POST', body: JSON.stringify(payload) }),
  deleteHoliday: (id) =>
    request(`/api/holidays/${id}`, { method: 'DELETE' }),
};
