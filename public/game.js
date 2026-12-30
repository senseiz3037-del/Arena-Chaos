// CHAOS ARENA client: menus, networking and the game loop.
// The server decides everything important; this file only sends input and draws.
import { playSound, unlockAudio, toggle, settings } from './js/audio.js';
import { createInput } from './js/input.js';
import { createRenderer } from './js/renderer.js';
import { PALETTE, drawCharacter } from './js/sprites.js';

const $ = (id) => document.getElementById(id);
const ui = {};
for (const element of document.querySelectorAll('[id]')) ui[element.id] = element;

const socket = window.io ? window.io({ reconnectionDelayMax: 3000 }) : null;
const renderer = createRenderer(ui.arena);

let screen = 'menu';
let room = null;
let myId = null;
let lastSent = { x: 0, y: 0, at: 0 };
let lastView = null;
let rejoinCode = null; // room to return to after a dropped connection
let invitedCode = null; // room code from an invite link
let selectedSlot = 0;
let pendingRoomAction = null;
/* ---------- Small helpers ---------- */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text; // textContent: names can't inject HTML
  return node;
}

  function showScreen(name) {
  screen = name;
  for (const id of ['menu', 'characterSelect', 'lobby', 'game']) {
    ui[id].classList.toggle('hidden', id !== name);
  }
  ui.leaveGameBtn.classList.toggle('hidden', name !== 'game');
  if (name !== 'game') input.reset();
  if (name === 'game') renderer.resize();
}

let toastTimer;
function toast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2600);
}

let bannerTimer;
function banner(message) {
  ui.banner.textContent = message;
  ui.banner.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => ui.banner.classList.remove('show'), 2200);
}

function showCountdown(value) {
  ui.countdown.classList.toggle('hidden', !value);
  if (value) ui.countdown.replaceChildren(el('span', '', value));
}

/* ---------- Joining rooms ---------- */
function nickname() {
  const name = ui.nameInput.value.trim();
  try { localStorage.setItem('arena-name', name); } catch { /* private mode */ }
  return name;
}

function setBusy(busy) {
  for (const button of document.querySelectorAll('.net')) button.disabled = busy || !socket?.connected;
}

function enterRoom(event, extra = {}) {
  ui.menuError.textContent = '';
  if (!socket?.connected) {
    ui.menuError.textContent = 'Not connected yet. Please wait a moment.';
    return;
  }
  setBusy(true);
  socket.timeout(6000).emit(event, { name: nickname(), ...extra }, (timeout, response) => {
    setBusy(false);
    if (timeout) ui.menuError.textContent = 'The server did not answer. Please try again.';
    else if (!response.ok) ui.menuError.textContent = response.error;
    else {
      myId = response.id;
      document.activeElement?.blur();
      showScreen('lobby');
      renderLobby(response.room);
    }
  });
}
function openCharacterSelect(event, extra = {}) {
  pendingRoomAction = { event, extra };
  ui.characterError.textContent = '';
  showScreen('characterSelect');
}


function selectCharacter(slot) {
  selectedSlot = slot;

  document.querySelectorAll('.character-card').forEach((card) => {
    card.classList.toggle('selected', Number(card.dataset.slot) === slot);
  });
}

document.querySelectorAll('.character-card').forEach((card) => {
  const slot = Number(card.dataset.slot);
  const canvas = card.querySelector('.character-preview');
  const ctx = canvas.getContext('2d');

  ctx.save();
  ctx.translate(60, 65);
  ctx.scale(0.8, 0.8);
  drawCharacter(ctx, slot, { fx: 0, fy: 1, time: 0 });
  ctx.restore();

  card.addEventListener('click', () => selectCharacter(slot));
});

function join() {
  const code = ui.codeInput.value.trim().toUpperCase();

  if (code.length !== 5) {
    ui.menuError.textContent = 'Enter the 5-character room code.';
    return;
  }

  ui.menuError.textContent = '';
  openCharacterSelect('joinRoom', { code });
}

function leaveRoom() {
  socket?.emit('leaveRoom');
  resetToMenu();
}

function resetToMenu() {
  room = null;
  renderer.stop();
  showCountdown(0);
  ui.results.classList.add('hidden');
  showScreen('menu');
}

/* ---------- Inviting friends ---------- */
/** Can somebody else open the address this page was loaded from? */
function linkType() {
  const host = location.hostname;
  if (/(^|\.)(e2b\.app|e2b\.dev|arena\.site|arena\.ai)$/.test(host) || !host) return 'preview';
  if (host === 'localhost' || host === '[::1]' || host.startsWith('127.')) return 'local';
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host.endsWith('.local')) return 'wifi';
  return 'public';
}

const SHARE_NOTES = {
  preview: '⚠️ This is a private preview. Friends cannot open it. Put the game online first (see README.md).',
  local: '⚠️ "localhost" only works on this computer. Use the Wi-Fi address or put the game online.',
  wifi: 'This link only works for friends on the same Wi-Fi.',
  public: '',
};
const canInvite = () => ['wifi', 'public'].includes(linkType());

function renderLobby(state) {
  room = state;
  ui.inviteBtn.textContent = canInvite() ? '🔗 Copy invite link' : '📋 Copy room code';
  ui.shareNote.textContent = SHARE_NOTES[linkType()];
  ui.roomCode.textContent = state.code;
  ui.roomKind.textContent = state.public
    ? 'Public room – anyone pressing PLAY can join'
    : 'Private room – share this code';
  ui.playerCount.textContent = `Players: ${state.players.length} / ${state.max}`;

  const items = state.players.map((p) => {
    const item = el('li');
    const dot = el('span', 'dot');
    dot.style.background = PALETTE[p.slot].main;
    item.append(
      dot,
      el('span', 'who', p.id === myId ? `${p.name} (you)` : p.name),
      el('span', 'tag', `🏆 ${p.wins}`),
      el('span', 'tag', p.ready ? '✅ Ready' : '⏳ Waiting'),
    );
    return item;
  });
  for (let i = items.length; i < state.max; i++) items.push(el('li', 'empty', 'Open slot…'));
  ui.playerList.replaceChildren(...items);

  const me = state.players.find((p) => p.id === myId);
  ui.readyBtn.textContent = me?.ready ? '✖ Not ready' : "✔ I'm Ready!";
  ui.readyBtn.className = `btn big ${me?.ready ? 'yellow' : 'green'}`;
  ui.lobbyHint.textContent = state.players.length < 2
    ? 'Waiting for at least one more player…'
    : 'The match starts when everyone is ready.';
}

/* ---------- Match HUD ---------- */
let hudKey = '';
function updateHud(view) {
  const roster = renderer.roster;
  const key = view.players.map((p) => `${p.id}${p.hp}${p.alive}`).join();
  if (key !== hudKey) {
    hudKey = key;
    ui.hudPlayers.replaceChildren(...view.players.map((p) => {
      const info = roster.get(p.id);
      const item = el('li', p.alive ? '' : 'out');
      const bar = el('div', 'bar');
      const fill = el('i');
      fill.style.width = `${p.hp}%`;
      fill.style.background = PALETTE[info.slot].main;
      bar.append(fill);
      item.append(el('span', 'name', p.id === myId ? `★ ${info.name}` : info.name), bar);
      return item;
    }));
  }

  const sudden = view.time <= 0;
  const text = sudden ? 'SUDDEN DEATH' : `${Math.floor(view.time / 60)}:${String(view.time % 60).padStart(2, '0')}`;
  if (ui.timer.textContent !== text) ui.timer.textContent = text;
  ui.timer.classList.toggle('danger', sudden);

  const me = view.players.find((p) => p.id === myId);
  ui.dashBtn.disabled = !me?.alive;
  ui.dashBtn.style.setProperty('--ready', me ? String(1 - Math.min(1, me.cd / renderer.config.dashCooldown)) : '1');
}

function showResults({ winner, kos }) {
  showCountdown(0);
  ui.resultTitle.textContent = !winner ? "It's a draw!" : winner.id === myId ? 'YOU WIN!' : `${winner.name} wins!`;
  ui.resultSub.textContent = winner ? 'Last one standing in the arena.' : 'Nobody survived the chaos.';
  ui.resultList.replaceChildren(...[...kos].sort((a, b) => b.kos - a.kos).map((p) => {
    const item = el('li');
    item.append(el('span', 'who', p.name), el('span', 'tag', `💥 ${p.kos} KO${p.kos === 1 ? '' : 's'}`));
    return item;
  }));
  ui.results.classList.remove('hidden');
  input.reset();
  playSound(winner?.id === myId ? 'win' : 'ko');
}

/* ---------- Input ---------- */
const input = createInput({
  joystick: ui.joystick,
  knob: ui.joyKnob,
  dashButton: ui.dashBtn,
  isActive: () => screen === 'game' && ui.results.classList.contains('hidden'),
  onDash: () => {
    if (!socket?.connected) return;
    sendInput(true); // make sure the server knows the newest direction first
    socket.emit('dash');
  },
});

function sendInput(force = false) {
  const { x, y } = input.read();
  const now = performance.now();
  const changed = Math.hypot(x - lastSent.x, y - lastSent.y) > 0.04 || (!x && !y && (lastSent.x || lastSent.y));
  if (force || (changed && now - lastSent.at > 33) || now - lastSent.at > 250) {
    lastSent = { x, y, at: now };
    socket.emit('input', { x, y });
  }
}

/* ---------- Server messages ---------- */
if (socket) {
  socket.on('connect', () => {
    ui.netStatus.classList.add('hidden');
    setBusy(false);
    if (rejoinCode) {
      const code = rejoinCode;
      rejoinCode = null;
      ui.codeInput.value = code; // still there if rejoining fails
      enterRoom('joinRoom', { code });
    }
  });

  const lost = () => {
    ui.netStatus.textContent = 'Connection lost. Reconnecting…';
    ui.netStatus.classList.remove('hidden');
    if (room) {
      rejoinCode = room.code;
      resetToMenu(); // the server has already removed us, so send nothing
      ui.menuError.textContent = 'Connection lost. You will rejoin your room automatically.';
    }
    setBusy(false);
  };
  socket.on('disconnect', lost);
  socket.on('connect_error', lost);

  socket.on('room', (state) => {
    if (room && state.code === room.code) renderLobby(state);
  });
  socket.on('notice', toast);
  socket.on('countdown', (value) => {
    if (!room) return;
    showCountdown(value);
    if (value) playSound('count');
  });
  socket.on('matchStart', (data) => {
    if (!room) return;
    showCountdown(0);
    ui.results.classList.add('hidden');
    showScreen('game');
    hudKey = '';
    lastView = null;
    renderer.start(data, myId);
    banner('FIGHT!');
    playSound('go');
  });
  socket.on('state', (snapshot) => renderer.push(snapshot));
  socket.on('events', (events) => {
    if (screen !== 'game') return;
    for (const event of events) {
      renderer.effect(event);
      if (event.type === 'zone') {
        banner('🌪️ The storm is closing in!');
        playSound('zone');
      } else {
        playSound(event.type);
      }
      if (event.type === 'ko') {
        if (event.id === myId) banner("You're out! Spectating…");
        else banner(event.by ? `${event.by} knocked out ${event.name}!` : `${event.name} is out!`);
        if (event.id === myId) navigator.vibrate?.(200);
      }
      if (event.type === 'hit' && event.id === myId) navigator.vibrate?.(60);
    }
  });
  socket.on('matchEnd', (result) => {
    if (room) showResults(result);
  });
} else {
  ui.netStatus.textContent = 'Could not load the game server library. Is the server running?';
}

ui.confirmCharacterBtn.addEventListener('click', () => {
  if (!pendingRoomAction) return;

  const action = pendingRoomAction;
  pendingRoomAction = null;

  enterRoom(action.event, {
    ...action.extra,
    slot: selectedSlot,
  });
});

ui.backCharacterBtn.addEventListener('click', () => {
  pendingRoomAction = null;
  showScreen('menu');
});

/* ---------- Buttons ---------- */
function setInvite(code) {
  invitedCode = code;
  ui.playBtn.textContent = code ? `▶ JOIN ROOM ${code}` : '▶ PLAY';
}

ui.playBtn.addEventListener('click', () => {
  if (!invitedCode) {
    openCharacterSelect('quickPlay');
    return;
  }

  join();
  setInvite(null);
});

ui.createBtn.addEventListener('click', () => {
  ui.menuError.textContent = '';
  openCharacterSelect('createRoom');
});

ui.joinBtn.addEventListener('click', join);

ui.codeInput.addEventListener('input', () => {
  ui.codeInput.value = ui.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});
ui.codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && join());
ui.helpBtn.addEventListener('click', () => ui.help.classList.remove('hidden'));
ui.helpClose.addEventListener('click', () => ui.help.classList.add('hidden'));
ui.leaveBtn.addEventListener('click', leaveRoom);
ui.leaveGameBtn.addEventListener('click', () => {
  if (!ui.results.classList.contains('hidden') || window.confirm('Leave this match?')) leaveRoom();
});
ui.readyBtn.addEventListener('click', () => {
  const me = room?.players.find((p) => p.id === myId);
  if (me) socket.emit('ready', !me.ready);
});
ui.againBtn.addEventListener('click', () => {
  ui.results.classList.add('hidden');
  renderer.stop();
  showScreen('lobby');
});
ui.inviteBtn.addEventListener('click', async () => {
  const link = `${location.origin}/?room=${room.code}`;
  const text = canInvite() ? link : room.code;
  try {
    if (canInvite() && navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: 'CHAOS ARENA', text: `Join my room ${room.code}!`, url: link });
    } else {
      await navigator.clipboard.writeText(text);
      toast(canInvite() ? 'Invite link copied!' : 'Room code copied!');
    }
  } catch (error) {
    // Clipboard is blocked on plain http (e.g. Wi-Fi testing): show the text instead.
    if (error?.name !== 'AbortError') window.prompt('Copy this:', text);
  }
});

ui.musicBtn.classList.toggle('off', !settings.music);
ui.sfxBtn.classList.toggle('off', !settings.sfx);
ui.musicBtn.addEventListener('click', () => ui.musicBtn.classList.toggle('off', !toggle('music')));
ui.sfxBtn.addEventListener('click', () => ui.sfxBtn.classList.toggle('off', !toggle('sfx')));
document.addEventListener('pointerdown', unlockAudio);
document.addEventListener('keydown', unlockAudio);
document.addEventListener('click', (e) => {
  if (e.target.closest('.btn, .tool')) playSound('click');
});

/* ---------- Start up ---------- */
try { ui.nameInput.value = localStorage.getItem('arena-name') || ''; } catch { /* private mode */ }
const invited = new URLSearchParams(location.search).get('room');
if (invited) {
  const code = invited.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  ui.codeInput.value = code;
  if (code.length === 5) {
    setInvite(code);
    toast('You are invited! Type a nickname and tap Join.');
  }
}
setBusy(false);
if (socket?.connected) ui.netStatus.classList.add('hidden');

const mascots = $('mascots').getContext('2d');

function frame(now) {
  if (screen === 'menu') {
    mascots.clearRect(0, 0, 640, 150);
    for (let slot = 0; slot < 4; slot++) {
      const time = now / 1000 + slot * 0.35;
      mascots.save();
      mascots.translate(100 + slot * 146, 100 - Math.abs(Math.sin(time * 2.5)) * 16);
      mascots.scale(1.45, 1.45);
      drawCharacter(mascots, slot, { fx: Math.sin(time), fy: 0.6, time });
      mascots.restore();
    }
  } else if (screen === 'game') {
    lastView = renderer.draw() || lastView;
    if (lastView) updateHud(lastView);
    if (socket?.connected && ui.results.classList.contains('hidden')) sendInput();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
