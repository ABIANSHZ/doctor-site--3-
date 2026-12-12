// Doctor consultation site: profile, slot booking, chat, and secure doctor login.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const CONFIG_FILE = process.env.CONFIG_FILE || path.join(__dirname, 'config.json');
const PUBLIC = path.join(__dirname, 'public');

// ---------- config + data ----------
let config = {};
try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch (e) {}

// TEST MODE: no login at all. Anyone who opens the website can use the doctor dashboard.
// Turn it on only for a short test with fake data: set TEST_MODE=1 (or "testMode": true in config.json).
// It is OFF by default.
const TEST_MODE = process.env.TEST_MODE === '1' || config.testMode === true;
const TEST_BANNER = '<div style="background:#f2b13a;color:#072f37;font:600 13px/1.3 system-ui,sans-serif;padding:7px 12px;text-align:center">TEST MODE: there is no login. Use fake data only.</div>';

const defaultData = {
  profile: {
    name: 'Dr. Arun Kumar',
    speciality: 'General Physician',
    qualification: 'MBBS',
    experience: '8 years',
    regNo: 'TN-12345 (sample)',
    languages: 'Tamil, English',
    about: 'I provide quick, friendly online consultations for common health problems such as fever, cold, headache, stomach upset and general advice.',
    photo: '',
    startTime: '18:00',
    endTime: '21:00',
    slotMinutes: 10
  },
  admin: null,
  appointments: [],
  messages: {}
};

let data = defaultData;
try { data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { save(); }
if (!data.admin) data.admin = null;
function save() { fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2)); }

// ---------- email / sms sending ----------
let transporter = null;
if (config.gmailUser && config.gmailAppPassword) {
  try {
    const nodemailer = require('nodemailer');
    transporter = nodemailer.createTransport({
      host: config.smtpHost || 'smtp.gmail.com',
      port: config.smtpPort || 465,
      secure: config.smtpSecure !== false,
      ignoreTLS: !!config.smtpIgnoreTLS,
      auth: { user: config.gmailUser, pass: config.gmailAppPassword }
    });
  } catch (e) {
    console.log('Email is configured but the "nodemailer" package is missing. Run: npm install');
  }
}
const EMAIL_MODE = transporter ? 'real' : 'demo';

async function sendEmailOtp(to, code, purpose) {
  if (!transporter) {
    console.log('\n[DEMO EMAIL OTP] to=' + to + ' code=' + code + '  (' + purpose + ')\n');
    return;
  }
  await transporter.sendMail({
    from: config.gmailUser,
    to,
    subject: 'Your verification code: ' + code,
    text: 'Your code for ' + purpose + ' is ' + code + '.\nIt is valid for 10 minutes.\nIf you did not ask for this, please ignore this email.'
  });
}

async function sendSmsOtp(phone, code, purpose) {
  // DEMO MODE: the code is printed in the terminal.
  // Later, replace this with a real SMS service (for example AWS SNS) before going live.
  console.log('\n[DEMO SMS OTP] to=' + phone + ' code=' + code + '  (' + purpose + ')\n');
}

// ---------- helpers ----------
const pad = n => String(n).padStart(2, '0');
function toMin(t) { const [h, m] = t.split(':').map(Number); return h * 60 + m; }
function fromMin(x) { return pad(Math.floor(x / 60)) + ':' + pad(x % 60); }
function todayStr() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }

function allSlots() {
  const p = data.profile; const out = [];
  for (let t = toMin(p.startTime); t + p.slotMinutes <= toMin(p.endTime); t += p.slotMinutes) out.push(fromMin(t));
  return out;
}

function send(res, code, obj, headers) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers || {}));
  res.end(JSON.stringify(obj));
}
function redirect(res, to) { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); }
function body(req) {
  return new Promise(resolve => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch (e) { resolve({}); } });
  });
}
const clean = (v, n = 500) => String(v || '').trim().slice(0, n);

// ---------- password / pin hashing ----------
function hashSecret(secret, salt) { return crypto.scryptSync(String(secret), salt, 64).toString('hex'); }
function makeSecret(secret) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: hashSecret(secret, salt) }; }
function checkSecret(secret, rec) {
  const a = Buffer.from(hashSecret(secret, rec.salt), 'hex');
  const b = Buffer.from(rec.hash, 'hex');
  return crypto.timingSafeEqual(a, b);
}
function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- input checks ----------
function normPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
function normEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120 ? e : null;
}
function maskEmail(e) { const [u, d] = e.split('@'); return u[0] + '***@' + d; }
function maskPhone(p) { return '+91 ******' + p.slice(-4); }
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must have letters and numbers.';
  if (pw.length > 100) return 'Password is too long.';
  return null;
}
function pinProblem(pin) {
  if (!/^\d{6}$/.test(String(pin))) return 'PIN must be exactly 6 digits.';
  const s = String(pin);
  if (/^(\d)\1{5}$/.test(s) || '0123456789'.includes(s) || '9876543210'.includes(s)) return 'PIN is too easy (like 111111 or 123456). Choose another.';
  return null;
}

// ---------- sessions + OTP state (kept in memory) ----------
const sessions = new Map(); // token -> expiry time
const SESSION_MS = 12 * 3600 * 1000;

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
  return out;
}
function isAdmin(req) {
  if (TEST_MODE) return true;
  const t = parseCookies(req).session;
  const exp = t && sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
}
function startSession(res, code, payload) {
  const t = crypto.randomBytes(32).toString('hex');
  sessions.set(t, Date.now() + SESSION_MS);
  const cookie = 'session=' + t + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + (SESSION_MS / 1000) + (config.https ? '; Secure' : '');
  send(res, code, payload, { 'Set-Cookie': cookie });
}
function endSession(req) { const t = parseCookies(req).session; if (t) sessions.delete(t); }

function makeOtp() { return { code: String(crypto.randomInt(100000, 1000000)), expires: Date.now() + 10 * 60 * 1000, tries: 0 }; }
function otpOk(rec, input) { return !!rec && Date.now() <= rec.expires && safeEq(rec.code, clean(input, 10)); }

function recentSends(list, windowMs) { return list.filter(t => Date.now() - t < windowMs); }

let pendingSetup = null;                 // first-time setup in progress
let setupSends = [];
const recover = { otp: null, fails: 0, lockedUntil: 0, token: null, tokenExp: 0, sends: [] };
const loginFails = new Map();            // ip -> { count, until }

function ipOf(req) { return req.socket.remoteAddress || 'x'; }

// ---------- server ----------
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = url.pathname;

  // ===== test mode: login, setup and recovery are switched off =====
  if (TEST_MODE && /^\/api\/(setup|login|recover)/.test(p)) {
    return send(res, 404, { error: 'Not available in test mode.' });
  }
  if (TEST_MODE && p === '/') p = '/start.html';
  if (TEST_MODE && p === '/login.html') return redirect(res, '/doctor.html');
  if (TEST_MODE && (p === '/setup.html' || p === '/forgot.html')) return redirect(res, '/');

  // ===== auth status =====
  if (p === '/api/auth/status' && req.method === 'GET') {
    return send(res, 200, { setup: TEST_MODE || !!data.admin, loggedIn: isAdmin(req), emailMode: EMAIL_MODE, smsMode: 'demo', testMode: TEST_MODE });
  }
  if (p === '/api/me' && req.method === 'GET') {
    return isAdmin(req) ? send(res, 200, { username: data.admin ? data.admin.username : 'test-doctor' }) : send(res, 401, { error: 'Please log in.' });
  }

  // ===== first-time setup =====
  if (p === '/api/setup/send-otp' && req.method === 'POST') {
    if (data.admin) return send(res, 403, { error: 'Setup is already done. Please log in.' });
    const b = await body(req);
    const email = normEmail(b.email), phone = normPhone(b.phone);
    if (!email) return send(res, 400, { error: 'Enter a valid email address.' });
    if (!phone) return send(res, 400, { error: 'Enter a valid 10-digit mobile number.' });
    setupSends = recentSends(setupSends, 3600e3);
    if (setupSends.length >= 5) return send(res, 429, { error: 'Too many OTP requests. Try again after an hour.' });
    if (pendingSetup && Date.now() - pendingSetup.lastSend < 30e3) return send(res, 429, { error: 'Please wait 30 seconds before asking for a new OTP.' });
    const next = { email, phone, emailOtp: makeOtp(), phoneOtp: makeOtp(), tries: 0, verified: false, lastSend: Date.now() };
    try {
      await sendEmailOtp(email, next.emailOtp.code, 'doctor account setup');
      await sendSmsOtp(phone, next.phoneOtp.code, 'doctor account setup');
    } catch (e) {
      console.log('Email send failed:', e.message);
      return send(res, 500, { error: 'Could not send the email OTP. Check the email details in config.json.' });
    }
    setupSends.push(Date.now());
    pendingSetup = next;
    return send(res, 200, { ok: true, emailMode: EMAIL_MODE, smsMode: 'demo' });
  }

  if (p === '/api/setup/verify' && req.method === 'POST') {
    if (data.admin) return send(res, 403, { error: 'Setup is already done.' });
    if (!pendingSetup) return send(res, 400, { error: 'Please request the OTPs first.' });
    const b = await body(req);
    pendingSetup.tries++;
    if (pendingSetup.tries > 5) { pendingSetup = null; return send(res, 429, { error: 'Too many wrong attempts. Please start again.' }); }
    if (otpOk(pendingSetup.emailOtp, b.emailOtp) && otpOk(pendingSetup.phoneOtp, b.phoneOtp)) {
      pendingSetup.verified = true;
      pendingSetup.verifiedAt = Date.now();
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: 'One of the OTPs is wrong or expired.' });
  }

  if (p === '/api/setup/create' && req.method === 'POST') {
    if (data.admin) return send(res, 403, { error: 'Setup is already done.' });
    if (!pendingSetup || !pendingSetup.verified || Date.now() - pendingSetup.verifiedAt > 15 * 60e3) {
      return send(res, 400, { error: 'Please verify your email and phone first.' });
    }
    const b = await body(req);
    const username = clean(b.username, 40);
    if (!/^[A-Za-z0-9_.]{4,30}$/.test(username)) return send(res, 400, { error: 'Login ID must be 4 to 30 letters, numbers, dot or underscore.' });
    const pw = passwordProblem(b.password); if (pw) return send(res, 400, { error: pw });
    const pn = pinProblem(b.pin); if (pn) return send(res, 400, { error: pn });
    data.admin = {
      username,
      password: makeSecret(b.password),
      pin: makeSecret(b.pin),
      email: pendingSetup.email,
      phone: pendingSetup.phone,
      createdAt: Date.now()
    };
    save();
    pendingSetup = null;
    return startSession(res, 200, { ok: true });
  }

  // ===== login / logout =====
  if (p === '/api/login' && req.method === 'POST') {
    if (!data.admin) return send(res, 400, { error: 'No doctor account yet. Please do the setup first.' });
    const ip = ipOf(req);
    const f = loginFails.get(ip) || { count: 0, until: 0 };
    if (f.until > Date.now()) return send(res, 429, { error: 'Too many wrong attempts. Try again after ' + Math.ceil((f.until - Date.now()) / 60000) + ' minutes, or use "Forgot ID or password".' });
    const b = await body(req);
    const userOk = safeEq(clean(b.username, 40), data.admin.username);
    const passOk = checkSecret(String(b.password || ''), data.admin.password); // always checked, so timing does not leak which part was wrong
    if (userOk && passOk) {
      loginFails.delete(ip);
      return startSession(res, 200, { ok: true });
    }
    f.count++;
    if (f.count >= 5) { f.until = Date.now() + 15 * 60e3; f.count = 0; }
    loginFails.set(ip, f);
    return send(res, 401, { error: 'Wrong Login ID or password.' });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    endSession(req);
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
  }

  // ===== forgot login ID / password =====
  if (p === '/api/recover/send' && req.method === 'POST') {
    if (!data.admin) return send(res, 400, { error: 'No doctor account yet.' });
    if (recover.lockedUntil > Date.now()) return send(res, 429, { error: 'Recovery is locked for some time because of wrong attempts. Try again later.' });
    const b = await body(req);
    const channel = b.channel === 'phone' ? 'phone' : 'email';
    recover.sends = recentSends(recover.sends, 3600e3);
    if (recover.sends.length >= 5) return send(res, 429, { error: 'Too many OTP requests. Try again after an hour.' });
    if (recover.otp && Date.now() - recover.otp.sentAt < 30e3) return send(res, 429, { error: 'Please wait 30 seconds before asking for a new OTP.' });
    const otp = makeOtp(); otp.sentAt = Date.now(); otp.channel = channel;
    try {
      if (channel === 'email') await sendEmailOtp(data.admin.email, otp.code, 'password recovery');
      else await sendSmsOtp(data.admin.phone, otp.code, 'password recovery');
    } catch (e) {
      console.log('Email send failed:', e.message);
      return send(res, 500, { error: 'Could not send the OTP right now.' });
    }
    recover.sends.push(Date.now());
    recover.otp = otp;
    return send(res, 200, { ok: true, sentTo: channel === 'email' ? maskEmail(data.admin.email) : maskPhone(data.admin.phone) });
  }

  if (p === '/api/recover/verify' && req.method === 'POST') {
    if (!data.admin) return send(res, 400, { error: 'No doctor account yet.' });
    if (recover.lockedUntil > Date.now()) return send(res, 429, { error: 'Recovery is locked for some time because of wrong attempts. Try again later.' });
    if (!recover.otp) return send(res, 400, { error: 'Please ask for an OTP first.' });
    const b = await body(req);
    const otpGood = otpOk(recover.otp, b.otp);
    const pinGood = /^\d{6}$/.test(String(b.pin || '')) && checkSecret(String(b.pin), data.admin.pin);
    if (otpGood && pinGood) {
      recover.fails = 0;
      recover.otp = null;
      recover.token = crypto.randomBytes(24).toString('hex');
      recover.tokenExp = Date.now() + 10 * 60e3;
      return send(res, 200, { ok: true, token: recover.token, username: data.admin.username });
    }
    recover.fails++;
    recover.otp.tries++;
    if (recover.fails >= 5) { recover.lockedUntil = Date.now() + 30 * 60e3; recover.fails = 0; recover.otp = null; return send(res, 429, { error: 'Too many wrong attempts. Recovery is locked for 30 minutes.' }); }
    if (recover.otp && recover.otp.tries >= 5) recover.otp = null;
    return send(res, 400, { error: 'The OTP or the PIN is wrong.' });
  }

  if (p === '/api/recover/reset' && req.method === 'POST') {
    const b = await body(req);
    if (!data.admin || !recover.token || recover.tokenExp < Date.now() || !safeEq(recover.token, clean(b.token, 80))) {
      return send(res, 400, { error: 'This reset session expired. Please start again.' });
    }
    const pw = passwordProblem(b.newPassword); if (pw) return send(res, 400, { error: pw });
    if (b.newPin) { const pn = pinProblem(b.newPin); if (pn) return send(res, 400, { error: pn }); data.admin.pin = makeSecret(b.newPin); }
    data.admin.password = makeSecret(b.newPassword);
    save();
    recover.token = null;
    sessions.clear();          // everyone is logged out, including a hacker who may have a session
    loginFails.clear();
    return send(res, 200, { ok: true });
  }

  // ===== profile =====
  if (p === '/api/profile' && req.method === 'GET') return send(res, 200, data.profile);
  if (p === '/api/profile' && req.method === 'PUT') {
    if (!isAdmin(req)) return send(res, 401, { error: 'Please log in.' });
    const b = await body(req); const cur = data.profile;
    ['name', 'speciality', 'qualification', 'experience', 'regNo', 'languages', 'about'].forEach(k => { if (b[k] !== undefined) cur[k] = clean(b[k], 1000); });
    if (b.photo !== undefined && (b.photo === '' || /^data:image\/(jpeg|png);base64,/.test(b.photo))) cur.photo = String(b.photo).slice(0, 400000);
    if (/^\d\d:\d\d$/.test(b.startTime)) cur.startTime = b.startTime;
    if (/^\d\d:\d\d$/.test(b.endTime)) cur.endTime = b.endTime;
    if (Number(b.slotMinutes) >= 5 && Number(b.slotMinutes) <= 60) cur.slotMinutes = Number(b.slotMinutes);
    save(); return send(res, 200, cur);
  }

  // ===== slots + appointments =====
  if (p === '/api/slots' && req.method === 'GET') {
    const date = url.searchParams.get('date');
    const booked = data.appointments.filter(a => a.date === date).map(a => a.time);
    const isToday = date === todayStr();
    const slots = allSlots().map(t => ({ time: t, booked: booked.includes(t) || (isToday && toMin(t) <= nowMin()) }));
    return send(res, 200, slots);
  }

  if (p === '/api/appointments' && req.method === 'POST') {
    const b = await body(req);
    const a = { id: crypto.randomBytes(8).toString('hex'), name: clean(b.name, 80), age: clean(b.age, 3), phone: clean(b.phone, 15), problem: clean(b.problem, 500), date: clean(b.date, 10), time: clean(b.time, 5), createdAt: Date.now() };
    if (!a.name || !a.age || !a.phone || !a.problem || !a.date || !a.time) return send(res, 400, { error: 'Please fill all details.' });
    if (!b.consent) return send(res, 400, { error: 'Please accept the consent.' });
    if (!allSlots().includes(a.time)) return send(res, 400, { error: 'Invalid slot.' });
    if (data.appointments.some(x => x.date === a.date && x.time === a.time)) return send(res, 409, { error: 'Sorry, this slot was just booked. Please pick another.' });
    data.appointments.push(a); data.messages[a.id] = []; save();
    return send(res, 200, a);
  }

  if (p === '/api/appointments' && req.method === 'GET') {
    if (!isAdmin(req)) return send(res, 401, { error: 'Please log in.' });
    const date = url.searchParams.get('date');
    const list = data.appointments.filter(a => !date || a.date === date).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
    return send(res, 200, list);
  }

  let m = p.match(/^\/api\/appointments\/([a-f0-9]+)$/);
  if (m && req.method === 'GET') {
    const a = data.appointments.find(x => x.id === m[1]);
    return a ? send(res, 200, a) : send(res, 404, { error: 'Not found' });
  }

  // ===== chat: private room per appointment. Patient needs the secret link; doctor needs to be logged in =====
  m = p.match(/^\/api\/chat\/([a-f0-9]+)$/);
  if (m) {
    const id = m[1];
    if (!data.messages[id]) return send(res, 404, { error: 'Chat not found' });
    if (req.method === 'GET') {
      const since = Number(url.searchParams.get('since') || 0);
      return send(res, 200, data.messages[id].filter(x => x.n > since));
    }
    if (req.method === 'POST') {
      const b = await body(req);
      const text = clean(b.text, 1000);
      if (!text || !['doctor', 'patient'].includes(b.from)) return send(res, 400, { error: 'Bad message' });
      if (b.from === 'doctor' && !isAdmin(req)) return send(res, 401, { error: 'Doctor must be logged in.' });
      const list = data.messages[id];
      const msg = { n: list.length + 1, from: b.from, text, at: Date.now() };
      list.push(msg); save();
      return send(res, 200, msg);
    }
  }

  // ===== pages =====
  if (p === '/doctor.html' && !isAdmin(req)) return redirect(res, data.admin ? '/login.html' : '/setup.html');
  if (p === '/setup.html' && data.admin) return redirect(res, '/login.html');
  if (p === '/login.html' && isAdmin(req)) return redirect(res, '/doctor.html');
  if (p === '/login.html' && !data.admin) return redirect(res, '/setup.html');

  let file = p === '/' ? '/index.html' : p;
  const full = path.normalize(path.join(PUBLIC, file));
  if (!full.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, content) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(full);
    if (TEST_MODE && ext === '.html') content = Buffer.from(content.toString().replace(/<body([^>]*)>/, '<body$1>' + TEST_BANNER));
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-store' : 'no-cache' });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log('Website running!');
  console.log('Patient page: http://localhost:' + PORT + '/');
  console.log('Doctor page:  http://localhost:' + PORT + '/doctor.html');
  if (TEST_MODE) console.log('\n*** TEST MODE IS ON: there is NO login. Anyone with the link can open the doctor dashboard. Use fake data only. ***\n');
  console.log('Email OTP mode: ' + EMAIL_MODE.toUpperCase() + (EMAIL_MODE === 'demo' ? ' (OTP codes will be printed here in this window)' : ''));
  console.log('SMS OTP mode:   DEMO (OTP codes will be printed here in this window)');
  if (!data.admin && !TEST_MODE) console.log('\nFirst time? Open http://localhost:' + PORT + '/setup.html to create the doctor account.');
});
