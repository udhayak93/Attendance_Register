import { DatabaseSync } from 'node:sqlite';
import { createClient as createLibsqlClient } from '@libsql/client';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { getNowIST } from './time.js';

const { Pool } = pg;

export function isUniqueError(err) {
  return (
    err?.code === '23505' ||
    String(err?.message || '').toUpperCase().includes('UNIQUE')
  );
}

/**
 * Converts SQLite `?` placeholders to Postgres `$1, $2, ...` outside single-quoted strings.
 */
function toPgPlaceholders(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx++;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function getSchemaStatements(dialect) {
  const pk =
    dialect === 'postgres'
      ? 'SERIAL PRIMARY KEY'
      : 'INTEGER PRIMARY KEY AUTOINCREMENT';

  return [
    `CREATE TABLE IF NOT EXISTS users (
      id ${pk},
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'HR_VIEWER')),
      password_hash TEXT NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1 CHECK(is_enabled IN (0, 1)),
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
      ON users(LOWER(username))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_single_admin
      ON users(role) WHERE role = 'ADMIN'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_single_hr_viewer
      ON users(role) WHERE role = 'HR_VIEWER'`,
    `CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      company_name TEXT NOT NULL DEFAULT 'VAIKUNTHAN PVT LTD',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      max_employees INTEGER NOT NULL DEFAULT 24 CHECK(max_employees > 0 AND max_employees < 25),
      weekly_off_day INTEGER NOT NULL DEFAULT 0 CHECK(weekly_off_day = 0),
      flexible_hours_note TEXT NOT NULL DEFAULT 'Flexible working hours — manual IN/OUT attendance entry',
      hr_viewer_enabled INTEGER NOT NULL DEFAULT 0 CHECK(hr_viewer_enabled IN (0, 1)),
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS employees (
      id ${pk},
      employee_code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      join_date TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_code_lower
      ON employees(LOWER(employee_code))`,
    `CREATE TABLE IF NOT EXISTS holidays (
      id ${pk},
      holiday_date TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS attendance_records (
      id ${pk},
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
    )`,
    `CREATE INDEX IF NOT EXISTS idx_attendance_date
      ON attendance_records(attendance_date)`,
    `CREATE INDEX IF NOT EXISTS idx_attendance_emp_date
      ON attendance_records(employee_id, attendance_date)`,
    `CREATE TABLE IF NOT EXISTS attendance_audit_logs (
      id ${pk},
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
    )`,
    `CREATE INDEX IF NOT EXISTS idx_audit_emp_date
      ON attendance_audit_logs(employee_id, attendance_date)`,
    `CREATE INDEX IF NOT EXISTS idx_audit_changed_at
      ON attendance_audit_logs(changed_at DESC)`,
    `CREATE TABLE IF NOT EXISTS leave_requests (
      id ${pk},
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
    )`,
    `CREATE INDEX IF NOT EXISTS idx_leave_emp
      ON leave_requests(employee_id, start_date, end_date)`,
  ];
}

function createSqliteAdapter(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec('PRAGMA foreign_keys = ON;');

  const runner = {
    dialect: 'sqlite',
    async get(sql, params = []) {
      return raw.prepare(sql).get(...params) || undefined;
    },
    async all(sql, params = []) {
      return raw.prepare(sql).all(...params);
    },
    async run(sql, params = []) {
      const info = raw.prepare(sql).run(...params);
      return {
        changes: info.changes,
        lastInsertRowid: Number(info.lastInsertRowid),
      };
    },
  };

  return {
    ...runner,
    async init() {
      try {
        const ready = raw.prepare('SELECT 1 FROM company_settings WHERE id = 1').get();
        if (ready) return;
      } catch {
        // Table not yet created; proceed with schema initialization
      }
      for (const stmt of getSchemaStatements('sqlite')) {
        raw.exec(stmt);
      }
      const now = getNowIST();
      raw
        .prepare(
          `INSERT INTO company_settings (
            id, company_name, timezone, max_employees, weekly_off_day,
            flexible_hours_note, hr_viewer_enabled, updated_at
          ) VALUES (1, 'VAIKUNTHAN PVT LTD', 'Asia/Kolkata', 24, 0,
            'Flexible working hours — manual IN/OUT attendance entry', 0, ?)
          ON CONFLICT (id) DO NOTHING`
        )
        .run(now);
    },
    async transaction(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const res = await fn(runner);
        raw.exec('COMMIT');
        return res;
      } catch (err) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      }
    },
    close() {
      raw.close();
    },
  };
}

function createLibsqlAdapter(url, authToken) {
  const client = createLibsqlClient({ url, authToken });

  const makeRunner = (executor) => ({
    dialect: 'sqlite',
    async get(sql, params = []) {
      const res = await executor.execute({ sql, args: params });
      return res.rows[0] ? { ...res.rows[0] } : undefined;
    },
    async all(sql, params = []) {
      const res = await executor.execute({ sql, args: params });
      return res.rows.map((r) => ({ ...r }));
    },
    async run(sql, params = []) {
      const res = await executor.execute({ sql, args: params });
      return {
        changes: res.rowsAffected,
        lastInsertRowid: Number(res.lastInsertRowid),
      };
    },
  });

  const baseRunner = makeRunner(client);

  return {
    ...baseRunner,
    async init() {
      await client.execute('PRAGMA foreign_keys = ON');
      try {
        const check = await client.execute('SELECT 1 FROM company_settings WHERE id = 1');
        if (check.rows.length > 0) return;
      } catch {
        // Proceed with DDL
      }
      for (const stmt of getSchemaStatements('sqlite')) {
        await client.execute(stmt);
      }
      const now = getNowIST();
      await client.execute({
        sql: `INSERT INTO company_settings (
          id, company_name, timezone, max_employees, weekly_off_day,
          flexible_hours_note, hr_viewer_enabled, updated_at
        ) VALUES (1, 'VAIKUNTHAN PVT LTD', 'Asia/Kolkata', 24, 0,
          'Flexible working hours — manual IN/OUT attendance entry', 0, ?)
        ON CONFLICT (id) DO NOTHING`,
        args: [now],
      });
    },
    async transaction(fn) {
      const tx = await client.transaction('write');
      try {
        const res = await fn(makeRunner(tx));
        await tx.commit();
        return res;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // ignore
        }
        throw err;
      }
    },
    close() {
      client.close();
    },
  };
}

function createPostgresAdapter(connectionString) {
  const pool = new Pool({
    connectionString,
    max: 5,
    ssl:
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
  });

  const makeRunner = (executor) => ({
    dialect: 'postgres',
    async get(sql, params = []) {
      const res = await executor.query(toPgPlaceholders(sql), params);
      return res.rows[0] || undefined;
    },
    async all(sql, params = []) {
      const res = await executor.query(toPgPlaceholders(sql), params);
      return res.rows;
    },
    async run(sql, params = []) {
      const res = await executor.query(toPgPlaceholders(sql), params);
      return {
        changes: res.rowCount ?? 0,
        lastInsertRowid: res.rows?.[0]?.id ? Number(res.rows[0].id) : undefined,
      };
    },
  });

  const baseRunner = makeRunner(pool);

  return {
    ...baseRunner,
    async init() {
      try {
        const check = await pool.query('SELECT 1 FROM company_settings WHERE id = 1');
        if (check.rows.length > 0) return;
      } catch {
        // Table not yet created; proceed with DDL
      }
      for (const stmt of getSchemaStatements('postgres')) {
        await pool.query(stmt);
      }
      const now = getNowIST();
      await pool.query(
        `INSERT INTO company_settings (
          id, company_name, timezone, max_employees, weekly_off_day,
          flexible_hours_note, hr_viewer_enabled, updated_at
        ) VALUES (1, 'VAIKUNTHAN PVT LTD', 'Asia/Kolkata', 24, 0,
          'Flexible working hours — manual IN/OUT attendance entry', 0, $1)
        ON CONFLICT (id) DO NOTHING`,
        [now]
      );
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const res = await fn(makeRunner(client));
        await client.query('COMMIT');
        return res;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore
        }
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

export function getDatabaseConfig(dbPath) {
  const postgresUrl =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    '';
  const tursoUrl = process.env.TURSO_DATABASE_URL || '';
  const tursoAuthToken = process.env.TURSO_AUTH_TOKEN || '';

  if (postgresUrl) {
    return { kind: 'postgres', url: postgresUrl };
  }
  if (tursoUrl) {
    return { kind: 'turso', url: tursoUrl, authToken: tursoAuthToken };
  }
  if (process.env.VERCEL === '1') {
    return { kind: 'unconfigured' };
  }
  return {
    kind: 'sqlite',
    dbPath:
      dbPath ||
      process.env.DB_PATH ||
      path.join(process.cwd(), 'data', 'attendance.db'),
  };
}

export function createDatabase(options = {}) {
  const cfg = getDatabaseConfig(options.dbPath);

  if (cfg.kind === 'unconfigured') {
    return {
      configured: false,
      init: async () => {},
      close: () => {},
    };
  }

  let adapter;
  if (cfg.kind === 'postgres') {
    adapter = createPostgresAdapter(cfg.url);
  } else if (cfg.kind === 'turso') {
    adapter = createLibsqlAdapter(cfg.url, cfg.authToken);
  } else {
    adapter = createSqliteAdapter(cfg.dbPath);
  }

  let initPromise = null;
  return {
    configured: true,
    dialect: adapter.dialect,
    async ensureInit() {
      if (!initPromise) {
        initPromise = adapter.init().catch((err) => {
          initPromise = null;
          throw err;
        });
      }
      await initPromise;
    },
    async get(sql, params) {
      await this.ensureInit();
      return adapter.get(sql, params);
    },
    async all(sql, params) {
      await this.ensureInit();
      return adapter.all(sql, params);
    },
    async run(sql, params) {
      await this.ensureInit();
      return adapter.run(sql, params);
    },
    async transaction(fn) {
      await this.ensureInit();
      return adapter.transaction(fn);
    },
    close() {
      return adapter.close();
    },
  };
}
