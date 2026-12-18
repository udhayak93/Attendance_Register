import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { getNowIST } from './time.js';

export function initDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      full_name TEXT NOT NULL,
      email TEXT,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'HR_VIEWER')),
      password_hash TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1 CHECK(is_enabled IN (0, 1)),
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Enforce strictly ONE authorized Admin account at database level
    CREATE UNIQUE INDEX IF NOT EXISTS idx_single_admin
      ON users(role) WHERE role = 'ADMIN';

    -- Enforce at most ONE HR/Staff view-only account
    CREATE UNIQUE INDEX IF NOT EXISTS idx_single_hr_viewer
      ON users(role) WHERE role = 'HR_VIEWER';

    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      company_name TEXT NOT NULL DEFAULT 'VAIKUNTHAN PVT LTD',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      max_employees INTEGER NOT NULL DEFAULT 24 CHECK(max_employees > 0 AND max_employees < 25),
      weekly_off_day INTEGER NOT NULL DEFAULT 0 CHECK(weekly_off_day = 0),
      flexible_hours_note TEXT NOT NULL DEFAULT 'Flexible working hours — manual IN/OUT attendance entry',
      hr_viewer_enabled INTEGER NOT NULL DEFAULT 0 CHECK(hr_viewer_enabled IN (0, 1)),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      full_name TEXT NOT NULL,
      designation TEXT NOT NULL,
      department TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      join_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      holiday_date TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Present', 'Absent', 'Leave', 'Half Day', 'Weekly Off', 'Holiday')),
      in_time TEXT,
      out_time TEXT,
      worked_minutes INTEGER,
      remarks TEXT DEFAULT '',
      marked_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(employee_id, attendance_date)
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_date
      ON attendance_records(attendance_date);

    CREATE INDEX IF NOT EXISTS idx_attendance_emp_date
      ON attendance_records(employee_id, attendance_date);

    CREATE TABLE IF NOT EXISTS attendance_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attendance_record_id INTEGER REFERENCES attendance_records(id) ON DELETE SET NULL,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
      attendance_date TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('CREATE', 'UPDATE', 'BULK_MARK', 'LEAVE_SYNC')),
      old_status TEXT,
      new_status TEXT NOT NULL,
      old_in_time TEXT,
      new_in_time TEXT,
      old_out_time TEXT,
      new_out_time TEXT,
      old_remarks TEXT,
      new_remarks TEXT,
      reason TEXT DEFAULT '',
      changed_by INTEGER NOT NULL REFERENCES users(id),
      changed_by_name TEXT NOT NULL,
      changed_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_emp_date
      ON attendance_audit_logs(employee_id, attendance_date);

    CREATE INDEX IF NOT EXISTS idx_audit_changed_at
      ON attendance_audit_logs(changed_at DESC);

    CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
      leave_type TEXT NOT NULL CHECK(leave_type IN ('Casual Leave', 'Sick Leave', 'Earned Leave', 'Compensatory Off', 'Special Leave')),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      total_days INTEGER NOT NULL CHECK(total_days > 0),
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_leave_emp
      ON leave_requests(employee_id, start_date, end_date);
  `);

  const now = getNowIST();
  db.prepare(`
    INSERT OR IGNORE INTO company_settings (
      id, company_name, timezone, max_employees, weekly_off_day,
      flexible_hours_note, hr_viewer_enabled, updated_at
    ) VALUES (1, 'VAIKUNTHAN PVT LTD', 'Asia/Kolkata', 24, 0,
      'Flexible working hours — manual IN/OUT attendance entry', 0, ?)
  `).run(now);

  return db;
}
