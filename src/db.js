// Uses Node's built-in SQLite (node:sqlite, Node 22.13+). No native package to compile,
// so `npm install` works the same on Windows, macOS, Linux and Render.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS guardians (
  id INTEGER PRIMARY KEY,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  locale TEXT NOT NULL,
  token TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS children (
  id INTEGER PRIMARY KEY,
  guardian_id INTEGER NOT NULL REFERENCES guardians(id),
  first_name TEXT,
  last_name TEXT,
  birth_date TEXT,
  age_group TEXT NOT NULL,
  games TEXT NOT NULL DEFAULT '[]',
  checked_in_at TEXT,
  attention TEXT,
  created_at TEXT NOT NULL,
  erased_at TEXT
);
CREATE TABLE IF NOT EXISTS consents (
  child_id INTEGER NOT NULL REFERENCES children(id),
  type TEXT NOT NULL,
  granted INTEGER NOT NULL,
  text_version TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (child_id, type)
);
-- Append-only audit trail: every consent change, check-in and erasure.
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  child_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  text_version TEXT,
  actor TEXT NOT NULL,
  at TEXT NOT NULL
);
-- One-time codes for step-up verification (giving consent, adding or removing a child).
CREATE TABLE IF NOT EXISTS otp_challenges (
  id INTEGER PRIMARY KEY,
  guardian_id INTEGER NOT NULL REFERENCES guardians(id),
  code_hash TEXT NOT NULL,
  action TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
-- Outgoing emails. In this demo nothing is sent; the organizer can read them under "Email outbox".
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY,
  guardian_id INTEGER NOT NULL,
  to_email TEXT NOT NULL,
  kind TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
`;

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys = ON; ${file !== ':memory:' ? 'PRAGMA journal_mode = WAL;' : ''}`);
  db.exec(SCHEMA);
  // All-or-nothing helper: wraps fn in BEGIN/COMMIT, rolls back on any error.
  db.transaction = (fn) => (...args) => {
    db.exec('BEGIN');
    try { const out = fn(...args); db.exec('COMMIT'); return out; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return db;
}

module.exports = { openDb };
