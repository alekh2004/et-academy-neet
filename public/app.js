/* ==========================================================================
   ET Dialer — client
   Real internet calling (WebRTC), caller ID, call recording, contacts sync
   ========================================================================== */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

const PALETTE = ['#3d7bfd','#6f5cf5','#0ea5a5','#f7b955','#e8590c','#d6336c','#2f9e44','#7048e8','#1c7ed6','#c2255c'];
const initials = n => (n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';
const colorFor = n => PALETTE[([...(n || 'A')].reduce((a, c) => a + c.charCodeAt(0), 0)) % PALETTE.length];
const fmtPhone = p => {
  const d = String(p || '').replace(/\D/g, '').slice(-10);
  if (d.length !== 10) return p || '';
  return `${d.slice(0, 5)} ${d.slice(5)}`;
};
const fmtDur = s => {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
const timeAgo = ts => {
  if (!ts) return '';
  const d = new Date(ts), now = new Date(), diff = (now - d) / 1000;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const y = new Date(now); y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

/* ---------------- API ---------------- */
const API = {
  get token() { return localStorage.getItem('et_token'); },
  set token(v) { v ? localStorage.setItem('et_token', v) : localStorage.removeItem('et_token'); },
  async req(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (opts.body && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const res = await fetch(`/api${path}`, {
      ...opts,
      headers,
      body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }
};

/* ---------------- state ---------------- */
const state = {
  user: null,
  contacts: [],
  calls: [],
  recordings: [],
  online: new Set(),
  view: 'keypad',
  filter: 'all',
  dial: '',
  lookupTimer: null,
  lookupResult: null,
  settings: JSON.parse(localStorage.getItem('et_settings') || 'null') || {
    record: false, callerId: true, ring: true, dark: true, recordNotice: false,
    googleClientId: ''
  }
};
const saveSettings = () => localStorage.setItem('et_settings', JSON.stringify(state.settings));

/* ---------------- toast ---------------- */
let toastTimer;
function toast(msg, ms = 2400) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

/* ---------------- modal ---------------- */
function openModal(html) {
  $('#modalCard').innerHTML = html;
  $('#modal').classList.remove('hidden');
}
const closeModal = () => $('#modal').classList.add('hidden');
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

/* ---------------- avatars ---------------- */
const avatarHTML = (name, cls = 'mini-avatar', online = false) =>
  `<div class="${cls}" style="background:linear-gradient(145deg,${colorFor(name)},${shade(colorFor(name))})">${initials(name)}${online ? '<i class="dot"></i>' : ''}</div>`;
function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, (n >> 16) - 45), g = Math.max(0, ((n >> 8) & 255) - 45), b = Math.max(0, (n & 255) - 45);
  return `rgb(${r},${g},${b})`;
}

/* ==========================================================================
   AUTH
   ========================================================================== */
/* ---------------- countries ---------------- */
const COUNTRIES = [
  { n: 'India',          c: '+91',  f: '🇮🇳', len: 10, iso: 'IN' },
  { n: 'United States',  c: '+1',   f: '🇺🇸', len: 10, iso: 'US' },
  { n: 'Canada',         c: '+1',   f: '🇨🇦', len: 10, iso: 'CA' },
  { n: 'United Kingdom', c: '+44',  f: '🇬🇧', len: 10, iso: 'GB' },
  { n: 'United Arab Emirates', c: '+971', f: '🇦🇪', len: 9, iso: 'AE' },
  { n: 'Australia',      c: '+61',  f: '🇦🇺', len: 9,  iso: 'AU' },
  { n: 'Singapore',      c: '+65',  f: '🇸🇬', len: 8,  iso: 'SG' },
  { n: 'Pakistan',       c: '+92',  f: '🇵🇰', len: 10, iso: 'PK' },
  { n: 'Bangladesh',     c: '+880', f: '🇧🇩', len: 10, iso: 'BD' },
  { n: 'Nepal',          c: '+977', f: '🇳🇵', len: 10, iso: 'NP' },
  { n: 'Sri Lanka',      c: '+94',  f: '🇱🇰', len: 9,  iso: 'LK' },
  { n: 'Saudi Arabia',   c: '+966', f: '🇸🇦', len: 9,  iso: 'SA' },
  { n: 'Qatar',          c: '+974', f: '🇶🇦', len: 8,  iso: 'QA' },
  { n: 'Kuwait',         c: '+965', f: '🇰🇼', len: 8,  iso: 'KW' },
  { n: 'Oman',           c: '+968', f: '🇴🇲', len: 8,  iso: 'OM' },
  { n: 'Germany',        c: '+49',  f: '🇩🇪', len: 11, iso: 'DE' },
  { n: 'France',         c: '+33',  f: '🇫🇷', len: 9,  iso: 'FR' },
  { n: 'Italy',          c: '+39',  f: '🇮🇹', len: 10, iso: 'IT' },
  { n: 'Spain',          c: '+34',  f: '🇪🇸', len: 9,  iso: 'ES' },
  { n: 'Netherlands',    c: '+31',  f: '🇳🇱', len: 9,  iso: 'NL' },
  { n: 'Switzerland',    c: '+41',  f: '🇨🇭', len: 9,  iso: 'CH' },
  { n: 'South Africa',   c: '+27',  f: '🇿🇦', len: 9,  iso: 'ZA' },
  { n: 'Kenya',          c: '+254', f: '🇰🇪', len: 9,  iso: 'KE' },
  { n: 'Brazil',         c: '+55',  f: '🇧🇷', len: 11, iso: 'BR' },
  { n: 'Mexico',         c: '+52',  f: '🇲🇽', len: 10, iso: 'MX' },
  { n: 'Japan',          c: '+81',  f: '🇯🇵', len: 10, iso: 'JP' },
  { n: 'South Korea',    c: '+82',  f: '🇰🇷', len: 10, iso: 'KR' },
  { n: 'China',          c: '+86',  f: '🇨🇳', len: 11, iso: 'CN' },
  { n: 'Indonesia',      c: '+62',  f: '🇮🇩', len: 10, iso: 'ID' },
  { n: 'Malaysia',       c: '+60',  f: '🇲🇾', len: 9,  iso: 'MY' },
  { n: 'Philippines',    c: '+63',  f: '🇵🇭', len: 10, iso: 'PH' },
  { n: 'Thailand',       c: '+66',  f: '🇹🇭', len: 9,  iso: 'TH' },
  { n: 'Vietnam',        c: '+84',  f: '🇻🇳', len: 9,  iso: 'VN' },
  { n: 'Turkey',         c: '+90',  f: '🇹🇷', len: 10, iso: 'TR' },
  { n: 'Russia',         c: '+7',   f: '🇷🇺', len: 10, iso: 'RU' },
  { n: 'Nigeria',        c: '+234', f: '🇳🇬', len: 10, iso: 'NG' },
  { n: 'Egypt',          c: '+20',  f: '🇪🇬', len: 10, iso: 'EG' },
  { n: 'New Zealand',    c: '+64',  f: '🇳🇿', len: 9,  iso: 'NZ' },
  { n: 'Ireland',        c: '+353', f: '🇮🇪', len: 9,  iso: 'IE' },
  { n: 'Portugal',       c: '+351', f: '🇵🇹', len: 9,  iso: 'PT' }
];

const countryByCode = code => COUNTRIES.find(c => c.c === code) || COUNTRIES[0];

/* pick a sensible default: saved choice → browser locale → timezone → India */
function detectCountry(preferIndiaHeuristics = false) {
  const saved = localStorage.getItem('et_country');
  if (saved && COUNTRIES.some(c => c.c === saved)) return countryByCode(saved);
  try {
    const locale = (navigator.languages && navigator.languages[0]) || navigator.language || '';
    const region = (locale.split('-')[1] || '').toUpperCase();
    if (preferIndiaHeuristics && region === 'US') {
      // most users of this app are in India; keep the register form on +91
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (!tz.startsWith('America/')) return countryByCode('+91');
    }
    const byRegion = COUNTRIES.find(c => c.iso === region);
    if (byRegion) return byRegion;
  } catch {}
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const tzMap = {
      'Asia/Kolkata': '+91', 'Asia/Calcutta': '+91', 'America/New_York': '+1', 'America/Chicago': '+1',
      'America/Denver': '+1', 'America/Los_Angeles': '+1', 'America/Toronto': '+1', 'Europe/London': '+44',
      'Asia/Dubai': '+971', 'Australia/Sydney': '+61', 'Asia/Singapore': '+65', 'Asia/Karachi': '+92',
      'Asia/Dhaka': '+880', 'Asia/Kathmandu': '+977', 'Asia/Colombo': '+94', 'Asia/Riyadh': '+966',
      'Europe/Berlin': '+49', 'Europe/Paris': '+33', 'Asia/Tokyo': '+81', 'Asia/Shanghai': '+86'
    };
    const hit = Object.keys(tzMap).find(k => tz.includes(k));
    if (hit) return countryByCode(tzMap[hit]);
  } catch {}
  return COUNTRIES[0];
}

let activePhoneTarget = 'login';   // which form the country picker edits
const phoneCountry = { login: detectCountry(true), register: detectCountry(true) };

/* the two forms use slightly different element prefixes */
const FORM_IDS = {
  login:    { flag: '#loginCcFlag',  code: '#loginCcCode',  input: '#loginPhone',  hint: '#loginPhoneHint',  err: '#loginError' },
  register: { flag: '#regCcFlag',    code: '#regCcCode',    input: '#regPhone',    hint: '#regPhoneHint',    err: '#registerError' }
};
const ids = target => FORM_IDS[target] || FORM_IDS.login;

function paintCountry(target) {
  const c = phoneCountry[target];
  const id = ids(target);
  const flag = $(id.flag);
  const code = $(id.code);
  if (flag) flag.textContent = c.f;
  if (code) code.textContent = c.c;
  const input = $(id.input);
  if (input) {
    input.placeholder = '0'.repeat(c.len).replace(/(.{3,5})(?=.)/, '$1 ').slice(0, c.len + 1);
    input.maxLength = c.len + 4;
  }
  if (target === 'register') {
    const label = $('#regCountryName');
    if (label) label.textContent = c.n;
  }
  validatePhone(target);
}

function digitsOf(v) { return String(v || '').replace(/\D/g, ''); }

function validatePhone(target, showResult = false) {
  const c = phoneCountry[target];
  const id = ids(target);
  const input = $(id.input);
  const hint = $(id.hint);
  if (!input || !hint) return false;
  const d = digitsOf(input.value);
  // allow a pasted full international number
  const trimmed = d.length > c.len && d.startsWith(c.c.slice(1)) ? d.slice(c.c.slice(1).length) : d;
  if (!trimmed.length) {
    hint.textContent = showResult ? `Enter your ${c.len}-digit number` : '';
    hint.className = 'field-hint';
    return false;
  }
  if (trimmed.length === c.len) {
    hint.textContent = `${c.c} ${trimmed}`;
    hint.className = 'field-hint ok';
    return true;
  }
  const left = c.len - trimmed.length;
  hint.textContent = left > 0 ? `${left} more digit${left > 1 ? 's' : ''} needed` : 'Too many digits for this country';
  hint.className = 'field-hint bad';
  return false;
}

/* live formatting + validation as you type */
['login', 'register'].forEach(target => {
  const input = $(ids(target).input);
  if (!input) return;
  input.addEventListener('input', () => {
    let d = digitsOf(input.value);
    const c = phoneCountry[target];
    if (d.length > c.len && d.startsWith(c.c.slice(1))) d = d.slice(c.c.slice(1).length);
    d = d.slice(0, c.len);
    input.value = d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
    validatePhone(target);
    $(ids(target).err).textContent = '';
  });
  input.addEventListener('blur', () => validatePhone(target, true));
});

/* password show/hide + strength */
[['loginPass', 'loginPassToggle'], ['regPass', 'regPassToggle']].forEach(([inp, btn]) => {
  const input = $(`#${inp}`), button = $(`#${btn}`);
  if (!input || !button) return;
  button.onclick = () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Hide' : 'Show';
  };
});

$('#regPass').addEventListener('input', e => {
  const v = e.target.value;
  const score = Math.min(4, (v.length >= 6 ? 1 : 0) + (v.length >= 10 ? 1 : 0) + (/[A-Z]/.test(v) && /[a-z]/.test(v) ? 1 : 0) + (/\d/.test(v) || /[^A-Za-z0-9]/.test(v) ? 1 : 0));
  const bar = $('#regPassBar'), hint = $('#regPassHint');
  const meta = [
    ['', 0, 'Use 6+ characters', ''],
    ['#f04438', 25, 'Weak password', 'bad'],
    ['#f7b955', 50, 'Getting there', ''],
    ['#22c55e', 75, 'Good password', 'ok'],
    ['#22c55e', 100, 'Strong password', 'ok']
  ][score];
  bar.style.width = meta[1] + '%';
  bar.style.background = meta[0] || 'var(--red)';
  hint.textContent = meta[2];
  hint.className = 'field-hint ' + meta[3];
});

/* country picker */
function openCountryPicker(target) {
  activePhoneTarget = target;
  $('#countryModal').classList.remove('hidden');
  $('#countrySearch').value = '';
  renderCountryList('');
  setTimeout(() => $('#countrySearch').focus(), 60);
}
function renderCountryList(q) {
  const query = String(q).toLowerCase().trim();
  const current = phoneCountry[activePhoneTarget];
  const list = COUNTRIES.filter(c =>
    !query || c.n.toLowerCase().includes(query) || c.c.includes(query) || c.iso.toLowerCase().includes(query)
  );
  const box = $('#countryList');
  if (!list.length) {
    box.innerHTML = `<div class="country-empty">No country matches “${esc(query)}”</div>`;
    return;
  }
  box.innerHTML = list.map(c => `
    <button class="country-row ${c.c === current.c && c.iso === current.iso ? 'active' : ''}" data-code="${c.c}" data-iso="${c.iso}">
      <span class="cr-flag">${c.f}</span>
      <span class="cr-name">${esc(c.n)}</span>
      <span class="cr-code">${c.c}</span>
    </button>`).join('');
  box.querySelectorAll('.country-row').forEach(row => row.onclick = () => {
    phoneCountry[activePhoneTarget] = COUNTRIES.find(c => c.iso === row.dataset.iso && c.c === row.dataset.code) || COUNTRIES[0];
    localStorage.setItem('et_country', phoneCountry[activePhoneTarget].c);
    const input = $(ids(activePhoneTarget).input);
    if (input) input.value = '';          // length rules changed → clear
    paintCountry(activePhoneTarget);
    $('#countryModal').classList.add('hidden');
    if (input) input.focus();
  });
}

$('#loginCcBtn').onclick = () => openCountryPicker('login');
$('#regCcBtn').onclick = () => openCountryPicker('register');
$('#countryClose').onclick = () => $('#countryModal').classList.add('hidden');
$('#countryModal').addEventListener('click', e => { if (e.target.id === 'countryModal') $('#countryModal').classList.add('hidden'); });
$('#countrySearch').addEventListener('input', e => renderCountryList(e.target.value));

/* tabs */
function switchAuthTab(tab) {
  $$('.auth-tab').forEach(x => x.classList.toggle('active', x.dataset.auth === tab));
  $('#loginForm').classList.toggle('hidden', tab !== 'login');
  $('#registerForm').classList.toggle('hidden', tab !== 'register');
  $('#loginError').textContent = '';
  $('#registerError').textContent = '';
  const input = $(ids(tab).input);
  if (input) setTimeout(() => input.focus(), 80);
}
$$('.auth-tab').forEach(t => t.onclick = () => switchAuthTab(t.dataset.auth));
$$('[data-goto]').forEach(b => b.onclick = () => switchAuthTab(b.dataset.goto));

/* ---------------- login ---------------- */
function setBusy(btn, busy, label) {
  btn.disabled = busy;
  if (busy) { btn.dataset.label = btn.dataset.label || btn.innerHTML; btn.textContent = label; }
  else if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
}

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#loginBtn'), err = $('#loginError');
  err.textContent = '';
  const c = phoneCountry.login;
  const raw = digitsOf($('#loginPhone').value);
  const phone = raw.length > c.len && raw.startsWith(c.c.slice(1)) ? raw.slice(c.c.slice(1).length) : raw;

  if (!phone.length) { err.textContent = 'Enter your phone number'; $('#loginPhone').focus(); return; }
  if (phone.length !== c.len) { err.textContent = `That does not look like a ${c.n} number — expected ${c.len} digits`; validatePhone('login', true); $('#loginPhone').focus(); return; }
  if (!$('#loginPass').value) { err.textContent = 'Enter your password'; $('#loginPass').focus(); return; }

  setBusy(btn, true, 'Logging in…');
  try {
    localStorage.setItem('et_last_phone', `${$('#loginPhone').value}|${c.c}`);
    const data = await API.req('/login', { method: 'POST', body: { phone, cc: c.c, password: $('#loginPass').value } });
    API.token = data.token;
    localStorage.setItem('et_country', c.c);
    await boot();
  } catch (ex) {
    err.textContent = ex.message;
    $('#loginPass').select();
  } finally { setBusy(btn, false); }
});

/* ---------------- register ---------------- */
$('#registerForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#registerBtn'), err = $('#registerError');
  err.textContent = '';
  const c = phoneCountry.register;
  const raw = digitsOf($('#regPhone').value);
  const phone = raw.length > c.len && raw.startsWith(c.c.slice(1)) ? raw.slice(c.c.slice(1).length) : raw;
  const name = $('#regName').value.trim();
  const pass = $('#regPass').value;
  const email = $('#regEmail').value.trim();

  if (!name) { err.textContent = 'Please enter your name'; $('#regName').focus(); return; }
  if (phone.length !== c.len) { err.textContent = `Enter a valid ${c.len}-digit ${c.n} number`; validatePhone('register', true); $('#regPhone').focus(); return; }
  if (pass.length < 6) { err.textContent = 'Password needs at least 6 characters'; $('#regPass').focus(); return; }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = 'That email address does not look right'; $('#regEmail').focus(); return; }

  setBusy(btn, true, 'Creating account…');
  try {
    const data = await API.req('/register', { method: 'POST', body: { name, phone, cc: c.c, email: email || null, password: pass } });
    API.token = data.token;
    localStorage.setItem('et_country', c.c);
    await boot();
    toast(`Welcome, ${data.user.name.split(' ')[0]}!`);
  } catch (ex) {
    err.textContent = ex.message;
  } finally { setBusy(btn, false); }
});

/* ==========================================================================
   BOOT
   ========================================================================== */
let socket = null;

async function boot() {
  if (!API.token) { showAuth(); return; }
  try {
    const { user } = await API.req('/me');
    state.user = user;
  } catch {
    API.token = null;
    showAuth();
    return;
  }
  $('#authScreen').classList.add('hidden');
  $('#app').classList.remove('hidden');
  applyTheme();
  renderProfile();
  await Promise.all([loadContacts(), loadCalls(), loadRecordings()]);
  renderAll();
  connectSocket();
  applySettingsUI();
}

function showAuth() {
  $('#authScreen').classList.remove('hidden');
  $('#app').classList.add('hidden');
  // reuse the country this account was last used with
  const saved = localStorage.getItem('et_country');
  if (saved) {
    phoneCountry.login = countryByCode(saved);
    phoneCountry.register = countryByCode(saved);
  }
  paintCountry('login');
  paintCountry('register');
  const digits = (localStorage.getItem('et_last_phone') || '').split('|');
  if (digits[0]) $('#loginPhone').value = digits[0];
  switchAuthTab('login');
}

function applyTheme() {
  document.documentElement.style.setProperty('--bg', state.settings.dark ? '#0b0f16' : '#f4f6fa');
  document.documentElement.style.setProperty('--bg-2', state.settings.dark ? '#0f141d' : '#ffffff');
  document.documentElement.style.setProperty('--surface', state.settings.dark ? '#141a24' : '#ffffff');
  document.documentElement.style.setProperty('--surface-2', state.settings.dark ? '#1a2230' : '#eef1f7');
  document.documentElement.style.setProperty('--surface-3', state.settings.dark ? '#222c3c' : '#e2e7f0');
  document.documentElement.style.setProperty('--text', state.settings.dark ? '#eef2f8' : '#0f1620');
  document.documentElement.style.setProperty('--text-2', state.settings.dark ? '#a3adbf' : '#4a5568');
  document.documentElement.style.setProperty('--text-3', state.settings.dark ? '#6d7789' : '#7c8798');
  document.documentElement.style.setProperty('--line', state.settings.dark ? 'rgba(255,255,255,.07)' : 'rgba(15,22,32,.09)');
  document.documentElement.style.setProperty('--line-strong', state.settings.dark ? 'rgba(255,255,255,.13)' : 'rgba(15,22,32,.16)');
  document.documentElement.style.setProperty('--shadow', state.settings.dark ? '0 18px 50px rgba(0,0,0,.42)' : '0 18px 50px rgba(20,29,45,.13)');
}

function renderProfile() {
  const u = state.user;
  $('#myInitials').textContent = initials(u.name);
  $('#profileName').textContent = u.name;
  $('#profilePhone').textContent = `${u.cc || '+91'} ${fmtPhone(u.phone)}`;
  $('#profileEmail').textContent = u.email ? u.email : 'No email linked';
  $('#profileAvatar').textContent = initials(u.name);
  $('#profileAvatar').style.background = `linear-gradient(145deg,${colorFor(u.name)},${shade(colorFor(u.name))})`;
  $('#profileAvatar').style.color = '#fff';
}

/* ==========================================================================
   DATA LOAD
   ========================================================================== */
async function loadContacts() {
  try { state.contacts = (await API.req('/contacts')).contacts; } catch (e) { toast(e.message); }
}
async function loadCalls() {
  try { state.calls = (await API.req('/calls')).calls; } catch (e) { toast(e.message); }
}
async function loadRecordings() {
  try { state.recordings = (await API.req('/recordings')).recordings; } catch (e) { toast(e.message); }
}

function contactByPhone(phone) {
  const p = String(phone).replace(/\D/g, '').slice(-10);
  return state.contacts.find(c => c.phone === p);
}

/* ==========================================================================
   SOCKET
   ========================================================================== */
function connectSocket() {
  if (socket) socket.disconnect();
  socket = io({ auth: { token: API.token }, transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    $('#connDot').className = 'live-dot on';
    $('#connText').textContent = 'Online · ready to call';
    $('#myPresence').classList.add('on');
  });
  socket.on('disconnect', () => {
    $('#connDot').className = 'live-dot off';
    $('#connText').textContent = 'Offline — reconnecting';
    $('#myPresence').classList.remove('on');
  });
  socket.on('connect_error', () => {
    $('#connDot').className = 'live-dot off';
    $('#connText').textContent = 'Connection failed';
  });

  socket.on('presence', ({ userId, online }) => {
    if (online) state.online.add(userId); else state.online.delete(userId);
    renderContacts();
    renderT9();
  });

  socket.on('call:incoming', onIncomingCall);
  socket.on('webrtc:signal', onSignal);
  socket.on('call:accepted', onCallAccepted);
  socket.on('call:ended', () => toast('The other person ended the call'));
  socket.on('call:rejected', () => { setCallStatus('Call declined'); endCallLocal(false); });
  socket.on('call:timeout', () => { setCallStatus('No answer'); endCallLocal(false); });
  socket.on('call:cancelled', () => { if (call.role === 'callee') endCallLocal(false); });
  socket.on('call:recorded-notice', ({ by }) => {
    if (state.settings.recordNotice) toast(`${by} started recording`);
  });
}

/* ==========================================================================
   VIEWS / NAV
   ========================================================================== */
const VIEW_META = {
  keypad: ['Keypad', 'Dial any number or ET user'],
  recents: ['Recents', 'Your call history'],
  contacts: ['Contacts', 'Synced address book'],
  recordings: ['Recordings', 'Saved call recordings'],
  settings: ['Settings', 'Account & preferences']
};
function switchView(view) {
  state.view = view;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === `view-${view}`));
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === view));
  $('#viewTitle').textContent = VIEW_META[view][0];
  $('#viewSub').innerHTML = view === 'keypad'
    ? `<span class="live-dot ${socket && socket.connected ? 'on' : 'off'}" id="connDot"></span><span id="connText">${socket && socket.connected ? 'Online · ready to call' : 'Connecting…'}</span>`
    : VIEW_META[view][1];
  if (view === 'recents') loadCalls().then(renderRecents);
  if (view === 'contacts') loadContacts().then(renderContacts);
  if (view === 'recordings') loadRecordings().then(renderRecordings);
  $('#views').scrollTop = 0;
}
$$('.tab').forEach(t => t.onclick = () => switchView(t.dataset.view));

$('#searchBtn').onclick = () => {
  const bar = $('#searchBar');
  bar.classList.toggle('hidden');
  if (!bar.classList.contains('hidden')) { $('#searchInput').focus(); switchView('contacts'); }
  else { $('#searchInput').value = ''; renderContacts(); }
};
$('#searchClose').onclick = () => { $('#searchBar').classList.add('hidden'); $('#searchInput').value = ''; renderContacts(); };
$('#searchInput').addEventListener('input', e => {
  const q = e.target.value.trim().toLowerCase();
  renderContacts(q);
});
$('#menuBtn').onclick = () => {
  openModal(`
    <h3>Quick actions</h3>
    <p class="m-sub">Everything you need in one tap</p>
    <div class="sheet-grid">
      <button data-act="add-contact"><svg><use href="#i-user-plus"/></svg>Add contact</button>
      <button data-act="import"><svg><use href="#i-upload"/></svg>Import Google</button>
      <button data-act="export"><svg><use href="#i-download"/></svg>Export vCard</button>
      <button data-act="directory"><svg><use href="#i-contacts"/></svg>ET users</button>
      <button data-act="recordings"><svg><use href="#i-record"/></svg>Recordings</button>
      <button data-act="logout"><svg><use href="#i-logout"/></svg>Log out</button>
    </div>
    <div class="m-actions"><button class="btn btn-ghost btn-block" data-act="close">Close</button></div>
  `);
  $('#modalCard').onclick = e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    closeModal();
    if (act === 'add-contact') openContactModal();
    if (act === 'import') openImportModal();
    if (act === 'export') exportContacts();
    if (act === 'directory') openDirectory();
    if (act === 'recordings') switchView('recordings');
    if (act === 'logout') logout();
    if (act === 'close') {}
  };
};
$('#profileBtn').onclick = () => switchView('settings');

/* ==========================================================================
   KEYPAD
   ========================================================================== */
const KEYS = [
  ['1', ''], ['2', 'ABC'], ['3', 'DEF'],
  ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'],
  ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'],
  ['*', ''], ['0', '+'], ['#', '']
];
(function buildKeypad() {
  const kp = $('#keypad');
  KEYS.forEach(([k, letters]) => {
    const b = document.createElement('button');
    b.className = 'key';
    b.innerHTML = `<b>${k}</b><span>${letters}</span>`;
    b.addEventListener('pointerdown', () => { pressKey(k); if (navigator.vibrate) navigator.vibrate(8); });
    kp.appendChild(b);
  });
})();

function pressKey(k) {
  if (state.dial.length >= 15) return;
  state.dial += k;
  renderDial();
  playBeep(k);
}
function renderDial() {
  const inp = $('#dialInput');
  const digits = state.dial;
  inp.value = digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5, 10)}${digits.length > 10 ? ' ' + digits.slice(10) : ''}` : digits;
  renderT9();
  lookupCaller(digits);
}
$('#dialInput').addEventListener('input', e => {
  const digits = e.target.value.replace(/[^\d*#+]/g, '').slice(0, 15);
  state.dial = digits;
  renderDial();
});
$('#dialBackspace').onclick = () => { state.dial = state.dial.slice(0, -1); renderDial(); };
$('#dialBackspace').addEventListener('contextmenu', e => { e.preventDefault(); state.dial = ''; renderDial(); });

let beepCtx = null;
function playBeep(k) {
  try {
    beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (beepCtx.state === 'suspended') beepCtx.resume();
    const dtmf = { '1': [697, 1209], '2': [697, 1336], '3': [697, 1477], '4': [770, 1209], '5': [770, 1336], '6': [770, 1477], '7': [852, 1209], '8': [852, 1336], '9': [852, 1477], '*': [941, 1209], '0': [941, 1336], '#': [941, 1477] };
    const f = dtmf[k] || [700, 1200];
    const g = beepCtx.createGain();
    g.gain.value = 0.045;
    g.connect(beepCtx.destination);
    f.forEach(freq => {
      const o = beepCtx.createOscillator();
      o.frequency.value = freq; o.type = 'sine';
      o.connect(g); o.start(); o.stop(beepCtx.currentTime + 0.09);
    });
  } catch {}
}

function renderT9() {
  const box = $('#t9List');
  const q = state.dial.trim();
  if (!q) { box.innerHTML = ''; box.style.display = 'none'; return; }
  const digits = q.replace(/\D/g, '');
  const letterMap = { '2': 'abc', '3': 'def', '4': 'ghi', '5': 'jkl', '6': 'mno', '7': 'pqrs', '8': 'tuv', '9': 'wxyz' };
  const t9Pattern = q.split('').map(ch => letterMap[ch] || ch).join('');
  const matches = state.contacts.filter(c => {
    if (digits.length >= 2 && c.phone.includes(digits)) return true;
    const name = c.name.toLowerCase();
    if (/^[a-z]+$/i.test(q) && name.includes(q.toLowerCase())) return true;
    if (t9Pattern.length >= 3 && /[a-z]/i.test(t9Pattern)) {
      const re = new RegExp('^' + t9Pattern.split('').map(ch => /[a-z]/i.test(ch) ? `[${ch.toLowerCase()}${ch.toUpperCase()}]` : ch).join(''), 'i');
      if (re.test(name)) return true;
    }
    return false;
  }).slice(0, 4);

  if (!matches.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  box.style.display = 'flex';
  box.innerHTML = matches.map(c => `
    <div class="t9-item" data-phone="${c.phone}">
      ${avatarHTML(c.name)}
      <div style="min-width:0">
        <b>${esc(c.name)}</b>
        <span>${fmtPhone(c.phone)}${c.online ? ' · online' : ''}</span>
      </div>
      <div class="t9-act">
        <button data-a="call" title="Call"><svg><use href="#i-phone"/></svg></button>
        <button data-a="video" title="Video call"><svg><use href="#i-video"/></svg></button>
      </div>
    </div>`).join('');
  box.querySelectorAll('.t9-item').forEach(el => {
    el.onclick = e => {
      if (e.target.closest('[data-a]')) return;
      state.dial = el.dataset.phone; renderDial();
    };
    el.querySelector('[data-a="call"]').onclick = e => { e.stopPropagation(); dialCall(el.dataset.phone, 'audio'); };
    el.querySelector('[data-a="video"]').onclick = e => { e.stopPropagation(); dialCall(el.dataset.phone, 'video'); };
  });
}

/* caller ID hint while typing */
async function lookupCaller(digits) {
  clearTimeout(state.lookupTimer);
  const hint = $('#callerHint');
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 10 || !state.settings.callerId) {
    if (clean.length < 10) hint.innerHTML = '';
    return;
  }
  hint.innerHTML = '<span style="color:var(--text-3)">Looking up caller…</span>';
  state.lookupTimer = setTimeout(async () => {
    try {
      const res = await API.req('/lookup?phone=' + encodeURIComponent(clean));
      if (res.found) {
        hint.innerHTML = `${esc(res.name)}<small>${res.registered ? 'ET Dialer user' + (res.online ? ' · online now' : '') : 'Saved contact'}</small>`;
      } else {
        hint.innerHTML = `<span style="color:var(--text-3)">Number not in your contacts</span>`;
      }
    } catch {
      hint.innerHTML = '';
    }
  }, 380);
}

$('#dialCallBtn').onclick = () => dialCall(state.dial, 'audio');
$('#dialVideoBtn').onclick = () => dialCall(state.dial, 'video');
function dialCall(phone, media) {
  const clean = String(phone).replace(/\D/g, '');
  if (clean.length < 4) { toast('Enter a number first'); return; }
  if (!socket || !socket.connected) { toast('You are offline — check your internet'); return; }
  startOutgoingCall(clean, media);
}

/* ==========================================================================
   CALLS — WebRTC
   ========================================================================== */
/* STUN finds your public address; TURN relays media when both sides are behind
   strict carrier NATs (very common on mobile data in India).
   For production, run your own TURN (coturn) and put it here. */
const ICE = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: ['stun:global.stun.twilio.com:3478'] },
    {
      urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turns:openrelay.metered.ca:443'],
      username: 'openrelayproject',
      credential: 'openrelayproject'
    }
  ],
  iceCandidatePoolSize: 4
};

const call = {
  active: false, id: null, role: null, peer: null, media: 'audio',
  pc: null, localStream: null, remoteStream: null, polite: false,
  timer: null, seconds: 0, connected: false, answered: false,
  muted: false, speaker: false, camOn: false, facing: 'user',
  recorder: null, recorderCtx: null, chunks: [], recording: false,
  name: '', phone: '', ringing: null, notifyingPeer: false
};

function setCallStatus(t) { $('#callStatus').textContent = t; }

function showCallScreen({ name, phone, media, role, status }) {
  $('#callScreen').classList.remove('hidden');
  $('#callScreen').classList.toggle('video', media === 'video');
  $('#callTypeLabel').textContent = role === 'caller' ? (media === 'video' ? 'Outgoing video call' : 'Outgoing call')
    : (media === 'video' ? 'Incoming video call' : 'Incoming call');
  $('#callName').textContent = name || fmtPhone(phone);
  $('#callNumber').textContent = name ? fmtPhone(phone) : '';
  const av = $('#callAvatar');
  av.textContent = initials(name || '?');
  av.style.background = `linear-gradient(145deg,${colorFor(name || 'A')},${shade(colorFor(name || 'A'))})`;
  av.classList.toggle('ringing', role === 'callee');
  $('#callTimer').textContent = '';
  $('#recPill').classList.add('hidden');
  setCallStatus(status || '');
  const isCallee = role === 'callee';
  $('#incomingActions').classList.toggle('hidden', !isCallee);
  $('#activeControls').classList.toggle('hidden', true);
  $('#hangupBtn').classList.toggle('hidden', isCallee);
  $('#hangupBtn').querySelector('span').textContent = isCallee ? 'End' : 'Cancel';
  $('#videoLayer').classList.add('hidden');
  $('#callVerified').classList.toggle('hidden', !state.contacts.some(c => c.phone === phone) && !(state.lookupResult && state.lookupResult.phone === phone));
  Object.assign(call, { active: true, name: name || fmtPhone(phone), phone, media, role, connected: false, answered: false, seconds: 0 });
}

function hideCallScreen() {
  $('#callScreen').classList.add('hidden');
  $('#videoLayer').classList.add('hidden');
  $('#remoteVideo').srcObject = null;
  $('#localVideo').srcObject = null;
  $('#remoteAudio').srcObject = null;
  call.active = false;
}

async function getLocalMedia(media, facing) {
  const constraints = media === 'video'
    ? { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: { facingMode: facing || 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }
    : { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false };
  return navigator.mediaDevices.getUserMedia(constraints);
}

async function preparePC() {
  const pc = new RTCPeerConnection(ICE);
  call.pc = pc;

  call.localStream.getTracks().forEach(t => pc.addTrack(t, call.localStream));

  pc.ontrack = ev => {
    call.remoteStream = ev.streams[0];
    $('#remoteAudio').srcObject = ev.streams[0];
    if (call.media === 'video') {
      $('#remoteVideo').srcObject = ev.streams[0];
      $('#videoLayer').classList.remove('hidden');
      if (call.localStream) $('#localVideo').srcObject = call.localStream;
    }
    const a = $('#remoteAudio');
    a.play().catch(() => {});
    if (call.recording) attachRemoteToRecorder();
  };

  pc.onicecandidate = e => {
    if (e.candidate) socket.emit('webrtc:signal', { callId: call.id, data: { candidate: e.candidate } });
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected' && !call.connected) onConnected();
    if (['failed', 'disconnected'].includes(pc.connectionState) && call.active) {
      setCallStatus('Reconnecting…');
    }
  };

  return pc;
}

/* The caller always creates the first offer right after the callee accepts.
   Both peers then answer whatever offer arrives (perfect negotiation, but
   without a nested negotiationneeded loop that used to break mobile Safari). */
async function sendOffer() {
  const pc = call.pc;
  if (!pc) return;
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('webrtc:signal', { callId: call.id, data: { sdp: pc.localDescription } });
}

async function startOutgoingCall(phone, media) {
  if (call.active) { toast('You are already on a call'); return; }
  const contact = contactByPhone(phone);
  call.role = 'caller'; call.media = media; call.id = null;
  showCallScreen({ name: contact ? contact.name : (state.lookupResult && state.lookupResult.phone === phone ? state.lookupResult.name : ''), phone, media, role: 'caller', status: 'Connecting…' });
  $('#dialInput').value = ''; state.dial = ''; $('#t9List').innerHTML = ''; $('#callerHint').innerHTML = '';

  try {
    call.localStream = await getLocalMedia(media);
  } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Microphone permission is needed to call' : 'Could not access microphone/camera');
    cleanup();
    return;
  }
  if (media === 'video') { $('#localVideo').srcObject = call.localStream; $('#localVideo').style.display = 'block'; }

  socket.emit('call:start', { toPhone: phone, media }, ack => {
    if (!ack || !ack.ok) {
      const msg = !ack ? 'Could not place the call'
        : ack.error === 'NOT_REGISTERED' ? 'This number is not on ET Dialer yet — invite them'
        : ack.error === 'OFFLINE' ? 'This person is offline right now'
        : ack.error === 'SELF' ? 'You cannot call yourself'
        : ack.error === 'BUSY' ? 'They are on another call'
        : 'Could not place the call';
      toast(msg, 3200);
      if (ack && ack.error === 'NOT_REGISTERED') offerInvite(phone);
      cleanup();
      return;
    }
    call.id = ack.callId;
    setCallStatus('Ringing…');
    $('#hangupBtn').classList.remove('hidden');
    $('#hangupBtn').querySelector('span').textContent = 'Cancel';
  });
}

async function onIncomingCall(payload) {
  if (call.active) {
    socket.emit('call:reject', { callId: payload.callId });
    return;
  }
  if (document.querySelector('#callScreen') && !$('#callScreen').classList.contains('hidden')) return;
  const contact = contactByPhone(payload.phone);
  const name = contact ? contact.name : payload.name;
  call.id = payload.callId;
  call.role = 'callee';
  call.media = payload.media || 'audio';
  call.phone = payload.phone;
  showCallScreen({ name, phone: payload.phone, media: call.media, role: 'callee', status: 'Incoming call' });
  startRingtone();
  if (state.settings.ring && navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);
  window._incoming = { callId: payload.callId, name, phone: payload.phone };
}

async function acceptCall() {
  stopRingtone();
  if (!window._incoming) return;
  const { callId, name, phone } = window._incoming;
  call.id = callId; call.role = 'callee'; call.polite = true;
  $('#incomingActions').classList.add('hidden');
  $('#activeControls').classList.remove('hidden');
  $('#hangupBtn').classList.remove('hidden');
  $('#hangupBtn').querySelector('span').textContent = 'End';
  setCallStatus('Connecting…');
  socket.emit('call:accept', { callId });

  try {
    call.localStream = await getLocalMedia(call.media);
  } catch {
    toast('Microphone permission is needed');
    declineCall();
    return;
  }
  if (call.media === 'video') { $('#localVideo').srcObject = call.localStream; $('#videoLayer').classList.remove('hidden'); }
  await preparePC();
  if (state.settings.record) startRecording();
}

function declineCall() {
  stopRingtone();
  if (call.id) socket.emit('call:reject', { callId: call.id });
  logCall({ direction: 'incoming', answered: false }).catch(() => {});
  cleanup();
}

async function onCallAccepted({ callId }) {
  if (!call.active || call.role !== 'caller') return;
  call.answered = true;
  setCallStatus('Connecting…');
  $('#hangupBtn').querySelector('span').textContent = 'End';
  $('#activeControls').classList.remove('hidden');
  try {
    await preparePC();
    await sendOffer();
  } catch (err) {
    console.warn('failed to start media session', err);
    toast('Could not start the call — check permissions');
    await endCallLocal(false);
  }
  if (state.settings.record) startRecording();
}

const pendingCandidates = [];

async function onSignal({ callId, data }) {
  if (!call.active || callId !== call.id) return;
  try {
    if (data.sdp) {
      if (!call.pc) await preparePC();
      const pc = call.pc;
      const desc = data.sdp;
      if (desc.type === 'offer') {
        await pc.setRemoteDescription(desc);
        await flushCandidates();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:signal', { callId: call.id, data: { sdp: pc.localDescription } });
      } else if (desc.type === 'answer') {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(desc);
          await flushCandidates();
        }
      }
    } else if (data.candidate) {
      if (call.pc && call.pc.remoteDescription) {
        await call.pc.addIceCandidate(data.candidate).catch(() => {});
      } else {
        pendingCandidates.push(data.candidate);
      }
    }
  } catch (err) {
    console.warn('signal error', err);
  }
}

async function flushCandidates() {
  while (pendingCandidates.length) {
    const c = pendingCandidates.shift();
    await call.pc.addIceCandidate(c).catch(() => {});
  }
}

function onConnected() {
  call.connected = true;
  call.answered = true;
  $('#callAvatar').classList.remove('ringing');
  $('#activeControls').classList.remove('hidden');
  $('#hangupBtn').classList.remove('hidden');
  $('#hangupBtn').querySelector('span').textContent = 'End';
  setCallStatus('Connected · encrypted');
  clearInterval(call.timer);
  call.seconds = 0;
  call.timer = setInterval(() => {
    call.seconds++;
    $('#callTimer').textContent = fmtDur(call.seconds);
  }, 1000);
  if (state.settings.record && !call.recording) startRecording();
}

function cleanup() {
  stopRingtone();
  clearInterval(call.timer);
  // Stop the recorder and save the file BEFORE we wipe call state
  if (call.recorder && call.recorder.state !== 'inactive') {
    const recRef = call.recorder, chunksRef = call.chunks, mime = call.recMime || 'audio/webm';
    const meta = { name: call.name, phone: call.phone, duration: call.seconds, media: call.media };
    recRef.onstop = () => uploadRecording(new Blob(chunksRef, { type: mime }), meta, mime);
    try { recRef.stop(); } catch { uploadRecording(new Blob(chunksRef, { type: mime }), meta, mime); }
  }
  if (call.pc) { try { call.pc.close(); } catch {} }
  if (call.localStream) call.localStream.getTracks().forEach(t => t.stop());
  if (call.recorderCtx) setTimeout(() => { try { call.recorderCtx.close(); } catch {} }, 1500);
  Object.assign(call, {
    id: null, pc: null, localStream: null, remoteStream: null, recorder: null, recorderCtx: null,
    chunks: [], recMime: null, connected: false, answered: false, recording: false, muted: false, speaker: false,
    camOn: false, seconds: 0, timer: null, media: 'audio', role: null, polite: false
  });
  window._incoming = null;
  hideCallScreen();
  $('#recPill').classList.add('hidden');
  $('#muteBtn').classList.remove('on');
  $('#speakerBtn').classList.remove('on');
  $('#cameraBtn').classList.remove('on');
  $('#recordBtn').classList.remove('on');
}

async function endCallLocal(logIt = true) {
  const wasAnswered = call.answered && call.seconds > 0;
  const duration = call.seconds;
  const media = call.media;
  const role = call.role;
  if (logIt) {
    await logCall({ direction: role === 'caller' ? 'outgoing' : 'incoming', answered: wasAnswered, duration, media }).catch(() => {});
  }
  if (socket) socket.emit('call:end', { callId: call.id });
  cleanup();
}

function logCall({ direction, answered, duration = 0, media = 'audio' }) {
  const name = call.name;
  const phone = call.phone;
  return API.req('/calls', {
    method: 'POST',
    body: { name, phone, direction, media, duration, answered, recorded: call.recording }
  }).then(r => { state.calls.unshift(r.call); renderRecents(); return r; });
}

/* buttons */
$('#acceptBtn').onclick = acceptCall;
$('#declineBtn').onclick = declineCall;
$('#hangupBtn').onclick = async () => {
  if (call.role === 'caller' && !call.answered && !call.connected) {
    socket.emit('call:cancel', { callId: call.id });
    await logCall({ direction: 'outgoing', answered: false, duration: 0, media: call.media }).catch(() => {});
    cleanup();
  } else {
    await endCallLocal(true);
  }
};

$('#muteBtn').onclick = e => {
  if (!call.localStream) return;
  call.muted = !call.muted;
  call.localStream.getAudioTracks().forEach(t => t.enabled = !call.muted);
  e.currentTarget.classList.toggle('on', call.muted);
  e.currentTarget.querySelector('svg use').setAttribute('href', call.muted ? '#i-mic-off' : '#i-mic');
  e.currentTarget.querySelector('span').textContent = call.muted ? 'Unmute' : 'Mute';
};
$('#speakerBtn').onclick = async e => {
  call.speaker = !call.speaker;
  e.currentTarget.classList.toggle('on', call.speaker);
  const a = $('#remoteAudio');
  try {
    if (a.setSinkId) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outs = devices.filter(d => d.kind === 'audiooutput');
      if (outs.length > 1) {
        await a.setSinkId(call.speaker ? outs[0].deviceId : (outs.find(d => /earpiece|receiver/i.test(d.label)) || outs[0]).deviceId);
        toast(call.speaker ? 'Speaker on' : 'Speaker off');
      } else { a.volume = call.speaker ? 1 : 0.65; toast(call.speaker ? 'Speaker on (louder)' : 'Speaker off'); }
    } else { a.volume = call.speaker ? 1 : 0.6; toast(call.speaker ? 'Speaker on' : 'Speaker off'); }
  } catch { toast('Speaker control not supported on this device'); }
};

$('#cameraBtn').onclick = async e => {
  if (!call.pc) { toast('No active connection'); return; }
  call.camOn = !call.camOn;
  e.currentTarget.classList.toggle('on', call.camOn);
  if (call.camOn) {
    try {
      const stream = await getLocalMedia('video', call.facing);
      call.localStream = stream;
      stream.getTracks().forEach(t => call.pc.addTrack(t, stream));
      call.media = 'video';
      $('#callScreen').classList.add('video');
      $('#videoLayer').classList.remove('hidden');
      $('#localVideo').srcObject = stream;
    } catch { call.camOn = false; e.currentTarget.classList.remove('on'); toast('Camera not available'); }
  } else {
    const senders = call.pc.getSenders().filter(s => s.track && s.track.kind === 'video');
    senders.forEach(s => { try { call.pc.removeTrack(s); } catch {} });
    call.localStream && call.localStream.getVideoTracks().forEach(t => t.stop());
    $('#localVideo').srcObject = null; $('#videoLayer').classList.add('hidden');
    $('#callScreen').classList.remove('video');
  }
};
$('#flipBtn').onclick = async () => {
  if (!call.localStream || !call.localStream.getVideoTracks().length) { toast('Turn the camera on first'); return; }
  call.facing = call.facing === 'user' ? 'environment' : 'user';
  try {
    const stream = await getLocalMedia('video', call.facing);
    const newTrack = stream.getVideoTracks()[0];
    const sender = call.pc.getSenders().find(s => s.track && s.track.kind === 'video');
    if (sender) await sender.replaceTrack(newTrack);
    call.localStream.getVideoTracks().forEach(t => t.stop());
    call.localStream.removeTrack(call.localStream.getVideoTracks()[0]);
    call.localStream.addTrack(newTrack);
    $('#localVideo').srcObject = call.localStream;
  } catch { toast('Could not switch camera'); }
};

/* ---- recording ---- */
async function attachRemoteToRecorder() {
  if (!call.remoteStream || !call.recorderCtx) return;
  try {
    if (call.remoteStream.getAudioTracks().length) {
      const src = call.recorderCtx.createMediaStreamSource(call.remoteStream);
      src.connect(call.recorderDest);
    }
  } catch {}
}

async function startRecording() {
  if (call.recording) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const dest = ctx.createMediaStreamDestination();
    call.recorderCtx = ctx;
    call.recorderDest = dest;

    if (call.localStream && call.localStream.getAudioTracks().length) {
      ctx.createMediaStreamSource(new MediaStream(call.localStream.getAudioTracks())).connect(dest);
    }
    if (call.remoteStream && call.remoteStream.getAudioTracks().length) {
      ctx.createMediaStreamSource(call.remoteStream).connect(dest);
    }
    const tracks = [...dest.stream.getAudioTracks()];
    if (call.media === 'video' && call.remoteStream && call.remoteStream.getVideoTracks().length) {
      tracks.push(call.remoteStream.getVideoTracks()[0]);
    }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    const stream = new MediaStream(tracks);
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    call.chunks = [];
    call.recMime = mime && mime.includes('video') ? 'video/webm' : 'audio/webm';
    rec.ondataavailable = e => { if (e.data.size) call.chunks.push(e.data); };
    rec.start(1000);
    call.recorder = rec;
    call.recording = true;
    $('#recPill').classList.remove('hidden');
    $('#recordBtn').classList.add('on');
    if (state.settings.recordNotice) {
      socket.emit('call:recorded', { callId: call.id, toPhone: call.phone, name: call.name, duration: call.seconds, media: call.media });
    }
  } catch (err) {
    console.warn('recording failed', err);
    toast('Recording is not supported in this browser');
  }
}

function stopRecording() {
  if (call.recorder && call.recorder.state !== 'inactive') {
    const recRef = call.recorder, chunksRef = call.chunks, mime = call.recMime || 'audio/webm';
    const meta = { name: call.name, phone: call.phone, duration: call.seconds, media: call.media };
    recRef.onstop = () => uploadRecording(new Blob(chunksRef, { type: mime }), meta, mime);
    try { recRef.stop(); } catch { uploadRecording(new Blob(chunksRef, { type: mime }), meta, mime); }
    call.recorder = null;
  }
  call.recording = false;
  $('#recPill').classList.add('hidden');
  $('#recordBtn').classList.remove('on');
}
$('#recordBtn').onclick = () => {
  if (call.recording) { stopRecording(); toast('Recording stopped'); }
  else { startRecording(); if (call.recording) toast(state.settings.recordNotice ? 'Recording — the other person has been notified' : 'Recording started'); }
};

async function uploadRecording(blob, meta, mime) {
  if (!blob || !blob.size || blob.size < 2000) return;
  const fd = new FormData();
  fd.append('recording', blob, 'call.webm');
  fd.append('name', meta.name || 'Unknown');
  fd.append('phone', meta.phone || '');
  fd.append('media', meta.media === 'video' ? 'video' : 'audio');
  fd.append('duration', String(meta.duration || 0));
  try {
    const { recording } = await API.req('/recordings', { method: 'POST', body: fd });
    state.recordings.unshift(recording);
    toast('Recording saved to your account');
    if (state.view === 'recordings') renderRecordings();
  } catch (e) { toast('Could not save recording'); }
}

/* ---- in-call keypad (DTMF) ---- */
$('#keypadToggle').onclick = () => {
  openModal(`
    <h3>Keypad</h3><p class="m-sub">Tones are sent over the call</p>
    <div class="keypad" id="dtmfPad" style="margin-bottom:14px"></div>
    <button class="btn btn-ghost btn-block" id="dtmfClose">Hide keypad</button>
  `);
  const pad = $('#dtmfPad');
  KEYS.forEach(([k, l]) => {
    const b = document.createElement('button');
    b.className = 'key';
    b.innerHTML = `<b>${k}</b><span>${l}</span>`;
    b.onclick = () => playBeep(k);
    pad.appendChild(b);
  });
  $('#dtmfClose').onclick = closeModal;
};

/* ---- ringtone ---- */
let ringNodes = null, ringInterval = null;
function startRingtone() {
  if (!state.settings.ring) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    ringNodes = ctx;
    const ring = () => {
      [0, 0.55].forEach(off => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = 880;
        g.gain.setValueAtTime(0, ctx.currentTime + off);
        g.gain.linearRampToValueAtTime(0.14, ctx.currentTime + off + 0.03);
        g.gain.setValueAtTime(0.14, ctx.currentTime + off + 0.34);
        g.gain.linearRampToValueAtTime(0, ctx.currentTime + off + 0.42);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + off); o.stop(ctx.currentTime + off + 0.45);
      });
    };
    ring();
    ringInterval = setInterval(ring, 2600);
  } catch {}
}
function stopRingtone() {
  clearInterval(ringInterval); ringInterval = null;
  if (ringNodes) { try { ringNodes.close(); } catch {} ringNodes = null; }
}

/* ==========================================================================
   RECENTS
   ========================================================================== */
$$('#recentFilters .chip').forEach(ch => ch.onclick = () => {
  $$('#recentFilters .chip').forEach(x => x.classList.toggle('active', x === ch));
  state.filter = ch.dataset.filter;
  renderRecents();
});

function renderRecents() {
  const box = $('#recentsList');
  let list = state.calls;
  if (state.filter === 'missed') list = list.filter(c => !c.answered && c.direction === 'incoming');
  if (state.filter === 'incoming') list = list.filter(c => c.direction === 'incoming');
  if (state.filter === 'outgoing') list = list.filter(c => c.direction === 'outgoing');

  const missed = state.calls.filter(c => c.direction === 'incoming' && !c.answered).length;
  const badge = $('#missedBadge');
  badge.textContent = missed > 99 ? '99+' : missed;
  badge.classList.toggle('hidden', !missed);

  if (!list.length) {
    box.innerHTML = `<div class="empty"><svg><use href="#i-recents"/></svg><b>No calls yet</b><p>Calls you make and receive will appear here.</p></div>`;
    return;
  }
  box.innerHTML = list.map(c => {
    const isMissed = c.direction === 'incoming' && !c.answered;
    const icon = isMissed ? 'i-call-missed' : c.direction === 'incoming' ? 'i-call-in' : 'i-call-out';
    const cls = isMissed ? 'missed' : c.direction;
    const contact = contactByPhone(c.phone);
    const online = contact && contact.etId && state.online.has(contact.etId);
    return `<div class="item" data-id="${c.id}" data-phone="${c.phone}">
      ${avatarHTML(contact ? contact.name : c.name, 'mini-avatar', !!online)}
      <div class="item-main">
        <div class="t"><b>${esc(contact ? contact.name : c.name)}</b>
          ${c.media === 'video' ? '<span class="badge-tag et">VIDEO</span>' : ''}
          ${!c.answered ? '<span class="badge-tag spam">MISSED</span>' : ''}
        </div>
        <div class="s"><svg class="call-ico ${cls}"><use href="#${icon}"/></svg>${fmtPhone(c.phone)} ${c.duration ? '· ' + fmtDur(c.duration) : ''}${c.recorded ? ' · 🎙️' : ''}</div>
      </div>
      <div class="item-right">
        <span class="time">${timeAgo(c.at)}</span>
        <div class="item-actions">
          <button data-a="call" title="Call"><svg><use href="#i-phone"/></svg></button>
          <button data-a="del" title="Delete"><svg><use href="#i-trash"/></svg></button>
        </div>
      </div>
    </div>`;
  }).join('');

  box.querySelectorAll('.item').forEach(el => {
    el.onclick = e => { if (e.target.closest('[data-a]')) return; dialCall(el.dataset.phone, 'audio'); };
    el.querySelector('[data-a="call"]').onclick = e => { e.stopPropagation(); dialCall(el.dataset.phone, 'audio'); };
    el.querySelector('[data-a="del"]').onclick = async e => {
      e.stopPropagation();
      try {
        await API.req(`/calls/${el.dataset.id}`, { method: 'DELETE' });
        state.calls = state.calls.filter(c => c.id !== el.dataset.id);
        renderRecents();
        toast('Call deleted');
      } catch (err) { toast(err.message); }
    };
  });
}

/* ==========================================================================
   CONTACTS
   ========================================================================== */
function renderContacts(query = '') {
  const q = String(query).toLowerCase().trim();
  let list = state.contacts;
  if (q) list = list.filter(c => c.name.toLowerCase().includes(q) || c.phone.includes(q.replace(/\D/g, '')) || (c.email || '').toLowerCase().includes(q));
  list = [...list].sort((a, b) => a.name.localeCompare(b.name));

  const favs = state.contacts.filter(c => c.favorite);
  const favStrip = $('#favStrip');
  if (favs.length) {
    favStrip.classList.remove('hidden');
    favStrip.innerHTML = favs.map(c => `
      <div class="fav" data-phone="${c.phone}">${avatarHTML(c.name)}<span>${esc(c.name.split(' ')[0])}</span></div>`).join('');
    favStrip.querySelectorAll('.fav').forEach(el => el.onclick = () => openContactSheet(el.dataset.phone));
  } else favStrip.classList.add('hidden');

  const box = $('#contactsList');
  if (!list.length) {
    box.innerHTML = `<div class="empty"><svg><use href="#i-contacts"/></svg><b>${q ? 'No matches' : 'No contacts yet'}</b>
      <p>${q ? 'Try a different name or number.' : 'Import your Google Contacts or add someone new.'}</p></div>`;
    return;
  }
  box.innerHTML = list.map(c => `
    <div class="item" data-phone="${c.phone}">
      ${avatarHTML(c.name, 'mini-avatar', c.online)}
      <div class="item-main">
        <div class="t"><b>${esc(c.name)}</b>${c.online ? '<span class="badge-tag et">ONLINE</span>' : c.registered ? '<span class="badge-tag et">ET</span>' : ''}</div>
        <div class="s">${fmtPhone(c.phone)}${c.email ? ' · ' + esc(c.email) : ''}</div>
      </div>
      <div class="item-actions">
        <button data-a="call"><svg><use href="#i-phone"/></svg></button>
        <button data-a="video"><svg><use href="#i-video"/></svg></button>
      </div>
    </div>`).join('');
  box.querySelectorAll('.item').forEach(el => {
    el.onclick = e => { if (e.target.closest('[data-a]')) return; openContactSheet(el.dataset.phone); };
    el.querySelector('[data-a="call"]').onclick = e => { e.stopPropagation(); dialCall(el.dataset.phone, 'audio'); };
    el.querySelector('[data-a="video"]').onclick = e => { e.stopPropagation(); dialCall(el.dataset.phone, 'video'); };
  });
}

function openContactSheet(phone) {
  const c = contactByPhone(phone);
  const isEt = c && c.etId;
  openModal(`
    <div class="sheet-head">
      ${avatarHTML(c ? c.name : fmtPhone(phone), 'mini-avatar')}
      <h3>${esc(c ? c.name : fmtPhone(phone))}</h3>
      <p>${fmtPhone(phone)}${c && c.email ? ' · ' + esc(c.email) : ''}</p>
      ${c && c.online ? '<span class="badge-tag et" style="margin-top:8px">Online now</span>' : isEt ? '<span class="badge-tag et" style="margin-top:8px">On ET Dialer</span>' : '<span class="badge-tag" style="margin-top:8px">Not on ET Dialer</span>'}
    </div>
    <div class="sheet-grid">
      <button data-a="call"><svg><use href="#i-phone"/></svg>Call</button>
      <button data-a="video"><svg><use href="#i-video"/></svg>Video</button>
      <button data-a="favorite"><svg style="fill:${c && c.favorite ? '#f7b955' : 'currentColor'}"><use href="#i-star"/></svg>${c && c.favorite ? 'Unfavorite' : 'Favorite'}</button>
      <button data-a="edit"><svg><use href="#i-settings"/></svg>Edit</button>
      <button data-a="invite"><svg><use href="#i-user-plus"/></svg>Invite</button>
      <button class="danger" data-a="delete"><svg><use href="#i-trash"/></svg>Delete</button>
    </div>
    <div class="m-actions"><button class="btn btn-ghost btn-block" data-a="close">Close</button></div>
  `);
  $('#modalCard').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const act = b.dataset.a;
    if (act === 'call') { closeModal(); dialCall(phone, 'audio'); }
    if (act === 'video') { closeModal(); dialCall(phone, 'video'); }
    if (act === 'close') closeModal();
    if (act === 'favorite') {
      if (!c) return;
      try {
        await API.req(`/contacts/${c.id}`, { method: 'PATCH', body: { favorite: !c.favorite } });
        await loadContacts(); renderContacts(); closeModal(); toast(c.favorite ? 'Removed from favorites' : 'Added to favorites');
      } catch (err) { toast(err.message); }
    }
    if (act === 'edit') { closeModal(); openContactModal(c); }
    if (act === 'delete') {
      if (!c) return;
      try {
        await API.req(`/contacts/${c.id}`, { method: 'DELETE' });
        await loadContacts(); renderContacts(); closeModal(); toast('Contact deleted');
      } catch (err) { toast(err.message); }
    }
    if (act === 'invite') {
      closeModal();
      const msg = `Join me on ET Dialer — free HD calls and video over Wi-Fi. My number: +91 ${fmtPhone(state.user.phone)}`;
      if (navigator.share) navigator.share({ title: 'ET Dialer', text: msg }).catch(() => {});
      else { navigator.clipboard && navigator.clipboard.writeText(msg); toast('Invite copied to clipboard'); }
    }
  };
}

function openContactModal(existing = null) {
  openModal(`
    <h3>${existing ? 'Edit contact' : 'New contact'}</h3>
    <p class="m-sub">Saved to your ET Dialer account</p>
    <input id="cName" placeholder="Full name" value="${existing ? esc(existing.name) : ''}">
    <input id="cPhone" placeholder="Phone number" inputmode="numeric" value="${existing ? existing.phone : ''}" ${existing ? 'disabled' : ''}>
    <input id="cEmail" placeholder="Email (optional)" value="${existing && existing.email ? esc(existing.email) : ''}">
    <div class="m-actions">
      <button class="btn btn-ghost" data-a="cancel">Cancel</button>
      <button class="btn btn-primary" data-a="save">Save</button>
    </div>
  `);
  $('#modalCard').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'cancel') return closeModal();
    const name = $('#cName').value.trim();
    const phone = ($('#cPhone').value || '').replace(/\D/g, '').slice(-10);
    const email = $('#cEmail').value.trim();
    if (!name) return toast('Name is required');
    try {
      if (existing) {
        await API.req(`/contacts/${existing.id}`, { method: 'PATCH', body: { name, email } });
      } else {
        if (phone.length < 10) return toast('Enter a valid 10-digit number');
        await API.req('/contacts', { method: 'POST', body: { contacts: [{ name, phone, email }] } });
      }
      await loadContacts(); renderContacts(); closeModal();
      toast(existing ? 'Contact updated' : 'Contact saved');
    } catch (err) { toast(err.message); }
  };
}

$('#addContactBtn').onclick = () => openContactModal();

/* ---- import / export ---- */
function parseVCard(text) {
  const out = [];
  const cards = text.split(/END:VCARD/i);
  for (const card of cards) {
    const fn = (card.match(/FN(?:;[^:]*)?:(.+)/i) || [])[1];
    const n = (card.match(/\nN(?:;[^:]*)?:(.+)/i) || [])[1];
    let name = fn ? fn.trim() : '';
    if (!name && n) {
      const parts = n.split(';').map(s => s.trim());
      name = [parts[1], parts[0]].filter(Boolean).join(' ');
    }
    const email = (card.match(/EMAIL(?:;[^:]*)?:(.+)/i) || [])[1];
    const tels = [...card.matchAll(/TEL(?:;[^:]*)?:(.+)/gi)].map(m => m[1]);
    for (const tel of tels) {
      const phone = tel.replace(/\D/g, '').slice(-10);
      if (phone.length >= 10) out.push({ name: name || fmtPhone(phone), phone, email: email ? email.trim() : undefined, source: 'import' });
    }
  }
  return out;
}

function parseGoogleCsv(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const split = line => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === ',' && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0]).map(h => h.trim().toLowerCase().replace(/^"|"$/g, ''));
  const nameIdx = head.findIndex(h => h === 'name' || h === 'full name' || h === 'display name');
  const phoneIdx = head.findIndex(h => h.includes('phone') && h.includes('value'));
  const firstIdx = head.findIndex(h => h === 'given name' || h === 'first name');
  const lastIdx = head.findIndex(h => h === 'family name' || h === 'last name');
  const emailIdx = head.findIndex(h => h.includes('e-mail') && h.includes('value') || h === 'email');
  const out = [];
  for (const line of lines.slice(1)) {
    const cells = split(line);
    let name = nameIdx >= 0 ? cells[nameIdx] : '';
    if (!name && (firstIdx >= 0 || lastIdx >= 0)) name = [cells[firstIdx] || '', cells[lastIdx] || ''].join(' ').trim();
    const phoneRaw = phoneIdx >= 0 ? cells[phoneIdx] : '';
    const phone = String(phoneRaw || '').replace(/\D/g, '').slice(-10);
    if (phone.length >= 10) out.push({ name: name || fmtPhone(phone), phone, email: emailIdx >= 0 ? cells[emailIdx] : undefined, source: 'import' });
  }
  return out;
}

async function importContacts(list) {
  if (!list.length) { toast('No contacts found in that file'); return; }
  try {
    const res = await API.req('/contacts', { method: 'POST', body: { contacts: list } });
    await loadContacts(); renderContacts();
    toast(`Imported ${res.added} new, updated ${res.updated}`);
    closeModal();
  } catch (e) { toast(e.message); }
}

async function exportContacts() {
  try {
    const { contacts } = await API.req('/contacts');
    const vcf = contacts.map(c => [
      'BEGIN:VCARD', 'VERSION:3.0',
      `FN:${c.name}`,
      `N:${c.name.split(' ').slice(-1)[0]};${c.name.split(' ').slice(0, -1).join(' ')};;;`,
      `TEL;TYPE=CELL:+91${c.phone}`,
      c.email ? `EMAIL;TYPE=INTERNET:${c.email}` : null,
      'END:VCARD'
    ].filter(Boolean).join('\r\n')).join('\r\n');
    if (!contacts.length) { toast('No contacts to export'); return; }
    const blob = new Blob([vcf], { type: 'text/vcard' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `et-dialer-contacts-${new Date().toISOString().slice(0, 10)}.vcf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('vCard exported — import it into Google Contacts');
  } catch (e) { toast(e.message); }
}

function openImportModal() {
  openModal(`
    <h3>Import contacts</h3>
    <p class="m-sub">Bring your address book into ET Dialer</p>
    <div class="sheet-grid" style="margin-bottom:6px">
      <button data-a="google"><svg><use href="#i-google"/></svg>Google</button>
      <button data-a="vcf"><svg><use href="#i-upload"/></svg>vCard</button>
      <button data-a="csv"><svg><use href="#i-upload"/></svg>CSV</button>
    </div>
    <div class="howto">
      <b>Google Contacts (works right now)</b>
      <ol class="steps">
        <li>Open <code>contacts.google.com</code> on a computer</li>
        <li>Left menu → <b>Export</b> → choose <b>vCard</b> or <b>Google CSV</b></li>
        <li>Tap <b>vCard</b> or <b>CSV</b> above and pick the downloaded file</li>
      </ol>
      <b>Direct Google sync</b>
      Add a Google OAuth Client ID in Settings → Contacts to sync in one tap.
    </div>
    <div class="m-actions"><button class="btn btn-ghost btn-block" data-a="cancel">Close</button></div>
  `);
  $('#modalCard').onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'cancel') return closeModal();
    if (b.dataset.a === 'vcf') return $('#fileInputVcf').click();
    if (b.dataset.a === 'csv') return $('#fileInputCsv').click();
    if (b.dataset.a === 'google') { closeModal(); openGoogleContacts(); }
  };
}

$('#fileInputVcf').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const text = await f.text();
  await importContacts(parseVCard(text));
  e.target.value = '';
});
$('#fileInputCsv').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const text = await f.text();
  await importContacts(parseGoogleCsv(text));
  e.target.value = '';
});

/* ---- Google Contacts direct sync (OAuth via GIS) ---- */
function loadGis() {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.accounts) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
}

async function openGoogleContacts() {
  const clientId = state.settings.googleClientId;
  openModal(`
    <h3>Google Contacts</h3>
    <p class="m-sub">Import your Google address book directly</p>
    ${clientId ? `
      <button class="btn btn-primary btn-block" data-a="connect"><svg><use href="#i-google"/></svg>Connect Google account</button>
      <p class="howto" style="margin-top:14px">A Google window will open. Choose your account and allow read access to contacts.</p>
    ` : `
      <div class="howto">
        <b>One-time setup (2 minutes)</b>
        <ol class="steps">
          <li>Open <code>console.cloud.google.com</code> → create a project</li>
          <li>Enable the <b>People API</b></li>
          <li>Create an <b>OAuth Client ID</b> of type <b>Web application</b></li>
          <li>Add <code>${location.origin}</code> to <b>Authorised JavaScript origins</b></li>
          <li>Paste the Client ID in Settings → Contacts</li>
        </ol>
        <b>No setup? Use the file route</b>
        <p style="margin-top:6px">Export from <code>contacts.google.com</code> as vCard and import it — works instantly.</p>
      </div>
      <input id="gcid" placeholder="Paste Google OAuth Client ID" style="margin-top:14px">
      <button class="btn btn-primary btn-block" data-a="savecid">Save Client ID</button>
    `}
    <div class="m-actions">
      <button class="btn btn-soft" data-a="export"><svg><use href="#i-download"/></svg>Export to Google</button>
      <button class="btn btn-ghost" data-a="cancel">Close</button>
    </div>
  `);
  $('#modalCard').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'cancel') return closeModal();
    if (a === 'export') { closeModal(); exportContacts(); return; }
    if (a === 'savecid') {
      const v = $('#gcid').value.trim();
      if (!v) return toast('Paste the Client ID first');
      state.settings.googleClientId = v; saveSettings();
      closeModal(); toast('Client ID saved'); openGoogleContacts();
      return;
    }
    if (a === 'connect') {
      b.disabled = true; b.textContent = 'Opening Google…';
      try {
        await loadGis();
        const client = google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: 'https://www.googleapis.com/auth/contacts.readonly',
          callback: async resp => {
            if (!resp.access_token) { toast('Google authorisation was cancelled'); return; }
            await importFromPeopleAPI(resp.access_token);
          }
        });
        client.requestAccessToken();
        closeModal();
      } catch (err) { toast('Could not load Google sign-in'); b.disabled = false; }
    }
  };
}

async function importFromPeopleAPI(token) {
  toast('Fetching Google Contacts…', 6000);
  try {
    let pageToken = '', all = [], pages = 0;
    do {
      const url = `https://people.googleapis.com/v1/people/me/connections?pageSize=1000&personFields=names,phoneNumbers,emailAddresses${pageToken ? '&pageToken=' + pageToken : ''}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Google API refused the request — check that People API is enabled');
      const data = await res.json();
      for (const p of data.connections || []) {
        const name = p.names && p.names[0] ? p.names[0].displayName : '';
        const email = p.emailAddresses && p.emailAddresses[0] ? p.emailAddresses[0].value : undefined;
        for (const ph of p.phoneNumbers || []) {
          const phone = String(ph.value || '').replace(/\D/g, '').slice(-10);
          if (phone.length >= 10) all.push({ name: name || fmtPhone(phone), phone, email });
        }
      }
      pageToken = data.nextPageToken || '';
      pages++;
    } while (pageToken && pages < 10);
    await importContacts(all);
  } catch (err) { toast(err.message, 4000); }
}

/* ---- ET user directory ---- */
async function openDirectory() {
  openModal(`
    <h3>ET Dialer users</h3>
    <p class="m-sub">Add people who can receive your calls</p>
    <input id="dirSearch" placeholder="Search name or number">
    <div id="dirList" style="margin-top:6px;min-height:120px"><p class="m-sub">Loading…</p></div>
    <div class="m-actions"><button class="btn btn-ghost btn-block" data-a="close">Close</button></div>
  `);
  const render = async (q = '') => {
    try {
      const { users } = await API.req('/directory?q=' + encodeURIComponent(q));
      const box = $('#dirList');
      if (!users.length) { box.innerHTML = `<p class="m-sub">No ET Dialer users found.</p>`; return; }
      box.innerHTML = users.map(u => `
        <div class="dir-item">
          ${avatarHTML(u.name)}
          <div style="min-width:0"><b>${esc(u.name)}</b><span>${fmtPhone(u.phone)}${u.online ? ' · online' : ''}</span></div>
          <button data-id="${u.id}" data-phone="${u.phone}" data-name="${esc(u.name)}" class="${u.saved ? 'saved' : ''}">${u.saved ? 'Saved' : 'Add'}</button>
        </div>`).join('');
      box.querySelectorAll('.dir-item button:not(.saved)').forEach(btn => btn.onclick = async () => {
        try {
          await API.req('/contacts', { method: 'POST', body: { contacts: [{ name: btn.dataset.name, phone: btn.dataset.phone, source: 'directory' }] } });
          btn.textContent = 'Saved'; btn.classList.add('saved');
          await loadContacts(); renderContacts();
          toast('Contact added');
        } catch (err) { toast(err.message); }
      });
    } catch (err) { $('#dirList').innerHTML = `<p class="m-sub">${esc(err.message)}</p>`; }
  };
  render();
  $('#dirSearch').addEventListener('input', e => render(e.target.value.trim()));
  $('#modalCard').onclick = e => { if (e.target.closest('[data-a="close"]')) closeModal(); };
}

function offerInvite(phone) {
  openModal(`
    <h3>This number isn't on ET Dialer</h3>
    <p class="m-sub">${fmtPhone(phone)} is not registered yet. Calls on ET Dialer need both people to have the app.</p>
    <div class="howto">
      <b>What you can do</b>
      <ol class="steps">
        <li>Send them an invite so they can join</li>
        <li>Save the number to contacts for later</li>
      </ol>
    </div>
    <div class="m-actions">
      <button class="btn btn-soft" data-a="save">Save number</button>
      <button class="btn btn-primary" data-a="invite">Invite</button>
    </div>
  `);
  $('#modalCard').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'save') {
      await API.req('/contacts', { method: 'POST', body: { contacts: [{ name: fmtPhone(phone), phone }] } }).catch(() => {});
      await loadContacts(); renderContacts(); closeModal(); toast('Number saved');
    }
    if (b.dataset.a === 'invite') {
      const msg = `Join me on ET Dialer for free HD calls over Wi-Fi. My number: +91 ${fmtPhone(state.user.phone)}`;
      if (navigator.share) navigator.share({ title: 'ET Dialer', text: msg }).catch(() => {});
      else { navigator.clipboard.writeText(msg); toast('Invite copied'); }
      closeModal();
    }
  };
}

/* ==========================================================================
   RECORDINGS
   ========================================================================== */
function renderRecordings() {
  const box = $('#recordingsList');
  if (!state.recordings.length) {
    box.innerHTML = `<div class="empty"><svg><use href="#i-record"/></svg><b>No recordings yet</b><p>Turn on call recording in Settings, or tap Record during a call.</p></div>`;
    return;
  }
  box.innerHTML = state.recordings.map(r => `
    <div class="player" data-id="${r.id}">
      <button class="play" data-a="play"><svg><use href="#i-play"/></svg></button>
      <div class="p-main">
        <b>${esc(r.name)}</b>
        <span>${fmtPhone(r.phone)} · ${fmtDur(r.duration)} · ${timeAgo(r.at)}${r.media === 'video' ? ' · video' : ''}</span>
      </div>
      <button class="p-del" data-a="del"><svg><use href="#i-trash"/></svg></button>
      <audio preload="none"></audio>
    </div>`).join('');

  box.querySelectorAll('.player').forEach(el => {
    const rec = state.recordings.find(r => r.id === el.dataset.id);
    const audio = el.querySelector('audio');
    const btn = el.querySelector('[data-a="play"]');
    btn.onclick = async () => {
      if (!audio.src) {
        btn.disabled = true;
        try {
          const res = await fetch(`/api/recordings/${rec.id}`, { headers: { Authorization: `Bearer ${API.token}` } });
          if (!res.ok) throw new Error('Could not load recording');
          audio.src = URL.createObjectURL(await res.blob());
        } catch (e) { toast(e.message); btn.disabled = false; return; }
        btn.disabled = false;
      }
      if (audio.paused) {
        audio.play();
        btn.innerHTML = '<svg><use href="#i-pause"/></svg>';
      } else {
        audio.pause();
        btn.innerHTML = '<svg><use href="#i-play"/></svg>';
      }
    };
    audio.onended = () => btn.innerHTML = '<svg><use href="#i-play"/></svg>';
    el.querySelector('[data-a="del"]').onclick = async () => {
      try {
        await API.req(`/recordings/${rec.id}`, { method: 'DELETE' });
        state.recordings = state.recordings.filter(r => r.id !== rec.id);
        renderRecordings(); toast('Recording deleted');
      } catch (e) { toast(e.message); }
    };
  });
}

/* ==========================================================================
   SETTINGS
   ========================================================================== */
function applySettingsUI() {
  $('#setRecord').checked = !!state.settings.record;
  $('#setCallerId').checked = !!state.settings.callerId;
  $('#setRing').checked = !!state.settings.ring;
  $('#setDark').checked = !!state.settings.dark;
}
$('#setRecord').onchange = e => { state.settings.record = e.target.checked; saveSettings(); toast(e.target.checked ? 'Calls will be recorded' : 'Auto-record off'); };
$('#setCallerId').onchange = e => { state.settings.callerId = e.target.checked; saveSettings(); };
$('#setRing').onchange = e => { state.settings.ring = e.target.checked; saveSettings(); };
$('#setDark').onchange = e => { state.settings.dark = e.target.checked; saveSettings(); applyTheme(); };
$('#editProfileBtn').onclick = () => {
  openModal(`
    <h3>Edit profile</h3>
    <p class="m-sub">Your name is what others see when you call</p>
    <input id="pName" placeholder="Full name" value="${esc(state.user.name)}">
    <input id="pEmail" placeholder="Email" value="${state.user.email ? esc(state.user.email) : ''}">
    <div class="m-actions">
      <button class="btn btn-ghost" data-a="cancel">Cancel</button>
      <button class="btn btn-primary" data-a="save">Save</button>
    </div>
  `);
  $('#modalCard').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'cancel') return closeModal();
    try {
      const { user } = await API.req('/me', { method: 'PATCH', body: { name: $('#pName').value.trim(), email: $('#pEmail').value.trim() || null } });
      state.user = user; renderProfile(); closeModal(); toast('Profile updated');
    } catch (err) { toast(err.message); }
  };
};
$('#googleSyncBtn').onclick = openGoogleContacts;
$('#importBtn2').onclick = openImportModal;
$('#exportBtn2').onclick = exportContacts;
$('#importBtn').onclick = openImportModal;
$('#exportBtn').onclick = exportContacts;
$('#logoutBtn').onclick = () => {
  openModal(`
    <h3>Log out?</h3><p class="m-sub">You can log back in with your phone number and password.</p>
    <div class="m-actions">
      <button class="btn btn-ghost" data-a="cancel">Cancel</button>
      <button class="btn btn-primary" data-a="out">Log out</button>
    </div>`);
  $('#modalCard').onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'cancel') return closeModal();
    logout();
  };
};
function logout() {
  if (call.active) cleanup();
  if (socket) socket.disconnect();
  API.token = null;
  closeModal();
  showAuth();
  toast('Logged out');
}

/* ==========================================================================
   RENDER ALL
   ========================================================================== */
function renderAll() {
  renderRecents();
  renderContacts();
  renderRecordings();
  renderDial();
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

/* keyboard dialing */
document.addEventListener('keydown', e => {
  if ($('#app').classList.contains('hidden')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  if (call.active || !$('#modal').classList.contains('hidden')) return;
  if (state.view !== 'keypad') return;
  if (/^[0-9*#+]$/.test(e.key)) pressKey(e.key);
  else if (e.key === 'Backspace') { state.dial = state.dial.slice(0, -1); renderDial(); }
  else if (e.key === 'Enter') dialCall(state.dial, 'audio');
});

/* keep alive presence */
setInterval(() => {
  if (socket && socket.connected) $('#myPresence').classList.add('on');
}, 20000);

/* boot */
paintCountry('login');
paintCountry('register');
boot();
