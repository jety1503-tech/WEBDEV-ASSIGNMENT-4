/**
 * Tiny JSON-file database (persistence layer).
 *
 * The rest of the app only talks to these functions, so swapping in MongoDB
 * later only means re-implementing this one file.
 * Writes are atomic (write temp file, then rename).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { dbFile } = require('../config/env');

const EMPTY = () => ({ users: [], notes: [], messages: [], revokedTokens: [] });
let data = EMPTY();

function load() {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  if (!fs.existsSync(dbFile)) return;
  try {
    data = { ...EMPTY(), ...JSON.parse(fs.readFileSync(dbFile, 'utf8')) };
  } catch (err) {
    console.warn(`[db] Could not read ${dbFile} (${err.message}). Starting with an empty database.`);
  }
}

function persist() {
  const tmp = `${dbFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, dbFile);
}

const copy = (v) => (v == null ? v : structuredClone(v));

load();

module.exports = {
  insert(collection, doc) {
    const record = { id: crypto.randomUUID(), ...doc };
    data[collection].push(record);
    persist();
    return copy(record);
  },

  find(collection, predicate = () => true) {
    return copy(data[collection].filter(predicate));
  },

  findOne(collection, predicate) {
    return copy(data[collection].find(predicate) || null);
  },

  update(collection, id, changes) {
    const record = data[collection].find((r) => r.id === id);
    if (!record) return null;
    Object.assign(record, changes);
    persist();
    return copy(record);
  },

  remove(collection, id) {
    const index = data[collection].findIndex((r) => r.id === id);
    if (index === -1) return false;
    data[collection].splice(index, 1);
    persist();
    return true;
  },

  removeWhere(collection, predicate) {
    const before = data[collection].length;
    data[collection] = data[collection].filter((r) => !predicate(r));
    const removed = before - data[collection].length;
    if (removed) persist();
    return removed;
  },

  count(collection) {
    return data[collection].length;
  },
};
