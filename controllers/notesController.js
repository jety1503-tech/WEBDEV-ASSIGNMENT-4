const db = require('../utils/db');
const AppError = require('../utils/AppError');
const v = require('../utils/validate');
const appEvents = require('../events/appEvents');

/** Loads a note and enforces ownership (admins may access any note). */
function getAuthorizedNote(req) {
  const note = db.findOne('notes', (n) => n.id === req.params.id);
  if (!note) throw new AppError(404, 'Note not found');
  if (note.ownerId !== req.user.id && req.user.role !== 'admin') {
    throw new AppError(403, 'You do not have access to this note');
  }
  return note;
}

const list = (req, res) => {
  const { q, tag, all } = req.query;
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
  const seeAll = all === 'true' && req.user.role === 'admin';

  let notes = db.find('notes', (n) => seeAll || n.ownerId === req.user.id);
  if (q) {
    const needle = String(q).toLowerCase();
    notes = notes.filter((n) => n.title.toLowerCase().includes(needle) || n.content.toLowerCase().includes(needle));
  }
  if (tag) notes = notes.filter((n) => n.tags.includes(String(tag)));
  notes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const total = notes.length;
  res.json({
    success: true,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
    notes: notes.slice((page - 1) * limit, page * limit),
  });
};

const getOne = (req, res) => res.json({ success: true, note: getAuthorizedNote(req) });

const create = (req, res) => {
  const { title, content = '', tags = [] } = req.body || {};
  const errors = v.collect(v.validateTitle(title), v.validateContent(content), v.validateTags(tags));
  if (errors.length) throw new AppError(400, 'Validation failed', errors);

  const now = new Date().toISOString();
  const note = db.insert('notes', {
    ownerId: req.user.id,
    ownerName: req.user.username,
    title: title.trim(),
    content,
    tags: tags.map((t) => t.trim()),
    createdAt: now,
    updatedAt: now,
  });

  appEvents.emit('note:created', { user: req.user, note });
  res.status(201).json({ success: true, message: 'Note created', note });
};

const update = (req, res) => {
  const existing = getAuthorizedNote(req);
  const { title, content, tags } = req.body || {};
  if (title === undefined && content === undefined && tags === undefined) {
    throw new AppError(400, 'Provide at least one of: title, content, tags');
  }

  const errors = v.collect(
    title !== undefined && v.validateTitle(title),
    content !== undefined && v.validateContent(content),
    tags !== undefined && v.validateTags(tags)
  );
  if (errors.length) throw new AppError(400, 'Validation failed', errors);

  const changes = { updatedAt: new Date().toISOString() };
  if (title !== undefined) changes.title = title.trim();
  if (content !== undefined) changes.content = content;
  if (tags !== undefined) changes.tags = tags.map((t) => t.trim());

  const note = db.update('notes', existing.id, changes);
  appEvents.emit('note:updated', { user: req.user, note });
  res.json({ success: true, message: 'Note updated', note });
};

const remove = (req, res) => {
  const note = getAuthorizedNote(req);
  db.remove('notes', note.id);
  appEvents.emit('note:deleted', { user: req.user, note });
  res.json({ success: true, message: 'Note deleted' });
};

module.exports = { list, getOne, create, update, remove };
