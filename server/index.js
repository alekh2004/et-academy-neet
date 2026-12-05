/**
 * ET Dialer backend
 * - Auth (email + password, bcrypt, JWT)
 * - Contacts address book (Google Contacts import / export)
 * - Caller ID directory (name push to receiver while ringing)
 * - Call log sync
 * - Socket.IO signaling for real WebRTC audio + video calls
 * - Recording upload (consent-based, stored on server)
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const REC_DIR = path.join(DATA_DIR, 'recordings');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(REC_DIR)) fs.mkdirSync(REC_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'db.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
const JWT_SECRET = process.env.JWT_SECRET || (fs.existsSync(SECRET_FILE)
  ? fs.readFileSync(SECRET_FILE, 'utf8').trim()
  : (() => { const s = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(SECRET_FILE, s); return s; })());

// ---------------- tiny JSON database ----------------
const DEFAULT_DB = { users: {}, calls: [] };
let db = DEFAULT_DB;
if (fs.existsSync(DB_FILE)) {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { db = DEFAULT_DB; }
}
let writeTimer = null;
function persist() {
  clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    fs.writeFile(DB_FILE, JSON.stringify(db), () => {});
  }, 250);
}
const publicUser = u => ({
  id: u.id, name: u.name, phone: u.phone, email: u.email, avatar: u.avatar || null,
  online: !!online.has(u.id), lastSeen: u.lastSeen || null
});
const normalizePhone = p => String(p || '').replace(/[^\d+]/g, '').replace(/^\+?91/, '').slice(-10);

// ---------------- app / server ----------------
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 4e6 });

app.use(express.json({ limit: '6mb' }));
app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));

const online = new Map();          // userId -> Set(socketId)
const socketUser = new Map();      // socketId -> userId
const RING_TIMEOUT = 30000;

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.users[payload.id];
    if (!user) return res.status(401).json({ error: 'Account not found' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }
}
const signToken = u => jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: '30d' });
const findByPhone = phone => Object.values(db.users).find(u => u.phone === normalizePhone(phone));

// ---------------- auth ----------------
app.post('/api/register', async (req, res) => {
  const { name, email, phone, password } = req.body || {};
  if (!name || !password || !phone) return res.status(400).json({ error: 'Name, phone and password are required' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const normalized = normalizePhone(phone);
  if (normalized.length < 10) return res.status(400).json({ error: 'Enter a valid 10-digit phone number' });
  if (findByPhone(normalized)) return res.status(409).json({ error: 'This phone number is already registered' });
  if (email && Object.values(db.users).some(u => u.email === String(email).toLowerCase())) {
    return res.status(409).json({ error: 'This email is already registered' });
  }
  const id = crypto.randomUUID();
  const user = {
    id, name: String(name).trim(), phone: normalized,
    email: email ? String(email).toLowerCase() : null,
    passwordHash: await bcrypt.hash(String(password), 10),
    avatar: null, contacts: [], createdAt: Date.now(), lastSeen: Date.now()
  };
  db.users[id] = user;
  persist();
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.post('/api/login', async (req, res) => {
  const { phone, password } = req.body || {};
  const user = findByPhone(phone);
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
    return res.status(401).json({ error: 'Wrong phone number or password' });
  }
  user.lastSeen = Date.now();
  persist();
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get('/api/me', authMiddleware, (req, res) => res.json({ user: publicUser(req.user) }));

app.patch('/api/me', authMiddleware, (req, res) => {
  const { name, email, avatar } = req.body || {};
  if (name) req.user.name = String(name).trim();
  if (email !== undefined) req.user.email = email ? String(email).toLowerCase() : null;
  if (avatar !== undefined) req.user.avatar = avatar;
  persist();
  res.json({ user: publicUser(req.user) });
});

// ---------------- contacts ----------------
app.get('/api/contacts', authMiddleware, (req, res) => {
  const merged = req.user.contacts.map(c => {
    const reg = findByPhone(c.phone);
    return { ...c, registered: !!reg, onEtDialer: !!reg, etName: reg ? reg.name : null, etId: reg ? reg.id : null, online: reg ? online.has(reg.id) : false };
  });
  res.json({ contacts: merged });
});

app.post('/api/contacts', authMiddleware, (req, res) => {
  const { contacts } = req.body || {};
  if (!Array.isArray(contacts)) return res.status(400).json({ error: 'contacts array required' });
  let added = 0, updated = 0;
  for (const raw of contacts.slice(0, 5000)) {
    const phone = normalizePhone(raw.phone);
    if (phone.length < 10) continue;
    const name = String(raw.name || '').trim() || phone;
    const existing = req.user.contacts.find(c => c.phone === phone);
    if (existing) {
      if (raw.name && existing.name !== name) { existing.name = name; updated++; }
      if (raw.email) existing.email = raw.email;
    } else {
      req.user.contacts.push({
        id: crypto.randomUUID(), name, phone,
        email: raw.email || null, favorite: !!raw.favorite,
        source: raw.source || 'manual', createdAt: Date.now()
      });
      added++;
    }
  }
  persist();
  res.json({ added, updated, total: req.user.contacts.length });
});

app.patch('/api/contacts/:id', authMiddleware, (req, res) => {
  const c = req.user.contacts.find(x => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Contact not found' });
  const { name, favorite, email } = req.body || {};
  if (name !== undefined) c.name = String(name).trim() || c.name;
  if (favorite !== undefined) c.favorite = !!favorite;
  if (email !== undefined) c.email = email;
  persist();
  res.json({ contact: c });
});

app.delete('/api/contacts/:id', authMiddleware, (req, res) => {
  req.user.contacts = req.user.contacts.filter(x => x.id !== req.params.id);
  persist();
  res.json({ ok: true });
});

// ---------------- caller ID directory ----------------
app.get('/api/lookup', authMiddleware, (req, res) => {
  const phone = normalizePhone(req.query.phone);
  const contact = req.user.contacts.find(c => c.phone === phone);
  const reg = findByPhone(phone);
  if (contact) {
    return res.json({
      found: true, name: contact.name, phone, source: 'contact',
      registered: !!reg, online: reg ? online.has(reg.id) : false, userId: reg ? reg.id : null
    });
  }
  if (reg) {
    return res.json({
      found: true, name: reg.name, phone, source: 'et-directory',
      registered: true, online: online.has(reg.id), userId: reg.id,
      joined: reg.createdAt
    });
  }
  res.json({ found: false, phone, name: null, registered: false });
});

app.get('/api/directory', authMiddleware, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const list = Object.values(db.users)
    .filter(u => u.id !== req.user.id)
    .filter(u => !q || u.name.toLowerCase().includes(q) || u.phone.includes(q))
    .slice(0, 40)
    .map(u => ({ ...publicUser(u), saved: req.user.contacts.some(c => c.phone === u.phone) }));
  res.json({ users: list });
});

// ---------------- call log ----------------
app.get('/api/calls', authMiddleware, (req, res) => {
  res.json({ calls: req.user.calls || [] });
});

app.post('/api/calls', authMiddleware, (req, res) => {
  const { name, phone, direction, media, duration, answered, recorded } = req.body || {};
  const call = {
    id: crypto.randomUUID(),
    name: name || normalizePhone(phone),
    phone: normalizePhone(phone),
    direction: direction === 'incoming' ? 'incoming' : 'outgoing',
    media: media === 'video' ? 'video' : 'audio',
    duration: Math.max(0, Math.round(Number(duration) || 0)),
    answered: !!answered,
    recorded: !!recorded,
    at: Date.now()
  };
  req.user.calls = [call, ...(req.user.calls || [])].slice(0, 500);
  persist();
  res.json({ call });
});

app.delete('/api/calls/:id', authMiddleware, (req, res) => {
  req.user.calls = (req.user.calls || []).filter(c => c.id !== req.params.id);
  persist();
  res.json({ ok: true });
});

// ---------------- recordings ----------------
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(REC_DIR, req.user.id);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.webm`)
});
const upload = multer({ storage, limits: { fileSize: 40 * 1024 * 1024 } });

app.post('/api/recordings', authMiddleware, upload.single('recording'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No recording received' });
  const rec = {
    id: path.basename(req.file.filename, '.webm'),
    file: req.file.filename,
    name: req.body.name || 'Unknown',
    phone: normalizePhone(req.body.phone),
    media: req.body.media === 'video' ? 'video' : 'audio',
    duration: Number(req.body.duration) || 0,
    size: req.file.size,
    at: Date.now()
  };
  req.user.recordings = [rec, ...(req.user.recordings || [])];
  persist();
  res.json({ recording: rec });
});

app.get('/api/recordings', authMiddleware, (req, res) => {
  res.json({ recordings: req.user.recordings || [] });
});

app.get('/api/recordings/:id', authMiddleware, (req, res) => {
  const rec = (req.user.recordings || []).find(r => r.id === req.params.id);
  if (!rec) return res.status(404).json({ error: 'Recording not found' });
  const file = path.join(REC_DIR, req.user.id, rec.file);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'File missing' });
  res.setHeader('Content-Type', 'audio/webm');
  res.setHeader('Content-Disposition', `inline; filename="${rec.name.replace(/[^\w\-]+/g, '_')}.webm"`);
  fs.createReadStream(file).pipe(res);
});

app.delete('/api/recordings/:id', authMiddleware, (req, res) => {
  const rec = (req.user.recordings || []).find(r => r.id === req.params.id);
  if (!rec) return res.status(404).json({ error: 'Recording not found' });
  req.user.recordings = req.user.recordings.filter(r => r.id !== rec.id);
  fs.rm(path.join(REC_DIR, req.user.id, rec.file), { force: true }, () => {});
  persist();
  res.json({ ok: true });
});

// ---------------- socket.io signaling ----------------
io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.users[payload.id];
    if (!user) return next(new Error('unauthorized'));
    socket.userId = user.id;
    socket.userName = user.name;
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

function emitToUser(userId, event, payload) {
  const sockets = online.get(userId);
  if (!sockets) return false;
  for (const sid of sockets) io.to(sid).emit(event, payload);
  return true;
}
function peerOfSocket(socket) {
  const peerId = socket.data.peerId;
  if (!peerId) return null;
  const sockets = online.get(peerId);
  if (!sockets) return null;
  for (const sid of sockets) {
    const s = io.sockets.sockets.get(sid);
    if (s && s.data.peerId === socket.userId) return { userId: peerId, socketId: sid };
  }
  return null;
}
function endCallEverywhere(call) {
  const payload = { callId: call.id };
  emitToUser(call.from, 'call:ended', payload);
  emitToUser(call.to, 'call:ended', payload);
  for (const [sid, u] of socketUser) {
    const s = io.sockets.sockets.get(sid);
    if (s && s.data.callId === call.id) { s.data.callId = null; s.data.peerId = null; s.data.calleeId = null; }
  }
}
const activeCalls = new Map();

io.on('connection', socket => {
  const uid = socket.userId;
  if (!online.has(uid)) online.set(uid, new Set());
  online.get(uid).add(socket.id);
  socketUser.set(socket.id, uid);
  const user = db.users[uid];
  user.lastSeen = Date.now();
  persist();
  io.emit('presence', { userId: uid, online: true });

  socket.on('call:start', ({ toPhone, media }, ack) => {
    const target = findByPhone(toPhone);
    if (!target) return ack && ack({ ok: false, error: 'NOT_REGISTERED' });
    if (target.id === uid) return ack && ack({ ok: false, error: 'SELF' });
    if (!online.has(target.id)) return ack && ack({ ok: false, error: 'OFFLINE' });
    if (socket.data.callId) return ack && ack({ ok: false, error: 'BUSY' });

    const call = {
      id: crypto.randomUUID(), from: uid, to: target.id,
      fromName: user.name, fromPhone: user.phone, media: media === 'video' ? 'video' : 'audio',
      createdAt: Date.now()
    };
    activeCalls.set(call.id, call);
    socket.data.callId = call.id;
    socket.data.peerId = target.id;
    socket.data.calleeId = target.id;

    const delivered = emitToUser(target.id, 'call:incoming', {
      callId: call.id, from: uid, name: user.name, phone: user.phone, media: call.media
    });
    if (!delivered) return ack && ack({ ok: false, error: 'OFFLINE' });
    ack && ack({ ok: true, callId: call.id });

    const timer = setTimeout(() => {
      if (activeCalls.get(call.id) && !call.answered) {
        emitToUser(call.from, 'call:timeout', { callId: call.id });
        emitToUser(call.to, 'call:cancelled', { callId: call.id });
        activeCalls.delete(call.id);
      }
    }, RING_TIMEOUT);
    call._timer = timer;
  });

  socket.on('call:accept', ({ callId }) => {
    const call = activeCalls.get(callId);
    if (!call || call.to !== uid) return;
    call.answered = true;
    socket.data.callId = callId;
    socket.data.peerId = call.from;
    emitToUser(call.from, 'call:accepted', { callId });
    clearTimeout(call._timer);
  });

  socket.on('call:reject', ({ callId }) => {
    const call = activeCalls.get(callId);
    if (!call) return;
    clearTimeout(call._timer);
    emitToUser(call.from, 'call:rejected', { callId });
    activeCalls.delete(callId);
    socket.data.callId = null; socket.data.peerId = null;
  });

  socket.on('call:cancel', ({ callId }) => {
    const call = activeCalls.get(callId);
    if (!call) return;
    clearTimeout(call._timer);
    emitToUser(call.to, 'call:cancelled', { callId });
    activeCalls.delete(callId);
    socket.data.callId = null; socket.data.peerId = null;
  });

  socket.on('webrtc:signal', ({ callId, data }) => {
    const call = activeCalls.get(callId);
    if (!call) return;
    const otherId = call.from === uid ? call.to : call.from;
    emitToUser(otherId, 'webrtc:signal', { callId, from: uid, data });
  });

  socket.on('call:end', ({ callId }) => {
    const call = callId ? activeCalls.get(callId) : null;
    if (call) {
      const otherId = call.from === uid ? call.to : call.from;
      emitToUser(otherId, 'call:ended', { callId });
      clearTimeout(call._timer);
      activeCalls.delete(callId);
    }
    socket.data.callId = null; socket.data.peerId = null; socket.data.calleeId = null;
  });

  socket.on('call:recorded', ({ callId, toPhone, name, duration, media }) => {
    const target = findByPhone(toPhone);
    if (target && target.id !== uid) {
      emitToUser(target.id, 'call:recorded-notice', {
        by: user.name, duration: Number(duration) || 0, media: media || 'audio', at: Date.now()
      });
    }
  });

  socket.on('disconnect', () => {
    const set = online.get(uid);
    if (set) { set.delete(socket.id); if (!set.size) online.delete(uid); }
    socketUser.delete(socket.id);
    const u = db.users[uid];
    if (u) { u.lastSeen = Date.now(); persist(); }
    if (!online.has(uid)) io.emit('presence', { userId: uid, online: false, lastSeen: Date.now() });
    const callId = socket.data.callId;
    if (callId && activeCalls.has(callId)) {
      const call = activeCalls.get(callId);
      const otherId = call.from === uid ? call.to : call.from;
      emitToUser(otherId, 'call:ended', { callId });
      clearTimeout(call._timer);
      activeCalls.delete(callId);
    }
  });
});

app.get('/api/health', (req, res) => res.json({ ok: true, users: Object.keys(db.users).length, online: online.size }));

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`ET Dialer server running on http://0.0.0.0:${PORT}`);
  console.log(`Accounts: ${Object.keys(db.users).length} | Data: ${DATA_DIR}`);
});
