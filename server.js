'use strict';

/**
 * CHAOS ARENA server.
 * Run with:  node server.js   then open http://localhost:3000
 */
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { attachGame, SOCKET_OPTIONS } = require('./game/rooms');

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.get('/api/health', (req, res) => res.json({ ok: true }));

const server = http.createServer(app);
// Socket.IO also serves the browser library at /socket.io/socket.io.js
attachGame(new Server(server, SOCKET_OPTIONS));

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Try:  PORT=3001 node server.js`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  CHAOS ARENA is running!');
  console.log(`  This computer:        http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(`  Phones on your Wi-Fi: http://${net.address}:${PORT}`);
      }
    }
  }
  console.log('');
});
