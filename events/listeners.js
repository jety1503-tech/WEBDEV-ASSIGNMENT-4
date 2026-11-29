/**
 * Event-driven features built on Node's EventEmitter:
 *  - console activity feed
 *  - persistent activity log (logs/activity.log)
 *  - live counters exposed through GET /api/admin/stats
 */
const fs = require('fs');
const path = require('path');
const appEvents = require('./appEvents');
const { logDir } = require('../config/env');

fs.mkdirSync(logDir, { recursive: true });
const logFile = path.join(logDir, 'activity.log');

const startedAt = new Date();
const stats = {
  signups: 0,
  logins: 0,
  failedLogins: 0,
  logouts: 0,
  notesCreated: 0,
  notesUpdated: 0,
  notesDeleted: 0,
  socketConnections: 0,
  chatMessages: 0,
  privateMessages: 0,
};

function record(eventName, detail) {
  const line = `${new Date().toISOString()} [${eventName}] ${detail}`;
  console.log(`[event] ${line}`);
  fs.appendFile(logFile, line + '\n', () => {});
}

const handlers = {
  'user:signup': (u) => {
    stats.signups++;
    record('user:signup', `${u.username} registered as ${u.role}`);
  },
  'user:login': (u) => {
    stats.logins++;
    record('user:login', `${u.username} logged in`);
  },
  'user:login_failed': ({ email }) => {
    stats.failedLogins++;
    record('user:login_failed', `failed attempt for ${email}`);
  },
  'user:logout': (u) => {
    stats.logouts++;
    record('user:logout', `${u.username} logged out (token revoked)`);
  },
  'note:created': ({ user, note }) => {
    stats.notesCreated++;
    record('note:created', `${user.username} created note "${note.title}"`);
  },
  'note:updated': ({ user, note }) => {
    stats.notesUpdated++;
    record('note:updated', `${user.username} updated note "${note.title}"`);
  },
  'note:deleted': ({ user, note }) => {
    stats.notesDeleted++;
    record('note:deleted', `${user.username} deleted note "${note.title}"`);
  },
  'chat:connected': (u) => {
    stats.socketConnections++;
    record('chat:connected', `${u.username} connected to chat`);
  },
  'chat:disconnected': (u) => record('chat:disconnected', `${u.username} disconnected`),
  'chat:joined': ({ user, room }) => record('chat:joined', `${user.username} joined #${room}`),
  'chat:left': ({ user, room }) => record('chat:left', `${user.username} left #${room}`),
  'chat:message': ({ user, room, text }) => {
    stats.chatMessages++;
    record('chat:message', `#${room} ${user.username}: ${text}`);
  },
  'chat:private': ({ from, to }) => {
    stats.privateMessages++;
    record('chat:private', `${from} -> ${to} (private message)`);
  },
};

for (const [name, handler] of Object.entries(handlers)) appEvents.on(name, handler);

module.exports = { stats, startedAt };
