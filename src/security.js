// Step-up verification and change notifications for the guardian's private link.
//
// The private link alone lets a guardian VIEW and WITHDRAW (withdrawing must stay as easy as giving).
// Anything that gives a permission or can't be undone (giving a consent, adding a child, removing a child)
// first needs a 6-digit code sent to the guardian's email. After one correct code the browser is trusted
// for 15 minutes, so a guardian making several changes enters the code once.
// Every change, including withdrawals, sends a notification email: "Not you? Contact us."
const crypto = require('crypto');
const { RuleError } = require('./service');

const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const TRUST_MIN = 15;
const SECRET = process.env.APP_SECRET || crypto.randomBytes(32).toString('hex');

const now = () => new Date();
const hmac = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');

// --- one-time codes ---------------------------------------------------------
function createChallenge(db, guardianId, action) {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const expires = new Date(now().getTime() + CODE_TTL_MIN * 60_000).toISOString();
  const id = db.prepare('INSERT INTO otp_challenges (guardian_id, code_hash, action, expires_at, created_at) VALUES (?,?,?,?,?)')
    .run(guardianId, hmac(code), JSON.stringify(action), expires, now().toISOString()).lastInsertRowid;
  return { id: Number(id), code };
}

function getChallenge(db, guardianId, id) {
  const ch = db.prepare('SELECT * FROM otp_challenges WHERE id = ? AND guardian_id = ?').get(Number(id), guardianId);
  if (!ch) throw new RuleError('err_code_missing');
  return { ...ch, action: JSON.parse(ch.action) };
}

// Returns the stored action if the code is right. Codes are single-use, expire, and lock after 5 tries.
function verifyChallenge(db, guardianId, id, code) {
  const ch = getChallenge(db, guardianId, id);
  if (ch.used_at) throw new RuleError('err_code_used');
  if (new Date(ch.expires_at) < now()) throw new RuleError('err_code_expired');
  if (ch.attempts >= MAX_ATTEMPTS) throw new RuleError('err_code_locked');
  const ok = crypto.timingSafeEqual(Buffer.from(hmac(String(code || '').trim())), Buffer.from(ch.code_hash));
  if (!ok) {
    db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(ch.id);
    const left = MAX_ATTEMPTS - ch.attempts - 1;
    throw new RuleError(left > 0 ? 'err_code_wrong' : 'err_code_locked', { left });
  }
  db.prepare('UPDATE otp_challenges SET used_at = ? WHERE id = ?').run(now().toISOString(), ch.id);
  return ch.action;
}

// --- 15-minute trust after a correct code (signed cookie, bound to one guardian) ----
function trustCookie(guardianId) {
  const exp = now().getTime() + TRUST_MIN * 60_000;
  const payload = `${guardianId}.${exp}`;
  return `tgm_su=${payload}.${hmac(payload)}; Path=/g/; Max-Age=${TRUST_MIN * 60}; HttpOnly; SameSite=Lax`;
}

function isTrusted(req, guardianId) {
  const m = /(?:^|;\s*)tgm_su=(\d+)\.(\d+)\.([\w-]+)/.exec(req.headers.cookie || '');
  if (!m) return false;
  const [, gid, exp, sig] = m;
  if (Number(gid) !== guardianId || Number(exp) < now().getTime()) return false;
  const expected = hmac(`${gid}.${exp}`);
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

// --- email (stubbed: written to the outbox table and the server log) ------------
function sendEmail(db, guardian, kind, subject, body) {
  db.prepare('INSERT INTO outbox (guardian_id, to_email, kind, subject, body, created_at) VALUES (?,?,?,?,?,?)')
    .run(guardian.id, guardian.email, kind, subject, body, now().toISOString());
  console.log(`[email stub] to ${guardian.email}: ${subject}\n  ${body.replace(/\n/g, '\n  ')}`);
}

function outbox(db, limit = 100) {
  return db.prepare('SELECT * FROM outbox ORDER BY id DESC LIMIT ?').all(limit);
}

module.exports = { createChallenge, getChallenge, verifyChallenge, trustCookie, isTrusted, sendEmail, outbox, CODE_TTL_MIN, MAX_ATTEMPTS, TRUST_MIN };
