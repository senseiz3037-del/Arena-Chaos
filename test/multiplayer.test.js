'use strict';

// Run with:  node --test
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawn } = require('child_process');
const io = require(path.join(__dirname, '..', 'node_modules/socket.io/client-dist/socket.io.js'));
const { Match } = require('../game/match');

const PORT = 3917;
// Set ARENA_URL to test a server that is already running.
const URL = process.env.ARENA_URL || `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clients = [];

async function client() {
  const socket = io(URL, { transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(socket);
  socket.last = {};
  socket.onAny((event, data) => { socket.last[event] = data; });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  return socket;
}
const ask = (s, event, data) => s.timeout(3000).emitWithAck(event, data);

async function waitFor(check, ms = 6000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timed out waiting');
    await sleep(20);
  }
}

test('dash damages, shields block, knockouts decide the winner', () => {
  const match = new Match([{ id: 'a', slot: 0, name: 'A' }, { id: 'b', slot: 1, name: 'B' }]);
  const a = match.players.get('a');
  const b = match.players.get('b');
  const attack = () => {
    Object.assign(a, { x: 500, y: 300, kx: 0, ky: 0, cooldown: 0, dashTime: 0, fx: 1, fy: 0 });
    Object.assign(b, { x: 570, y: 300, kx: 0, ky: 0, invulnerable: 0 });
    match.dash('a');
    for (let i = 0; i < 6; i++) match.step(1 / 30);
  };
  attack();
  assert.strictEqual(b.hp, 75, 'one dash hits exactly once');
  b.shieldTime = 5;
  attack();
  assert.strictEqual(b.hp, 75, 'shield blocks');
  b.shieldTime = 0;
  attack();
  attack();
  attack();
  assert.strictEqual(b.alive, false);
  assert.strictEqual(match.winner.id, 'a');
});

test('every match ends, even if nobody moves', () => {
  const match = new Match([{ id: 'a', slot: 0, name: 'A' }, { id: 'b', slot: 1, name: 'B' }]);
  for (let i = 0; i < 30 * 200 && !match.finished; i++) match.step(1 / 30);
  assert.ok(match.finished);
});

test('real clients over Socket.IO', async (t) => {
  let server;
  if (!process.env.ARENA_URL) {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(PORT) },
    });
    await new Promise((resolve) => server.stdout.once('data', resolve));
  }
  t.after(() => {
    clients.forEach((c) => c.close());
    server?.kill();
  });

  const [a, b, outsider] = [await client(), await client(), await client()];
  const created = await ask(a, 'createRoom', { name: 'Alice' });
  assert.ok(created.ok);
  const { code } = created.room;

  assert.strictEqual((await ask(b, 'joinRoom', { name: 'x', code: '!!' })).ok, false);
  assert.strictEqual((await ask(b, 'joinRoom', null)).ok, false);
  const joined = await ask(b, 'joinRoom', { name: '<b>Bob</b>', code: code.toLowerCase() });
  assert.strictEqual(joined.room.players.length, 2);
  assert.ok(!/[<>]/.test(joined.room.players[1].name));
  const other = await ask(outsider, 'createRoom', { name: 'Eve' });
  assert.notStrictEqual(other.room.code, code);

  a.emit('ready', true);
  b.emit('ready', true);
  await waitFor(() => a.last.matchStart && b.last.matchStart);
  assert.strictEqual((await ask(outsider, 'joinRoom', { code })).ok, false, 'no joining mid-match');

  const find = (s, id) => s.last.state?.players.find((p) => p.id === id);
  await waitFor(() => find(b, a.id));
  const start = find(b, a.id);
  // A cheater sends a huge vector and a fake position.
  a.emit('input', { x: 1000, y: 0, position: { x: 700, y: 700 } });
  await sleep(500);
  const moved = find(b, a.id);
  const distance = moved.x - start.x;
  assert.ok(distance > 40, 'the other player sees the movement');
  assert.ok(distance < 200, 'speed is capped by the server');
  assert.strictEqual(outsider.last.state, undefined, 'rooms are isolated');
  assert.strictEqual(outsider.last.matchStart, undefined);

  b.close();
  await waitFor(() => a.last.matchEnd);
  assert.strictEqual(a.last.matchEnd.winner.id, a.id);
  await waitFor(() => a.last.room.state === 'lobby' && a.last.room.players.length === 1);

  const extras = [await client(), await client(), await client(), await client()];
  const results = [];
  for (const s of extras) results.push((await ask(s, 'joinRoom', { code })).ok);
  assert.deepStrictEqual(results, [true, true, true, false], 'maximum 4 players');

  // The host drops (switched apps on a phone): the invite must still work.
  const host = await client();
  const invite = (await ask(host, 'createRoom', { name: 'Host' })).room.code;
  host.close();
  await sleep(300);
  const friend = await client();
  assert.ok((await ask(friend, 'joinRoom', { code: invite })).ok, 'room survives a dropped host');
  // Leaving on purpose closes the empty room straight away.
  friend.emit('leaveRoom');
  assert.strictEqual((await ask(friend, 'joinRoom', { code: invite })).ok, false);
});
