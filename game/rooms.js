'use strict';

/** Rooms, lobby, ready system and all Socket.IO events. */
const crypto = require('crypto');
const C = require('./constants');
const MAP = require('./map');
const { Match } = require('./match');

// No 0/O or 1/I so codes are easy to read out loud.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = new RegExp(`^[${CODE_CHARS}]{5}$`);
const MAX_ROOMS = 500;
// Phones drop the connection when you switch apps (e.g. to send the invite),
// so an empty private room is kept for a while instead of being deleted.
const EMPTY_ROOM_MS = 5 * 60 * 1000;

function cleanName(value) {
  const name = String(typeof value === 'string' ? value : '')
    .replace(/[\p{C}<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...name].slice(0, 12).join('') || `Player${Math.floor(Math.random() * 900 + 100)}`;
}

function attachGame(io) {
  const rooms = new Map();

  function newCode() {
    let code;
    do {
      code = Array.from({ length: 5 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
    } while (rooms.has(code));
    return code;
  }

  function roomState(room) {
    return {
      code: room.code,
      public: room.public,
      state: room.state,
      max: C.MAX_PLAYERS,
      players: [...room.players.values()]
        .sort((a, b) => a.slot - b.slot)
        .map(({ id, name, slot, ready, wins }) => ({ id, name, slot, ready, wins })),
    };
  }

  const broadcastRoom = (room) => io.to(room.code).emit('room', roomState(room));

  function stopLoop(room) {
    clearInterval(room.timer);
    room.timer = null;
  }

  function backToLobby(room) {
    stopLoop(room);
    room.state = 'lobby';
    room.match = null;
    for (const p of room.players.values()) p.ready = false;
  }

  /** Start or cancel the countdown depending on who is ready. */
  function checkReady(room) {
    const players = [...room.players.values()];
    const allReady = players.length >= C.MIN_PLAYERS && players.every((p) => p.ready);
    if (room.state === 'lobby' && allReady) startCountdown(room);
    else if (room.state === 'countdown' && !allReady) {
      stopLoop(room);
      room.state = 'lobby';
      io.to(room.code).emit('countdown', 0);
    }
  }

  function startCountdown(room) {
    room.state = 'countdown';
    let left = C.COUNTDOWN_SECONDS;
    io.to(room.code).emit('countdown', left);
    room.timer = setInterval(() => {
      left -= 1;
      if (left > 0) io.to(room.code).emit('countdown', left);
      else startMatch(room);
    }, 1000);
  }

  function startMatch(room) {
    stopLoop(room);
    room.state = 'playing';
    const roster = [...room.players.values()];
    room.match = new Match(roster);
    broadcastRoom(room);
    io.to(room.code).emit('matchStart', {
      map: MAP,
      config: { playerRadius: C.PLAYER_RADIUS, maxHp: C.MAX_HP, dashCooldown: C.DASH_COOLDOWN },
      players: roster.map(({ id, name, slot }) => ({ id, name, slot })),
      snapshot: room.match.snapshot(),
    });

    let last = process.hrtime.bigint();
    room.timer = setInterval(() => {
      const now = process.hrtime.bigint();
      const dt = Math.min(0.1, Number(now - last) / 1e9);
      last = now;
      try {
        tick(room, dt);
      } catch (error) {
        console.error('Match error in room', room.code, error);
        backToLobby(room);
        broadcastRoom(room);
      }
    }, 1000 / C.TICK_RATE);
  }

  function tick(room, dt) {
    const { match } = room;
    match.step(dt);
    const events = match.drainEvents();
    if (events.length) io.to(room.code).emit('events', events);
    // "volatile": a slow phone skips old positions instead of queueing them.
    io.to(room.code).volatile.emit('state', match.snapshot());

    if (!match.finished) return;
    const winner = match.winner;
    if (winner && room.players.has(winner.id)) room.players.get(winner.id).wins += 1;
    const kos = [...match.players.values()].map((p) => ({ id: p.id, name: p.name, kos: p.kos }));
    backToLobby(room);
    io.to(room.code).emit('matchEnd', { winner, kos });
    broadcastRoom(room);
  }

  function leaveRoom(socket, disconnected = false) {
    const room = rooms.get(socket.data.room);
    socket.data.room = null;
    if (!room) return;
    socket.leave(room.code);
    room.players.delete(socket.id);
    if (room.match) room.match.removePlayer(socket.id);
    if (room.players.size === 0) {
      if (disconnected && !room.public) {
        backToLobby(room);
        room.expiry = setTimeout(() => rooms.delete(room.code), EMPTY_ROOM_MS);
        room.expiry.unref();
      } else {
        stopLoop(room);
        rooms.delete(room.code);
      }
      return;
    }
    io.to(room.code).emit('notice', `${socket.data.name} left the room`);
    checkReady(room);
    broadcastRoom(room);
  }

  function joinRoom(socket, room, name) {
    leaveRoom(socket);
    clearTimeout(room.expiry);
    const used = new Set([...room.players.values()].map((p) => p.slot));
    let slot = 0;
    while (used.has(slot)) slot += 1;
    socket.data.room = room.code;
    socket.data.name = name;
    room.players.set(socket.id, { id: socket.id, name, slot, ready: false, wins: 0 });
    socket.join(room.code);
    checkReady(room); // a new (not ready) player cancels a running countdown
    broadcastRoom(room);
  }

  function createRoom(isPublic) {
    if (rooms.size >= MAX_ROOMS) return null;
    const room = { code: newCode(), public: isPublic, state: 'lobby', players: new Map(), match: null, timer: null };
    rooms.set(room.code, room);
    return room;
  }

  io.on('connection', (socket) => {
    socket.data.room = null;

    // Simple flood protection: at most 120 messages per second per player.
    let windowStart = Date.now();
    let count = 0;
    socket.use((packet, next) => {
      const now = Date.now();
      if (now - windowStart > 1000) {
        windowStart = now;
        count = 0;
      }
      count += 1;
      if (count <= 120) next();
    });

    /** Register an event that replies to the sender through a callback. */
    const request = (event, handler) => {
      socket.on(event, (payload, reply) => {
        if (typeof reply !== 'function') return;
        const result = handler(payload && typeof payload === 'object' ? payload : {});
        if (typeof result === 'string') reply({ ok: false, error: result });
        else reply({ ok: true, id: socket.id, room: roomState(result) });
      });
    };

    const enter = (room, name) => {
      if (!room) return 'The server is full. Please try again soon.';
      joinRoom(socket, room, cleanName(name));
      return room;
    };

    request('quickPlay', ({ name }) => {
      leaveRoom(socket);
      const open = [...rooms.values()].find(
        (r) => r.public && r.state !== 'playing' && r.players.size < C.MAX_PLAYERS,
      );
      return enter(open || createRoom(true), name);
    });

    request('createRoom', ({ name }) => {
      leaveRoom(socket);
      return enter(createRoom(false), name);
    });

    request('joinRoom', ({ name, code }) => {
      const wanted = String(code || '').trim().toUpperCase();
      if (!CODE_PATTERN.test(wanted)) return 'Room codes are 5 letters or numbers.';
      const room = rooms.get(wanted);
      if (!room) return 'Room not found. Check the code and try again.';
      if (room.players.has(socket.id)) return room;
      if (room.players.size >= C.MAX_PLAYERS) return 'That room is full (4 players max).';
      if (room.state === 'playing') return 'A match is in progress. Try again when it ends.';
      return enter(room, name);
    });

    socket.on('leaveRoom', () => leaveRoom(socket));

    socket.on('ready', (ready) => {
      const room = rooms.get(socket.data.room);
      if (!room || room.state === 'playing' || typeof ready !== 'boolean') return;
      room.players.get(socket.id).ready = ready;
      checkReady(room);
      broadcastRoom(room);
    });

    socket.on('input', (input) => {
      const room = rooms.get(socket.data.room);
      if (!room || !room.match || !input) return;
      const { x, y } = input;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      room.match.setInput(socket.id, x, y);
    });

    socket.on('dash', () => {
      const room = rooms.get(socket.data.room);
      if (room && room.match) room.match.dash(socket.id);
    });

    socket.on('disconnect', () => leaveRoom(socket, true));
  });

  return { rooms };
}

/** Options shared by the standalone server and the hosted preview. */
const SOCKET_OPTIONS = { maxHttpBufferSize: 4096, pingInterval: 10000, pingTimeout: 8000 };

module.exports = { attachGame, SOCKET_OPTIONS };
