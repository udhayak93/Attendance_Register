import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/app.js';
import { isSundayIST, computeWorkedMinutes } from '../server/time.js';

function startTestServer() {
  const { app, db } = createApp({ dbPath: ':memory:' });
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        db,
        close: () =>
          new Promise((res) => {
            db.close();
            server.close(res);
          }),
      });
    });
  });
}

async function apiReq(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return { status: res.status, data: await res.json(), headers: res.headers };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, buffer: buf, headers: res.headers };
}

test('VAIKUNTHAN PVT LTD Attendance Register — full business rules & API verification', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  let adminToken = '';
  let hrToken = '';
  let empIds = [];

  await t.test('IST utilities & Sunday calculation', () => {
    // 2026-12-20 is Sunday
    assert.equal(isSundayIST('2026-12-20'), true);
    // 2026-12-21 is Monday
    assert.equal(isSundayIST('2026-12-21'), false);
    assert.equal(computeWorkedMinutes('09:30', '18:15'), 525);
    assert.equal(computeWorkedMinutes('18:00', '09:00'), -1);
  });

  await t.test('Public registration disabled & strictly single Admin setup', async () => {
    const reg = await apiReq(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'hacker', password: 'Password123!' },
    });
    assert.equal(reg.status, 403);

    const statusBefore = await apiReq(srv.baseUrl, '/api/auth/status');
    assert.equal(statusBefore.data.initialized, false);

    // Unauthenticated access blocked
    const unauth = await apiReq(srv.baseUrl, '/api/dashboard');
    assert.equal(unauth.status, 401);

    // First Admin setup succeeds
    const setup1 = await apiReq(srv.baseUrl, '/api/auth/setup', {
      method: 'POST',
      body: {
        username: 'admin',
        full_name: 'Vaikunthan Admin',
        email: 'admin@vaikunthan.com',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(setup1.status, 201);
    assert.equal(setup1.data.user.role, 'ADMIN');
    adminToken = setup1.data.token;

    // Second Admin setup permanently blocked
    const setup2 = await apiReq(srv.baseUrl, '/api/auth/setup', {
      method: 'POST',
      body: {
        username: 'admin2',
        full_name: 'Second Admin',
        password: 'StrongPassword123!',
      },
    });
    assert.equal(setup2.status, 403);
  });

  await t.test('Employee directory enforces strictly below 25 active employees (max 24)', async () => {
    for (let i = 1; i <= 24; i++) {
      const code = `VPL-${String(i).padStart(3, '0')}`;
      const res = await apiReq(srv.baseUrl, '/api/employees', {
        method: 'POST',
        token: adminToken,
        body: {
          employee_code: code,
          full_name: `Employee ${i}`,
          department: i % 2 === 0 ? 'Engineering' : 'Operations',
          join_date: '2026-01-15',
        },
      });
      assert.equal(res.status, 201);
      empIds.push(res.data.employee.id);
    }

    // 25th active employee must be rejected
    const res25 = await apiReq(srv.baseUrl, '/api/employees', {
      method: 'POST',
      token: adminToken,
      body: {
        employee_code: 'VPL-025',
        full_name: 'Employee 25',
        department: 'Operations',
        join_date: '2026-01-15',
      },
    });
    assert.equal(res25.status, 400);
    assert.match(res25.data.error, /below 25/i);

    // Deactivate one, then reactivation blocked when back at 24
    const deact = await apiReq(srv.baseUrl, `/api/employees/${empIds[23]}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { is_active: 0 },
    });
    assert.equal(deact.status, 200);
    assert.equal(deact.data.employee.is_active, 0);

    // Adding a new 24th active employee with ONLY full_name (no code/department/join_date) succeeds
    const add24 = await apiReq(srv.baseUrl, '/api/employees', {
      method: 'POST',
      token: adminToken,
      body: {
        full_name: 'Replacement Employee',
      },
    });
    assert.equal(add24.status, 201);
    assert.match(add24.data.employee.employee_code, /^VPL-\d{3}$/);
    assert.equal(add24.data.employee.department, 'General');

    const reactFail = await apiReq(srv.baseUrl, `/api/employees/${empIds[23]}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { is_active: 1 },
    });
    assert.equal(reactFail.status, 400);
  });

  await t.test('Individual & bulk attendance marking, Sunday Weekly Off, Holidays & Audit Log', async () => {
    // Holiday setup on 2026-12-25
    const hol = await apiReq(srv.baseUrl, '/api/holidays', {
      method: 'POST',
      token: adminToken,
      body: { holiday_date: '2026-12-25', title: 'Christmas Day' },
    });
    assert.equal(hol.status, 201);

    // Check Sunday default Weekly Off on 2026-12-20
    const sunDaily = await apiReq(srv.baseUrl, '/api/attendance/daily?date=2026-12-20', {
      token: adminToken,
    });
    assert.equal(sunDaily.status, 200);
    assert.equal(sunDaily.data.isSunday, true);
    assert.equal(sunDaily.data.rows[0].status, 'Weekly Off');

    // Individual marking with flexible manual IN/OUT
    const mark1 = await apiReq(srv.baseUrl, '/api/attendance/mark', {
      method: 'PUT',
      token: adminToken,
      body: {
        employee_id: empIds[0],
        attendance_date: '2026-12-18',
        status: 'Present',
        in_time: '10:15',
        out_time: '19:00',
        remarks: 'Flexible shift',
        reason: 'Initial mark',
      },
    });
    assert.equal(mark1.status, 200);
    assert.equal(mark1.data.record.worked_minutes, 525);

    // Invalid OUT < IN rejected
    const badTime = await apiReq(srv.baseUrl, '/api/attendance/mark', {
      method: 'PUT',
      token: adminToken,
      body: {
        employee_id: empIds[0],
        attendance_date: '2026-12-18',
        status: 'Present',
        in_time: '18:00',
        out_time: '09:00',
      },
    });
    assert.equal(badTime.status, 400);

    // Correction creates audit trail
    const mark2 = await apiReq(srv.baseUrl, '/api/attendance/mark', {
      method: 'PUT',
      token: adminToken,
      body: {
        employee_id: empIds[0],
        attendance_date: '2026-12-18',
        status: 'Half Day',
        in_time: '10:15',
        out_time: '14:30',
        reason: 'Left early',
      },
    });
    assert.equal(mark2.status, 200);
    assert.equal(mark2.data.record.worked_minutes, 255);

    // Bulk mark remaining
    const bulk = await apiReq(srv.baseUrl, '/api/attendance/bulk', {
      method: 'POST',
      token: adminToken,
      body: {
        employee_ids: [empIds[1], empIds[2], empIds[3]],
        attendance_date: '2026-12-18',
        status: 'Present',
        in_time: '09:30',
        out_time: '18:30',
      },
    });
    assert.equal(bulk.status, 200);
    assert.equal(bulk.data.updatedCount, 3);

    // Audit history contains both CREATE and UPDATE
    const audit = await apiReq(
      srv.baseUrl,
      `/api/attendance/audit?employeeId=${empIds[0]}&date=2026-12-18`,
      { token: adminToken }
    );
    assert.equal(audit.status, 200);
    assert.equal(audit.data.logs.length, 2);
    assert.equal(audit.data.logs[0].old_status, 'Present');
    assert.equal(audit.data.logs[0].new_status, 'Half Day');

    // Unmark attendance individually and verify audit log + daily state
    const unmark1 = await apiReq(srv.baseUrl, '/api/attendance/mark', {
      method: 'PUT',
      token: adminToken,
      body: {
        employee_id: empIds[0],
        attendance_date: '2026-12-18',
        status: 'Unmarked',
        reason: 'Correction clear',
      },
    });
    assert.equal(unmark1.status, 200);
    assert.equal(unmark1.data.record.status, 'Unmarked');

    const dailyAfterUnmark = await apiReq(
      srv.baseUrl,
      '/api/attendance/daily?date=2026-12-18',
      { token: adminToken }
    );
    const unmarkedRow = dailyAfterUnmark.data.rows.find(
      (r) => r.employee_id === empIds[0]
    );
    assert.equal(unmarkedRow.status, 'Unmarked');
    assert.equal(unmarkedRow.is_marked, false);

    // Bulk unmark
    const bulkUnmark = await apiReq(srv.baseUrl, '/api/attendance/bulk', {
      method: 'POST',
      token: adminToken,
      body: {
        employee_ids: [empIds[1]],
        attendance_date: '2026-12-18',
        status: 'Unmarked',
      },
    });
    assert.equal(bulkUnmark.status, 200);
    assert.equal(bulkUnmark.data.updatedCount, 1);

    // Delete newly added employee without history directly; employee with history requires force=true
    const newTempEmp = await apiReq(srv.baseUrl, '/api/employees', {
      method: 'POST',
      token: adminToken,
      body: { full_name: 'Temp Delete Check' },
    });
    // First remove temp 24 limit conflict? Wait: we are at 24 active so add failed unless deactivated first; test deleting empIds[23] (deactivated with no history)
    assert.equal(newTempEmp.status, 400);
    const delNoHist = await apiReq(
      srv.baseUrl,
      `/api/employees/${empIds[23]}`,
      { method: 'DELETE', token: adminToken }
    );
    assert.equal(delNoHist.status, 200);

    const delWithHist = await apiReq(
      srv.baseUrl,
      `/api/employees/${empIds[0]}`,
      { method: 'DELETE', token: adminToken }
    );
    assert.equal(delWithHist.status, 409);
    assert.equal(delWithHist.data.hasHistory, true);
  });

  await t.test('Leave approval syncs to Daily Attendance skipping Sundays & Holidays', async () => {
    // Range 2026-12-19 (Sat) to 2026-12-21 (Mon) -> 2026-12-20 is Sunday, so 2 working days
    const leaveRes = await apiReq(srv.baseUrl, '/api/leaves', {
      method: 'POST',
      token: adminToken,
      body: {
        employee_id: empIds[4],
        leave_type: 'Casual Leave',
        start_date: '2026-12-19',
        end_date: '2026-12-21',
        reason: 'Family function',
        initial_status: 'Approved',
      },
    });
    assert.equal(leaveRes.status, 201);
    assert.equal(leaveRes.data.leave.total_days, 2);

    const monDaily = await apiReq(srv.baseUrl, '/api/attendance/daily?date=2026-12-21', {
      token: adminToken,
    });
    const empRow = monDaily.data.rows.find((r) => r.employee_id === empIds[4]);
    assert.equal(empRow.status, 'Leave');
  });

  await t.test('HR/Staff view-only role enforcement in backend', async () => {
    // Enable HR viewer
    const enableHr = await apiReq(srv.baseUrl, '/api/settings/hr-viewer', {
      method: 'PUT',
      token: adminToken,
      body: {
        enabled: true,
        username: 'hr.viewer',
        full_name: 'HR Observer',
        password: 'HrPassword123!',
      },
    });
    assert.equal(enableHr.status, 200);

    const hrLogin = await apiReq(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'hr.viewer', password: 'HrPassword123!' },
    });
    assert.equal(hrLogin.status, 200);
    assert.equal(hrLogin.data.user.role, 'HR_VIEWER');
    hrToken = hrLogin.data.token;

    // HR can read dashboard, monthly calendar, and reports
    const hrDash = await apiReq(srv.baseUrl, '/api/dashboard', { token: hrToken });
    assert.equal(hrDash.status, 200);

    const hrMonthly = await apiReq(
      srv.baseUrl,
      '/api/attendance/monthly?year=2026&month=12',
      { token: hrToken }
    );
    assert.equal(hrMonthly.status, 200);

    // HR CANNOT mark attendance, add employees, approve leaves, or edit settings
    const hrMark = await apiReq(srv.baseUrl, '/api/attendance/mark', {
      method: 'PUT',
      token: hrToken,
      body: {
        employee_id: empIds[0],
        attendance_date: '2026-12-18',
        status: 'Present',
      },
    });
    assert.equal(hrMark.status, 403);

    const hrAddEmp = await apiReq(srv.baseUrl, '/api/employees', {
      method: 'POST',
      token: hrToken,
      body: {
        employee_code: 'VPL-999',
        full_name: 'Unauthorized',
        department: 'Test',
        join_date: '2026-12-01',
      },
    });
    assert.equal(hrAddEmp.status, 403);

    const hrSettings = await apiReq(srv.baseUrl, '/api/settings', {
      method: 'PUT',
      token: hrToken,
      body: { flexible_hours_note: 'Hacked' },
    });
    assert.equal(hrSettings.status, 403);

    // Disabling HR viewer immediately revokes HR token
    const disableHr = await apiReq(srv.baseUrl, '/api/settings/hr-viewer', {
      method: 'PUT',
      token: adminToken,
      body: { enabled: false },
    });
    assert.equal(disableHr.status, 200);

    const hrAfterDisable = await apiReq(srv.baseUrl, '/api/dashboard', {
      token: hrToken,
    });
    assert.equal(hrAfterDisable.status, 401);
  });

  await t.test('PDF and Excel reports generate valid downloadable binaries', async () => {
    const pdfRes = await apiReq(
      srv.baseUrl,
      '/api/reports/export/pdf?startDate=2026-12-01&endDate=2026-12-31',
      { token: adminToken }
    );
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    assert.equal(pdfRes.buffer.subarray(0, 4).toString(), '%PDF');

    const xlsxRes = await apiReq(
      srv.baseUrl,
      '/api/reports/export/excel?startDate=2026-12-01&endDate=2026-12-31',
      { token: adminToken }
    );
    assert.equal(xlsxRes.status, 200);
    assert.match(
      xlsxRes.headers.get('content-type'),
      /spreadsheetml\.sheet/
    );
    // XLSX is a ZIP archive starting with PK
    assert.equal(xlsxRes.buffer.subarray(0, 2).toString(), 'PK');
  });
});
