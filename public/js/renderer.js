// Camera, smoothing between server updates, particles and drawing a frame.
import {
  PALETTE, INK, circle, ellipse, buildBackground,
  drawCharacter, drawLava, drawSaw, drawPickup,
} from './sprites.js';

const INTERPOLATION_MS = 90; // draw slightly in the past so movement is smooth
const lerp = (a, b, k) => a + (b - a) * k;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let ratio = 1;
  let match = null;

  function resize() {
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  window.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);

  function start({ map, players, snapshot, config }, myId) {
    match = {
      map,
      config,
      myId,
      roster: new Map(players.map((p) => [p.id, p])),
      background: buildBackground(map),
      snapshots: [],
      offset: null,
      particles: [],
      texts: [],
      knockouts: [],
      shake: 0,
      camera: null,
      lastFrame: performance.now(),
    };
    push(snapshot);
    resize();
  }

  function push(snapshot) {
    if (!match) return;
    // Estimate the gap between our clock and the server's match clock.
    const gap = performance.now() - snapshot.t;
    match.offset = match.offset === null || gap < match.offset
      ? gap
      : match.offset + (gap - match.offset) * 0.02;
    match.snapshots.push(snapshot);
    if (match.snapshots.length > 30) match.snapshots.shift();
  }

  /** The state to draw right now, blended between two server snapshots. */
  function sample() {
    const list = match.snapshots;
    const time = performance.now() - match.offset - INTERPOLATION_MS;
    let i = list.length - 1;
    while (i > 0 && list[i].t > time) i -= 1;
    const a = list[i];
    const b = list[i + 1] || a;
    const k = b.t > a.t ? Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t))) : 0;
    const before = new Map(a.players.map((p) => [p.id, p]));
    return {
      ...b,
      players: b.players.map((p) => {
        const old = before.get(p.id) || p;
        return {
          ...p,
          x: lerp(old.x, p.x, k),
          y: lerp(old.y, p.y, k),
          moving: Math.hypot(p.x - old.x, p.y - old.y) > 1,
        };
      }),
      saws: b.saws.map((s, n) => ({ ...s, x: lerp(a.saws[n].x, s.x, k), y: lerp(a.saws[n].y, s.y, k) })),
      zone: { ...b.zone, r: lerp(a.zone.r, b.zone.r, k) },
    };
  }

  function burst(x, y, colors, count, speed = 220, size = 7) {
    if (!match) return;
    for (let i = 0; i < count && match.particles.length < 220; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      match.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.4 + Math.random() * 0.5,
        size: size * (0.5 + Math.random()),
        color: colors[i % colors.length],
      });
    }
  }

  function floatText(x, y, text, color) {
    match?.texts.push({ x, y, text, color, life: 0.9 });
  }

  /** Turn server events into visual effects. */
  function effect(event) {
    if (!match) return;
    const color = PALETTE[match.roster.get(event.id)?.slot ?? 0];
    const mine = event.id === match.myId;
    if (event.type === 'hit') {
      burst(event.x, event.y, ['#fff', color.main], 16);
      floatText(event.x, event.y - 40, `-${event.damage}`, '#ff3355');
      if (mine) match.shake = 12;
    } else if (event.type === 'block') {
      burst(event.x, event.y, ['#6ee7ff', '#fff'], 12);
      floatText(event.x, event.y - 40, 'BLOCK!', '#6ee7ff');
    } else if (event.type === 'dash') {
      burst(event.x, event.y + 16, ['#fff', '#e8ffd8'], 8, 110);
    } else if (event.type === 'pickup') {
      burst(event.x, event.y, ['#ffe14d', '#fff', '#ff9ac1'], 18, 180, 6);
      const label = { speed: 'SPEED!', shield: 'SHIELD!', heart: '+HP' }[event.kind];
      floatText(event.x, event.y - 30, label, '#ffe14d');
    } else if (event.type === 'spawn') {
      burst(event.x, event.y, ['#fff', '#ffe14d'], 10, 100, 5);
    } else if (event.type === 'ko') {
      burst(event.x, event.y, [color.main, color.dark, '#fff', '#ffe14d'], 45, 340, 9);
      match.knockouts.push({ x: event.x, y: event.y, slot: match.roster.get(event.id)?.slot ?? 0, age: 0 });
      match.shake = 14;
    }
  }

  function updateCamera(view, me, dt) {
    const { map } = match;
    // Big screens show the whole arena; phones follow your character.
    const desktop = width >= 900 && height >= 600;
    const scale = desktop
      ? Math.min(width / (map.width + 80), height / (map.height + 80))
      : Math.max(0.55, Math.min(1.2, Math.min(width, height) / 620));
    const viewW = width / scale;
    const viewH = height / scale;
    // Knocked-out players watch somebody who is still alive.
    const target = me?.alive ? me : view.players.find((p) => p.alive) || me || { x: map.width / 2, y: map.height / 2 };
    const axis = (value, size, world, before, after) => {
      const min = -before;
      const max = world + after - size;
      if (max < min) return (world - size) / 2 + (after - before) / 2;
      return Math.max(min, Math.min(max, value - size / 2));
    };
    const x = axis(target.x, viewW, map.width, 40, 40);
    // Extra room top and bottom so the HUD and thumbs never hide a corner.
    const y = axis(target.y, viewH, map.height,
      desktop ? 40 : Math.min(90, height * 0.12) / scale,
      desktop ? 40 : Math.min(160, height * 0.18) / scale);
    const k = match.camera ? 1 - Math.exp(-10 * dt) : 1;
    const old = match.camera || { x, y };
    match.camera = { x: lerp(old.x, x, k), y: lerp(old.y, y, k), scale };
    return match.camera;
  }

  function drawPlayer(p, time) {
    const info = match.roster.get(p.id);
    if (!info) return;
    const color = PALETTE[info.slot];
    const mine = p.id === match.myId;

    ctx.save();
    ctx.translate(p.x, p.y);

    if (mine) {
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -time * 30;
      ellipse(ctx, 0, 20, 36, 16, null, '#fff', 4);
      ctx.setLineDash([]);
    }
    if (p.dash) {
      for (let i = 1; i <= 3; i++) {
        ctx.globalAlpha = 0.35 - i * 0.08;
        circle(ctx, -p.fx * i * 20, -p.fy * i * 20, 24 - i * 3, color.main);
      }
      ctx.globalAlpha = 1;
    }
    if (p.speed > 0) {
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 4;
      for (const dy of [-10, 4, 18]) {
        ctx.beginPath();
        ctx.moveTo(-p.fx * 30, dy - p.fy * 30);
        ctx.lineTo(-p.fx * (44 + Math.sin(time * 25 + dy) * 8), dy - p.fy * 48);
        ctx.stroke();
      }
    }

    ctx.save();
    if (p.hurt && Math.floor(time * 14) % 2) ctx.globalAlpha = 0.5;
    drawCharacter(ctx, info.slot, { fx: p.fx, fy: p.fy, time, moving: p.moving, hurt: p.hurt });
    ctx.restore();

    if (p.shield > 0 && (p.shield > 1.5 || Math.floor(time * 8) % 2)) {
      circle(ctx, 0, 0, 38 + Math.sin(time * 7) * 2, 'rgba(110, 231, 255, 0.25)', '#6ee7ff', 4);
    }

    // Name tag and health bar
    ctx.font = '900 16px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.strokeText(info.name, 0, -61);
    ctx.fillStyle = mine ? '#fff' : color.main;
    ctx.fillText(info.name, 0, -61);
    ctx.fillStyle = INK;
    ctx.fillRect(-29, -56, 58, 11);
    const hp = Math.max(0, p.hp / match.config.maxHp);
    ctx.fillStyle = hp > 0.5 ? '#6ee36b' : hp > 0.25 ? '#ffd23f' : '#ff5d5d';
    ctx.fillRect(-26, -53, 52 * hp, 5);
    ctx.restore();
  }

  function drawMinimap(view) {
    const { map } = match;
    const w = 108;
    const s = w / map.width;
    const x = width - w - 10;
    const y = 62;
    ctx.fillStyle = 'rgba(36, 22, 71, 0.65)';
    ctx.fillRect(x, y, w, map.height * s);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, map.height * s);
    ctx.clip();
    if (view.zone.active) circle(ctx, x + view.zone.x * s, y + view.zone.y * s, view.zone.r * s, null, '#ff6ad5', 2);
    for (const l of map.lava) circle(ctx, x + l.x * s, y + l.y * s, l.r * s, '#ff7a1f');
    for (const u of view.pups) circle(ctx, x + u.x * s, y + u.y * s, 2, '#fff');
    for (const p of view.players) {
      const slot = match.roster.get(p.id)?.slot ?? 0;
      if (p.alive) circle(ctx, x + p.x * s, y + p.y * s, p.id === match.myId ? 4.5 : 3.5, PALETTE[slot].main, '#fff', 1.5);
    }
    ctx.restore();
  }

  /** Draw one frame and return the state that was drawn (for the HUD). */
  function draw() {
    if (!match || !width) return null;
    const now = performance.now();
    const dt = Math.min(0.05, (now - match.lastFrame) / 1000);
    match.lastFrame = now;
    const time = now / 1000;
    const view = sample();
    const me = view.players.find((p) => p.id === match.myId);
    const camera = updateCamera(view, me, dt);
    const { map } = match;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#2b1d5c';
    ctx.fillRect(0, 0, width, height);

    const shakeX = (Math.random() - 0.5) * match.shake;
    const shakeY = (Math.random() - 0.5) * match.shake;
    match.shake *= Math.exp(-9 * dt);

    ctx.save();
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.x + shakeX, -camera.y + shakeY);

    ctx.drawImage(match.background, 0, 0);
    for (const l of map.lava) drawLava(ctx, l, time);
    // Arena fence
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.strokeRect(-9, -9, map.width + 18, map.height + 18);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 8;
    ctx.setLineDash([30, 22]);
    ctx.strokeRect(-9, -9, map.width + 18, map.height + 18);
    ctx.setLineDash([]);

    for (const u of view.pups) drawPickup(ctx, u, time);
    for (const s of view.saws) drawSaw(ctx, s, time);
    for (const p of [...view.players].sort((a, b) => a.y - b.y)) {
      if (p.alive) drawPlayer(p, time);
    }

    // Knockout animation: the loser spins, floats up and fades away.
    match.knockouts = match.knockouts.filter((k) => (k.age += dt) < 1.2);
    for (const k of match.knockouts) {
      ctx.save();
      ctx.globalAlpha = 1 - k.age / 1.2;
      ctx.translate(k.x, k.y - k.age * 90);
      ctx.rotate(k.age * 12);
      drawCharacter(ctx, k.slot, { hurt: true });
      ctx.restore();
    }

    match.particles = match.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of match.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      ctx.globalAlpha = Math.min(1, p.life * 2);
      circle(ctx, p.x, p.y, p.size, p.color);
    }
    ctx.globalAlpha = 1;

    // The storm: everything outside the safe circle is tinted.
    if (view.zone.active) {
      ctx.beginPath();
      ctx.rect(-600, -600, map.width + 1200, map.height + 1200);
      ctx.arc(view.zone.x, view.zone.y, Math.max(0, view.zone.r), 0, Math.PI * 2, true);
      ctx.fillStyle = 'rgba(150, 40, 200, 0.42)';
      ctx.fill('evenodd');
      circle(ctx, view.zone.x, view.zone.y, Math.max(0, view.zone.r), null, '#ff6ad5', 6 + Math.sin(time * 8) * 2);
    }

    match.texts = match.texts.filter((t) => (t.life -= dt) > 0);
    ctx.font = '900 24px ui-rounded, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (const t of match.texts) {
      t.y -= 45 * dt;
      ctx.lineWidth = 6;
      ctx.strokeStyle = INK;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();

    drawMinimap(view);
    return view;
  }

  return {
    start,
    push,
    effect,
    draw,
    resize,
    stop: () => { match = null; },
    get roster() { return match?.roster; },
    get config() { return match?.config; },
  };
}
