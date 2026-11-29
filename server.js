/** Entry point: HTTP server + Socket.IO. */
const http = require('http');
const { Server } = require('socket.io');
const config = require('./config/env');
const app = require('./app');
const initChat = require('./sockets/chat');

const server = http.createServer(app);
const io = new Server(server, config.corsOrigin ? { cors: { origin: config.corsOrigin } } : {});
initChat(io);

server.listen(config.port, () => {
  console.log(`Secure Connect running at http://localhost:${config.port}`);
  console.log('  REST API : /api/auth, /api/notes, /api/protected, /api/admin');
  console.log('  Chat     : Socket.IO (JWT required)');
});

function shutdown() {
  console.log('\nShutting down...');
  io.close();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
