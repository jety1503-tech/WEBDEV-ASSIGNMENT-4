/**
 * Real-time chat with Socket.IO.
 *
 * Security: every socket must present a valid JWT (handshake auth) before it connects.
 *
 * Client -> server events        Server -> client events
 *   chat:join    { room }          chat:history   { room, messages }
 *   chat:leave   { room }          chat:message   { id, room, username, text, createdAt }
 *   chat:message { room, text }    chat:system    { room, text }
 *   chat:typing  { room }          chat:typing    { room, username }
 *   chat:private { to, text }      chat:private   { from, to, text, createdAt }
 *   admin:announce { text }        chat:announcement { from, text }   (admins only)
 *                                  users:online   [usernames]
 *                                  chat:error     { message }
 */
const db = require('../utils/db');
const { verifyToken, describeTokenError } = require('../utils/token');
const appEvents = require('../events/appEvents');

const DEFAULT_ROOM = 'general';
const ROOM_RE = /^[a-zA-Z0-9_-]{1,30}$/;
const MAX_TEXT = 500;
const HISTORY_LIMIT = 50;
const RATE_LIMIT = { max: 10, windowMs: 5000 }; // messages per socket per window

module.exports = function initChat(io) {
  const online = new Map(); // username -> Set<socketId>

  const onlineUsers = () => [...online.keys()].sort();
  const broadcastOnline = () => io.emit('users:online', onlineUsers());
  const ack = (cb, payload) => typeof cb === 'function' && cb(payload);
  const fail = (socket, cb, message) => {
    socket.emit('chat:error', { message });
    ack(cb, { ok: false, error: message });
  };
  const cleanText = (t) => (typeof t === 'string' ? t.trim() : '');

  // ---- Authentication middleware (runs once per connection) ----
  io.use((socket, next) => {
    const token =
      (socket.handshake.auth && socket.handshake.auth.token) ||
      (socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return next(new Error('Authentication required'));

    try {
      const payload = verifyToken(token);
      const user = db.findOne('users', (u) => u.id === payload.sub);
      if (!user) return next(new Error('User no longer exists'));
      socket.user = { id: user.id, username: user.username, role: user.role };
      next();
    } catch (err) {
      next(new Error(describeTokenError(err)));
    }
  });

  io.on('connection', (socket) => {
    const { user } = socket;
    const sentAt = []; // timestamps for rate limiting

    if (!online.has(user.username)) online.set(user.username, new Set());
    online.get(user.username).add(socket.id);
    appEvents.emit('chat:connected', user);

    const joinRoom = (room) => {
      socket.join(room);
      const messages = db.find('messages', (m) => m.room === room).slice(-HISTORY_LIMIT);
      socket.emit('chat:history', { room, messages });
      socket.to(room).emit('chat:system', { room, text: `${user.username} joined #${room}` });
      appEvents.emit('chat:joined', { user, room });
    };

    joinRoom(DEFAULT_ROOM);
    socket.emit('chat:welcome', { username: user.username, role: user.role, room: DEFAULT_ROOM });
    broadcastOnline();

    socket.on('chat:join', (payload, cb) => {
      const room = payload && payload.room;
      if (typeof room !== 'string' || !ROOM_RE.test(room)) return fail(socket, cb, 'Invalid room name');
      if (socket.rooms.has(room)) return ack(cb, { ok: true, room, alreadyJoined: true });
      joinRoom(room);
      ack(cb, { ok: true, room });
    });

    socket.on('chat:leave', (payload, cb) => {
      const room = payload && payload.room;
      if (!socket.rooms.has(room) || room === socket.id) return fail(socket, cb, 'You are not in that room');
      socket.leave(room);
      socket.to(room).emit('chat:system', { room, text: `${user.username} left #${room}` });
      appEvents.emit('chat:left', { user, room });
      ack(cb, { ok: true, room });
    });

    socket.on('chat:message', (payload, cb) => {
      const room = payload && payload.room;
      const text = cleanText(payload && payload.text);

      const now = Date.now();
      while (sentAt.length && now - sentAt[0] > RATE_LIMIT.windowMs) sentAt.shift();
      if (sentAt.length >= RATE_LIMIT.max) return fail(socket, cb, 'You are sending messages too fast');
      sentAt.push(now);

      if (typeof room !== 'string' || !socket.rooms.has(room)) return fail(socket, cb, 'Join the room first');
      if (!text || text.length > MAX_TEXT) return fail(socket, cb, `Message must be 1-${MAX_TEXT} characters`);

      const message = db.insert('messages', {
        room,
        userId: user.id,
        username: user.username,
        text,
        createdAt: new Date().toISOString(),
      });
      io.to(room).emit('chat:message', message);
      appEvents.emit('chat:message', { user, room, text });
      ack(cb, { ok: true, id: message.id });
    });

    socket.on('chat:typing', (payload) => {
      const room = payload && payload.room;
      if (typeof room === 'string' && socket.rooms.has(room)) {
        socket.to(room).emit('chat:typing', { room, username: user.username });
      }
    });

    socket.on('chat:private', (payload, cb) => {
      const to = payload && payload.to;
      const text = cleanText(payload && payload.text);
      if (!text || text.length > MAX_TEXT) return fail(socket, cb, `Message must be 1-${MAX_TEXT} characters`);

      const target = typeof to === 'string' ? [...online.keys()].find((n) => n.toLowerCase() === to.toLowerCase()) : null;
      if (!target) return fail(socket, cb, `${to} is not online`);

      const message = { from: user.username, to: target, text, createdAt: new Date().toISOString() };
      for (const id of online.get(target)) io.to(id).emit('chat:private', message);
      if (target !== user.username) socket.emit('chat:private', message); // echo to sender
      appEvents.emit('chat:private', { from: user.username, to: target });
      ack(cb, { ok: true });
    });

    // RBAC over WebSockets: only admins may broadcast announcements.
    socket.on('admin:announce', (payload, cb) => {
      if (user.role !== 'admin') return fail(socket, cb, 'Forbidden: admin role required');
      const text = cleanText(payload && payload.text);
      if (!text || text.length > MAX_TEXT) return fail(socket, cb, `Announcement must be 1-${MAX_TEXT} characters`);
      io.emit('chat:announcement', { from: user.username, text, createdAt: new Date().toISOString() });
      ack(cb, { ok: true });
    });

    socket.on('disconnect', () => {
      const sockets = online.get(user.username);
      if (sockets) {
        sockets.delete(socket.id);
        if (!sockets.size) online.delete(user.username);
      }
      appEvents.emit('chat:disconnected', user);
      broadcastOnline();
    });
  });
};
