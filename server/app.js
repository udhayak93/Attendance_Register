import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { createDatabase, isUniqueError } from './db.js';
import {
  buildAuthMiddleware,
  clearSessionCookie,
  createSessionPayload,
  extractTokenFromRequest,
  getSessionSecret,
  hashPassword,
  requireAdmin,
  setSessionCookie,
  signToken,
  verifyPassword,
  verifyToken,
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

export function createApp(options = {}) {
  const dbPath = options.dbPath;
  const db = createDatabase({ dbPath });
  const secret =
    options.sessionSecret ||
    getSessionSecret(
      dbPath ||
        process.env.DB_PATH ||
        path.join(process.cwd(), 'data', 'attendance.db')
    );
  const requireAuth = buildAuthMiddleware(db, secret);

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      databaseConfigured: db.configured,
      dialect: db.dialect || null,
      timezone: 'Asia/Kolkata',
      nowIST: getNowIST(),
    });
  });

  // Guard if deployed to Vercel without persistent Postgres or Turso URL
  app.use('/api', (req, res, next) => {
    if (req.path === '/health') return next();
    if (!db.configured) {
      return res.status(503).json({
        databaseConfigured: false,
        error:
          'Persistent database is not configured. Connect a PostgreSQL (DATABASE_URL / POSTGRES_URL) or Turso (TURSO_DATABASE_URL) database in Vercel Project Settings -> Environment Variables.',
      });
    }
    next();
  });

  // =========================================================================
  // AUTHENTICATION (No public registration; strictly 1 Admin + optional HR)
  // =========================================================================

  // Combined boot endpoint (single round-trip for auth status + active user)
  app.get('/api/auth/session', async (req, res, next) => {
    try {
      const token = extractTokenFromRequest(req);
      const payload = verifyToken(token, secret);

      const [admin, settings, candidateUser] = await Promise.all([
        db.get("SELECT id FROM users WHERE role = 'ADMIN'"),
        db.get(
          'SELECT company_name, timezone, hr_viewer_enabled FROM company_settings WHERE id = 1'
        ),
        payload
          ? db.get(
              'SELECT id, username, full_name, email, role, is_enabled, token_version FROM users WHERE id = ?',
              [payload.sub]
            )
          : Promise.resolve(null),
      ]);

      let activeUser = null;
      if (
        candidateUser &&
        candidateUser.is_enabled === 1 &&
        candidateUser.token_version === payload.tv &&
        (candidateUser.role !== 'HR_VIEWER' ||
          settings?.hr_viewer_enabled === 1)
      ) {
        activeUser = {
          id: candidateUser.id,
          username: candidateUser.username,
          full_name: candidateUser.full_name,
          email: candidateUser.email,
          role: candidateUser.role,
        };
      }

      res.json({
        databaseConfigured: true,
        initialized: Boolean(admin),
        companyName: settings?.company_name || 'VAIKUNTHAN PVT LTD',
        timezone: settings?.timezone || 'Asia/Kolkata',
        hrViewerEnabled: settings?.hr_viewer_enabled === 1,
        user: activeUser,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/status', async (_req, res, next) => {
    try {
      const [admin, settings] = await Promise.all([
        db.get("SELECT id FROM users WHERE role = 'ADMIN'"),
        db.get(
          'SELECT company_name, timezone, hr_viewer_enabled FROM company_settings WHERE id = 1'
        ),
      ]);
      res.json({
        databaseConfigured: true,
        initialized: Boolean(admin),
        companyName: settings?.company_name || 'VAIKUNTHAN PVT LTD',
        timezone: settings?.timezone || 'Asia/Kolkata',
        hrViewerEnabled: settings?.hr_viewer_enabled === 1,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register', (_req, res) => {
    res.status(403).json({
      error: 'Public registration is disabled. Contact the system Administrator.',
    });
  });

  // One-time initial Admin setup when database has zero Admin accounts
  app.post('/api/auth/setup', async (req, res) => {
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
      const user = await db.transaction(async (tx) => {
        const existingAdmin = await tx.get(
          "SELECT id FROM users WHERE role = 'ADMIN'"
        );
        if (existingAdmin) {
          const err = new Error('System already initialized with an Admin account');
          err.status = 403;
          throw err;
        }
        const now = getNowIST();
        const passwordHash = hashPassword(String(password));
        const inserted = await tx.get(
          `INSERT INTO users (username, full_name, email, role, password_hash, is_enabled, token_version, created_at, updated_at)
           VALUES (?, ?, ?, 'ADMIN', ?, 1, 1, ?, ?)
           RETURNING id, username, full_name, email, role, is_enabled, token_version`,
          [
            String(username).trim(),
            String(full_name).trim(),
            email ? String(email).trim() : null,
            passwordHash,
            now,
            now,
          ]
        );
        return inserted;
      });

      const token = signToken(createSessionPayload(user), secret);
      setSessionCookie(res, token);
      res.status(201).json({ user, token });
    } catch (err) {
      if (err.status === 403) {
        return res.status(403).json({ error: err.message });
      }
      if (isUniqueError(err)) {
        return res
          .status(409)
          .json({ error: 'Admin account already exists or username is taken' });
      }
      return res.status(500).json({ error: 'Failed to initialize Admin account' });
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const { username, password } = req.body || {};
      if (!username || !password) {
        return res
          .status(400)
          .json({ error: 'Username and password are required' });
      }

      const user = await db.get(
        'SELECT * FROM users WHERE LOWER(username) = LOWER(?)',
        [String(username).trim()]
      );

      if (!user || !verifyPassword(String(password), user.password_hash)) {
        return res.status(401).json({ error: 'Invalid username or password' });
      }

      if (user.is_enabled !== 1) {
        return res.status(403).json({ error: 'This account has been disabled' });
      }

      if (user.role === 'HR_VIEWER') {
        const settings = await db.get(
          'SELECT hr_viewer_enabled FROM company_settings WHERE id = 1'
        );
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
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, async (req, res, next) => {
    try {
      const settings = await db.get(
        'SELECT * FROM company_settings WHERE id = 1'
      );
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
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/auth/change-password',
    requireAuth,
    requireAdmin,
    async (req, res, next) => {
      try {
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

        const admin = await db.get('SELECT * FROM users WHERE id = ?', [
          req.user.id,
        ]);
        if (
          !admin ||
          !verifyPassword(String(currentPassword), admin.password_hash)
        ) {
          return res
            .status(400)
            .json({ error: 'Current password is incorrect' });
        }

        const now = getNowIST();
        const newHash = hashPassword(String(newPassword));
        const updated = await db.get(
          `UPDATE users
           SET password_hash = ?, token_version = token_version + 1, updated_at = ?
           WHERE id = ?
           RETURNING id, username, full_name, email, role, token_version`,
          [newHash, now, admin.id]
        );

        const token = signToken(createSessionPayload(updated), secret);
        setSessionCookie(res, token);
        res.json({ ok: true, token });
      } catch (err) {
        next(err);
      }
    }
  );

  // =========================================================================
  // DASHBOARD
  // =========================================================================

  app.get('/api/dashboard', requireAuth, async (_req, res, next) => {
    try {
      const today = getTodayIST();
      const isSunday = isSundayIST(today);
      const [ty, tm, td] = today.split('-').map(Number);
      const startDt = new Date(Date.UTC(ty, tm - 1, td));
      startDt.setUTCDate(startDt.getUTCDate() - 13);
      const startStr = `${startDt.getUTCFullYear()}-${String(
        startDt.getUTCMonth() + 1
      ).padStart(2, '0')}-${String(startDt.getUTCDate()).padStart(2, '0')}`;
      const trendDates = enumerateDates(startStr, today);

      const [
        holiday,
        activeEmployees,
        todayRecords,
        trendRows,
        holidaysRange,
        pendingRow,
        recentAudits,
        upcomingHolidays,
      ] = await Promise.all([
        db.get('SELECT * FROM holidays WHERE holiday_date = ?', [today]),
        db.all(
          'SELECT id, employee_code, full_name, department FROM employees WHERE is_active = 1 ORDER BY employee_code ASC'
        ),
        db.all(
          'SELECT * FROM attendance_records WHERE attendance_date = ?',
          [today]
        ),
        db.all(
          `SELECT attendance_date, status, COUNT(*) as cnt
           FROM attendance_records
           WHERE attendance_date BETWEEN ? AND ?
           GROUP BY attendance_date, status`,
          [startStr, today]
        ),
        db.all(
          'SELECT holiday_date, title FROM holidays WHERE holiday_date BETWEEN ? AND ?',
          [startStr, today]
        ),
        db.get(
          "SELECT COUNT(*) as cnt FROM leave_requests WHERE status = 'Pending'"
        ),
        db.all(
          `SELECT a.*, e.employee_code, e.full_name as employee_name
           FROM attendance_audit_logs a
           JOIN employees e ON e.id = a.employee_id
           ORDER BY a.id DESC
           LIMIT 8`
        ),
        db.all(
          'SELECT * FROM holidays WHERE holiday_date >= ? ORDER BY holiday_date ASC LIMIT 5',
          [today]
        ),
      ]);

      const totalActive = activeEmployees.length;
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

      const holidaySet = new Set(holidaysRange.map((h) => h.holiday_date));

      const trendMap = new Map();
      for (const row of trendRows) {
        if (!trendMap.has(row.attendance_date)) {
          trendMap.set(row.attendance_date, {});
        }
        trendMap.get(row.attendance_date)[row.status] = Number(row.cnt);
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

      const pendingLeaves = Number(pendingRow?.cnt || 0);

      res.json({
        today,
        isSunday,
        holiday: holiday || null,
        totalActive,
        maxEmployees: MAX_ACTIVE_EMPLOYEES,
        counts,
        pendingLeaves,
        todaySnapshot,
        trend,
        recentAudits,
        upcomingHolidays,
      });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // EMPLOYEE DIRECTORY (Strictly < 25 active employees)
  // =========================================================================

  app.get('/api/employees', requireAuth, async (req, res, next) => {
    try {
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
          ' AND (LOWER(full_name) LIKE ? OR LOWER(employee_code) LIKE ? OR LOWER(department) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like);
      }
      sql += ' ORDER BY is_active DESC, employee_code ASC';

      const [employees, activeRow, deptRows] = await Promise.all([
        db.all(sql, params),
        db.get('SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1'),
        db.all(
          'SELECT DISTINCT department FROM employees ORDER BY department ASC'
        ),
      ]);
      const activeCount = Number(activeRow?.cnt || 0);

      res.json({
        employees,
        activeCount,
        maxAllowed: MAX_ACTIVE_EMPLOYEES,
        departments: deptRows.map((r) => r.department),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/employees', requireAuth, requireAdmin, async (req, res) => {
    const {
      employee_code,
      full_name,
      designation,
      department,
      email,
      phone,
      join_date,
    } = req.body || {};

    const cleanName = full_name ? String(full_name).trim() : '';
    if (!cleanName) {
      return res.status(400).json({ error: 'Employee full name is required' });
    }

    const cleanJoinDate = join_date ? String(join_date).trim() : getTodayIST();
    if (!isValidDateStr(cleanJoinDate)) {
      return res.status(400).json({ error: 'Invalid join date (YYYY-MM-DD)' });
    }

    const cleanDepartment = department ? String(department).trim() : 'General';

    try {
      const created = await db.transaction(async (tx) => {
        const activeRow = await tx.get(
          'SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1'
        );
        const activeCount = Number(activeRow?.cnt || 0);
        if (activeCount >= MAX_ACTIVE_EMPLOYEES) {
          const err = new Error(
            `Employee limit reached: VAIKUNTHAN PVT LTD must have below 25 active employees (maximum ${MAX_ACTIVE_EMPLOYEES}).`
          );
          err.status = 400;
          throw err;
        }

        let cleanCode = employee_code
          ? String(employee_code).trim().toUpperCase()
          : '';
        if (!cleanCode) {
          const existingCodes = await tx.all(
            'SELECT employee_code FROM employees'
          );
          const used = new Set(
            existingCodes.map((r) => String(r.employee_code).toUpperCase())
          );
          let seq = existingCodes.length + 1;
          while (used.has(`VPL-${String(seq).padStart(3, '0')}`)) {
            seq++;
          }
          cleanCode = `VPL-${String(seq).padStart(3, '0')}`;
        }

        const now = getNowIST();
        return tx.get(
          `INSERT INTO employees (employee_code, full_name, designation, department, email, phone, join_date, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
           RETURNING *`,
          [
            cleanCode,
            cleanName,
            designation ? String(designation).trim() : '',
            cleanDepartment,
            email ? String(email).trim() : null,
            phone ? String(phone).trim() : null,
            cleanJoinDate,
            now,
            now,
          ]
        );
      });

      res.status(201).json({ employee: created });
    } catch (err) {
      if (err.status === 400) {
        return res.status(400).json({ error: err.message });
      }
      if (isUniqueError(err)) {
        return res
          .status(409)
          .json({ error: 'An employee with this employee code already exists' });
      }
      return res.status(500).json({ error: 'Failed to create employee' });
    }
  });

  app.put('/api/employees/:id', requireAuth, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM employees WHERE id = ?', [id]);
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

    const cleanName = full_name ? String(full_name).trim() : '';
    if (!cleanName) {
      return res.status(400).json({ error: 'Employee full name is required' });
    }

    const cleanCode = employee_code
      ? String(employee_code).trim().toUpperCase()
      : existing.employee_code;
    const cleanDepartment = department
      ? String(department).trim()
      : existing.department || 'General';
    const cleanJoinDate = join_date
      ? String(join_date).trim()
      : existing.join_date;

    if (!isValidDateStr(cleanJoinDate)) {
      return res.status(400).json({ error: 'Invalid join date (YYYY-MM-DD)' });
    }

    try {
      const now = getNowIST();
      const updated = await db.get(
        `UPDATE employees
         SET employee_code = ?, full_name = ?, designation = ?, department = ?,
             email = ?, phone = ?, join_date = ?, updated_at = ?
         WHERE id = ?
         RETURNING *`,
        [
          cleanCode,
          cleanName,
          designation !== undefined
            ? String(designation).trim()
            : existing.designation,
          cleanDepartment,
          email ? String(email).trim() : null,
          phone ? String(phone).trim() : null,
          cleanJoinDate,
          now,
          id,
        ]
      );
      res.json({ employee: updated });
    } catch (err) {
      if (isUniqueError(err)) {
        return res
          .status(409)
          .json({ error: 'Employee code already belongs to another employee' });
      }
      return res.status(500).json({ error: 'Failed to update employee' });
    }
  });

  app.patch(
    '/api/employees/:id/status',
    requireAuth,
    requireAdmin,
    async (req, res) => {
      const id = Number(req.params.id);
      const { is_active } = req.body || {};
      if (is_active !== 0 && is_active !== 1 && typeof is_active !== 'boolean') {
        return res.status(400).json({ error: 'is_active must be boolean or 0/1' });
      }
      const nextActive = is_active ? 1 : 0;

      try {
        const updated = await db.transaction(async (tx) => {
          const existing = await tx.get('SELECT * FROM employees WHERE id = ?', [
            id,
          ]);
          if (!existing) {
            const err = new Error('Employee not found');
            err.status = 404;
            throw err;
          }
          if (nextActive === 1 && existing.is_active === 0) {
            const activeRow = await tx.get(
              'SELECT COUNT(*) as cnt FROM employees WHERE is_active = 1'
            );
            const activeCount = Number(activeRow?.cnt || 0);
            if (activeCount >= MAX_ACTIVE_EMPLOYEES) {
              const err = new Error(
                `Cannot reactivate: maximum ${MAX_ACTIVE_EMPLOYEES} active employees allowed (< 25).`
              );
              err.status = 400;
              throw err;
            }
          }
          const now = getNowIST();
          return tx.get(
            'UPDATE employees SET is_active = ?, updated_at = ? WHERE id = ? RETURNING *',
            [nextActive, now, id]
          );
        });

        res.json({ employee: updated });
      } catch (err) {
        if (err.status) {
          return res.status(err.status).json({ error: err.message });
        }
        return res
          .status(500)
          .json({ error: 'Failed to change employee status' });
      }
    }
  );

  app.delete('/api/employees/:id', requireAuth, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const force = req.query.force === 'true';

    try {
      const result = await db.transaction(async (tx) => {
        const existing = await tx.get('SELECT * FROM employees WHERE id = ?', [
          id,
        ]);
        if (!existing) {
          const err = new Error('Employee not found');
          err.status = 404;
          throw err;
        }

        const [attRow, auditRow, leaveRow] = await Promise.all([
          tx.get(
            'SELECT COUNT(*) as cnt FROM attendance_records WHERE employee_id = ?',
            [id]
          ),
          tx.get(
            'SELECT COUNT(*) as cnt FROM attendance_audit_logs WHERE employee_id = ?',
            [id]
          ),
          tx.get(
            'SELECT COUNT(*) as cnt FROM leave_requests WHERE employee_id = ?',
            [id]
          ),
        ]);

        const hasHistory =
          Number(attRow?.cnt || 0) > 0 ||
          Number(auditRow?.cnt || 0) > 0 ||
          Number(leaveRow?.cnt || 0) > 0;

        if (hasHistory && !force) {
          const err = new Error(
            'Employee has existing attendance or leave history. Deactivate to preserve history, or confirm permanent deletion.'
          );
          err.status = 409;
          err.hasHistory = true;
          throw err;
        }

        if (hasHistory) {
          await tx.run(
            'DELETE FROM attendance_audit_logs WHERE employee_id = ?',
            [id]
          );
          await tx.run(
            'DELETE FROM attendance_records WHERE employee_id = ?',
            [id]
          );
          await tx.run('DELETE FROM leave_requests WHERE employee_id = ?', [
            id,
          ]);
        }

        await tx.run('DELETE FROM employees WHERE id = ?', [id]);
        return { deletedId: id, fullName: existing.full_name };
      });

      res.json({ ok: true, ...result });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({
          error: err.message,
          ...(err.hasHistory ? { hasHistory: true } : {}),
        });
      }
      return res.status(500).json({ error: 'Failed to delete employee' });
    }
  });

  // =========================================================================
  // DAILY ATTENDANCE REGISTER & AUDIT HISTORY
  // =========================================================================

  async function upsertAttendanceAndAudit(
    tx,
    {
      employeeId,
      attendanceDate,
      status,
      inTime,
      outTime,
      remarks,
      reason,
      actor,
      actionOverride,
    }
  ) {
    const now = getNowIST();
    const existing = await tx.get(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = ?',
      [employeeId, attendanceDate]
    );

    if (status === 'Unmarked') {
      if (!existing) {
        return {
          employee_id: employeeId,
          attendance_date: attendanceDate,
          status: 'Unmarked',
          unmarked: true,
        };
      }

      await tx.run(
        `INSERT INTO attendance_audit_logs
         (attendance_record_id, employee_id, attendance_date, action,
          old_status, new_status, old_in_time, new_in_time,
          old_out_time, new_out_time, old_remarks, new_remarks,
          reason, changed_by, changed_by_name, changed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          null,
          employeeId,
          attendanceDate,
          actionOverride || 'UPDATE',
          existing.status,
          'Unmarked',
          existing.in_time,
          null,
          existing.out_time,
          null,
          existing.remarks,
          '',
          reason ? String(reason).trim() : 'Attendance unmarked',
          actor.id,
          actor.full_name,
          now,
        ]
      );

      await tx.run('DELETE FROM attendance_records WHERE id = ?', [existing.id]);

      return {
        employee_id: employeeId,
        attendance_date: attendanceDate,
        status: 'Unmarked',
        unmarked: true,
      };
    }

    const cleanIn = WORKING_STATUSES.has(status) && inTime ? inTime : null;
    const cleanOut = WORKING_STATUSES.has(status) && outTime ? outTime : null;

    if (!isValidTimeStr(cleanIn) || !isValidTimeStr(cleanOut)) {
      const err = new Error(
        'IN and OUT times must be valid HH:MM (24-hour) format'
      );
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

    let record;
    let action;

    if (!existing) {
      record = await tx.get(
        `INSERT INTO attendance_records
         (employee_id, attendance_date, status, in_time, out_time, worked_minutes, remarks, marked_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
        [
          employeeId,
          attendanceDate,
          status,
          cleanIn,
          cleanOut,
          workedMinutes,
          cleanRemarks,
          actor.id,
          now,
          now,
        ]
      );
      action = actionOverride || 'CREATE';
    } else {
      record = await tx.get(
        `UPDATE attendance_records
         SET status = ?, in_time = ?, out_time = ?, worked_minutes = ?, remarks = ?, marked_by = ?, updated_at = ?
         WHERE id = ?
         RETURNING *`,
        [
          status,
          cleanIn,
          cleanOut,
          workedMinutes,
          cleanRemarks,
          actor.id,
          now,
          existing.id,
        ]
      );
      action = actionOverride || 'UPDATE';
    }

    await tx.run(
      `INSERT INTO attendance_audit_logs
       (attendance_record_id, employee_id, attendance_date, action,
        old_status, new_status, old_in_time, new_in_time,
        old_out_time, new_out_time, old_remarks, new_remarks,
        reason, changed_by, changed_by_name, changed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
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
        now,
      ]
    );

    return record;
  }

  app.get('/api/attendance/daily', requireAuth, async (req, res, next) => {
    try {
      const date = String(req.query.date || getTodayIST());
      if (!isValidDateStr(date)) {
        return res
          .status(400)
          .json({ error: 'Invalid date format (YYYY-MM-DD)' });
      }

      const isSunday = isSundayIST(date);
      const [holiday, employees] = await Promise.all([
        db.get('SELECT * FROM holidays WHERE holiday_date = ?', [date]),
        db.all(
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
           ORDER BY e.is_active DESC, e.employee_code ASC`,
          [date]
        ),
      ]);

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
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/attendance/mark', requireAuth, requireAdmin, async (req, res) => {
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
      return res.status(400).json({
        error: 'Valid employee_id and attendance_date (YYYY-MM-DD) are required',
      });
    }
    if (!VALID_STATUSES.has(status) && status !== 'Unmarked') {
      return res.status(400).json({ error: 'Invalid attendance status' });
    }

    try {
      const record = await db.transaction(async (tx) => {
        const emp = await tx.get('SELECT id FROM employees WHERE id = ?', [
          empId,
        ]);
        if (!emp) {
          const err = new Error('Employee not found');
          err.status = 404;
          throw err;
        }
        return upsertAttendanceAndAudit(tx, {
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

  app.post('/api/attendance/bulk', requireAuth, requireAdmin, async (req, res) => {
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
      return res
        .status(400)
        .json({ error: 'Invalid attendance_date (YYYY-MM-DD)' });
    }
    if (!VALID_STATUSES.has(status) && status !== 'Unmarked') {
      return res.status(400).json({ error: 'Invalid attendance status' });
    }

    const uniqueIds = [...new Set(employee_ids.map(Number).filter(Boolean))];
    if (uniqueIds.length === 0) {
      return res.status(400).json({ error: 'No valid employee IDs provided' });
    }

    try {
      const records = await db.transaction(async (tx) => {
        const results = [];
        for (const empId of uniqueIds) {
          const emp = await tx.get('SELECT id FROM employees WHERE id = ?', [
            empId,
          ]);
          if (!emp) {
            const err = new Error(`Employee ID ${empId} not found`);
            err.status = 404;
            throw err;
          }
          results.push(
            await upsertAttendanceAndAudit(tx, {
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
      return res
        .status(500)
        .json({ error: 'Failed to process bulk attendance' });
    }
  });

  app.get('/api/attendance/audit', requireAuth, async (req, res, next) => {
    try {
      const employeeId = req.query.employeeId
        ? Number(req.query.employeeId)
        : null;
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
      if (
        startDate &&
        endDate &&
        isValidDateStr(startDate) &&
        isValidDateStr(endDate)
      ) {
        sql += ' AND a.attendance_date BETWEEN ? AND ?';
        params.push(startDate, endDate);
      }
      sql += ' ORDER BY a.id DESC LIMIT ?';
      params.push(limit);

      const logs = await db.all(sql, params);
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // MONTHLY ATTENDANCE CALENDAR
  // =========================================================================

  app.get('/api/attendance/monthly', requireAuth, async (req, res, next) => {
    try {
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

      const [holidays, employees, records] = await Promise.all([
        db.all(
          'SELECT * FROM holidays WHERE holiday_date BETWEEN ? AND ?',
          [startDate, endDate]
        ),
        db.all(
          `SELECT DISTINCT e.*
           FROM employees e
           LEFT JOIN attendance_records ar
             ON ar.employee_id = e.id AND ar.attendance_date BETWEEN ? AND ?
           WHERE e.is_active = 1 OR ar.id IS NOT NULL
           ORDER BY e.is_active DESC, e.employee_code ASC`,
          [startDate, endDate]
        ),
        db.all(
          'SELECT * FROM attendance_records WHERE attendance_date BETWEEN ? AND ?',
          [startDate, endDate]
        ),
      ]);
      const holidayMap = Object.fromEntries(
        holidays.map((h) => [h.holiday_date, h])
      );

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
            (dInfo.holiday
              ? 'Holiday'
              : dInfo.isSunday
                ? 'Weekly Off'
                : 'Unmarked');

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
    } catch (err) {
      next(err);
    }
  });

  // =========================================================================
  // LEAVE MANAGEMENT
  // =========================================================================

  async function syncApprovedLeaveToAttendance(tx, leave, actor) {
    const dates = enumerateDates(leave.start_date, leave.end_date);
    const holidays = await tx.all(
      'SELECT holiday_date FROM holidays WHERE holiday_date BETWEEN ? AND ?',
      [leave.start_date, leave.end_date]
    );
    const holidaySet = new Set(holidays.map((h) => h.holiday_date));

    for (const d of dates) {
      if (isSundayIST(d) || holidaySet.has(d)) continue;
      await upsertAttendanceAndAudit(tx, {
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

  app.get('/api/leaves', requireAuth, async (req, res, next) => {
    try {
      const status = req.query.status ? String(req.query.status) : null;
      const employeeId = req.query.employeeId
        ? Number(req.query.employeeId)
        : null;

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

      const leaves = await db.all(sql, params);
      res.json({ leaves });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/leaves', requireAuth, requireAdmin, async (req, res) => {
    const {
      employee_id,
      leave_type,
      start_date,
      end_date,
      reason,
      initial_status,
    } = req.body || {};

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

    try {
      const holidays = await db.all(
        'SELECT holiday_date FROM holidays WHERE holiday_date BETWEEN ? AND ?',
        [start_date, end_date]
      );
      const holidaySet = new Set(holidays.map((h) => h.holiday_date));
      const workingDays = dates.filter(
        (d) => !isSundayIST(d) && !holidaySet.has(d)
      );

      if (workingDays.length === 0) {
        return res.status(400).json({
          error:
            'Selected range contains only Sundays or Holidays; no working days to mark as Leave',
        });
      }

      const targetStatus = initial_status === 'Approved' ? 'Approved' : 'Pending';

      const created = await db.transaction(async (tx) => {
        const emp = await tx.get('SELECT id FROM employees WHERE id = ?', [
          empId,
        ]);
        if (!emp) {
          const err = new Error('Employee not found');
          err.status = 404;
          throw err;
        }

        const now = getNowIST();
        const leaveRow = await tx.get(
          `INSERT INTO leave_requests
           (employee_id, leave_type, start_date, end_date, total_days, reason, status, reviewed_by, reviewed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING *`,
          [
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
            now,
          ]
        );

        if (targetStatus === 'Approved') {
          await syncApprovedLeaveToAttendance(tx, leaveRow, req.user);
        }

        return tx.get(
          `SELECT lr.*, e.employee_code, e.full_name as employee_name, e.department
           FROM leave_requests lr
           JOIN employees e ON e.id = lr.employee_id
           WHERE lr.id = ?`,
          [leaveRow.id]
        );
      });

      res.status(201).json({ leave: created });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to create leave record' });
    }
  });

  app.patch(
    '/api/leaves/:id/status',
    requireAuth,
    requireAdmin,
    async (req, res) => {
      const id = Number(req.params.id);
      const { status } = req.body || {};
      if (!['Approved', 'Rejected', 'Cancelled'].includes(status)) {
        return res
          .status(400)
          .json({ error: 'Invalid leave status transition' });
      }

      try {
        const updated = await db.transaction(async (tx) => {
          const existing = await tx.get(
            'SELECT * FROM leave_requests WHERE id = ?',
            [id]
          );
          if (!existing) {
            const err = new Error('Leave request not found');
            err.status = 404;
            throw err;
          }
          if (existing.status === status) {
            return existing;
          }

          const now = getNowIST();
          const nextRow = await tx.get(
            `UPDATE leave_requests
             SET status = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
             WHERE id = ?
             RETURNING *`,
            [status, req.user.id, now, now, id]
          );

          if (status === 'Approved') {
            await syncApprovedLeaveToAttendance(tx, nextRow, req.user);
          }

          return tx.get(
            `SELECT lr.*, e.employee_code, e.full_name as employee_name, e.department
             FROM leave_requests lr
             JOIN employees e ON e.id = lr.employee_id
             WHERE lr.id = ?`,
            [id]
          );
        });

        res.json({ leave: updated });
      } catch (err) {
        if (err.status) {
          return res.status(err.status).json({ error: err.message });
        }
        return res.status(500).json({ error: 'Failed to update leave request' });
      }
    }
  );

  // =========================================================================
  // ATTENDANCE REPORTS & EXPORTS (PDF & EXCEL — Zero Salary Calculation)
  // =========================================================================

  async function buildReportDataset(query) {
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

    const settings = await db.get(
      'SELECT company_name FROM company_settings WHERE id = 1'
    );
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
    const employees = await db.all(empSql, empParams);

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
    const detailRows = await db.all(detSql, detParams);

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
    const auditRows = await db.all(auditSql, auditParams);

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

  app.get('/api/reports/preview', requireAuth, async (req, res) => {
    try {
      const data = await buildReportDataset(req.query);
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
      const data = await buildReportDataset(req.query);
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
      const data = await buildReportDataset(req.query);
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

  app.get('/api/settings', requireAuth, async (_req, res, next) => {
    try {
      const [settings, admin, hrViewer, holidays] = await Promise.all([
        db.get('SELECT * FROM company_settings WHERE id = 1'),
        db.get(
          "SELECT id, username, full_name, email, created_at FROM users WHERE role = 'ADMIN'"
        ),
        db.get(
          "SELECT id, username, full_name, email, is_enabled, updated_at FROM users WHERE role = 'HR_VIEWER'"
        ),
        db.all('SELECT * FROM holidays ORDER BY holiday_date ASC'),
      ]);

      res.json({
        settings,
        admin,
        hrViewer: hrViewer || null,
        holidays,
      });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/settings', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const { flexible_hours_note } = req.body || {};
      const now = getNowIST();
      const settings = await db.get(
        `UPDATE company_settings
         SET flexible_hours_note = ?, updated_at = ?
         WHERE id = 1
         RETURNING *`,
        [
          flexible_hours_note
            ? String(flexible_hours_note).trim()
            : 'Flexible working hours — manual IN/OUT attendance entry',
          now,
        ]
      );
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  app.put(
    '/api/settings/hr-viewer',
    requireAuth,
    requireAdmin,
    async (req, res) => {
      const { enabled, username, full_name, password } = req.body || {};
      const isEnabled = enabled ? 1 : 0;

      try {
        const result = await db.transaction(async (tx) => {
          const now = getNowIST();
          const existingHr = await tx.get(
            "SELECT * FROM users WHERE role = 'HR_VIEWER'"
          );

          if (isEnabled === 1 && !existingHr) {
            if (!username || !full_name || !password) {
              const err = new Error(
                'Username, full name, and password (min 8 chars) are required to enable HR/Staff view-only access'
              );
              err.status = 400;
              throw err;
            }
            if (String(password).length < 8) {
              const err = new Error(
                'HR/Staff password must be at least 8 characters'
              );
              err.status = 400;
              throw err;
            }
            await tx.run(
              `INSERT INTO users (username, full_name, email, role, password_hash, is_enabled, token_version, created_at, updated_at)
               VALUES (?, ?, NULL, 'HR_VIEWER', ?, 1, 1, ?, ?)`,
              [
                String(username).trim(),
                String(full_name).trim(),
                hashPassword(String(password)),
                now,
                now,
              ]
            );
          } else if (existingHr) {
            if (password && String(password).length < 8) {
              const err = new Error(
                'HR/Staff password must be at least 8 characters'
              );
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
            const bumpVersion = isEnabled === 0 || Boolean(password) ? 1 : 0;
            await tx.run(
              `UPDATE users
               SET username = ?, full_name = ?, password_hash = ?, is_enabled = ?,
                   token_version = token_version + ?, updated_at = ?
               WHERE id = ?`,
              [
                nextUsername,
                nextName,
                nextHash,
                isEnabled,
                bumpVersion,
                now,
                existingHr.id,
              ]
            );
          }

          await tx.run(
            'UPDATE company_settings SET hr_viewer_enabled = ?, updated_at = ? WHERE id = 1',
            [isEnabled, now]
          );

          return {
            settings: await tx.get(
              'SELECT * FROM company_settings WHERE id = 1'
            ),
            hrViewer: await tx.get(
              "SELECT id, username, full_name, is_enabled, updated_at FROM users WHERE role = 'HR_VIEWER'"
            ),
          };
        });

        res.json(result);
      } catch (err) {
        if (err.status === 400) {
          return res.status(400).json({ error: err.message });
        }
        if (isUniqueError(err)) {
          return res
            .status(409)
            .json({ error: 'Username is already in use by the Admin account' });
        }
        return res
          .status(500)
          .json({ error: 'Failed to update HR/Staff view-only access' });
      }
    }
  );

  app.get('/api/holidays', requireAuth, async (_req, res, next) => {
    try {
      const holidays = await db.all(
        'SELECT * FROM holidays ORDER BY holiday_date ASC'
      );
      res.json({ holidays });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/holidays', requireAuth, requireAdmin, async (req, res) => {
    const { holiday_date, title, description } = req.body || {};
    if (!isValidDateStr(holiday_date) || !title) {
      return res.status(400).json({
        error: 'Valid holiday_date (YYYY-MM-DD) and title are required',
      });
    }
    try {
      const now = getNowIST();
      const holiday = await db.get(
        'INSERT INTO holidays (holiday_date, title, description, created_at) VALUES (?, ?, ?, ?) RETURNING *',
        [
          holiday_date,
          String(title).trim(),
          description ? String(description).trim() : '',
          now,
        ]
      );
      res.status(201).json({ holiday });
    } catch (err) {
      if (isUniqueError(err)) {
        return res
          .status(409)
          .json({ error: 'A holiday is already configured on this date' });
      }
      return res.status(500).json({ error: 'Failed to add holiday' });
    }
  });

  app.delete('/api/holidays/:id', requireAuth, requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    const info = await db.run('DELETE FROM holidays WHERE id = ?', [id]);
    if (info.changes === 0) {
      return res.status(404).json({ error: 'Holiday not found' });
    }
    res.json({ ok: true });
  });

  // Error handler
  app.use((err, _req, res, _next) => {
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  // Serve built frontend in standalone Node production (outside Vercel static CDN)
  if (process.env.VERCEL !== '1') {
    const distDir = path.join(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^(?!\/api).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return { app, db };
}
