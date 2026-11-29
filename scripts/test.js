/**
 * End-to-end self-test. Starts the server on a temporary port with a throw-away
 * database, exercises every module (auth, JWT, RBAC, notes, events, chat) and
 * prints a PASS/FAIL report that mirrors the lab's "Expected Output" figures.
 *
 * Run with:  npm test
 */
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { io } = require('socket.io-client');

const PORT = 4100;
const BASE = `http://localhost:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'secure-connect-'));

let passed = 0;
let failed = 0;

const section = (title) => console.log(`\n=== ${title} ===`);
function check(name, condition, extra = '') {
  condition ? passed++ : failed++;
  console.log(`  ${condition ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ->  ' + extra : ''}`);
}

async function call(method, url, { token, body } = {}) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

const show = (label, r) => console.log(`  ${label}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 170)}`);

function connectSocket(token) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, { auth: { token }, reconnection: false, forceNew: true });
    // The server sends chat:history immediately on connect, so capture it before anyone can miss it.
    socket.firstHistory = new Promise((res) => socket.once('chat:history', res));
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', (err) => reject(err));
  });
}

const waitFor = (socket, event, ms = 2000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    socket.once(event, (data) => { clearTimeout(timer); resolve(data); });
  });

const emitAck = (socket, event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));

async function startServer() {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      JWT_SECRET: 'test-secret-for-automated-run-123456',
      ADMIN_SIGNUP_CODE: 'TEST-ADMIN-CODE',
      BCRYPT_SALT_ROUNDS: '4',
      DB_FILE: path.join(tmp, 'db.json'),
      LOG_DIR: path.join(tmp, 'logs'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) return { child, getOutput: () => output }; } catch (_) {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Server did not start');
}

(async () => {
  const { child, getOutput } = await startServer();
  console.log(`Secure Connect self-test (server on :${PORT})`);

  try {
    // ---------------------------------------------------------------- 1. Signup / login
    section('1. Signup and Login (bcrypt + JWT)  [Fig 1]');
    let r = await call('POST', '/api/auth/signup', { body: { username: 'alice', email: 'alice@example.com', password: 'Passw0rd123' } });
    show('POST /api/auth/signup', r);
    check('signup creates user (201)', r.status === 201 && r.body.user.role === 'user');
    check('password hash is never returned', !JSON.stringify(r.body).includes('passwordHash'));

    const storedDb = JSON.parse(fs.readFileSync(path.join(tmp, 'db.json'), 'utf8'));
    check('password stored as bcrypt hash', /^\$2[aby]\$/.test(storedDb.users[0].passwordHash) && storedDb.users[0].passwordHash !== 'Passw0rd123');

    r = await call('POST', '/api/auth/signup', { body: { username: 'alice', email: 'alice@example.com', password: 'Passw0rd123' } });
    check('duplicate signup rejected (409)', r.status === 409);
    r = await call('POST', '/api/auth/signup', { body: { username: 'x', email: 'bad', password: 'short' } });
    check('invalid input rejected (400)', r.status === 400, (r.body.details || []).length + ' validation errors');
    r = await call('POST', '/api/auth/signup', { body: { username: 'mallory', email: 'm@example.com', password: 'Passw0rd123', role: 'admin' } });
    check('role in body is ignored (privilege escalation blocked)', r.status === 201 && r.body.user.role === 'user');

    await call('POST', '/api/auth/signup', { body: { username: 'bob', email: 'bob@example.com', password: 'Passw0rd123' } });
    r = await call('POST', '/api/auth/signup', { body: { username: 'evil', email: 'e@example.com', password: 'Passw0rd123', adminCode: 'WRONG' } });
    check('wrong admin code rejected (403)', r.status === 403);
    r = await call('POST', '/api/auth/signup', { body: { username: 'root', email: 'root@example.com', password: 'Passw0rd123', adminCode: 'TEST-ADMIN-CODE' } });
    check('correct admin code creates admin', r.status === 201 && r.body.user.role === 'admin');

    r = await call('POST', '/api/auth/login', { body: { email: 'alice@example.com', password: 'wrong-password1' } });
    show('POST /api/auth/login (bad password)', r);
    check('wrong password rejected (401)', r.status === 401);

    r = await call('POST', '/api/auth/login', { body: { email: 'alice@example.com', password: 'Passw0rd123' } });
    show('POST /api/auth/login', r);
    const alice = r.body.token;
    check('login returns JWT', r.status === 200 && alice.split('.').length === 3);
    const bob = (await call('POST', '/api/auth/login', { body: { email: 'bob@example.com', password: 'Passw0rd123' } })).body.token;
    const admin = (await call('POST', '/api/auth/login', { body: { email: 'root@example.com', password: 'Passw0rd123' } })).body.token;

    // ---------------------------------------------------------------- 2. Protected routes + notes
    section('2. Protected routes and Notes API  [Fig 2]');
    r = await call('GET', '/api/notes');
    show('GET /api/notes (no token)', r);
    check('blocked without token (401)', r.status === 401);
    r = await call('GET', '/api/notes', { token: 'not.a.jwt' });
    check('blocked with invalid token (401)', r.status === 401, r.body.error);
    const forged = require('jsonwebtoken').sign({ username: 'alice', role: 'admin' }, 'wrong-secret', { subject: 'x' });
    r = await call('GET', '/api/admin/users', { token: forged });
    check('token signed with wrong secret rejected (401)', r.status === 401);

    r = await call('GET', '/api/protected/profile', { token: alice });
    show('GET /api/protected/profile', r);
    check('protected route works with JWT', r.status === 200 && r.body.user.username === 'alice');

    r = await call('POST', '/api/notes', { token: alice, body: { title: 'Lab 4 plan', content: 'Finish chat feature', tags: ['lab', 'node'] } });
    show('POST /api/notes', r);
    const noteId = r.body.note && r.body.note.id;
    check('create note (201)', r.status === 201 && !!noteId);
    r = await call('POST', '/api/notes', { token: alice, body: { content: 'no title' } });
    check('create note validates title (400)', r.status === 400);

    r = await call('GET', '/api/notes', { token: alice });
    show('GET /api/notes (with token)', r);
    check('list own notes', r.status === 200 && r.body.total === 1);
    r = await call('GET', '/api/notes?q=chat', { token: alice });
    check('search notes (?q=)', r.body.total === 1);
    r = await call('GET', `/api/notes/${noteId}`, { token: alice });
    check('read one note', r.status === 200 && r.body.note.title === 'Lab 4 plan');
    r = await call('PUT', `/api/notes/${noteId}`, { token: alice, body: { title: 'Lab 4 plan (done)' } });
    check('update note', r.status === 200 && r.body.note.title === 'Lab 4 plan (done)');

    r = await call('GET', `/api/notes/${noteId}`, { token: bob });
    check("other user cannot read alice's note (403)", r.status === 403);
    r = await call('DELETE', `/api/notes/${noteId}`, { token: bob });
    check("other user cannot delete alice's note (403)", r.status === 403);
    r = await call('GET', `/api/notes/${noteId}`, { token: admin });
    check('admin can read any note', r.status === 200);
    r = await call('GET', '/api/notes?all=true', { token: bob });
    check('?all=true ignored for non-admin', r.body.total === 0);

    r = await call('POST', '/api/notes', { token: bob, body: { title: 'Temp' } });
    const tempId = r.body.note.id;
    r = await call('DELETE', `/api/notes/${tempId}`, { token: bob });
    check('delete own note', r.status === 200);
    r = await call('GET', `/api/notes/${tempId}`, { token: bob });
    check('deleted note returns 404', r.status === 404);

    // ---------------------------------------------------------------- 3. RBAC
    section('3. Role-Based Access Control');
    r = await call('GET', '/api/admin/users', { token: alice });
    show('GET /api/admin/users (as user)', r);
    check('user blocked from admin route (403)', r.status === 403);
    r = await call('GET', '/api/admin/users', { token: admin });
    check('admin can list users', r.status === 200 && r.body.total === 4, `${r.body.total} users`);
    const bobId = r.body.users.find((u) => u.username === 'bob').id;
    r = await call('PATCH', `/api/admin/users/${bobId}/role`, { token: admin, body: { role: 'superuser' } });
    check('invalid role rejected (400)', r.status === 400);

    // ---------------------------------------------------------------- 4. Real-time chat
    section('4. Real-time chat (Socket.IO + JWT)  [Fig 3]');
    let rejected = null;
    await connectSocket(undefined).catch((e) => (rejected = e));
    check('socket without token rejected', !!rejected, rejected && rejected.message);
    rejected = null;
    await connectSocket('garbage').catch((e) => (rejected = e));
    check('socket with invalid token rejected', !!rejected, rejected && rejected.message);

    const sAlice = await connectSocket(alice);
    const sBob = await connectSocket(bob);
    const sAdmin = await connectSocket(admin);
    check('alice, bob and admin connected with JWT', sAlice.connected && sBob.connected && sAdmin.connected);
    await Promise.all([sAlice.firstHistory, sBob.firstHistory, sAdmin.firstHistory]);

    // Public room message
    const gotMsg = waitFor(sBob, 'chat:message');
    let ackRes = await emitAck(sAlice, 'chat:message', { room: 'general', text: 'Hello everyone!' });
    const msg = await gotMsg;
    console.log(`  chat:message received by bob -> ${JSON.stringify({ room: msg.room, username: msg.username, text: msg.text })}`);
    check('message broadcast to room', ackRes.ok && msg.text === 'Hello everyone!' && msg.username === 'alice');

    // Typing indicator
    const typing = waitFor(sBob, 'chat:typing');
    sAlice.emit('chat:typing', { room: 'general' });
    check('typing indicator delivered', (await typing).username === 'alice');

    // Rooms
    ackRes = await emitAck(sAlice, 'chat:join', { room: 'project-team' });
    check('join custom room', ackRes.ok === true);
    ackRes = await emitAck(sAlice, 'chat:join', { room: '../bad room' });
    check('invalid room name rejected', ackRes.ok === false);
    let leaked = false;
    sBob.once('chat:message', (m) => { if (m.room === 'project-team') leaked = true; });
    await emitAck(sAlice, 'chat:message', { room: 'project-team', text: 'secret room talk' });
    await new Promise((res) => setTimeout(res, 200));
    check('room messages stay inside the room', leaked === false);
    ackRes = await emitAck(sBob, 'chat:message', { room: 'project-team', text: 'sneaking in' });
    check('cannot post to a room you have not joined', ackRes.ok === false, ackRes.error);

    // Validation
    ackRes = await emitAck(sAlice, 'chat:message', { room: 'general', text: '   ' });
    check('empty message rejected', ackRes.ok === false);

    // Private message
    const priv = waitFor(sBob, 'chat:private');
    await emitAck(sAlice, 'chat:private', { to: 'bob', text: 'psst, private' });
    const pm = await priv;
    check('private message delivered', pm.from === 'alice' && pm.text === 'psst, private');
    ackRes = await emitAck(sAlice, 'chat:private', { to: 'nobody', text: 'hi' });
    check('private message to offline user fails', ackRes.ok === false, ackRes.error);

    // RBAC on sockets
    ackRes = await emitAck(sAlice, 'admin:announce', { text: 'hacked' });
    check('non-admin cannot announce', ackRes.ok === false, ackRes.error);
    const ann = waitFor(sBob, 'chat:announcement');
    await emitAck(sAdmin, 'admin:announce', { text: 'Server maintenance at 10pm' });
    check('admin announcement reaches everyone', (await ann).text === 'Server maintenance at 10pm');

    // Online users + history
    const onlineList = await new Promise((resolve) => {
      sAlice.once('users:online', resolve);
      sAdmin.disconnect();
    });
    check('online users list updates on disconnect', onlineList.includes('alice') && onlineList.includes('bob') && !onlineList.includes('root'), onlineList.join(', '));

    const sAlice2 = await connectSocket(alice);
    const history = await sAlice2.firstHistory;
    check('chat history persisted and replayed', history.messages.some((m) => m.text === 'Hello everyone!'), `${history.messages.length} message(s)`);
    sAlice2.disconnect();

    // ---------------------------------------------------------------- 5. Event-driven features
    section('5. Event-driven features (EventEmitter)');
    r = await call('GET', '/api/admin/stats', { token: admin });
    console.log('  event counters:', JSON.stringify(r.body.events));
    const e = r.body.events;
    check('signup events counted', e.signups === 4);
    check('failed login event counted', e.failedLogins === 1);
    check('note events counted', e.notesCreated === 2 && e.notesUpdated === 1 && e.notesDeleted === 1);
    check('chat events counted', e.chatMessages >= 2 && e.privateMessages === 1 && e.socketConnections >= 3);
    const log = fs.readFileSync(path.join(tmp, 'logs', 'activity.log'), 'utf8');
    check('activity log file written', log.includes('[user:signup]') && log.includes('[chat:message]'));

    // ---------------------------------------------------------------- 6. Logout / token revocation
    section('6. Token management (logout + revocation)');
    r = await call('POST', '/api/auth/logout', { token: alice });
    show('POST /api/auth/logout', r);
    check('logout succeeds', r.status === 200);
    r = await call('GET', '/api/auth/me', { token: alice });
    check('revoked token rejected (401)', r.status === 401, r.body.error);
    rejected = null;
    await connectSocket(alice).catch((e2) => (rejected = e2));
    check('revoked token rejected by socket too', !!rejected, rejected && rejected.message);

    r = await call('DELETE', `/api/admin/users/${bobId}`, { token: admin });
    check('admin can delete a user', r.status === 200);
    r = await call('GET', '/api/auth/me', { token: bob });
    check("deleted user's token stops working (401)", r.status === 401, r.body.error);

    r = await call('GET', '/api/does-not-exist');
    check('unknown route returns JSON 404', r.status === 404 && r.body.success === false);

    sBob.disconnect();
    sAlice.disconnect();
  } catch (err) {
    failed++;
    console.log(`\n  FAIL  unexpected error: ${err.stack || err}`);
  }

  section('Server console (excerpt of event feed)');
  getOutput().split('\n').filter((l) => l.startsWith('[event]')).slice(0, 12).forEach((l) => console.log('  ' + l));

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  child.kill('SIGTERM');
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
