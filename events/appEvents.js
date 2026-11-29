/**
 * Application-wide EventEmitter.
 * Controllers and sockets emit domain events; listeners (events/listeners.js)
 * react to them, so business logic stays decoupled from logging/statistics.
 *
 * Events: user:signup, user:login, user:login_failed, user:logout,
 *         note:created, note:updated, note:deleted,
 *         chat:connected, chat:disconnected, chat:joined, chat:left,
 *         chat:message, chat:private
 */
const { EventEmitter } = require('events');

module.exports = new EventEmitter();
