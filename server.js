const express = require('express');
const config = require('./config/app.json');
const { openDb } = require('./src/db');
const svc = require('./src/service');
const views = require('./src/views');
const { t, languages } = require('./src/i18n');
const { seedIfEmpty } = require('./src/seed');
const sec = require('./src/security');

const DB_PATH = process.env.DB_PATH || './data/tgm.db';
const ORGANIZER_PASSWORD = process.env.ORGANIZER_PASSWORD || 'tgm-demo';
const PORT = process.env.PORT || 3000;

const db = openDb(DB_PATH);
if (process.env.SEED_DEMO !== 'false') seedIfEmpty(db);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render terminates HTTPS in front of the app
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

// Language: ?lang= sets a cookie; otherwise cookie; otherwise default.
app.use((req, res, next) => {
  const cookie = /(?:^|;\s*)lang=(\w+)/.exec(req.headers.cookie || '')?.[1];
  let lang = req.query.lang || cookie || config.defaultLanguage;
  if (!languages.includes(lang)) lang = config.defaultLanguage;
  if (req.query.lang && req.query.lang !== cookie) res.setHeader('Set-Cookie', `lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`);
  req.lang = lang;
  next();
});

const errText = (lang, e) => (e instanceof svc.RuleError ? t(lang, e.code, e.vars) : (console.error(e), 'Unexpected error'));
const toList = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);

function normalizeForm(body, lang) {
  const children = toList(body.children).map((c) => ({
    first_name: c.first_name, last_name: c.last_name, birth_date: c.birth_date,
    games: toList(c.games),
    consents: Object.fromEntries(config.consents.map((d) => [d.id, c.consents?.[d.id] === '1'])),
  }));
  return { guardian: { ...(body.guardian || {}), locale: lang }, children };
}

app.get('/healthz', (req, res) => res.send('ok'));

// Guardian: registration
app.get('/', (req, res) => res.send(views.registerPage(req.lang)));
app.post('/register', (req, res) => {
  const input = normalizeForm(req.body, req.lang);
  try {
    const { token } = svc.registerFamily(db, input);
    const link = `${req.protocol}://${req.get('host')}/g/${token}`;
    const g = svc.guardianByToken(db, token);
    sec.sendEmail(db, g, 'welcome', t(g.locale, 'mail_welcome_subject'), t(g.locale, 'mail_welcome_body', { link, event: config.event.name }));
    res.send(views.donePage(req.lang, link, input.children.map((c) => c.first_name)));
  } catch (e) {
    res.status(400).send(views.registerPage(req.lang, { error: errText(req.lang, e), values: input }));
  }
});

// Guardian: private page (token = possession of the link). Can only touch their own children.
function loadGuardian(req, res) {
  const g = svc.guardianByToken(db, req.params.token);
  if (!g) { res.status(404).send(t(req.lang, 'err_not_found')); return null; }
  return g;
}
const ownsChild = (g, id) => g.children.some((c) => c.id === Number(id) && !c.erased_at);
const childName = (g, id) => g.children.find((c) => c.id === Number(id))?.first_name || '';
const base = (req) => `/g/${req.params.token}`;
const back = (req, res, flash) => res.redirect(303, `${base(req)}?lang=${req.lang}${flash ? `&flash=${flash}` : ''}`);

function renderGuardian(req, res, opts = {}) {
  const g = svc.guardianByToken(db, req.params.token);
  const flashKey = { saved: 'saved_flash', removed: 'removed_flash', added: 'added_flash' }[req.query.flash];
  res.send(views.guardianPage(req.lang, g, svc.auditFor(db, g.children.map((c) => c.id)), {
    flash: flashKey ? t(req.lang, flashKey) : undefined, trusted: sec.isTrusted(req, g.id), ...opts,
  }));
}

// Human-readable description of an action, used on the code page and in emails.
function describe(lang, g, a) {
  const consent = a.consent ? t(lang, 'consent_' + a.consent + '_title') : '';
  if (a.type === 'grant') return t(lang, 'act_grant', { consent, name: childName(g, a.child_id) });
  if (a.type === 'withdraw') return t(lang, 'act_withdraw', { consent, name: childName(g, a.child_id) });
  if (a.type === 'erase') return t(lang, 'act_erase', { name: childName(g, a.child_id) });
  if (a.type === 'add_child') return t(lang, 'act_add_child', { name: `${a.child.first_name} ${a.child.last_name}` });
  return a.type;
}

function notifyChange(g, a) {
  const L = g.locale;
  const when = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  sec.sendEmail(db, g, 'change', t(L, 'mail_change_subject'),
    t(L, 'mail_change_body', { what: describe(L, g, a), when, contact: config.event.contact }));
}

// Runs a verified action. Called directly for withdrawals, or after a correct code for everything else.
function perform(g, a) {
  if (a.type === 'grant') svc.setConsent(db, a.child_id, a.consent, true, 'guardian');
  else if (a.type === 'withdraw') svc.setConsent(db, a.child_id, a.consent, false, 'guardian');
  else if (a.type === 'erase') svc.eraseChild(db, a.child_id, 'guardian');
  else if (a.type === 'add_child') svc.addChild(db, g.id, a.child);
  notifyChange(g, a);
  return { erase: 'removed', add_child: 'added' }[a.type] || 'saved';
}

// Step-up: run now if this browser verified a code in the last 15 minutes, otherwise email a code first.
function stepUp(req, res, g, action) {
  if (sec.isTrusted(req, g.id)) return back(req, res, perform(g, action));
  const { id, code } = sec.createChallenge(db, g.id, action);
  const L = g.locale;
  sec.sendEmail(db, g, 'otp', t(L, 'mail_otp_subject', { code }),
    t(L, 'mail_otp_body', { code, what: describe(L, g, action), min: sec.CODE_TTL_MIN }));
  res.redirect(303, `${base(req)}/verify/${id}?lang=${req.lang}`);
}

app.get('/g/:token', (req, res) => { if (loadGuardian(req, res)) renderGuardian(req, res); });

app.post('/g/:token/consent', (req, res) => {
  const g = loadGuardian(req, res); if (!g) return;
  if (!ownsChild(g, req.body.child_id)) return res.status(403).send(t(req.lang, 'err_not_found'));
  const action = { type: req.body.granted === '1' ? 'grant' : 'withdraw', child_id: Number(req.body.child_id), consent: req.body.type };
  try {
    if (action.type === 'withdraw') return back(req, res, perform(g, action)); // never slowed down
    stepUp(req, res, g, action);
  } catch (e) { renderGuardian(req, res, { error: errText(req.lang, e) }); }
});

app.post('/g/:token/erase', (req, res) => {
  const g = loadGuardian(req, res); if (!g) return;
  if (!ownsChild(g, req.body.child_id)) return res.status(403).send(t(req.lang, 'err_not_found'));
  if (req.body.confirm !== '1') return renderGuardian(req, res, { error: t(req.lang, 'err_confirm') });
  stepUp(req, res, g, { type: 'erase', child_id: Number(req.body.child_id) });
});

app.post('/g/:token/add-child', (req, res) => {
  const g = loadGuardian(req, res); if (!g) return;
  const [child] = normalizeForm({ children: [req.body.child || {}] }, req.lang).children;
  try {
    svc.prepareChild(child, 1); // validate before asking for a code
    stepUp(req, res, g, { type: 'add_child', child });
  } catch (e) { renderGuardian(req, res, { error: errText(req.lang, e), addValues: child }); }
});

function renderVerify(req, res, g, ch, opts = {}) {
  const demo = process.env.SHOW_DEMO_CODES === 'false' ? null
    : db.prepare("SELECT body FROM outbox WHERE guardian_id = ? AND kind = 'otp' ORDER BY id DESC LIMIT 1").get(g.id)?.body;
  res.send(views.verifyPage(req.lang, g, ch.id, describe(req.lang, g, ch.action), { demo, ...opts }));
}

app.get('/g/:token/verify/:id', (req, res) => {
  const g = loadGuardian(req, res); if (!g) return;
  try { renderVerify(req, res, g, sec.getChallenge(db, g.id, req.params.id)); }
  catch (e) { renderGuardian(req, res, { error: errText(req.lang, e) }); }
});

app.post('/g/:token/verify/:id', (req, res) => {
  const g = loadGuardian(req, res); if (!g) return;
  try {
    const action = sec.verifyChallenge(db, g.id, req.params.id, req.body.code);
    res.setHeader('Set-Cookie', sec.trustCookie(g.id));
    back(req, res, perform(g, action));
  } catch (e) {
    let ch; try { ch = sec.getChallenge(db, g.id, req.params.id); } catch { return renderGuardian(req, res, { error: errText(req.lang, e) }); }
    renderVerify(req, res, g, ch, { error: errText(req.lang, e), locked: ['err_code_locked', 'err_code_expired', 'err_code_used'].includes(e.code) });
  }
});

app.post('/g/:token/verify/:id/resend', (req, res) => {
  const g = loadGuardian(req, res); if (!g) return;
  try { stepUp(req, res, g, sec.getChallenge(db, g.id, req.params.id).action); }
  catch (e) { renderGuardian(req, res, { error: errText(req.lang, e) }); }
});

// Organizer: HTTP Basic auth (demo-grade; see README).
app.use('/organizer', (req, res, next) => {
  const [, b64] = (req.headers.authorization || '').split(' ');
  const [, pass] = Buffer.from(b64 || '', 'base64').toString().split(':');
  if (pass === ORGANIZER_PASSWORD) return next();
  res.set('WWW-Authenticate', 'Basic realm="TGM organizer"').status(401).send('Organizer login required');
});

const renderOrg = (req, res, opts = {}) => res.send(views.organizerPage(req.lang, svc.listChildren(db), { group: req.query.group, ...opts }));
app.get('/organizer', (req, res) => renderOrg(req, res));
app.post('/organizer/checkin', (req, res) => {
  try { svc.checkIn(db, Number(req.body.child_id), 'organizer'); renderOrg(req, res, { flash: t(req.lang, 'saved_flash') }); }
  catch (e) { renderOrg(req, res, { error: errText(req.lang, e) }); }
});
app.post('/organizer/ack', (req, res) => { svc.acknowledge(db, Number(req.body.child_id), 'organizer'); renderOrg(req, res); });
app.get('/organizer/outbox', (req, res) => res.send(views.outboxPage(req.lang, sec.outbox(db))));
app.get('/organizer/log', (req, res) => {
  const names = Object.fromEntries(svc.listChildren(db).map((c) => [c.id, c.erased_at ? null : `${c.first_name} ${c.last_name}`]));
  res.send(views.auditPage(req.lang, svc.auditAll(db), names));
});
// Roster for the event day: only children cleared to play. Photos column tells staff who not to photograph.
app.get('/organizer/roster.csv', (req, res) => {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = svc.listChildren(db).filter((c) => c.status === 'cleared' || c.status === 'checked_in');
  const lines = [['age_group', 'first_name', 'last_name', 'guardian', 'guardian_phone', 'photos_allowed', 'public_name', 'checked_in'].join(',')]
    .concat(rows.map((c) => [c.age_group, c.first_name, c.last_name, c.guardian_name, c.guardian_phone, c.consents.photos?.granted ? 'yes' : 'NO', c.public_name, c.checked_in_at ? 'yes' : 'no'].map(q).join(',')));
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="roster.csv"').send('﻿' + lines.join('\n'));
});

app.listen(PORT, () => console.log(`TGM registration running on http://localhost:${PORT}  (DB: ${DB_PATH})`));
