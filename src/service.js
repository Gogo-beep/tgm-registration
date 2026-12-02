// Business rules for registration and consent. No HTTP here, so it is fully testable.
const crypto = require('crypto');
const config = require('../config/app.json');

class RuleError extends Error {
  constructor(code, vars = {}) { super(code); this.code = code; this.vars = vars; }
}

const now = () => new Date().toISOString();
const consentDef = (type) => config.consents.find((c) => c.id === type);

// Age is taken on the EVENT date, not today, so a child is grouped by the age they will be when they play.
function ageOn(birthDate, onDate) {
  const b = new Date(birthDate + 'T00:00:00Z');
  const d = new Date(onDate + 'T00:00:00Z');
  if (Number.isNaN(b.getTime())) return null;
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  const m = d.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && d.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

function ageGroupFor(birthDate, cfg = config) {
  const age = ageOn(birthDate, cfg.event.date);
  if (age === null) return { age: null, group: null };
  const g = cfg.ageGroups.find((x) => age >= x.minAge && age <= x.maxAge);
  return { age, group: g ? g.id : null };
}

function log(db, childId, action, detail, textVersion, actor) {
  db.prepare('INSERT INTO audit_log (child_id, action, detail, text_version, actor, at) VALUES (?,?,?,?,?,?)')
    .run(childId, action, detail || null, textVersion || null, actor, now());
}

// Validates one child and works out the age group. Shared by registration and "add a child".
function prepareChild(c, n = 1) {
  if (!c || !c.first_name || !c.last_name || !c.birth_date) throw new RuleError('err_child_fields', { n });
  const { age, group } = ageGroupFor(c.birth_date);
  if (age === null) throw new RuleError('err_child_fields', { n });
  if (!group) {
    const min = Math.min(...config.ageGroups.map((a) => a.minAge));
    const max = Math.max(...config.ageGroups.map((a) => a.maxAge));
    throw new RuleError('err_age_range', { n, age, min, max });
  }
  for (const def of config.consents) {
    if (def.required && !c.consents?.[def.id]) throw new RuleError('err_required_consent', { n });
  }
  const games = (c.games || []).filter((id) => config.games.some((x) => x.id === id));
  return { ...c, first_name: c.first_name.trim(), last_name: c.last_name.trim(), age_group: group, games };
}

function insertChild(db, guardianId, c, actor) {
  const ts = now();
  const cid = db.prepare('INSERT INTO children (guardian_id, first_name, last_name, birth_date, age_group, games, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(guardianId, c.first_name, c.last_name, c.birth_date, c.age_group, JSON.stringify(c.games), ts).lastInsertRowid;
  log(db, cid, 'registered', c.age_group, null, actor);
  for (const def of config.consents) {
    const granted = c.consents?.[def.id] ? 1 : 0;
    db.prepare('INSERT INTO consents (child_id, type, granted, text_version, updated_at) VALUES (?,?,?,?,?)')
      .run(cid, def.id, granted, def.version, ts);
    log(db, cid, granted ? 'consent_granted' : 'consent_not_given', def.id, def.version, actor);
  }
  return Number(cid);
}

// A guardian adds another child to an existing registration.
function addChild(db, guardianId, child) {
  const c = prepareChild(child, 1);
  return db.transaction(() => insertChild(db, guardianId, c, 'guardian'))();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// input: { guardian: {full_name, email, phone, locale}, children: [{first_name, last_name, birth_date, games:[], consents:{participation, photos, data_use}}] }
function registerFamily(db, input) {
  const g = input.guardian || {};
  if (!g.full_name || !g.full_name.trim()) throw new RuleError('err_guardian_name');
  if (!EMAIL_RE.test(g.email || '')) throw new RuleError('err_email');
  const kids = (input.children || []).filter((c) => c && (c.first_name || c.last_name || c.birth_date));
  if (kids.length === 0) throw new RuleError('err_no_children');

  const prepared = kids.map((c, i) => prepareChild(c, i + 1));

  const token = crypto.randomBytes(18).toString('base64url');
  const tx = db.transaction(() => {
    const ts = now();
    const gid = db.prepare('INSERT INTO guardians (full_name, email, phone, locale, token, created_at) VALUES (?,?,?,?,?,?)')
      .run(g.full_name.trim(), g.email.trim().toLowerCase(), (g.phone || '').trim(), g.locale || config.defaultLanguage, token, ts)
      .lastInsertRowid;
    const childIds = prepared.map((c) => insertChild(db, Number(gid), c, 'guardian'));
    return { guardianId: Number(gid), childIds };
  });
  return { ...tx(), token };
}

function getConsents(db, childId) {
  const rows = db.prepare('SELECT type, granted, text_version, updated_at FROM consents WHERE child_id = ?').all(childId);
  const out = {};
  for (const r of rows) out[r.type] = { granted: !!r.granted, version: r.text_version, updatedAt: r.updated_at };
  return out;
}

function getChild(db, childId) {
  const c = db.prepare('SELECT * FROM children WHERE id = ?').get(childId);
  if (!c) throw new RuleError('err_not_found');
  return { ...c, games: JSON.parse(c.games), consents: getConsents(db, childId) };
}

// Grant or withdraw one consent. Withdrawal has consequences, applied in the same transaction.
function setConsent(db, childId, type, granted, actor) {
  const def = consentDef(type);
  if (!def) throw new RuleError('err_not_found');
  const tx = db.transaction(() => {
    const child = getChild(db, childId);
    if (child.erased_at) throw new RuleError('err_erased');
    const current = child.consents[type];
    if (current && current.granted === !!granted) return { changed: false };
    db.prepare('UPDATE consents SET granted = ?, text_version = ?, updated_at = ? WHERE child_id = ? AND type = ?')
      .run(granted ? 1 : 0, def.version, now(), childId, type);
    log(db, childId, granted ? 'consent_granted' : 'consent_withdrawn', type, def.version, actor);

    // Consequence: participation withdrawn after check-in -> child must be taken out of play.
    if (!granted && type === 'participation' && child.checked_in_at) {
      db.prepare('UPDATE children SET checked_in_at = NULL, attention = ? WHERE id = ?').run('participation_withdrawn_after_checkin', childId);
      log(db, childId, 'checkin_revoked', 'participation withdrawn', null, 'system');
    }
    // Consequence: photo consent withdrawn on event day -> photographer must be told.
    if (!granted && type === 'photos' && child.checked_in_at) {
      db.prepare('UPDATE children SET attention = ? WHERE id = ?').run('photos_withdrawn_after_checkin', childId);
    }
    return { changed: true };
  });
  return tx();
}

function checkIn(db, childId, actor) {
  const tx = db.transaction(() => {
    const child = getChild(db, childId);
    if (child.erased_at) throw new RuleError('err_erased');
    if (!child.consents.participation?.granted) throw new RuleError('err_checkin_no_consent');
    if (child.checked_in_at) return { changed: false };
    db.prepare('UPDATE children SET checked_in_at = ? WHERE id = ?').run(now(), childId);
    log(db, childId, 'checked_in', null, null, actor);
    return { changed: true };
  });
  return tx();
}

function acknowledge(db, childId, actor) {
  db.prepare('UPDATE children SET attention = NULL WHERE id = ?').run(childId);
  log(db, childId, 'attention_acknowledged', null, null, actor);
}

// Erasure: remove personal data, keep the anonymous row (age group) and the audit trail as proof.
function eraseChild(db, childId, actor) {
  const tx = db.transaction(() => {
    const child = getChild(db, childId);
    if (child.erased_at) return { changed: false };
    for (const def of config.consents) {
      if (child.consents[def.id]?.granted) {
        db.prepare('UPDATE consents SET granted = 0, updated_at = ? WHERE child_id = ? AND type = ?').run(now(), childId, def.id);
        log(db, childId, 'consent_withdrawn', def.id, def.version, actor);
      }
    }
    db.prepare("UPDATE children SET first_name = NULL, last_name = NULL, birth_date = NULL, games = '[]', checked_in_at = NULL, attention = ?, erased_at = ? WHERE id = ?")
      .run(child.checked_in_at ? 'participation_withdrawn_after_checkin' : null, now(), childId);
    log(db, childId, 'personal_data_erased', null, null, actor);
    return { changed: true };
  });
  return tx();
}

// Status shown to organizers. Derived, never stored, so it cannot drift from consents.
function statusOf(child) {
  if (child.erased_at) return 'erased';
  if (!child.consents.participation?.granted) return 'not_cleared';
  if (child.checked_in_at) return 'checked_in';
  return 'cleared';
}

// What may appear in any published result. Full names are never published.
function publicName(child) {
  if (child.erased_at || !child.consents.data_use?.granted) return `#${String(child.id).padStart(3, '0')}`;
  return `${child.first_name} ${child.last_name.charAt(0)}.`;
}

function listChildren(db) {
  const rows = db.prepare(`SELECT c.*, g.full_name AS guardian_name, g.phone AS guardian_phone, g.email AS guardian_email
    FROM children c JOIN guardians g ON g.id = c.guardian_id ORDER BY c.age_group, c.last_name, c.first_name`).all();
  return rows.map((c) => {
    const child = { ...c, games: JSON.parse(c.games), consents: getConsents(db, c.id) };
    return { ...child, status: statusOf(child), public_name: publicName(child) };
  });
}

function guardianByToken(db, token) {
  const g = db.prepare('SELECT * FROM guardians WHERE token = ?').get(token);
  if (!g) return null;
  const ids = db.prepare('SELECT id FROM children WHERE guardian_id = ? ORDER BY id').all(g.id).map((r) => r.id);
  const children = ids.map((id) => { const c = getChild(db, id); return { ...c, status: statusOf(c), public_name: publicName(c) }; });
  return { ...g, children };
}

function auditFor(db, childIds) {
  if (!childIds.length) return [];
  return db.prepare(`SELECT * FROM audit_log WHERE child_id IN (${childIds.map(() => '?').join(',')}) ORDER BY id DESC`).all(...childIds);
}

function auditAll(db, limit = 300) {
  return db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(limit);
}

module.exports = {
  RuleError, ageOn, ageGroupFor, registerFamily, addChild, prepareChild, getChild, setConsent, checkIn, acknowledge,
  eraseChild, statusOf, publicName, listChildren, guardianByToken, auditFor, auditAll,
};
