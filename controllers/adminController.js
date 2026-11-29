const db = require('../utils/db');
const AppError = require('../utils/AppError');
const { stats, startedAt } = require('../events/listeners');
const { publicUser } = require('./authController');

const ROLES = ['user', 'admin'];

const listUsers = (req, res) => {
  const users = db.find('users').map(publicUser);
  res.json({ success: true, total: users.length, users });
};

const changeRole = (req, res) => {
  const { role } = req.body || {};
  if (!ROLES.includes(role)) throw new AppError(400, `role must be one of: ${ROLES.join(', ')}`);

  const target = db.findOne('users', (u) => u.id === req.params.id);
  if (!target) throw new AppError(404, 'User not found');
  if (target.id === req.user.id) throw new AppError(400, 'You cannot change your own role');

  const user = db.update('users', target.id, { role });
  res.json({ success: true, message: `Role updated to ${role}`, user: publicUser(user) });
};

const deleteUser = (req, res) => {
  const target = db.findOne('users', (u) => u.id === req.params.id);
  if (!target) throw new AppError(404, 'User not found');
  if (target.id === req.user.id) throw new AppError(400, 'You cannot delete your own account');

  db.remove('users', target.id);
  const notesRemoved = db.removeWhere('notes', (n) => n.ownerId === target.id);
  res.json({ success: true, message: `User ${target.username} deleted`, notesRemoved });
};

/** Live counters collected by the EventEmitter listeners. */
const getStats = (req, res) => {
  res.json({
    success: true,
    startedAt: startedAt.toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    totals: { users: db.count('users'), notes: db.count('notes'), messages: db.count('messages') },
    events: stats,
  });
};

module.exports = { listUsers, changeRole, deleteUser, getStats };
