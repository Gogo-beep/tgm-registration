// Server-rendered HTML. Every user value goes through esc().
// Give and withdraw buttons share one neutral style on purpose: withdrawing must be as easy as giving.
// Two separate shells: the guardian side (warm, simple) and the organizer side (dark header, dense).
const config = require('../config/app.json');
const { t, languages } = require('./i18n');

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SUIT = { U9: '♥', U11: '♦', U15: '♠' };
const suit = (g) => SUIT[g] || '♣';
const pad = (id) => '#' + String(id).padStart(3, '0');
const day = (iso) => (iso || '').slice(0, 10);

const CSS = `
:root{--ink:#1d1f24;--muted:#62656d;--line:#e8e2d4;--bg:#faf6ee;--card:#fff;--felt:#134436;--felt2:#0c2f25;--red:#c2412b;--brass:#b8862b;
--ok:#1f7a52;--ok-bg:#e6f4ec;--no:#b3361f;--no-bg:#fdeceb;--mid:#8a5a00;--mid-bg:#fff4dc;--gray:#6b6e75;--gray-bg:#eeede9;--r:14px}
*{box-sizing:border-box}[hidden]{display:none!important}html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink)}
a{color:var(--felt)}
.top{background:var(--felt);color:#fff;background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1.3px);background-size:18px 18px}
.top .in{max-width:980px;margin:0 auto;padding:12px 18px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.logo{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:700;font-size:18px;margin-right:auto}
.logo i{display:inline-grid;place-items:center;width:30px;height:40px;border-radius:6px;background:#fff;color:var(--red);font-style:normal;font-size:20px;transform:rotate(-8deg);box-shadow:0 2px 0 rgba(0,0,0,.25)}
.top nav a{color:#fff;text-decoration:none;opacity:.85;margin-left:12px;font-size:15px}.top nav a.on{opacity:1;text-decoration:underline;text-underline-offset:4px}
.org .top{background:#16181d;background-image:none}.org .logo i{color:#16181d}.badge-org{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;background:var(--brass);color:#16181d;padding:3px 8px;border-radius:6px}
main{max-width:980px;margin:0 auto;padding:22px 18px 70px}
.hero{display:flex;gap:16px;align-items:flex-start;margin-bottom:8px}.hero .cards{font-size:28px;letter-spacing:2px;color:var(--red);white-space:nowrap}.hero .cards span:nth-child(even){color:var(--ink)}
h1{font-size:26px;line-height:1.2;margin:0 0 6px}h2{font-size:19px;margin:0}h3{font-size:15px;margin:18px 0 8px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.lead{margin:0 0 4px}.note{font-size:13px;color:var(--muted)}.demo{font-size:12px;color:var(--muted);text-align:center;margin:0 0 14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:18px;margin:0 0 16px;box-shadow:0 1px 0 rgba(0,0,0,.02)}
.chead{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px}
.chead h2{display:flex;align-items:center;gap:8px}.suit{display:inline-grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--bg);border:1px solid var(--line);font-size:16px}
.suit.r{color:var(--red)}
label{display:block;font-weight:600;font-size:14px;margin:12px 0 4px}
input[type=text],input[type=email],input[type=date],input[type=tel]{width:100%;padding:11px 12px;border:1.5px solid #d9d2c2;border-radius:10px;font:inherit;background:#fff}
input:focus{outline:2px solid var(--brass);outline-offset:1px}.invalid input,input.invalid{border-color:var(--no)}
.ferr{display:block;color:var(--no);font-size:13px;font-weight:600;margin-top:4px;min-height:0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 16px}
.games{display:flex;flex-wrap:wrap;gap:8px}.games label{display:inline-flex;align-items:center;gap:6px;margin:0;font-weight:500;border:1.5px solid #d9d2c2;border-radius:999px;padding:6px 12px;cursor:pointer;background:#fff}
.games input{accent-color:var(--felt)}
.consent{display:flex;gap:12px;align-items:flex-start;padding:12px;border:1.5px solid var(--line);border-radius:12px;margin:8px 0;font-weight:400;cursor:pointer}
.consent input{margin-top:3px;width:20px;height:20px;accent-color:var(--felt);flex:none}.consent b{font-size:15px}.consent .txt{font-size:14px;color:var(--muted);display:block;margin-top:2px}
.consent.invalid{border-color:var(--no)}
.tag{display:inline-block;font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;vertical-align:middle;white-space:nowrap}
.t-ok{background:var(--ok-bg);color:var(--ok)}.t-no{background:var(--no-bg);color:var(--no)}.t-mid{background:var(--mid-bg);color:var(--mid)}.t-gray{background:var(--gray-bg);color:var(--gray)}
button,.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:42px;background:var(--felt);color:#fff;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
button:hover,.btn:hover{filter:brightness(1.1)}button.ghost,.btn.ghost{background:#fff;color:var(--felt);border:1.5px solid var(--felt)}button.danger{background:var(--no)}button.link{background:none;color:var(--no);padding:0;min-height:0;font-weight:600;text-decoration:underline}
button.small{min-height:34px;padding:5px 12px;font-size:14px}
.actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:6px}
.banner{padding:11px 14px;border-radius:10px;margin:0 0 14px;font-weight:600}.b-err{background:var(--no-bg);color:#7a1f10}.b-ok{background:var(--ok-bg);color:#174d34}
.crow{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}.crow:first-of-type{border-top:0}
.crow .what{flex:1;min-width:0}.crow .what b{margin-right:6px}.crow .txt{display:block;font-size:13px;color:var(--muted);margin-top:2px}
.meta{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:2px 0 8px;font-size:14px;color:var(--muted)}
details.hist summary{cursor:pointer;font-weight:600;color:var(--muted)}details.hist ul{list-style:none;padding:0;margin:10px 0 0;font-size:14px}details.hist li{padding:6px 0;border-top:1px solid var(--line)}
dialog{border:0;border-radius:16px;padding:22px;max-width:420px;width:calc(100% - 32px);box-shadow:0 20px 60px rgba(0,0,0,.3)}dialog::backdrop{background:rgba(10,20,16,.55)}
dialog h2{margin-bottom:8px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:0 0 14px}.stat{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 14px}.stat b{display:block;font-size:24px;line-height:1.2}.stat span{font-size:13px;color:var(--muted)}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}.filters a{text-decoration:none;font-size:14px;font-weight:600;padding:6px 12px;border-radius:999px;border:1.5px solid var(--line);color:var(--ink);background:#fff}.filters a.on{background:var(--felt);border-color:var(--felt);color:#fff}
.alert{border:1.5px solid var(--no);background:#fff8f6}.alert h2{color:var(--no)}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:middle}th{color:var(--muted);font-weight:600;font-size:13px}
.cons{display:flex;flex-direction:column;gap:3px}
@media (max-width:700px){
  h1{font-size:22px}.hero .cards{display:none}main{padding:16px 12px 60px}.card{padding:14px}
  table.resp thead{display:none}table.resp,table.resp tbody,table.resp tr,table.resp td{display:block;width:100%}
  table.resp tr{border:1px solid var(--line);border-radius:12px;padding:8px 12px;margin-bottom:10px;background:#fff}
  table.resp td{border:0;padding:5px 0;display:flex;justify-content:space-between;gap:12px;text-align:right}
  table.resp td::before{content:attr(data-label);font-weight:600;color:var(--muted);text-align:left}
  table.resp td.name{font-size:16px;text-align:left}table.resp td.name::before{content:none}
  table.resp td:empty{display:none}.cons{align-items:flex-end}
  .crow{flex-direction:column;align-items:stretch}.crow form button{width:100%}
  .actions button,.actions .btn{flex:1}
}
`;

function shell(lang, title, body, { path = '/', side = 'guardian' } = {}) {
  const sep = path.includes('?') ? '&' : '?';
  const langLinks = languages.map((l) => `<a class="${l === lang ? 'on' : ''}" href="${esc(path)}${sep}lang=${l}">${esc(l.toUpperCase())}</a>`).join('');
  const org = side === 'organizer';
  const nav = org
    ? `<a href="/organizer?lang=${lang}">${esc(t(lang, 'org_nav_dashboard'))}</a><a href="/organizer/log?lang=${lang}">${esc(t(lang, 'audit_title'))}</a><a href="/organizer/outbox?lang=${lang}">${esc(t(lang, 'org_nav_outbox'))}</a>`
    : '';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · TGM</title><style>${CSS}</style></head><body class="${org ? 'org' : ''}">
<header class="top"><div class="in"><a class="logo" href="${org ? '/organizer' : '/'}"><i>♦</i>TGM${org ? ` <span class="badge-org">${esc(t(lang, 'org_badge'))}</span>` : ''}</a>
<nav>${nav}${langLinks}</nav></div></header>
<main><p class="demo">${esc(t(lang, 'fictional_note'))}</p>${body}</main></body></html>`;
}

const tag = (cls, text) => `<span class="tag ${cls}">${esc(text)}</span>`;
const consentTag = (lang, c) => (c?.granted ? tag('t-ok', '✓ ' + t(lang, 'granted')) : tag('t-no', t(lang, 'not_granted')));
const statusTag = (lang, s) => tag({ cleared: 't-ok', checked_in: 't-ok', not_cleared: 't-no', erased: 't-gray' }[s], t(lang, 'status_' + s));
const groupLabel = (lang, g) => `<span class="suit ${g === 'U9' || g === 'U11' ? 'r' : ''}" aria-hidden="true">${suit(g)}</span>${esc(t(lang, 'group_' + g))}`;
const ageLimits = () => ({ min: Math.min(...config.ageGroups.map((a) => a.minAge)), max: Math.max(...config.ageGroups.map((a) => a.maxAge)) });

/* ---------------- Guardian: registration form ---------------- */

function childFields(lang, i, v = {}, { prefix = `children[${i}]`, removable = true } = {}) {
  const games = config.games.map((g) => `<label><input type="checkbox" name="${prefix}[games][]" value="${esc(g.id)}" ${(v.games || []).includes(g.id) ? 'checked' : ''}> ${esc(t(lang, 'game_' + g.id))}</label>`).join('');
  const consents = config.consents.map((c) => `<label class="consent" data-consent="${c.id}" ${c.required ? 'data-required="1"' : ''}><input type="checkbox" name="${prefix}[consents][${c.id}]" value="1" ${v.consents?.[c.id] ? 'checked' : ''}>
    <span><b>${esc(t(lang, 'consent_' + c.id + '_title'))}</b> ${tag(c.required ? 't-mid' : 't-gray', t(lang, c.required ? 'required' : 'optional'))}<span class="txt">${esc(t(lang, 'consent_' + c.id + '_body'))}</span><span class="ferr"></span></span></label>`).join('');
  const title = v.first_name ? `${v.first_name} ${v.last_name || ''}`.trim() : t(lang, 'child_section', { n: i + 1 });
  return `<div class="card child">
  <div class="chead"><h2><span class="suit r" aria-hidden="true">♥</span><span class="ctitle">${esc(title)}</span></h2>${removable ? `<button type="button" class="link rm">${esc(t(lang, 'remove_child'))}</button>` : ''}</div>
  <div class="grid">
    <div class="f"><label>${esc(t(lang, 'f_first_name'))}</label><input type="text" name="${prefix}[first_name]" value="${esc(v.first_name)}" data-req autocomplete="off"><span class="ferr"></span></div>
    <div class="f"><label>${esc(t(lang, 'f_last_name'))}</label><input type="text" name="${prefix}[last_name]" value="${esc(v.last_name)}" data-req autocomplete="off"><span class="ferr"></span></div>
    <div class="f"><label>${esc(t(lang, 'f_birth_date'))}</label><input type="date" name="${prefix}[birth_date]" value="${esc(v.birth_date)}" data-req data-dob><span class="ferr"></span></div>
  </div>
  <label>${esc(t(lang, 'f_games'))}</label><div class="games">${games}</div>
  <h3>${esc(t(lang, 'consent_section'))}</h3>${consents}</div>`;
}

function clientScript(lang) {
  const ev = config.event;
  const { min, max } = ageLimits();
  const msg = {
    req: t(lang, 'fe_required'), email: t(lang, 'fe_email'), age: t(lang, 'fe_age', { min, max }),
    part: t(lang, 'fe_participation'), child: t(lang, 'child_section'), fix: t(lang, 'fe_fix_above'),
  };
  return `<script>
(function(){
var M=${JSON.stringify(msg)},EV=${JSON.stringify(ev.date)},MIN=${min},MAX=${max};
Array.prototype.forEach.call(document.querySelectorAll('form.vform'),function(form){
var kids=form.querySelector('.kids'),tplEl=document.getElementById('tpl'),tpl=tplEl?tplEl.innerHTML:'',addBtn=form.querySelector('.addkid');
function ageOn(b){var x=new Date(b+'T00:00:00Z'),d=new Date(EV+'T00:00:00Z');if(isNaN(x))return null;var a=d.getUTCFullYear()-x.getUTCFullYear(),m=d.getUTCMonth()-x.getUTCMonth();if(m<0||(m===0&&d.getUTCDate()<x.getUTCDate()))a--;return a;}
function setErr(el,text){var box=el.closest('.f')||el.closest('.consent');if(!box)return;var e=box.querySelector('.ferr');if(e)e.textContent=text||'';box.classList.toggle('invalid',!!text);}
function checkField(el){var v=el.value.trim(),err='';
  if(el.hasAttribute('data-req')&&!v)err=M.req;
  else if(el.hasAttribute('data-email')&&v&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(v))err=M.email;
  else if(el.hasAttribute('data-dob')&&v){var a=ageOn(v);if(a===null||a<MIN||a>MAX)err=M.age;}
  setErr(el,err);return !err;}
function checkConsent(box){var ok=box.querySelector('input').checked;setErr(box.querySelector('input'),ok?'':M.part);return ok;}
function titles(){Array.prototype.forEach.call(form.querySelectorAll('.child'),function(c,i){var f=c.querySelector('[name$="[first_name]"]').value.trim(),l=c.querySelector('[name$="[last_name]"]').value.trim();
  c.querySelector('.ctitle').textContent=f?(f+' '+l).trim():M.child.replace('{n}',i+1);var rm=c.querySelector('.rm');if(rm)rm.hidden=form.querySelectorAll('.child').length<2;});}
form.addEventListener('input',function(e){if(/first_name|last_name/.test(e.target.name))titles();if(e.target.closest('.invalid'))checkField(e.target);});
form.addEventListener('change',function(e){if(e.target.matches('input[data-dob]'))checkField(e.target);var c=e.target.closest('.consent[data-required]');if(c)checkConsent(c);});
form.addEventListener('focusout',function(e){if(e.target.matches('input[data-req],input[data-email]')&&e.target.value)checkField(e.target);});
if(addBtn)addBtn.addEventListener('click',function(){var i=Date.now()%100000,d=document.createElement('div');d.innerHTML=tpl.split('[999]').join('['+i+']');var c=d.firstElementChild;kids.appendChild(c);titles();c.querySelector('input').focus();});
if(kids)kids.addEventListener('click',function(e){if(e.target.classList.contains('rm')){e.target.closest('.child').remove();titles();}});
form.addEventListener('submit',function(e){var ok=true;
  Array.prototype.forEach.call(form.querySelectorAll('input[data-req],input[data-email]'),function(el){if(!checkField(el))ok=false;});
  Array.prototype.forEach.call(form.querySelectorAll('.consent[data-required]'),function(b){if(!checkConsent(b))ok=false;});
  var fe=form.querySelector('.formerr');
  if(!ok){e.preventDefault();fe.textContent=M.fix;fe.hidden=false;var first=form.querySelector('.invalid');if(first)first.scrollIntoView({behavior:'smooth',block:'center'});}});
titles();
});
})();
</script>`;
}

function registerPage(lang, { error, values = {} } = {}) {
  const ev = config.event;
  const { min, max } = ageLimits();
  const g = values.guardian || {};
  const kids = values.children?.length ? values.children : [{}];
  const body = `<div class="hero"><div><h1>${esc(t(lang, 'reg_title', { event: ev.name }))}</h1>
<p class="lead">${esc(t(lang, 'tagline'))}</p><p class="note">📅 ${esc(ev.date)} · 📍 ${esc(ev.venue)} · ${esc(t(lang, 'age_rule', { min, max }))}</p></div>
<div class="cards" aria-hidden="true"><span>♥</span><span>♠</span><span>♦</span><span>♣</span></div></div>
<p class="note">${esc(t(lang, 'reg_intro'))}</p>
<form method="post" action="/register?lang=${lang}" id="reg" class="vform" novalidate>
<div class="banner b-err formerr" ${error ? '' : 'hidden'}>${esc(error || '')}</div>
<div class="card"><div class="chead"><h2><span class="suit" aria-hidden="true">♣</span>${esc(t(lang, 'guardian_section'))}</h2></div><div class="grid">
<div class="f"><label>${esc(t(lang, 'f_full_name'))}</label><input type="text" name="guardian[full_name]" value="${esc(g.full_name)}" data-req autocomplete="name"><span class="ferr"></span></div>
<div class="f"><label>${esc(t(lang, 'f_email'))}</label><input type="email" name="guardian[email]" value="${esc(g.email)}" data-req data-email autocomplete="email"><span class="ferr"></span></div>
<div class="f"><label>${esc(t(lang, 'f_phone'))}</label><input type="tel" name="guardian[phone]" value="${esc(g.phone)}" autocomplete="tel"><span class="note">${esc(t(lang, 'f_phone_hint'))}</span></div></div></div>
<div class="kids">${kids.map((k, i) => childFields(lang, i, k)).join('')}</div>
<template id="tpl">${childFields(lang, 999)}</template>
<div class="actions"><button type="button" class="ghost addkid">${esc(t(lang, 'add_child'))}</button><button type="submit">${esc(t(lang, 'submit_register'))} →</button></div>
</form>
${clientScript(lang)}`;
  return shell(lang, t(lang, 'reg_title', { event: ev.name }), body, { path: '/' });
}

function donePage(lang, link, names = []) {
  const body = `<div class="card" style="text-align:center;padding:28px 18px"><div style="font-size:40px;color:var(--red)">♥ ♦</div>
<h1>${esc(t(lang, 'reg_done_title'))}</h1><p>${esc(t(lang, 'reg_done_names', { names: names.join(', ') }))}</p>
<p class="note">${esc(t(lang, 'reg_done_body'))}</p>
<p style="background:var(--bg);border-radius:10px;padding:10px;font-family:ui-monospace,Menlo,monospace;font-size:13px;word-break:break-all">${esc(link)}</p>
<a class="btn" href="${esc(link)}">${esc(t(lang, 'open_my_page'))} →</a></div>`;
  return shell(lang, t(lang, 'reg_done_title'), body, { path: '/' });
}

/* ---------------- Guardian: private page ---------------- */

function guardianPage(lang, g, audit, opts = {}) {
  const { flash, error } = opts;
  const base = `/g/${g.token}`;
  const active = g.children.filter((c) => !c.erased_at);
  const removed = g.children.filter((c) => c.erased_at);
  const cards = active.map((c) => {
    const name = `${c.first_name} ${c.last_name}`;
    const rows = config.consents.map((def) => {
      const cur = c.consents[def.id];
      return `<div class="crow"><div class="what"><b>${esc(t(lang, 'consent_' + def.id + '_title'))}</b>${consentTag(lang, cur)}<span class="txt">${esc(t(lang, 'consent_' + def.id + '_body'))}</span></div>
<form method="post" action="${base}/consent?lang=${lang}"><input type="hidden" name="child_id" value="${c.id}"><input type="hidden" name="type" value="${def.id}"><input type="hidden" name="granted" value="${cur?.granted ? 0 : 1}">
<button class="small ghost">${esc(t(lang, cur?.granted ? 'btn_withdraw' : 'btn_grant'))}</button></form></div>`;
    }).join('');
    return `<div class="card"><div class="chead"><h2>${esc(name)}</h2>${statusTag(lang, c.status)}</div>
<div class="meta">${groupLabel(lang, c.age_group)} · ${esc(t(lang, 'public_name_label'))}: <b style="color:var(--ink)">${esc(c.public_name)}</b></div>
${rows}
<div class="actions" style="justify-content:flex-end;border-top:1px solid var(--line);padding-top:12px">
<button type="button" class="link" data-open="rm-${c.id}">${esc(t(lang, 'btn_remove_child'))}</button></div>
<dialog id="rm-${c.id}"><h2>${esc(t(lang, 'remove_dialog_title', { name: c.first_name }))}</h2><p>${esc(t(lang, 'remove_dialog_body', { name: c.first_name }))}</p>
<form method="post" action="${base}/erase?lang=${lang}" class="actions"><input type="hidden" name="child_id" value="${c.id}"><input type="hidden" name="confirm" value="1">
<button type="button" class="ghost" data-close>${esc(t(lang, 'btn_cancel'))}</button><button class="danger">${esc(t(lang, 'btn_remove_confirm'))}</button></form></dialog></div>`;
  }).join('');
  const removedNotes = removed.map((c) => `<p class="note">— ${esc(t(lang, 'removed_note', { date: day(c.erased_at) }))}</p>`).join('');
  const names = Object.fromEntries(g.children.map((c) => [c.id, c.erased_at ? t(lang, 'removed_child') : c.first_name]));
  const hist = audit.filter((a) => a.action !== 'consent_not_given').map((a) => `<li><span class="note">${esc(day(a.at))}</span> · <b>${esc(names[a.child_id])}</b> · ${esc(t(lang, 'action_' + a.action))}${a.detail && a.action.startsWith('consent') ? ': ' + esc(t(lang, 'consent_' + a.detail + '_title')) : ''}</li>`).join('');
  const body = `<h1>${esc(t(lang, 'my_title', { name: g.full_name }))}</h1><p class="lead">${esc(t(lang, 'my_intro'))}</p>
<p class="note">📅 ${esc(config.event.date)} · 📍 ${esc(config.event.venue)}</p>
${flash ? `<div class="banner b-ok">✓ ${esc(flash)}</div>` : ''}${error ? `<div class="banner b-err">${esc(error)}</div>` : ''}
<p class="note">🔒 ${esc(t(lang, opts.trusted ? 'trusted_note' : 'lock_note'))}</p>
${cards}${removedNotes}
<details class="card" ${opts.addValues ? 'open' : ''}><summary style="cursor:pointer;font-weight:700;color:var(--felt)">+ ${esc(t(lang, 'add_child_title'))}</summary>
<p class="note">${esc(t(lang, 'add_child_intro'))}</p>
<form method="post" action="${base}/add-child?lang=${lang}" class="vform" novalidate><div class="banner b-err formerr" hidden></div>
${childFields(lang, 0, opts.addValues || {}, { prefix: 'child', removable: false }).replace('<div class="card child">', '<div class="child">')}
<div class="actions"><button type="submit">${esc(t(lang, 'btn_add_child_submit'))}</button></div></form></details>
<details class="hist card"><summary>${esc(t(lang, 'history_title'))}</summary><ul>${hist}</ul></details>
${clientScript(lang)}<script>document.addEventListener('click',function(e){var o=e.target.getAttribute('data-open');if(o){document.getElementById(o).showModal();}if(e.target.hasAttribute('data-close')){e.target.closest('dialog').close();}});</script>`;
  return shell(lang, t(lang, 'my_title', { name: g.full_name }), body, { path: base });
}

function verifyPage(lang, g, id, what, { error, demo, locked } = {}) {
  const base = `/g/${g.token}`;
  const code = demo && /\b(\d{6})\b/.exec(demo)?.[1];
  const body = `<div class="card" style="max-width:520px;margin:0 auto">
<h1>🔒 ${esc(t(lang, 'verify_title'))}</h1>
<p>${esc(t(lang, 'verify_body', { email: g.email.replace(/^(.).*(@.*)$/, '$1•••$2') }))}</p>
<p style="background:var(--bg);border-radius:10px;padding:10px 12px"><b>${esc(what)}</b></p>
${error ? `<div class="banner b-err">${esc(error)}</div>` : ''}
${locked ? '' : `<form method="post" action="${base}/verify/${id}?lang=${lang}">
<label for="code">${esc(t(lang, 'verify_label'))}</label>
<input type="text" id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" autofocus style="font-size:24px;letter-spacing:8px;text-align:center">
<div class="actions" style="margin-top:12px"><button type="submit">${esc(t(lang, 'btn_verify'))}</button><a class="btn ghost" href="${base}?lang=${lang}">${esc(t(lang, 'btn_cancel'))}</a></div></form>`}
<form method="post" action="${base}/verify/${id}/resend?lang=${lang}" style="margin-top:12px"><button class="link" style="color:var(--felt)">${esc(t(lang, 'btn_resend'))}</button></form>
${locked ? `<p><a href="${base}?lang=${lang}">← ${esc(t(lang, 'btn_cancel'))}</a></p>` : ''}
</div>
${code ? `<div class="card" style="max-width:520px;margin:16px auto 0;border-style:dashed;background:#fffdf5"><b>${esc(t(lang, 'verify_demo_title'))}</b><p class="note" style="margin:4px 0 8px">${esc(t(lang, 'verify_demo_note'))}</p><span style="font:700 22px ui-monospace,Menlo,monospace;letter-spacing:4px">${esc(code)}</span></div>` : ''}`;
  return shell(lang, t(lang, 'verify_title'), body, { path: `${base}/verify/${id}` });
}

// Organizers must never see a guardian's codes or private link, so both are masked here.
const mask = (text) => String(text).replace(/\b\d{6}\b/g, '••••••').replace(/\/g\/[\w-]+/g, '/g/••••••');

function outboxPage(lang, mails) {
  const L = (k) => esc(t(lang, k));
  const r = mails.map((m) => `<tr><td data-label="${L('col_time')}">${esc(m.created_at.replace('T', ' ').slice(0, 16))}</td><td data-label="${L('col_to')}">${esc(m.to_email)}</td>
<td data-label="${L('col_subject')}"><b>${esc(mask(m.subject))}</b><div class="note" style="white-space:pre-line">${esc(mask(m.body))}</div></td></tr>`).join('');
  const body = `<h1>${L('outbox_title')}</h1><p class="note">${L('outbox_intro')}</p><div class="card"><table class="resp"><thead><tr><th>${L('col_time')}</th><th>${L('col_to')}</th><th>${L('col_subject')}</th></tr></thead><tbody>${r}</tbody></table></div>`;
  return shell(lang, t(lang, 'outbox_title'), body, { path: '/organizer/outbox', side: 'organizer' });
}

/* ---------------- Organizer ---------------- */

function organizerPage(lang, children, { group, error, flash } = {}) {
  const live = children.filter((c) => c.status !== 'erased');
  const shown = group ? live.filter((c) => c.age_group === group) : live;
  const count = (f) => live.filter(f).length;
  const stats = [
    ['org_registered', live.length], ['org_cleared', count((c) => c.status === 'cleared' || c.status === 'checked_in')],
    ['org_checked_in', count((c) => c.status === 'checked_in')], ['org_not_cleared', count((c) => c.status === 'not_cleared')],
    ['org_no_photos', count((c) => !c.consents.photos?.granted)], ['org_removed', children.length - live.length],
  ].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${esc(t(lang, k))}</span></div>`).join('');
  const perGroup = config.ageGroups.map((ag) => `<div class="stat"><b>${live.filter((c) => c.age_group === ag.id).length}</b><span>${groupLabel(lang, ag.id)}</span></div>`).join('');

  const alerts = children.filter((c) => c.attention).map((c) => `<div class="crow"><div class="what"><b>${esc(c.erased_at ? c.public_name : `${c.first_name} ${c.last_name}`)}</b><span class="txt">${esc(t(lang, 'attention_' + c.attention))}</span><span class="txt">☎ ${esc(c.guardian_name)} · ${esc(c.guardian_phone || '—')}</span></div>
<form method="post" action="/organizer/ack?lang=${lang}"><input type="hidden" name="child_id" value="${c.id}"><button class="small">${esc(t(lang, 'btn_ack'))}</button></form></div>`).join('');
  const alertCard = alerts ? `<div class="card alert"><h2>⚠ ${esc(t(lang, 'attention_title'))}</h2>${alerts}</div>` : '';

  const nophoto = live.filter((c) => c.status === 'checked_in' && !c.consents.photos?.granted);
  const nophotoCard = `<div class="card"><h2>📷✕ ${esc(t(lang, 'nophoto_title'))}</h2><div style="margin-top:8px">${nophoto.length ? nophoto.map((c) => tag('t-no', `${c.first_name} ${c.last_name} · ${t(lang, 'group_' + c.age_group)}`)).join(' ') : `<span class="note">${esc(t(lang, 'nophoto_none'))}</span>`}</div></div>`;

  const filters = [`<a href="/organizer?lang=${lang}" class="${!group ? 'on' : ''}">${esc(t(lang, 'filter_all'))}</a>`]
    .concat(config.ageGroups.map((ag) => `<a href="/organizer?group=${ag.id}&lang=${lang}" class="${group === ag.id ? 'on' : ''}">${suit(ag.id)} ${esc(t(lang, 'group_' + ag.id))}</a>`)).join('');

  const L = (k) => esc(t(lang, k));
  const rows = shown.map((c) => {
    const cons = config.consents.map((d) => `<span>${esc(t(lang, 'consent_' + d.id + '_title'))} ${consentTag(lang, c.consents[d.id])}</span>`).join('');
    const btn = c.status === 'cleared' ? `<form method="post" action="/organizer/checkin?lang=${lang}${group ? '&group=' + group : ''}"><input type="hidden" name="child_id" value="${c.id}"><button class="small">${L('btn_checkin')}</button></form>` : '';
    return `<tr><td class="name"><b>${esc(c.first_name)} ${esc(c.last_name)}</b></td><td data-label="${L('col_group')}">${suit(c.age_group)} ${esc(t(lang, 'group_' + c.age_group))}</td>
<td data-label="${L('col_guardian')}">${esc(c.guardian_name)}<br><span class="note">${esc(c.guardian_phone)}</span></td><td data-label="${L('col_consents')}"><div class="cons">${cons}</div></td>
<td data-label="${L('col_status')}">${statusTag(lang, c.status)}</td><td data-label="${L('col_public')}">${esc(c.public_name)}</td><td>${btn}</td></tr>`;
  }).join('');

  const body = `<div class="chead"><h1>${L('org_title')}</h1><a class="btn ghost" href="/organizer/roster.csv">⬇ ${L('export_csv')}</a></div>
<p class="note">${esc(config.event.name)} · ${esc(config.event.date)} · ${esc(config.event.venue)}</p>
${flash ? `<div class="banner b-ok">✓ ${esc(flash)}</div>` : ''}${error ? `<div class="banner b-err">${esc(error)}</div>` : ''}
${alertCard}<div class="stats">${stats}</div><div class="stats">${perGroup}</div>${nophotoCard}
<div class="card"><div class="filters">${filters}</div><table class="resp"><thead><tr><th>${L('col_child')}</th><th>${L('col_group')}</th><th>${L('col_guardian')}</th><th>${L('col_consents')}</th><th>${L('col_status')}</th><th>${L('col_public')}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  return shell(lang, t(lang, 'org_title'), body, { path: '/organizer', side: 'organizer' });
}

function auditPage(lang, rows, names) {
  const L = (k) => esc(t(lang, k));
  const r = rows.map((a) => `<tr><td data-label="${L('col_time')}">${esc(a.at.replace('T', ' ').slice(0, 16))}</td><td data-label="${L('col_child')}">${esc(names[a.child_id] || pad(a.child_id))}</td>
<td data-label="${L('col_event')}">${esc(t(lang, 'action_' + a.action))}</td><td data-label="${L('col_detail')}">${a.detail && a.action.startsWith('consent') ? esc(t(lang, 'consent_' + a.detail + '_title')) : esc(a.detail && a.action === 'registered' ? t(lang, 'group_' + a.detail) : '')}${a.text_version ? ` <span class="note">(${esc(a.text_version)})</span>` : ''}</td><td data-label="${L('col_actor')}">${esc(a.actor)}</td></tr>`).join('');
  const body = `<h1>${L('audit_title')}</h1><p class="note">${L('audit_intro')}</p><div class="card"><table class="resp"><thead><tr><th>${L('col_time')}</th><th>${L('col_child')}</th><th>${L('col_event')}</th><th>${L('col_detail')}</th><th>${L('col_actor')}</th></tr></thead><tbody>${r}</tbody></table></div>`;
  return shell(lang, t(lang, 'audit_title'), body, { path: '/organizer/log', side: 'organizer' });
}

module.exports = { registerPage, donePage, guardianPage, verifyPage, outboxPage, organizerPage, auditPage, esc };
