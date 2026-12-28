'use strict';

/**
 * Lets the same multiplayer game run inside a Next.js server (used by the
 * hosted preview). You do not need this when you run "node server.js".
 *
 * It takes over only the "/socket.io/" URLs of Node's HTTP server and leaves
 * every other request for Next.js.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { Server: Engine } = require('engine.io');
const { attachGame, SOCKET_OPTIONS } = require('./rooms');

function installPreviewSocket() {
  if (globalThis.__chaosArenaInstalled) return;
  globalThis.__chaosArenaInstalled = true;

  const io = new Server(SOCKET_OPTIONS);
  const engine = new Engine(SOCKET_OPTIONS);
  io.bind(engine);
  attachGame(io);

  const originalEmit = http.Server.prototype.emit;
  http.Server.prototype.emit = function emit(event, ...args) {
    if (event === 'request' || event === 'upgrade') {
      const [req, res, head] = args;
      if (req.url && req.url.startsWith('/socket.io/')) {
        if (event === 'upgrade') {
          engine.handleUpgrade(req, res, head);
        } else if (req.url.startsWith('/socket.io/socket.io.js')) {
          const file = path.join(process.cwd(), 'node_modules/socket.io/client-dist/socket.io.min.js');
          res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
          fs.createReadStream(file).pipe(res);
        } else {
          engine.handleRequest(req, res);
        }
        return true;
      }
    }
    return originalEmit.call(this, event, ...args);
  };
}

module.exports = { installPreviewSocket };
