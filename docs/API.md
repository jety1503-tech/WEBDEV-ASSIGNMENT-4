# API Reference

Base URL: `http://localhost:3000`. All bodies are JSON. Protected endpoints need
`Authorization: Bearer <token>`.

Every response has `success: true|false`. Errors look like:

```json
{ "success": false, "error": "Validation failed", "details": ["password must be 8-72 characters and contain a letter and a number"] }
```

| Status | Meaning |
|---|---|
| 400 | Validation failed / malformed JSON |
| 401 | Missing, invalid, expired or revoked token; wrong credentials |
| 403 | Authenticated but not allowed (wrong role or not the owner) |
| 404 | Resource or route not found |
| 409 | Email or username already exists |
| 413 | Body larger than 10 KB |

---

## Auth

### POST `/api/auth/signup`
```json
{ "username": "alice", "email": "alice@example.com", "password": "Passw0rd123", "adminCode": "optional" }
```
Rules: username 3-20 chars (letters, digits, `_`), valid email, password 8-72 chars with a letter and a digit.
`adminCode` must equal `ADMIN_SIGNUP_CODE` to create an admin; otherwise 403. A `role` field is ignored.

**201**
```json
{ "success": true, "message": "Account created successfully",
  "user": { "id": "...", "username": "alice", "email": "alice@example.com", "role": "user", "createdAt": "..." } }
```

### POST `/api/auth/login`
```json
{ "email": "alice@example.com", "password": "Passw0rd123" }
```
**200**
```json
{ "success": true, "message": "Login successful", "token": "<JWT>", "tokenType": "Bearer", "expiresIn": "1h", "user": { ... } }
```
**401** `Invalid email or password`

### POST `/api/auth/logout` (token required)
Revokes the presented token. Later use of it returns 401 `Token has been revoked` (REST and Socket.IO).

### GET `/api/auth/me` (token required)
Returns the current user.

---

## Protected examples (any logged-in user)

- `GET /api/protected/profile` returns a welcome message and the user from the token.
- `GET /api/protected/dashboard` returns the role and its permissions.

---

## Notes (token required)

A note: `{ id, ownerId, ownerName, title, content, tags[], createdAt, updatedAt }`.

| Method | Path | Description |
|---|---|---|
| POST | `/api/notes` | Create. Body: `{ "title": "...", "content": "...", "tags": ["a","b"] }` (title required, max 100) |
| GET | `/api/notes` | List own notes. Query: `q` (search), `tag`, `page`, `limit` (max 50). Admin may add `all=true` |
| GET | `/api/notes/:id` | Read one |
| PUT / PATCH | `/api/notes/:id` | Update any of `title`, `content`, `tags` |
| DELETE | `/api/notes/:id` | Delete |

Non-owners get **403**; admins may access any note; unknown ids get **404**.

List response:
```json
{ "success": true, "page": 1, "limit": 10, "total": 1, "totalPages": 1, "notes": [ ... ] }
```

---

## Admin (role = admin)

| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/users` | List all users |
| PATCH | `/api/admin/users/:id/role` | Body `{ "role": "user" \| "admin" }` (cannot change your own) |
| DELETE | `/api/admin/users/:id` | Delete a user and their notes (cannot delete yourself) |
| GET | `/api/admin/stats` | Live counters from the EventEmitter listeners |

Stats example:
```json
{ "success": true, "uptimeSeconds": 42,
  "totals": { "users": 4, "notes": 1, "messages": 2 },
  "events": { "signups": 4, "logins": 3, "failedLogins": 1, "logouts": 0, "notesCreated": 2,
              "notesUpdated": 1, "notesDeleted": 1, "socketConnections": 4, "chatMessages": 2, "privateMessages": 1 } }
```

---

## Socket.IO chat

Connect (the JWT is verified during the handshake; invalid or missing tokens cause `connect_error`):

```js
const socket = io("http://localhost:3000", { auth: { token } });
socket.on("connect_error", (err) => console.log(err.message)); // e.g. "Token expired"
```

On connect the user automatically joins room `general` and receives `chat:welcome` and `chat:history`.

| Direction | Event | Payload |
|---|---|---|
| client to server | `chat:join` | `{ room }` (letters, digits, `_`, `-`, max 30). Optional ack callback |
| client to server | `chat:leave` | `{ room }` |
| client to server | `chat:message` | `{ room, text }` (1-500 chars, must be in the room) |
| client to server | `chat:typing` | `{ room }` |
| client to server | `chat:private` | `{ to, text }` (recipient must be online) |
| client to server | `admin:announce` | `{ text }` (**admin only**) |
| server to client | `chat:welcome` | `{ username, role, room }` |
| server to client | `chat:history` | `{ room, messages[] }` (last 50) |
| server to client | `chat:message` | `{ id, room, username, text, createdAt }` |
| server to client | `chat:system` | `{ room, text }` (join/leave notices) |
| server to client | `chat:typing` | `{ room, username }` |
| server to client | `chat:private` | `{ from, to, text, createdAt }` |
| server to client | `chat:announcement` | `{ from, text, createdAt }` |
| server to client | `users:online` | `["alice", "bob"]` |
| server to client | `chat:error` | `{ message }` |

Handlers that accept a callback reply with `{ ok: true }` or `{ ok: false, error }`.

---

## EventEmitter events

Emitted on `events/appEvents.js` and handled in `events/listeners.js` (console feed, `logs/activity.log`, counters):

`user:signup`, `user:login`, `user:login_failed`, `user:logout`, `note:created`, `note:updated`, `note:deleted`,
`chat:connected`, `chat:disconnected`, `chat:joined`, `chat:left`, `chat:message`, `chat:private`.
