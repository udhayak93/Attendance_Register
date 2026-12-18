import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { initDatabase } from './db.js';
import {
  buildAuthMiddleware,
  clearSessionCookie,
  createSessionPayload,
  getSessionSecret,
  hashPassword,
  requireAdmin,
  setSessionCookie,
  signToken,
  verifyPassword,
} from './auth.js';
import {
  computeWorkedMinutes,
  enumerateDates,
  getMonthDates,
  getNowIST,
  getTodayIST,
  isSundayIST,
  isValidDateStr,
  isValidTimeStr,
} from './time.js';
import { generateAttendanceExcel, generateAttendancePDF } from './reports.js';

const VALID_STATUSES = new Set([
  'Present',
  'Absent',
  'Leave',
  'Half Day',
  'Weekly Off',
  'Holiday',
]);
const WORKING_STATUSES = new Set(['Present', 'Half Day']);
const VALID_LEAVE_TYPES = new Set([
  'Casual Leave',
  'Sick Leave',
  'Earned Leave',
  'Compensatory Off',
  'Special Leave',
]);
const MAX_ACTIVE_EMPLOYEES = 24; // Strictly below 25 employees

function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already closed
    }
    throw err;
  }
}

export function createApp(options = {}) {
  const dbPath =
    options.dbPath ||
    process.env.DB_PATH ||
    path.join(process.cwd(), 'data', 'attendance.db');
  const db = initDatabase(dbPath);
  const secret = options.sessionSecret || getSessionSecret(dbPath);
  const requireAuth = buildAuthMiddleware(db, secret);

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timezone: 'Asia/Kolkata', nowIST: getNowIST() });
  });

  // =========================================================================
  // AUTHENTICATION (No public registration; strictly 1 Admin + optional HR)
  // =========================================================================

  app.get('/api/auth/status', (_req, res) => {
    const admin = db
      .prepare("SELECT id FROM users WHERE role = 'ADMIN'")
      .get();
    const settings = db
      .prepare(
        'SELECT company_name, timezone, hr_viewer_enabled FROM company_settings WHERE id = 1'
      )
      .get();
    res.json({
      initialized: Boolean(admin),
      companyName: settings?.company_name || 'VAIKUNTHAN PVT LTD',
      timezone: settings?.timezone || 'Asia/Kolkata',
      hrViewerEnabled: settings?.hr_viewer_enabled === 1,
    });
  });

  app.post('/api/auth/register', (_req, res) => {
    res.status(403).json({
      error: 'Public registration is disabled. Contact the system Administrator.',
    });
  });

  // One-time initial Admin setup when database has zero Admin accounts
  app.post('/api/auth/setup', (req, res) => {
    const { username, full_name, email, password } = req.body || {};
    if (!username || !full_name || !password) {
      return res
        .status(400)
        .json({ error: 'Username, full name, and password are required' });
    }
    if (String(password).length < 8) {
      return res
        .status(400)
        .json({ error: 'Admin password must be at least 8 characters long' });
    }

    try {
      const user = runInTransaction(db, () => {
        const existingAdmin = db
          .prepare("SELECT id FROM users WHERE role = 'ADMIN'")
          .get();
        if (existingAdmin) {
          const err = new Error('System already initialized with an Admin account');
          err.status = 403;
          throw err;
        }
        const now = getNowIST();
        const passwordHash = hashPassword(String(password));
        const info = db
          .prepare(
            `INSERT INTO users (username, full_name, email, role, password_hash, is_enabled, token_version, created_at, updated_at)
             VALUES (?, ?, ?, 'ADMIN', ?, 1, 1, ?, ?)`
          )
          .run(
            String(username).trim(),
            String(full_name).trim(),
            email ? String(email).trim() : null,
            passwordHash,
            now,
            now
          );
        return db
          .prepare(
            'SELECT id, username, full_name, email, role, is_enabled, token_version FROM users WHERE id = ?'
          )
          .get(info.lastInsertRowid);
      });

      const token = signToken(createSessionPayload(user), secret);
      setSessionCookie(res, token);
      res.status(201).json({ user, token });
    } catch (err) {
      if (err.status === 403) {
        return res.status(403).json({ error: err.message });
      }
      if (String(err.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'Admin account already exists or username is taken' });
      }
      return res.status(500).json({ error: 'Failed to initialize Admin account' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) {
      return res
        .status(400)
        .json({ error: 'Username and password are required' });
    }

    const user = db
      .prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE')
      .get(String(username).trim());

    if (!user || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    if (user.is_enabled !== 1) {
      return res.status(403).json({ error: 'This account has been disabled' });
    }

    if (user.role === 'HR_VIEWER') {
      const settings = db
        .prepare('SELECT hr_viewer_enabled FROM company_settings WHERE id = 1')
        .get();
      if (!settings || settings.hr_viewer_enabled !== 1) {
        return res.status(403).json({
          error: 'HR/Staff view-only access is currently disabled by Admin',
        });
      }
    }

    const safeUser = {
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      token_version: user.token_version,
    };

    const token = signToken(createSessionPayload(safeUser), secret);
    setSessionCookie(res, token);
    res.json({ user: safeUser, token });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const settings = db
      .prepare('SELECT * FROM company_settings WHERE id = 1')
      .get();
    res.json({
      user: {
        id: req.user.id,
        username: req.user.username,
        full_name: req.user.full_name,
        email: req.user.email,
        role: req.user.role,
      },
      company: settings,
    });
  });

  app.post('/api/auth/change-password', requireAuth, requireAdmin, (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({ error: 'Current password and new password are required' });
    }
    if (String(newPassword).length < 8) {
      return res
        .status(400)
        .json({ error: 'New password must be at least 8 characters' });
    }

    const admin = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.user.id);
    if (!admin || !verifyPassword(String(currentPassword), admin.password_hash)) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }

    const now = getNowIST();
    const newHash = hashPassword(String(newPassword));
    db.prepare(
      'UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?'
    ).run(newHash, now, admin.id);

    const updated = db
      .prepare(
        'SELECT id, username, full_name, email, role, token_version FROM users WHERE id = ?'
      )
      .get(admin.id);
    const token = signToken(createSessionPayload(updated), secret);
    setSessionCookie(res, token);
    res.json({ ok: true, token });
  });

  // =========================================================================
  // DASHBOARD
  // =========================================================================

  app.get('/api/dashboard', requireAuth, (_req, res) => {
    const today = getTodayIST();
    const isSunday = isSundayIST(today);
    const holiday = db
      .prepare('SELECT * FROM holidays WHERE holiday_date = ?')
      .get(today);

    const activeEmployees = db
      .prepare(
        'SELECT id, employee_code, full_name, designation, department FROM employees WHERE is_active = 1 ORDER BY employee_code ASC'
      )
      .all();
    const totalActive = activeEmployees.length;

    const todayRecords = db
      .prepare('SELECT * FROM attendance_records WHERE attendance_date = ?')
      .all(today);
    const recordMap = new Map(todayRecords.map((r) => [r.employee_id, r]));

    const counts = {
      Present: 0,
      Absent: 0,
      Leave: 0,
      'Half Day': 0,
      'Weekly Off': 0,
      Holiday: 0,
      Unmarked: 0,
    };

    const todaySnapshot = activeEmployees.map((emp) => {
      const rec = recordMap.get(emp.id);
      let effectiveStatus = rec?.status || null;
      if (!effectiveStatus) {
        if (holiday) effectiveStatus = 'Holiday';
        else if (isSunday) effectiveStatus = 'Weekly Off';
        else effectiveStatus = 'Unmarked';
      }
      counts[effectiveStatus] = (counts[effectiveStatus] || 0) + 1;
      return {
        ...emp,
        status: effectiveStatus,
        isExplicitlyMarked: Boolean(rec),
        in_time: rec?.in_time || null,
        out_time: rec?.out_time || null,
        worked_minutes: rec?.worked_minutes ?? null,
      };
    });

    // 14-day attendance trend ending today (IST)
    const [ty, tm, td] = today.split('-').map(Number);
    const startDt = new Date(Date.UTC(ty, tm - 1, td));
    startDt.setUTCDate(startDt.getUTCDate() - 13);
    const startStr = `${startDt.getUTCFullYear()}-${String(
      startDt.getUTCMonth() + 1
    ).padStart(2, '0')}-${String(startDt.getUTCDate()).padStart(2, '0')}`;
    const trendDates = enumerateDates(startStr, today);

    const trendRows = db
      .prepare(
        `SELECT attendance_date, status, COUNT(*) as cnt
         FROM attendance_records
         WHERE attendance_date BETWEEN ? AND ?
         GROUP BY attendance_date, status`
      )
      .all(startStr, today);

    const holidaysRange = db
      .prepare('SELECT holiday_date, title FROM holidays WHERE holiday_date BETWEEN ? AND ?')
      .all(startStr, today);
    const holidaySet = new Set(holidaysRange.map((h) => h.holiday_date));

    const trendMap = new Map();
    for (const row of trendRows) {
      if (!trendMap.has(row.attendance_date)) {
        trendMap.set(row.attendance_date, {});
      }
      trendMap.get(row.attendance_date)[row.status] = row.cnt;
    }

    const trend = trendDates.map((d) => {
      const m = trendMap.get(d) || {};
      return {
        date: d,
        isSunday: isSundayIST(d),
        isHoliday: holidaySet.has(d),
        Present: m.Present || 0,
        'Half Day': m['Half Day'] || 0,
        Leave: m.Leave || 0,
        Absent: m.Absent || 0,
        'Weekly Off': m['Weekly Off'] || 0,
        Holiday: m.Holiday || 0,
      };
    });

    const pendingLeaves = db
      .prepare("SELECT COUNT(*) as cnt FROM leave_requests WHERE status = 'Pending'")
      .get().cnt;

    const recentAudits = db
      .prepare(
        `SELECT a.*, e.employee_code, e.full_name as employee_name
         FROM attendance_audit_logs a
         JOIN employees e ON e.id = a.employee_id
         ORDER BY a.id DESC
         LIMIT 10`
      )
      .all();

    const upcomingHolidays = db
      .prepare(
        'SELECT * FROM holidays WHERE holiday_date >= ? ORDER BY holiday_date ASC LIMIT 5'
      )
      .all(today);

    res.json({
      today,
      isSunday,
      holiday,
      totalActive,
      maxEmployees: MAX_ACTIVE_EMPLOYEES,
      counts,
      pendingLeaves,
      todaySnapshot,
      trend,
      recentAudits,
      upcomingHolidays,
    });
  });

  // =========================================================================
  // EMPLOYEE DIRECTORY (Strictly < 25 active employees)
  // =========================================================================

  app.get('/api/employees', requireAuth, (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const search = String(req.query.search || '').trim().toLowerCase();
    const department = String(req.query.department || '').trim();

    let sql = 'SELECT * FROM employees WHERE 1=1';
    const params = [];

    if (!includeInactive) {
      sql += ' AND is_active = 1';
    }
    if (department) {
      sql += ' AND department = ?';
      params.push(department);
    }
    if (search) {
      sql +=
        ' AND (LOWER(full_name) LIKE ? OR LOWER(employee_code) LIKE ? OR LOWER(designation) LIKE ? OR LOWER(department) LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    sql += ' ORDER BY is_active DESC, employee_code ASC';

    const employees = db.prepare(sql).all(...params);
    const activeCount = db
      .prepare('SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1')
      .get().cnt;
    const departments = db
      .prepare('SELECT DISTINCT department FROM employees ORDER BY department ASC')
      .all()
      .map((r) => r.department);

    res.json({
      employees,
      activeCount,
      maxAllowed: MAX_ACTIVE_EMPLOYEES,
      departments,
    });
  });

  app.post('/api/employees', requireAuth, requireAdmin, (req, res) => {
    const {
      employee_code,
      full_name,
      designation,
      department,
      email,
      phone,
      join_date,
    } = req.body || {};

    if (!employee_code || !full_name || !designation || !department || !join_date) {
      return res.status(400).json({
        error:
          'Employee code, full name, designation, department, and join date are required',
      });
    }
    if (!isValidDateStr(join_date)) {
      return res.status(400).json({ error: 'Invalid join date (YYYY-MM-DD)' });
    }

    try {
      const created = runInTransaction(db, () => {
        const activeCount = db
          .prepare('SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1')
          .get().cnt;
        if (activeCount >= MAX_ACTIVE_EMPLOYEES) {
          const err = new Error(
            `Employee limit reached: VAIKUNTHAN PVT LTD must have below 25 active employees (maximum ${MAX_ACTIVE_EMPLOYEES}).`
          );
          err.status = 400;
          throw err;
        }

        const now = getNowIST();
        const info = db
          .prepare(
            `INSERT INTO employees (employee_code, full_name, designation, department, email, phone, join_date, is_active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
          )
          .run(
            String(employee_code).trim().toUpperCase(),
            String(full_name).trim(),
            String(designation).trim(),
            String(department).trim(),
            email ? String(email).trim() : null,
            phone ? String(phone).trim() : null,
            join_date,
            now,
            now
          );
        return db
          .prepare('SELECT * FROM employees WHERE id = ?')
          .get(info.lastInsertRowid);
      });

      res.status(201).json({ employee: created });
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      if (String(err.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'An employee with this employee code already exists' });
      }
      return res.status(500).json({ error: 'Failed to create employee' });
    }
  });

  app.put('/api/employees/:id', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const {
      employee_code,
      full_name,
      designation,
      department,
      email,
      phone,
      join_date,
    } = req.body || {};

    if (!employee_code || !full_name || !designation || !department || !join_date) {
      return res.status(400).json({
        error:
          'Employee code, full name, designation, department, and join date are required',
      });
    }
    if (!isValidDateStr(join_date)) {
      return res.status(400).json({ error: 'Invalid join date (YYYY-MM-DD)' });
    }

    try {
      const now = getNowIST();
      db.prepare(
        `UPDATE employees
         SET employee_code = ?, full_name = ?, designation = ?, department = ?,
             email = ?, phone = ?, join_date = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        String(employee_code).trim().toUpperCase(),
        String(full_name).trim(),
        String(designation).trim(),
        String(department).trim(),
        email ? String(email).trim() : null,
        phone ? String(phone).trim() : null,
        join_date,
        now,
        id
      );
      const updated = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
      res.json({ employee: updated });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'Employee code already belongs to another employee' });
      }
      return res.status(500).json({ error: 'Failed to update employee' });
    }
  });

  app.patch('/api/employees/:id/status', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const { is_active } = req.body || {};
    if (is_active !== 0 && is_active !== 1 && typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active must be boolean or 0/1' });
    }
    const nextActive = is_active ? 1 : 0;

    try {
      const updated = runInTransaction(db, () => {
        const existing = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
        if (!existing) {
          const err = new Error('Employee not found');
          err.status = 404;
          throw err;
        }
        if (nextActive === 1 && existing.is_active === 0) {
          const activeCount = db
            .prepare('SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1')
            .get().cnt;
          if (activeCount >= MAX_ACTIVE_EMPLOYEES) {
            const err = new Error(
              `Cannot reactivate: maximum ${MAX_ACTIVE_EMPLOYEES} active employees allowed (< 25).`
            );
            err.status = 400;
            throw err;
          }
        }
        const now = getNowIST();
        db.prepare('UPDATE employees SET is_active = ?, updated_at = ? WHERE id = ?').run(
          nextActive,
          now,
          id
        );
        return db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
      });

      res.json({ employee: updated });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to change employee status' });
    }
  });

  // =========================================================================
  // DAILY ATTENDANCE REGISTER & AUDIT HISTORY
  // =========================================================================

  function upsertAttendanceAndAudit({
    employeeId,
    attendanceDate,
    status,
    inTime,
    outTime,
    remarks,
    reason,
    actor,
    actionOverride,
  }) {
    const cleanIn = WORKING_STATUSES.has(status) && inTime ? inTime : null;
    const cleanOut = WORKING_STATUSES.has(status) && outTime ? outTime : null;

    if (!isValidTimeStr(cleanIn) || !isValidTimeStr(cleanOut)) {
      const err = new Error('IN and OUT times must be valid HH:MM (24-hour) format');
      err.status = 400;
      throw err;
    }

    const workedMinutes = computeWorkedMinutes(cleanIn, cleanOut);
    if (workedMinutes === -1) {
      const err = new Error('OUT time cannot be earlier than IN time');
      err.status = 400;
      throw err;
    }

    const cleanRemarks = remarks ? String(remarks).trim() : '';
    const now = getNowIST();

    const existing = db
      .prepare(
        'SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = ?'
      )
      .get(employeeId, attendanceDate);

    let recordId;
    let action;

    if (!existing) {
      const info = db
        .prepare(
          `INSERT INTO attendance_records
           (employee_id, attendance_date, status, in_time, out_time, worked_minutes, remarks, marked_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          employeeId,
          attendanceDate,
          status,
          cleanIn,
          cleanOut,
          workedMinutes,
          cleanRemarks,
          actor.id,
          now,
          now
        );
      recordId = info.lastInsertRowid;
      action = actionOverride || 'CREATE';
    } else {
      db.prepare(
        `UPDATE attendance_records
         SET status = ?, in_time = ?, out_time = ?, worked_minutes = ?, remarks = ?, marked_by = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        status,
        cleanIn,
        cleanOut,
        workedMinutes,
        cleanRemarks,
        actor.id,
        now,
        existing.id
      );
      recordId = existing.id;
      action = actionOverride || 'UPDATE';
    }

    db.prepare(
      `INSERT INTO attendance_audit_logs
       (attendance_record_id, employee_id, attendance_date, action,
        old_status, new_status, old_in_time, new_in_time,
        old_out_time, new_out_time, old_remarks, new_remarks,
        reason, changed_by, changed_by_name, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      recordId,
      employeeId,
      attendanceDate,
      action,
      existing ? existing.status : null,
      status,
      existing ? existing.in_time : null,
      cleanIn,
      existing ? existing.out_time : null,
      cleanOut,
      existing ? existing.remarks : null,
      cleanRemarks,
      reason ? String(reason).trim() : '',
      actor.id,
      actor.full_name,
      now
    );

    return db
      .prepare('SELECT * FROM attendance_records WHERE id = ?')
      .get(recordId);
  }

  app.get('/api/attendance/daily', requireAuth, (req, res) => {
    const date = String(req.query.date || getTodayIST());
    if (!isValidDateStr(date)) {
      return res.status(400).json({ error: 'Invalid date format (YYYY-MM-DD)' });
    }

    const isSunday = isSundayIST(date);
    const holiday = db
      .prepare('SELECT * FROM holidays WHERE holiday_date = ?')
      .get(date);

    // Include all active employees plus any inactive employee who has a record on this date
    const employees = db
      .prepare(
        `SELECT e.*,
                ar.id as record_id,
                ar.status as recorded_status,
                ar.in_time,
                ar.out_time,
                ar.worked_minutes,
                ar.remarks,
                ar.updated_at as record_updated_at
         FROM employees e
         LEFT JOIN attendance_records ar
           ON ar.employee_id = e.id AND ar.attendance_date = ?
         WHERE e.is_active = 1 OR ar.id IS NOT NULL
         ORDER BY e.is_active DESC, e.employee_code ASC`
      )
      .all(date);

    const rows = employees.map((row) => {
      const defaultStatus = holiday
        ? 'Holiday'
        : isSunday
          ? 'Weekly Off'
          : null;
      return {
        employee_id: row.id,
        employee_code: row.employee_code,
        full_name: row.full_name,
        designation: row.designation,
        department: row.department,
        is_active: row.is_active === 1,
        record_id: row.record_id || null,
        status: row.recorded_status || defaultStatus || 'Unmarked',
        is_marked: Boolean(row.recorded_status),
        in_time: row.in_time || '',
        out_time: row.out_time || '',
        worked_minutes: row.worked_minutes ?? null,
        remarks: row.remarks || '',
        updated_at: row.record_updated_at || null,
      };
    });

    const summary = {
      total: rows.length,
      Present: 0,
      Absent: 0,
      Leave: 0,
      'Half Day': 0,
      'Weekly Off': 0,
      Holiday: 0,
      Unmarked: 0,
    };
    for (const r of rows) {
      summary[r.status] = (summary[r.status] || 0) + 1;
    }

    res.json({
      date,
      isSunday,
      holiday: holiday || null,
      rows,
      summary,
    });
  });

  app.put('/api/attendance/mark', requireAuth, requireAdmin, (req, res) => {
    const {
      employee_id,
      attendance_date,
      status,
      in_time,
      out_time,
      remarks,
      reason,
    } = req.body || {};

    const empId = Number(employee_id);
    if (!empId || !isValidDateStr(attendance_date)) {
      return res
        .status(400)
        .json({ error: 'Valid employee_id and attendance_date (YYYY-MM-DD) are required' });
    }
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid attendance status' });
    }

    try {
      const record = runInTransaction(db, () => {
        const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(empId);
        if (!emp) {
          const err = new Error('Employee not found');
          err.status = 404;
          throw err;
        }
        return upsertAttendanceAndAudit({
          employeeId: empId,
          attendanceDate: attendance_date,
          status,
          inTime: in_time || null,
          outTime: out_time || null,
          remarks,
          reason,
          actor: req.user,
        });
      });

      res.json({ record });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to mark attendance' });
    }
  });

  app.post('/api/attendance/bulk', requireAuth, requireAdmin, (req, res) => {
    const {
      employee_ids,
      attendance_date,
      status,
      in_time,
      out_time,
      remarks,
      reason,
    } = req.body || {};

    if (!Array.isArray(employee_ids) || employee_ids.length === 0) {
      return res
        .status(400)
        .json({ error: 'Select at least one employee for bulk marking' });
    }
    if (!isValidDateStr(attendance_date)) {
      return res.status(400).json({ error: 'Invalid attendance_date (YYYY-MM-DD)' });
    }
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid attendance status' });
    }

    const uniqueIds = [...new Set(employee_ids.map(Number).filter(Boolean))];
    if (uniqueIds.length === 0) {
      return res.status(400).json({ error: 'No valid employee IDs provided' });
    }

    try {
      const records = runInTransaction(db, () => {
        const results = [];
        for (const empId of uniqueIds) {
          const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(empId);
          if (!emp) {
            const err = new Error(`Employee ID ${empId} not found`);
            err.status = 404;
            throw err;
          }
          results.push(
            upsertAttendanceAndAudit({
              employeeId: empId,
              attendanceDate: attendance_date,
              status,
              inTime: in_time || null,
              outTime: out_time || null,
              remarks,
              reason: reason || 'Bulk attendance update',
              actor: req.user,
              actionOverride: 'BULK_MARK',
            })
          );
        }
        return results;
      });

      res.json({ updatedCount: records.length, records });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to process bulk attendance' });
    }
  });

  app.get('/api/attendance/audit', requireAuth, (req, res) => {
    const employeeId = req.query.employeeId ? Number(req.query.employeeId) : null;
    const date = req.query.date ? String(req.query.date) : null;
    const startDate = req.query.startDate ? String(req.query.startDate) : null;
    const endDate = req.query.endDate ? String(req.query.endDate) : null;
    const limit = Math.min(Number(req.query.limit) || 100, 500);

    let sql = `
      SELECT a.*, e.employee_code, e.full_name as employee_name, e.department
      FROM attendance_audit_logs a
      JOIN employees e ON e.id = a.employee_id
      WHERE 1=1
    `;
    const params = [];

    if (employeeId) {
      sql += ' AND a.employee_id = ?';
      params.push(employeeId);
    }
    if (date && isValidDateStr(date)) {
      sql += ' AND a.attendance_date = ?';
      params.push(date);
    }
    if (startDate && endDate && isValidDateStr(startDate) && isValidDateStr(endDate)) {
      sql += ' AND a.attendance_date BETWEEN ? AND ?';
      params.push(startDate, endDate);
    }
    sql += ' ORDER BY a.id DESC LIMIT ?';
    params.push(limit);

    const logs = db.prepare(sql).all(...params);
    res.json({ logs });
  });

  // =========================================================================
  // MONTHLY ATTENDANCE CALENDAR
  // =========================================================================

  app.get('/api/attendance/monthly', requireAuth, (req, res) => {
    const today = getTodayIST();
    const [curYear, curMonth] = today.split('-').map(Number);
    const year = Number(req.query.year) || curYear;
    const month = Number(req.query.month) || curMonth;

    if (year < 2000 || year > 2100 || month < 1 || month > 12) {
      return res.status(400).json({ error: 'Invalid year or month' });
    }

    const dates = getMonthDates(year, month);
    const startDate = dates[0];
    const endDate = dates[dates.length - 1];

    const holidays = db
      .prepare('SELECT * FROM holidays WHERE holiday_date BETWEEN ? AND ?')
      .all(startDate, endDate);
    const holidayMap = Object.fromEntries(holidays.map((h) => [h.holiday_date, h]));

    const employees = db
      .prepare(
        `SELECT DISTINCT e.*
         FROM employees e
         LEFT JOIN attendance_records ar
           ON ar.employee_id = e.id AND ar.attendance_date BETWEEN ? AND ?
         WHERE e.is_active = 1 OR ar.id IS NOT NULL
         ORDER BY e.is_active DESC, e.employee_code ASC`
      )
      .all(startDate, endDate);

    const records = db
      .prepare(
        'SELECT * FROM attendance_records WHERE attendance_date BETWEEN ? AND ?'
      )
      .all(startDate, endDate);

    const recordByEmpDate = {};
    for (const r of records) {
      if (!recordByEmpDate[r.employee_id]) recordByEmpDate[r.employee_id] = {};
      recordByEmpDate[r.employee_id][r.attendance_date] = r;
    }

    const calendarDays = dates.map((d) => ({
      date: d,
      day: Number(d.slice(8, 10)),
      isSunday: isSundayIST(d),
      holiday: holidayMap[d] || null,
    }));

    const rows = employees.map((emp) => {
      const empRecords = recordByEmpDate[emp.id] || {};
      const summary = {
        present: 0,
        absent: 0,
        leave: 0,
        half_day: 0,
        weekly_off: 0,
        holiday: 0,
        total_worked_minutes: 0,
      };
      const cells = {};

      for (const dInfo of calendarDays) {
        const rec = empRecords[dInfo.date];
        const status =
          rec?.status ||
          (dInfo.holiday ? 'Holiday' : dInfo.isSunday ? 'Weekly Off' : 'Unmarked');

        cells[dInfo.date] = {
          status,
          isExplicit: Boolean(rec),
          in_time: rec?.in_time || null,
          out_time: rec?.out_time || null,
          worked_minutes: rec?.worked_minutes ?? null,
          remarks: rec?.remarks || '',
        };

        if (status === 'Present') summary.present++;
        else if (status === 'Absent') summary.absent++;
        else if (status === 'Leave') summary.leave++;
        else if (status === 'Half Day') summary.half_day++;
        else if (status === 'Weekly Off') summary.weekly_off++;
        else if (status === 'Holiday') summary.holiday++;

        if (rec?.worked_minutes && rec.worked_minutes > 0) {
          summary.total_worked_minutes += rec.worked_minutes;
        }
      }

      return {
        employee_id: emp.id,
        employee_code: emp.employee_code,
        full_name: emp.full_name,
        department: emp.department,
        designation: emp.designation,
        is_active: emp.is_active === 1,
        cells,
        summary,
      };
    });

    res.json({
      year,
      month,
      days: calendarDays,
      rows,
    });
  });

  // =========================================================================
  // LEAVE MANAGEMENT
  // =========================================================================

  function syncApprovedLeaveToAttendance(leave, actor) {
    const dates = enumerateDates(leave.start_date, leave.end_date);
    const holidays = db
      .prepare('SELECT holiday_date FROM holidays WHERE holiday_date BETWEEN ? AND ?')
      .all(leave.start_date, leave.end_date);
    const holidaySet = new Set(holidays.map((h) => h.holiday_date));

    for (const d of dates) {
      if (isSundayIST(d) || holidaySet.has(d)) continue;
      upsertAttendanceAndAudit({
        employeeId: leave.employee_id,
        attendanceDate: d,
        status: 'Leave',
        inTime: null,
        outTime: null,
        remarks: `${leave.leave_type}: ${leave.reason}`,
        reason: `Leave #${leave.id} approved (${leave.leave_type})`,
        actor,
        actionOverride: 'LEAVE_SYNC',
      });
    }
  }

  app.get('/api/leaves', requireAuth, (req, res) => {
    const status = req.query.status ? String(req.query.status) : null;
    const employeeId = req.query.employeeId ? Number(req.query.employeeId) : null;

    let sql = `
      SELECT lr.*, e.employee_code, e.full_name as employee_name, e.department,
             u.full_name as reviewer_name
      FROM leave_requests lr
      JOIN employees e ON e.id = lr.employee_id
      LEFT JOIN users u ON u.id = lr.reviewed_by
      WHERE 1=1
    `;
    const params = [];
    if (status) {
      sql += ' AND lr.status = ?';
      params.push(status);
    }
    if (employeeId) {
      sql += ' AND lr.employee_id = ?';
      params.push(employeeId);
    }
    sql += ' ORDER BY lr.id DESC';

    const leaves = db.prepare(sql).all(...params);
    res.json({ leaves });
  });

  app.post('/api/leaves', requireAuth, requireAdmin, (req, res) => {
    const { employee_id, leave_type, start_date, end_date, reason, initial_status } =
      req.body || {};

    const empId = Number(employee_id);
    if (
      !empId ||
      !VALID_LEAVE_TYPES.has(leave_type) ||
      !isValidDateStr(start_date) ||
      !isValidDateStr(end_date) ||
      !reason
    ) {
      return res.status(400).json({
        error:
          'Valid employee, leave type, start date, end date, and reason are required',
      });
    }
    if (end_date < start_date) {
      return res
        .status(400)
        .json({ error: 'End date cannot be earlier than start date' });
    }

    const dates = enumerateDates(start_date, end_date);
    if (dates.length > 60) {
      return res
        .status(400)
        .json({ error: 'Single leave request cannot exceed 60 calendar days' });
    }

    const holidays = db
      .prepare('SELECT holiday_date FROM holidays WHERE holiday_date BETWEEN ? AND ?')
      .all(start_date, end_date);
    const holidaySet = new Set(holidays.map((h) => h.holiday_date));
    const workingDays = dates.filter((d) => !isSundayIST(d) && !holidaySet.has(d));

    if (workingDays.length === 0) {
      return res.status(400).json({
        error:
          'Selected range contains only Sundays or Holidays; no working days to mark as Leave',
      });
    }

    const targetStatus = initial_status === 'Approved' ? 'Approved' : 'Pending';

    try {
      const created = runInTransaction(db, () => {
        const emp = db.prepare('SELECT id FROM employees WHERE id = ?').get(empId);
        if (!emp) {
          const err = new Error('Employee not found');
          err.status = 404;
          throw err;
        }

        const now = getNowIST();
        const info = db
          .prepare(
            `INSERT INTO leave_requests
             (employee_id, leave_type, start_date, end_date, total_days, reason, status, reviewed_by, reviewed_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            empId,
            leave_type,
            start_date,
            end_date,
            workingDays.length,
            String(reason).trim(),
            targetStatus,
            targetStatus === 'Approved' ? req.user.id : null,
            targetStatus === 'Approved' ? now : null,
            now,
            now
          );

        const leaveRow = db
          .prepare('SELECT * FROM leave_requests WHERE id = ?')
          .get(info.lastInsertRowid);

        if (targetStatus === 'Approved') {
          syncApprovedLeaveToAttendance(leaveRow, req.user);
        }

        return db
          .prepare(
            `SELECT lr.*, e.employee_code, e.full_name as employee_name, e.department
             FROM leave_requests lr
             JOIN employees e ON e.id = lr.employee_id
             WHERE lr.id = ?`
          )
          .get(leaveRow.id);
      });

      res.status(201).json({ leave: created });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to create leave record' });
    }
  });

  app.patch('/api/leaves/:id/status', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!['Approved', 'Rejected', 'Cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid leave status transition' });
    }

    try {
      const updated = runInTransaction(db, () => {
        const existing = db
          .prepare('SELECT * FROM leave_requests WHERE id = ?')
          .get(id);
        if (!existing) {
          const err = new Error('Leave request not found');
          err.status = 404;
          throw err;
        }
        if (existing.status === status) {
          return existing;
        }

        const now = getNowIST();
        db.prepare(
          `UPDATE leave_requests
           SET status = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
           WHERE id = ?`
        ).run(status, req.user.id, now, now, id);

        const nextRow = db
          .prepare('SELECT * FROM leave_requests WHERE id = ?')
          .get(id);

        if (status === 'Approved') {
          syncApprovedLeaveToAttendance(nextRow, req.user);
        }

        return db
          .prepare(
            `SELECT lr.*, e.employee_code, e.full_name as employee_name, e.department
             FROM leave_requests lr
             JOIN employees e ON e.id = lr.employee_id
             WHERE lr.id = ?`
          )
          .get(id);
      });

      res.json({ leave: updated });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to update leave request' });
    }
  });

  // =========================================================================
  // ATTENDANCE REPORTS & EXPORTS (PDF & EXCEL — Zero Salary Calculation)
  // =========================================================================

  function buildReportDataset(query) {
    const today = getTodayIST();
    const firstOfMonth = `${today.slice(0, 7)}-01`;
    const startDate =
      query.startDate && isValidDateStr(query.startDate)
        ? query.startDate
        : firstOfMonth;
    const endDate =
      query.endDate && isValidDateStr(query.endDate) ? query.endDate : today;
    const employeeId = query.employeeId ? Number(query.employeeId) : null;
    const department = query.department ? String(query.department).trim() : null;
    const statusFilter =
      query.status && VALID_STATUSES.has(query.status) ? query.status : null;

    if (endDate < startDate) {
      const err = new Error('End date cannot be earlier than start date');
      err.status = 400;
      throw err;
    }

    const settings = db
      .prepare('SELECT company_name FROM company_settings WHERE id = 1')
      .get();
    const companyName = settings?.company_name || 'VAIKUNTHAN PVT LTD';

    let empSql = `
      SELECT DISTINCT e.*
      FROM employees e
      LEFT JOIN attendance_records ar
        ON ar.employee_id = e.id AND ar.attendance_date BETWEEN ? AND ?
      WHERE (e.is_active = 1 OR ar.id IS NOT NULL)
    `;
    const empParams = [startDate, endDate];
    if (employeeId) {
      empSql += ' AND e.id = ?';
      empParams.push(employeeId);
    }
    if (department) {
      empSql += ' AND e.department = ?';
      empParams.push(department);
    }
    empSql += ' ORDER BY e.employee_code ASC';
    const employees = db.prepare(empSql).all(...empParams);

    let detSql = `
      SELECT ar.*, e.employee_code, e.full_name, e.department, e.designation
      FROM attendance_records ar
      JOIN employees e ON e.id = ar.employee_id
      WHERE ar.attendance_date BETWEEN ? AND ?
    `;
    const detParams = [startDate, endDate];
    if (employeeId) {
      detSql += ' AND ar.employee_id = ?';
      detParams.push(employeeId);
    }
    if (department) {
      detSql += ' AND e.department = ?';
      detParams.push(department);
    }
    if (statusFilter) {
      detSql += ' AND ar.status = ?';
      detParams.push(statusFilter);
    }
    detSql += ' ORDER BY ar.attendance_date DESC, e.employee_code ASC';
    const detailRows = db.prepare(detSql).all(...detParams);

    // Build per-employee summary
    const summaryMap = new Map();
    for (const e of employees) {
      summaryMap.set(e.id, {
        employee_id: e.id,
        employee_code: e.employee_code,
        full_name: e.full_name,
        department: e.department,
        designation: e.designation,
        present: 0,
        absent: 0,
        leave: 0,
        half_day: 0,
        weekly_off: 0,
        holiday: 0,
        total_worked_minutes: 0,
      });
    }

    for (const r of detailRows) {
      const s = summaryMap.get(r.employee_id);
      if (!s) continue;
      if (r.status === 'Present') s.present++;
      else if (r.status === 'Absent') s.absent++;
      else if (r.status === 'Leave') s.leave++;
      else if (r.status === 'Half Day') s.half_day++;
      else if (r.status === 'Weekly Off') s.weekly_off++;
      else if (r.status === 'Holiday') s.holiday++;
      if (r.worked_minutes && r.worked_minutes > 0) {
        s.total_worked_minutes += r.worked_minutes;
      }
    }

    let auditSql = `
      SELECT a.*, e.employee_code, e.full_name as employee_name
      FROM attendance_audit_logs a
      JOIN employees e ON e.id = a.employee_id
      WHERE a.attendance_date BETWEEN ? AND ?
    `;
    const auditParams = [startDate, endDate];
    if (employeeId) {
      auditSql += ' AND a.employee_id = ?';
      auditParams.push(employeeId);
    }
    if (department) {
      auditSql += ' AND e.department = ?';
      auditParams.push(department);
    }
    auditSql += ' ORDER BY a.id DESC LIMIT 300';
    const auditRows = db.prepare(auditSql).all(...auditParams);

    const filterParts = [];
    if (employeeId && employees[0]) {
      filterParts.push(`Employee: ${employees[0].full_name}`);
    } else {
      filterParts.push('All Employees');
    }
    if (department) filterParts.push(`Dept: ${department}`);
    if (statusFilter) filterParts.push(`Status: ${statusFilter}`);

    return {
      companyName,
      startDate,
      endDate,
      filterLabel: filterParts.join(' | '),
      summaryRows: Array.from(summaryMap.values()),
      detailRows,
      auditRows,
    };
  }

  app.get('/api/reports/preview', requireAuth, (req, res) => {
    try {
      const data = buildReportDataset(req.query);
      res.json(data);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to generate report preview' });
    }
  });

  app.get('/api/reports/export/pdf', requireAuth, async (req, res) => {
    try {
      const data = buildReportDataset(req.query);
      const buffer = await generateAttendancePDF(data);
      const filename = `VAIKUNTHAN_Attendance_${data.startDate}_to_${data.endDate}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to export PDF report' });
    }
  });

  app.get('/api/reports/export/excel', requireAuth, async (req, res) => {
    try {
      const data = buildReportDataset(req.query);
      const buffer = await generateAttendanceExcel(data);
      const filename = `VAIKUNTHAN_Attendance_${data.startDate}_to_${data.endDate}.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(Buffer.from(buffer));
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to export Excel report' });
    }
  });

  // =========================================================================
  // COMPANY SETTINGS & HOLIDAYS
  // =========================================================================

  app.get('/api/settings', requireAuth, (_req, res) => {
    const settings = db
      .prepare('SELECT * FROM company_settings WHERE id = 1')
      .get();
    const admin = db
      .prepare(
        "SELECT id, username, full_name, email, created_at FROM users WHERE role = 'ADMIN'"
      )
      .get();
    const hrViewer = db
      .prepare(
        "SELECT id, username, full_name, email, is_enabled, updated_at FROM users WHERE role = 'HR_VIEWER'"
      )
      .get();
    const holidays = db
      .prepare('SELECT * FROM holidays ORDER BY holiday_date ASC')
      .all();

    res.json({
      settings,
      admin,
      hrViewer: hrViewer || null,
      holidays,
    });
  });

  app.put('/api/settings', requireAuth, requireAdmin, (req, res) => {
    const { flexible_hours_note } = req.body || {};
    const now = getNowIST();
    db.prepare(
      `UPDATE company_settings
       SET flexible_hours_note = ?, updated_at = ?
       WHERE id = 1`
    ).run(
      flexible_hours_note
        ? String(flexible_hours_note).trim()
        : 'Flexible working hours — manual IN/OUT attendance entry',
      now
    );

    const settings = db
      .prepare('SELECT * FROM company_settings WHERE id = 1')
      .get();
    res.json({ settings });
  });

  app.put('/api/settings/hr-viewer', requireAuth, requireAdmin, (req, res) => {
    const { enabled, username, full_name, password } = req.body || {};
    const isEnabled = enabled ? 1 : 0;

    try {
      const result = runInTransaction(db, () => {
        const now = getNowIST();
        const existingHr = db
          .prepare("SELECT * FROM users WHERE role = 'HR_VIEWER'")
          .get();

        if (isEnabled === 1 && !existingHr) {
          if (!username || !full_name || !password) {
            const err = new Error(
              'Username, full name, and password (min 8 chars) are required to enable HR/Staff view-only access'
            );
            err.status = 400;
            throw err;
          }
          if (String(password).length < 8) {
            const err = new Error('HR/Staff password must be at least 8 characters');
            err.status = 400;
            throw err;
          }
          db.prepare(
            `INSERT INTO users (username, full_name, email, role, password_hash, is_enabled, token_version, created_at, updated_at)
             VALUES (?, ?, NULL, 'HR_VIEWER', ?, 1, 1, ?, ?)`
          ).run(
            String(username).trim(),
            String(full_name).trim(),
            hashPassword(String(password)),
            now,
            now
          );
        } else if (existingHr) {
          if (password && String(password).length < 8) {
            const err = new Error('HR/Staff password must be at least 8 characters');
            err.status = 400;
            throw err;
          }
          const nextUsername = username
            ? String(username).trim()
            : existingHr.username;
          const nextName = full_name
            ? String(full_name).trim()
            : existingHr.full_name;
          const nextHash = password
            ? hashPassword(String(password))
            : existingHr.password_hash;
          // Bump token_version whenever disabled or password changed
          const bumpVersion = isEnabled === 0 || Boolean(password) ? 1 : 0;
          db.prepare(
            `UPDATE users
             SET username = ?, full_name = ?, password_hash = ?, is_enabled = ?,
                 token_version = token_version + ?, updated_at = ?
             WHERE id = ?`
          ).run(
            nextUsername,
            nextName,
            nextHash,
            isEnabled,
            bumpVersion,
            now,
            existingHr.id
          );
        }

        db.prepare(
          'UPDATE company_settings SET hr_viewer_enabled = ?, updated_at = ? WHERE id = 1'
        ).run(isEnabled, now);

        return {
          settings: db
            .prepare('SELECT * FROM company_settings WHERE id = 1')
            .get(),
          hrViewer: db
            .prepare(
              "SELECT id, username, full_name, is_enabled, updated_at FROM users WHERE role = 'HR_VIEWER'"
            )
            .get(),
        };
      });

      res.json(result);
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      if (String(err.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'Username is already in use by the Admin account' });
      }
      return res
        .status(500)
        .json({ error: 'Failed to update HR/Staff view-only access' });
    }
  });

  app.get('/api/holidays', requireAuth, (_req, res) => {
    const holidays = db
      .prepare('SELECT * FROM holidays ORDER BY holiday_date ASC')
      .all();
    res.json({ holidays });
  });

  app.post('/api/holidays', requireAuth, requireAdmin, (req, res) => {
    const { holiday_date, title, description } = req.body || {};
    if (!isValidDateStr(holiday_date) || !title) {
      return res
        .status(400)
        .json({ error: 'Valid holiday_date (YYYY-MM-DD) and title are required' });
    }
    try {
      const now = getNowIST();
      const info = db
        .prepare(
          'INSERT INTO holidays (holiday_date, title, description, created_at) VALUES (?, ?, ?, ?)'
        )
        .run(
          holiday_date,
          String(title).trim(),
          description ? String(description).trim() : '',
          now
        );
      const holiday = db
        .prepare('SELECT * FROM holidays WHERE id = ?')
        .get(info.lastInsertRowid);
      res.status(201).json({ holiday });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'A holiday is already configured on this date' });
      }
      return res.status(500).json({ error: 'Failed to add holiday' });
    }
  });

  app.delete('/api/holidays/:id', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const info = db.prepare('DELETE FROM holidays WHERE id = ?').run(id);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Holiday not found' });
    }
    res.json({ ok: true });
  });

  // Serve built frontend in production
  const distDir = path.join(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, db };
}
