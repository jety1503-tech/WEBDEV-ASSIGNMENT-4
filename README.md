# Secure Connect and Communication Platform

**Course:** Web Dev III  **Lab:** 4 (Unit 4)  **Marks:** 2.5

A secure Node.js backend with user signup/login, JWT authentication, role-based access control,
a protected Notes API, real-time chat (Socket.IO) and event-driven logging (EventEmitter).

Built with **only** the permitted stack: Node.js, Express, `jsonwebtoken`, `bcrypt`, `dotenv`, `socket.io`
and a database. No authentication boilerplate, starter kits, or extra frameworks.
(`socket.io-client` is a dev-only dependency used by the automated test.)

---


<img width="1066" height="962" alt="Screenshot 2026-11-29 210403" src="https://github.com/user-attachments/assets/f30e8521-3d12-42e2-9dad-63ebec4ab7d9" />

<img width="1071" height="968" alt="Screenshot 2026-11-29 210322" src="https://github.com/user-attachments/assets/7c552f95-9095-4409-9980-50547348d4a1" />

<img width="1073" height="956" alt="Screenshot 2026-11-29 210128" src="https://github.com/user-attachments/assets/9c5aa5be-bc45-4e71-a569-c75c5c88d8f0" />

<img width="1058" height="957" alt="Screenshot 2026-11-29 210103" src="https://github.com/user-attachments/assets/4cd16dec-98cf-4f5a-ad7c-ddbef5243bad" />

<img width="1067" height="906" alt="Screenshot 2026-11-29 210010" src="https://github.com/user-attachments/assets/f9fed2c1-b64c-4998-bf71-f2e04f2ef73a" />

<img width="1073" height="932" alt="Screenshot 2026-11-29 172117" src="https://github.com/user-attachments/assets/afa8d8c6-7fea-43d5-96f1-f8eba5af2280" />

## Quick start

```bash
npm install
cp .env.example .env      # a ready-to-use .env is already included; change JWT_SECRET for real use
npm start                 # http://localhost:3000
```

Open **http://localhost:3000** for the built-in web client (login, notes, live chat), or use Postman
with the collection in `docs/SecureConnect.postman_collection.json`.

Run the automated end-to-end check (starts its own server on port 4100 with a temporary database):

```bash
npm test
```

Expected result: `Result: 56 passed, 0 failed` (see `docs/sample-output.txt`).

---

## Feature checklist (maps to the lab requirements)

| Requirement | Where it lives |
|---|---|
| Signup and login system | `controllers/authController.js`, `routes/authRoutes.js` |
| Password hashing with bcrypt | `authController.js` (`bcrypt.hash` / `bcrypt.compare`, salt rounds from `.env`) |
| JWT generation, verification, expiry, revocation (logout) | `utils/token.js`, `middleware/auth.js` |
| Protected routes | `routes/protectedRoutes.js`, `routes/notesRoutes.js` (all behind `authenticate`) |
| Role-based access control (RBAC) | `authorize('admin')` in `middleware/auth.js`, `routes/adminRoutes.js`, socket `admin:announce` |
| Secure Notes API (full CRUD, owner-only) | `controllers/notesController.js`, `routes/notesRoutes.js` |
| Real-time chat (Socket.IO) | `sockets/chat.js` (JWT-authenticated sockets, rooms, typing, private messages, history) |
| Event-driven features (EventEmitter) | `events/appEvents.js`, `events/listeners.js` (console feed, `logs/activity.log`, live counters) |
| Environment variables (dotenv) | `config/env.js`, `.env`, `.env.example` |
| Data persistence | `utils/db.js` (JSON-file database, atomic writes) |

---

## Project structure

```
secure-connect/
├── server.js                  # HTTP server + Socket.IO bootstrap
├── app.js                     # Express app, middleware, routes
├── config/env.js              # dotenv loading + validation
├── controllers/               # authController, notesController, adminController
├── routes/                    # authRoutes, notesRoutes, protectedRoutes, adminRoutes
├── middleware/                # auth (authenticate / authorize), errorHandler
├── sockets/chat.js            # Socket.IO chat with JWT handshake auth
├── events/                    # appEvents (EventEmitter) + listeners
├── utils/                     # db, token, validate, AppError, asyncHandler
├── public/index.html          # Web client (auth, notes, chat, admin panel)
├── scripts/test.js            # End-to-end self-test (npm test)
├── docs/                      # API.md, sample-output.txt, Postman collection
├── data/                      # db.json is created here at runtime
└── .env / .env.example
```

---

## Environment variables (`.env`)

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | Server port | `3000` |
| `JWT_SECRET` | Secret for signing tokens (min 16 chars, **required**) | none |
| `JWT_EXPIRES_IN` | Token lifetime | `1h` |
| `BCRYPT_SALT_ROUNDS` | bcrypt cost factor | `10` |
| `ADMIN_SIGNUP_CODE` | Secret code that grants the `admin` role at signup | empty (disabled) |
| `DB_FILE` | JSON database path | `data/db.json` |
| `LOG_DIR` | Activity log directory | `logs` |
| `CORS_ORIGIN` | Optional Socket.IO cross-origin allowance | unset |

---

## Security design

- **Passwords** are hashed with bcrypt (salted); plain text is never stored or returned.
- **Login errors are generic** ("Invalid email or password") and take similar time whether or not the email exists.
- **JWTs** are signed with HS256 (the algorithm is pinned on verify), carry a unique `jti`, and expire.
- **Logout revokes** the token (its `jti` is stored until it would have expired anyway).
- **Roles come from the database**, not the token, so role changes and deleted accounts take effect immediately.
- **No privilege escalation:** a `role` field in the signup body is ignored; admin requires the secret code.
- **Ownership checks:** users can only read/modify their own notes; admins can access all.
- **Input validation** on every endpoint; body size limited to 10 KB; basic security headers set.
- **Sockets are authenticated** during the handshake; chat messages are length-limited, rate-limited
  (10 per 5 seconds) and must target a room the user has joined. The web client renders messages with
  `textContent`, so chat content cannot inject HTML.

---

## API summary

Full details and examples are in `docs/API.md`.

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/signup` | Public |
| POST | `/api/auth/login` | Public |
| POST | `/api/auth/logout` | Logged in |
| GET | `/api/auth/me` | Logged in |
| GET | `/api/protected/profile` | Logged in |
| GET | `/api/protected/dashboard` | Logged in |
| GET / POST | `/api/notes` | Logged in |
| GET / PUT / PATCH / DELETE | `/api/notes/:id` | Owner or admin |
| GET | `/api/admin/users` | Admin |
| PATCH | `/api/admin/users/:id/role` | Admin |
| DELETE | `/api/admin/users/:id` | Admin |
| GET | `/api/admin/stats` | Admin |

### Socket.IO events

Connect with `io(url, { auth: { token: "<JWT>" } })`.

| Client sends | Server sends |
|---|---|
| `chat:join {room}`, `chat:leave {room}` | `chat:history`, `chat:system`, `chat:welcome` |
| `chat:message {room, text}` | `chat:message` (to everyone in the room) |
| `chat:typing {room}` | `chat:typing` |
| `chat:private {to, text}` | `chat:private` |
| `admin:announce {text}` (admin only) | `chat:announcement` (everyone) |
| (automatic) | `users:online`, `chat:error` |

---

## Quick demo with curl

```bash
# 1. Sign up and log in
curl -X POST localhost:3000/api/auth/signup -H "Content-Type: application/json" \
  -d '{"username":"alice","email":"alice@example.com","password":"Passw0rd123"}'
TOKEN=$(curl -s -X POST localhost:3000/api/auth/login -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","password":"Passw0rd123"}' | node -pe "JSON.parse(require('fs').readFileSync(0)).token")

# 2. Notes API is blocked without a token...
curl localhost:3000/api/notes
# ...and works with one
curl localhost:3000/api/notes -H "Authorization: Bearer $TOKEN"
```

To create an admin, sign up with `"adminCode": "<ADMIN_SIGNUP_CODE from .env>"`.

---

## Using MongoDB instead

All data access goes through `utils/db.js` (`insert`, `find`, `findOne`, `update`, `remove`, `removeWhere`, `count`).
To use MongoDB, re-implement those functions with the official `mongodb` driver; no controller needs to change.
The JSON-file database was chosen so the lab runs anywhere without installing a database server.
