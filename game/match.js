'use strict';

/**
 * One running match. This is the only place where movement, damage,
 * pickups and winning are decided. Clients just send what they WANT to do.
 */
const C = require('./constants');
const MAP = require('./map');

const POWERUP_TYPES = ['speed', 'shield', 'heart'];
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const round = (v) => Math.round(v * 10) / 10;

/** Push a circle out of an obstacle if they overlap. */
function resolveObstacle(p, radius, o) {
  let nx;
  let ny;
  let overlap;
  if (o.r !== undefined) {
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    const d = Math.hypot(dx, dy) || 0.001;
    overlap = radius + o.r - d;
    nx = dx / d;
    ny = dy / d;
  } else {
    const cx = clamp(p.x, o.x, o.x + o.w);
    const cy = clamp(p.y, o.y, o.y + o.h);
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    if (d > 0) {
      overlap = radius - d;
      nx = dx / d;
      ny = dy / d;
    } else {
      // Centre is inside the box: leave through the nearest side.
      const sides = [
        [p.x - o.x, -1, 0],
        [o.x + o.w - p.x, 1, 0],
        [p.y - o.y, 0, -1],
        [o.y + o.h - p.y, 0, 1],
      ].sort((a, b) => a[0] - b[0]);
      overlap = sides[0][0] + radius;
      nx = sides[0][1];
      ny = sides[0][2];
    }
  }
  if (overlap > 0) {
    p.x += nx * overlap;
    p.y += ny * overlap;
  }
}

class Match {
  /** @param {{id:string, slot:number, name:string}[]} roster */
  constructor(roster) {
    this.elapsed = 0;
    this.over = false; // set once the result is decided
    this.endTimer = 0;
    this.finished = false; // set when the end delay has passed
    this.winner = null;
    this.events = [];
    this.powerups = [];
    this.nextPowerupId = 1;
    this.powerupTimer = 2;
    this.zoneAnnounced = false;
    this.placements = []; // ids in the order they were knocked out

    this.players = new Map();
    for (const r of roster) {
      const spawn = MAP.spawns[r.slot % MAP.spawns.length];
      const dx = MAP.width / 2 - spawn.x;
      const dy = MAP.height / 2 - spawn.y;
      const d = Math.hypot(dx, dy);
      this.players.set(r.id, {
        id: r.id,
        name: r.name,
        x: spawn.x,
        y: spawn.y,
        input: { x: 0, y: 0 },
        fx: dx / d,
        fy: dy / d,
        kx: 0,
        ky: 0,
        hp: C.MAX_HP,
        alive: true,
        dashTime: 0,
        cooldown: 0,
        dashHits: new Set(),
        speedTime: 0,
        shieldTime: 0,
        invulnerable: 0,
        sawCooldown: 0,
        blockCooldown: 0,
        kos: 0,
      });
    }
    this.saws = this.sawPositions();
  }

  setInput(id, x, y) {
    const p = this.players.get(id);
    if (!p) return;
    // Never trust the length of the vector: cap it to 1.
    const len = Math.hypot(x, y);
    const scale = len > 1 ? 1 / len : 1;
    p.input.x = x * scale;
    p.input.y = y * scale;
  }

  dash(id) {
    const p = this.players.get(id);
    if (!p || !p.alive || this.over || p.cooldown > 0) return;
    const len = Math.hypot(p.input.x, p.input.y);
    if (len > 0.15) {
      p.fx = p.input.x / len;
      p.fy = p.input.y / len;
    }
    p.dashTime = C.DASH_TIME;
    p.cooldown = C.DASH_COOLDOWN;
    p.dashHits.clear();
    this.events.push({ type: 'dash', id, x: round(p.x), y: round(p.y) });
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (p && p.alive) this.eliminate(p, null);
    this.checkWinner();
  }

  alivePlayers() {
    return [...this.players.values()].filter((p) => p.alive);
  }

  eliminate(p, attacker) {
    p.alive = false;
    p.hp = 0;
    this.placements.push(p.id);
    if (attacker) attacker.kos += 1;
    this.events.push({
      type: 'ko',
      id: p.id,
      x: round(p.x),
      y: round(p.y),
      name: p.name,
      by: attacker ? attacker.name : null,
    });
  }

  /** Apply a sudden hit (dash or saw). Returns true if it did damage. */
  hit(target, damage, dirX, dirY, attacker) {
    if (target.invulnerable > 0) return false;
    target.kx = dirX * C.KNOCKBACK;
    target.ky = dirY * C.KNOCKBACK;
    target.invulnerable = C.HIT_INVULNERABLE;
    const where = { id: target.id, x: round(target.x), y: round(target.y) };
    if (target.shieldTime > 0) {
      this.events.push({ type: 'block', ...where });
      return false;
    }
    target.hp -= damage;
    this.events.push({ type: 'hit', ...where, damage });
    if (target.hp <= 0) this.eliminate(target, attacker);
    return true;
  }

  /** Continuous damage (lava and storm). */
  drain(p, amount) {
    p.hp -= amount;
    if (p.hp <= 0) this.eliminate(p, null);
  }

  zone() {
    const cx = MAP.width / 2;
    const cy = MAP.height / 2;
    const full = Math.hypot(cx, cy) + 20;
    const t = this.elapsed;
    let r = full;
    if (t > C.MATCH_SECONDS) {
      const k = clamp((t - C.MATCH_SECONDS) / C.ZONE_COLLAPSE_SECONDS, 0, 1);
      r = C.ZONE_END_RADIUS * (1 - k);
    } else if (t > C.ZONE_START) {
      const k = (t - C.ZONE_START) / (C.MATCH_SECONDS - C.ZONE_START);
      r = full + (C.ZONE_END_RADIUS - full) * k;
    }
    return { x: cx, y: cy, r, active: t > C.ZONE_START };
  }

  sawPositions() {
    return MAP.saws.map((s) => {
      const k = (1 - Math.cos((this.elapsed / s.period) * Math.PI * 2)) / 2;
      return { x: s.x1 + (s.x2 - s.x1) * k, y: s.y1 + (s.y2 - s.y1) * k, r: s.r };
    });
  }

  step(dt) {
    if (this.finished) return;
    const sub = dt / C.SUBSTEPS;
    for (let i = 0; i < C.SUBSTEPS; i++) this.substep(sub);
    if (this.over) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finished = true;
    }
  }

  substep(dt) {
    this.elapsed += dt;
    this.saws = this.sawPositions();
    const zone = this.zone();
    if (zone.active && !this.zoneAnnounced) {
      this.zoneAnnounced = true;
      this.events.push({ type: 'zone' });
    }

    const alive = this.alivePlayers();
    for (const p of alive) this.move(p, dt);
    this.separate(alive);

    if (this.over) return; // no more damage once there is a result

    // Dash attacks. All hits are collected first so neither player has priority.
    const attacks = [];
    for (const a of alive) {
      if (a.dashTime <= 0) continue;
      for (const b of alive) {
        if (a === b || a.dashHits.has(b.id)) continue;
        if (Math.hypot(b.x - a.x, b.y - a.y) <= C.PLAYER_RADIUS * 2 + 6) {
          attacks.push([a, b]);
        }
      }
    }
    for (const [a, b] of attacks) {
      a.dashHits.add(b.id);
      if (b.alive) this.hit(b, C.DASH_DAMAGE, a.fx, a.fy, a);
    }

    // Hazards. Damage over time grows during the final collapse.
    const overtime = Math.max(0, this.elapsed - C.MATCH_SECONDS);
    for (const p of alive) {
      if (!p.alive) continue;
      for (const s of this.saws) {
        const dx = p.x - s.x;
        const dy = p.y - s.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d < s.r + C.PLAYER_RADIUS && p.sawCooldown <= 0) {
          p.sawCooldown = 0.8;
          this.hit(p, C.SAW_DAMAGE, dx / d, dy / d, null);
          if (!p.alive) break;
        }
      }
      if (!p.alive) continue;
      const inLava = MAP.lava.some((l) => Math.hypot(p.x - l.x, p.y - l.y) < l.r + 4);
      if (inLava && p.dashTime <= 0) {
        if (p.shieldTime <= 0) this.drain(p, C.LAVA_DPS * dt);
      }
      // The storm ignores shields, so a match can never stall.
      if (p.alive && zone.active && Math.hypot(p.x - zone.x, p.y - zone.y) > zone.r) {
        this.drain(p, (C.ZONE_DPS + overtime * 2) * dt);
      }
    }

    this.updatePowerups(dt, zone);
    this.checkWinner();
  }

  move(p, dt) {
    for (const key of ['dashTime', 'cooldown', 'speedTime', 'shieldTime', 'invulnerable', 'sawCooldown']) {
      p[key] = Math.max(0, p[key] - dt);
    }
    let vx;
    let vy;
    if (p.dashTime > 0) {
      vx = p.fx * C.DASH_SPEED;
      vy = p.fy * C.DASH_SPEED;
    } else {
      const speed = C.PLAYER_SPEED * (p.speedTime > 0 ? C.SPEED_BOOST_MULTIPLIER : 1);
      vx = p.input.x * speed;
      vy = p.input.y * speed;
      const len = Math.hypot(p.input.x, p.input.y);
      if (len > 0.15) {
        p.fx = p.input.x / len;
        p.fy = p.input.y / len;
      }
    }
    p.x += (vx + p.kx) * dt;
    p.y += (vy + p.ky) * dt;
    const friction = Math.exp(-7 * dt);
    p.kx *= friction;
    p.ky *= friction;
    this.collide(p);
  }

  collide(p) {
    const r = C.PLAYER_RADIUS;
    for (const o of MAP.obstacles) resolveObstacle(p, r, o);
    p.x = clamp(p.x, r, MAP.width - r);
    p.y = clamp(p.y, r, MAP.height - r);
  }

  separate(alive) {
    const min = C.PLAYER_RADIUS * 2;
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d >= min) continue;
        const push = (min - d) / 2;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
        this.collide(a);
        this.collide(b);
      }
    }
  }

  updatePowerups(dt, zone) {
    this.powerupTimer -= dt;
    if (this.powerupTimer <= 0) {
      this.powerupTimer =
        C.POWERUP_MIN_DELAY + Math.random() * (C.POWERUP_MAX_DELAY - C.POWERUP_MIN_DELAY);
      if (this.powerups.length < C.POWERUP_MAX) this.spawnPowerup(zone);
    }
    for (const p of this.alivePlayers()) {
      this.powerups = this.powerups.filter((u) => {
        if (Math.hypot(p.x - u.x, p.y - u.y) > C.PLAYER_RADIUS + C.POWERUP_RADIUS) return true;
        if (u.type === 'speed') p.speedTime = C.SPEED_BOOST_TIME;
        if (u.type === 'shield') p.shieldTime = C.SHIELD_TIME;
        if (u.type === 'heart') p.hp = Math.min(C.MAX_HP, p.hp + C.HEAL_AMOUNT);
        this.events.push({ type: 'pickup', kind: u.type, id: p.id, x: u.x, y: u.y });
        return false;
      });
    }
  }

  spawnPowerup(zone) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const x = Math.round(60 + Math.random() * (MAP.width - 120));
      const y = Math.round(60 + Math.random() * (MAP.height - 120));
      const probe = { x, y };
      for (const o of MAP.obstacles) resolveObstacle(probe, C.POWERUP_RADIUS + 12, o);
      if (probe.x !== x || probe.y !== y) continue;
      if (MAP.lava.some((l) => Math.hypot(x - l.x, y - l.y) < l.r + 40)) continue;
      if (zone.active && Math.hypot(x - zone.x, y - zone.y) > zone.r - 30) continue;
      const type = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
      this.powerups.push({ id: this.nextPowerupId++, type, x, y });
      this.events.push({ type: 'spawn', x, y });
      return;
    }
  }

  checkWinner() {
    if (this.over) return;
    const alive = this.alivePlayers();
    if (alive.length > 1) return;
    this.over = true;
    this.endTimer = C.END_DELAY;
    this.winner = alive[0] ? { id: alive[0].id, name: alive[0].name } : null;
  }

  /** Compact state sent to clients many times per second. */
  snapshot() {
    const zone = this.zone();
    return {
      t: Math.round(this.elapsed * 1000),
      time: Math.max(0, Math.ceil(C.MATCH_SECONDS - this.elapsed)),
      zone: { x: zone.x, y: zone.y, r: round(zone.r), active: zone.active },
      saws: this.saws.map((s) => ({ x: round(s.x), y: round(s.y), r: s.r })),
      pups: this.powerups,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        x: round(p.x),
        y: round(p.y),
        fx: Math.round(p.fx * 100) / 100,
        fy: Math.round(p.fy * 100) / 100,
        hp: Math.ceil(p.hp),
        alive: p.alive,
        dash: p.dashTime > 0,
        cd: round(p.cooldown),
        speed: round(p.speedTime),
        shield: round(p.shieldTime),
        hurt: p.invulnerable > 0,
      })),
    };
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }
}

module.exports = { Match };
