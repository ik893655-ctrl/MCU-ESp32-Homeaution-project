const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const { DB_FILE } = require('../config/config');

let db;

function getDb() {
  if (!db) throw new Error('Database is not initialized');
  return db;
}

function saveDb() {
  fs.writeFileSync(DB_FILE, Buffer.from(getDb().export()));
}

function rows(sql, params = []) {
  const statement = getDb().prepare(sql);
  statement.bind(params);

  const result = [];
  while (statement.step()) {
    result.push(statement.getAsObject());
  }

  statement.free();
  return result;
}

function one(sql, params = []) {
  return rows(sql, params)[0];
}

function now() {
  return new Date().toISOString();
}

function addColumn(table, column, definition) {
  const columns = rows(`PRAGMA table_info(${table})`).map(row => row.name);

  if (!columns.includes(column)) {
    getDb().run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function normalizeAdminDevices() {
  const admins = rows("SELECT id FROM accounts WHERE role='admin'");

  for (const admin of admins) {
    const devices = rows(
      "SELECT id FROM devices WHERE admin_id=? AND active=1 ORDER BY id ASC",
      [admin.id]
    );

    if (devices.length > 1) {
      const keepDeviceId = devices[0].id;

      for (const device of devices.slice(1)) {
        const users = rows(
          'SELECT user_id FROM device_users WHERE device_id=?',
          [device.id]
        );

        for (const user of users) {
          getDb().run(
            'INSERT OR IGNORE INTO device_users(device_id,user_id) VALUES(?,?)',
            [keepDeviceId, user.user_id]
          );
        }

        getDb().run(
          'UPDATE devices SET active=0 WHERE id=?',
          [device.id]
        );
      }
    }
  }
}

async function initDatabase() {
  const SQL = await initSqlJs({
    locateFile: file => path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', file),
  });

  db = fs.existsSync(DB_FILE)
    ? new SQL.Database(fs.readFileSync(DB_FILE))
    : new SQL.Database();

  getDb().run(`
    CREATE TABLE IF NOT EXISTS accounts(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      admin_id INTEGER,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS login_history(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      login_at TEXT NOT NULL,
      logout_at TEXT,
      ip_address TEXT,
      role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS devices(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      device_key TEXT NOT NULL UNIQUE,
      device_type TEXT NOT NULL DEFAULT 'ESP32',
      admin_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      active INTEGER NOT NULL DEFAULT 1,
      last_seen TEXT,
      firmware TEXT,
      ip_address TEXT
    );

    CREATE TABLE IF NOT EXISTS device_users(
      device_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      PRIMARY KEY(device_id,user_id)
    );

    CREATE TABLE IF NOT EXISTS relays(
      device_id INTEGER NOT NULL,
      relay_no INTEGER NOT NULL,
      name TEXT NOT NULL DEFAULT 'Load',
      state INTEGER NOT NULL DEFAULT 0,
      gpio INTEGER,
      icon TEXT DEFAULT '⚡',
      color TEXT DEFAULT '#2563eb',
      mode TEXT NOT NULL DEFAULT 'manual',
      forced_by INTEGER,
      updated_at TEXT,
      PRIMARY KEY(device_id,relay_no)
    );

    CREATE TABLE IF NOT EXISTS schedules(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL,
      relay_no INTEGER NOT NULL,
      on_minutes INTEGER NOT NULL DEFAULT 0,
      off_minutes INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      phase TEXT NOT NULL DEFAULT 'on',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS commands(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL,
      relay_no INTEGER NOT NULL,
      state INTEGER NOT NULL,
      source_user_id INTEGER,
      source_role TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      executed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS telemetry(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL,
      temperature REAL,
      humidity REAL,
      voltage REAL,
      current REAL,
      raw_json TEXT,
      reported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS activity_log(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      actor_role TEXT,
      action TEXT,
      device_id INTEGER,
      relay_no INTEGER,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Keep the original V4 migration behavior.
  addColumn('login_history', 'logout_at', 'TEXT');
  addColumn('devices', 'device_type', "TEXT NOT NULL DEFAULT 'ESP32'");
  addColumn('devices', 'firmware', 'TEXT');
  addColumn('devices', 'ip_address', 'TEXT');

  addColumn('relays', 'name', "TEXT NOT NULL DEFAULT 'Load'");
  addColumn('relays', 'gpio', 'INTEGER');
  addColumn('relays', 'icon', "TEXT DEFAULT '⚡'");
  addColumn('relays', 'color', "TEXT DEFAULT '#2563eb'");
  addColumn('relays', 'mode', "TEXT NOT NULL DEFAULT 'manual'");
  addColumn('relays', 'forced_by', 'INTEGER');

  addColumn('schedules', 'started_at', "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP");
  addColumn('schedules', 'phase', "TEXT NOT NULL DEFAULT 'on'");

  if (!one('SELECT id FROM accounts WHERE role=? LIMIT 1', ['master'])) {
    getDb().run(
      'INSERT INTO accounts(name,username,password_hash,role) VALUES(?,?,?,?)',
      ['Master Admin', 'ik', bcrypt.hashSync('123456', 12), 'master']
    );
  }

  normalizeAdminDevices();
  saveDb();
}

module.exports = {
  getDb,
  saveDb,
  rows,
  one,
  now,
  initDatabase,
};
