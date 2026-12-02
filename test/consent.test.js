const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const svc = require('../src/service');
const { missingKeys } = require('../src/i18n');

const fam = (kids, extra = {}) => ({
  guardian: { full_name: 'Test Guardian', email: 'g@example.com', phone: '1', locale: 'en', ...extra },
  children: kids,
});
const kid = (over = {}) => ({ first_name: 'A', last_name: 'B', birth_date: '2018-06-01', games: ['dobble'],
  consents: { participation: true, photos: false, data_use: false }, ...over });

test('age group uses age on the event date (2027-01-30), boundaries included', () => {
  assert.equal(svc.ageGroupFor('2021-01-30').group, 'U9');   // exactly 6 on event day
  assert.equal(svc.ageGroupFor('2021-01-31').group, null);   // 5 on event day -> rejected
  assert.equal(svc.ageGroupFor('2018-01-31').group, 'U9');   // 8, turns 9 the day after
  assert.equal(svc.ageGroupFor('2018-01-30').group, 'U11');  // 9 on event day
  assert.equal(svc.ageGroupFor('2016-01-30').group, 'U15');  // 11
  assert.equal(svc.ageGroupFor('2012-01-31').group, 'U15');  // 14
  assert.equal(svc.ageGroupFor('2012-01-30').group, null);   // 15 -> rejected
});

test('one guardian registers several children, each in the right group', () => {
  const db = openDb(':memory:');
  const r = svc.registerFamily(db, fam([kid({ birth_date: '2019-05-01' }), kid({ birth_date: '2013-05-01' })]));
  assert.equal(r.childIds.length, 2);
  assert.deepEqual(r.childIds.map((id) => svc.getChild(db, id).age_group), ['U9', 'U15']);
});

test('registration is rejected without participation consent, or outside the age range, and nothing is saved', () => {
  const db = openDb(':memory:');
  assert.throws(() => svc.registerFamily(db, fam([kid(), kid({ consents: { participation: false } })])), { code: 'err_required_consent' });
  assert.throws(() => svc.registerFamily(db, fam([kid({ birth_date: '2010-01-01' })])), { code: 'err_age_range' });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM children').get().n, 0);
});

test('consents are separate: optional ones default to not given', () => {
  const db = openDb(':memory:');
  const [id] = svc.registerFamily(db, fam([kid()])).childIds;
  const c = svc.getChild(db, id).consents;
  assert.equal(c.participation.granted, true);
  assert.equal(c.photos.granted, false);
  assert.equal(c.data_use.granted, false);
});

test('withdrawing participation before the event blocks check-in', () => {
  const db = openDb(':memory:');
  const [id] = svc.registerFamily(db, fam([kid()])).childIds;
  svc.setConsent(db, id, 'participation', false, 'guardian');
  assert.equal(svc.statusOf(svc.getChild(db, id)), 'not_cleared');
  assert.throws(() => svc.checkIn(db, id, 'organizer'), { code: 'err_checkin_no_consent' });
});

test('withdrawing participation after check-in revokes check-in and raises an alert', () => {
  const db = openDb(':memory:');
  const [id] = svc.registerFamily(db, fam([kid()])).childIds;
  svc.checkIn(db, id, 'organizer');
  svc.setConsent(db, id, 'participation', false, 'guardian');
  const c = svc.getChild(db, id);
  assert.equal(c.checked_in_at, null);
  assert.equal(c.attention, 'participation_withdrawn_after_checkin');
  assert.ok(svc.auditAll(db).some((a) => a.action === 'checkin_revoked' && a.child_id === id));
});

test('withdrawing photos during the event raises an alert; the child keeps playing', () => {
  const db = openDb(':memory:');
  const [id] = svc.registerFamily(db, fam([kid({ consents: { participation: true, photos: true } })])).childIds;
  svc.checkIn(db, id, 'organizer');
  svc.setConsent(db, id, 'photos', false, 'guardian');
  const c = svc.getChild(db, id);
  assert.equal(svc.statusOf(c), 'checked_in');
  assert.equal(c.attention, 'photos_withdrawn_after_checkin');
});

test('data-use consent controls the published name; full names are never published', () => {
  const db = openDb(':memory:');
  const [id] = svc.registerFamily(db, fam([kid({ first_name: 'Mila', last_name: 'Petrovska', consents: { participation: true, data_use: true } })])).childIds;
  assert.equal(svc.publicName(svc.getChild(db, id)), 'Mila P.');
  svc.setConsent(db, id, 'data_use', false, 'guardian');
  assert.equal(svc.publicName(svc.getChild(db, id)), `#${String(id).padStart(3, '0')}`);
});

test('erasure removes personal data, withdraws all consents, keeps the audit trail', () => {
  const db = openDb(':memory:');
  const [id] = svc.registerFamily(db, fam([kid({ consents: { participation: true, photos: true, data_use: true } })])).childIds;
  svc.eraseChild(db, id, 'guardian');
  const c = svc.getChild(db, id);
  assert.equal(c.first_name, null);
  assert.equal(c.birth_date, null);
  assert.ok(Object.values(c.consents).every((x) => !x.granted));
  assert.equal(svc.statusOf(c), 'erased');
  assert.throws(() => svc.setConsent(db, id, 'photos', true, 'guardian'), { code: 'err_erased' });
  assert.ok(svc.auditFor(db, [id]).some((a) => a.action === 'personal_data_erased'));
});

test('audit log is append-only at the database level', () => {
  const db = openDb(':memory:');
  svc.registerFamily(db, fam([kid()]));
  assert.throws(() => db.prepare('DELETE FROM audit_log').run(), /append-only/);
  assert.throws(() => db.prepare("UPDATE audit_log SET actor = 'x'").run(), /append-only/);
});

test('every language has every text key', () => {
  for (const [lang, missing] of Object.entries(missingKeys())) assert.deepEqual(missing, [], `missing in ${lang}`);
});

// ---------- adding a child, one-time codes ----------
const sec = require('../src/security');

test('a guardian can add a child later, with the same rules', () => {
  const db = openDb(':memory:');
  const { guardianId } = svc.registerFamily(db, fam([kid()]));
  const id = svc.addChild(db, guardianId, kid({ first_name: 'Late', birth_date: '2015-03-01' }));
  assert.equal(svc.getChild(db, id).age_group, 'U15');
  assert.throws(() => svc.addChild(db, guardianId, kid({ birth_date: '2008-01-01' })), { code: 'err_age_range' });
  assert.throws(() => svc.addChild(db, guardianId, kid({ consents: { participation: false } })), { code: 'err_required_consent' });
});

test('one-time code: right code returns the stored action, only once', () => {
  const db = openDb(':memory:');
  const { guardianId } = svc.registerFamily(db, fam([kid()]));
  const action = { type: 'grant', child_id: 1, consent: 'photos' };
  const { id, code } = sec.createChallenge(db, guardianId, action);
  assert.deepEqual(sec.verifyChallenge(db, guardianId, id, code), action);
  assert.throws(() => sec.verifyChallenge(db, guardianId, id, code), { code: 'err_code_used' });
});

test('one-time code: wrong codes count down and lock after 5', () => {
  const db = openDb(':memory:');
  const { guardianId } = svc.registerFamily(db, fam([kid()]));
  const { id, code } = sec.createChallenge(db, guardianId, { type: 'erase', child_id: 1 });
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 4; i >= 1; i--) assert.throws(() => sec.verifyChallenge(db, guardianId, id, wrong), { code: 'err_code_wrong', vars: { left: i } });
  assert.throws(() => sec.verifyChallenge(db, guardianId, id, wrong), { code: 'err_code_locked' });
  assert.throws(() => sec.verifyChallenge(db, guardianId, id, code), { code: 'err_code_locked' }); // even the right code
});

test('one-time code: expired codes are refused; codes belong to one guardian', () => {
  const db = openDb(':memory:');
  const a = svc.registerFamily(db, fam([kid()])).guardianId;
  const b = svc.registerFamily(db, fam([kid()], { email: 'b@example.com' })).guardianId;
  const { id, code } = sec.createChallenge(db, a, { type: 'erase', child_id: 1 });
  assert.throws(() => sec.verifyChallenge(db, b, id, code), { code: 'err_code_missing' });
  db.prepare("UPDATE otp_challenges SET expires_at = '2000-01-01T00:00:00Z' WHERE id = ?").run(id);
  assert.throws(() => sec.verifyChallenge(db, a, id, code), { code: 'err_code_expired' });
});

test('codes are stored hashed, never in plain text', () => {
  const db = openDb(':memory:');
  const { guardianId } = svc.registerFamily(db, fam([kid()]));
  const { code } = sec.createChallenge(db, guardianId, { type: 'erase', child_id: 1 });
  const row = db.prepare('SELECT code_hash FROM otp_challenges').get();
  assert.notEqual(row.code_hash, code);
  assert.ok(!row.code_hash.includes(code));
});
