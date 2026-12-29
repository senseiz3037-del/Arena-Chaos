// Original cartoon characters and objects, drawn entirely with Canvas.

  export const PALETTE = [
  { main: '#ff3b45', dark: '#a91528', name: 'Blaze' },
  { main: '#328bff', dark: '#174a9e', name: 'Titan' },
  { main: '#a45bff', dark: '#5725a8', name: 'Phantom' },
  { main: '#35e078', dark: '#128044', name: 'Volt' },
];

export const INK = '#241647';
const TAU = Math.PI * 2;

export function circle(ctx, x, y, r, fill, stroke, width = 4) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.stroke(); }
}

export function ellipse(ctx, x, y, rx, ry, fill, stroke, width = 4) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.stroke(); }
}

function triangle(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  ctx.lineTo(points[2], points[3]);
  ctx.lineTo(points[4], points[5]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/** Each slot gets its own silhouette: cat, frog, bunny and little monster. */
function drawHeadgear(ctx, slot, color) {
  if (slot === 0) {
    // BLAZE: Ninja headband
    ctx.fillStyle = '#a91528';
    ctx.fillRect(-21, -20, 42, 8);

    triangle(ctx, [-18, -16, -34, -24, -25, -9], '#ff3b45');
    triangle(ctx, [18, -16, 34, -24, 25, -9], '#ff3b45');

    circle(ctx, 0, -16, 4, '#ffe14d');
  } else if (slot === 1) {
    // TITAN: Heavy armour helmet
    ellipse(ctx, 0, -18, 25, 15, '#174a9e', INK, 4);
    ellipse(ctx, 0, -17, 18, 8, '#8deaff', INK, 3);

    ctx.fillStyle = '#174a9e';
    ctx.fillRect(-25, -10, 8, 15);
    ctx.fillRect(17, -10, 8, 15);
  } else if (slot === 2) {
    // PHANTOM: Mysterious hood
    ctx.beginPath();
    ctx.moveTo(-24, -5);
    ctx.quadraticCurveTo(-32, -38, 0, -39);
    ctx.quadraticCurveTo(32, -38, 24, -5);
    ctx.lineTo(15, -19);
    ctx.lineTo(-15, -19);
    ctx.closePath();
    ctx.fillStyle = '#5725a8';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    circle(ctx, -9, -16, 3, '#d8b5ff');
    circle(ctx, 9, -16, 3, '#d8b5ff');
  } else {
    // VOLT: Electric antennae
    ctx.strokeStyle = '#128044';
    ctx.lineWidth = 5;

    ctx.beginPath();
    ctx.moveTo(-10, -18);
    ctx.lineTo(-17, -32);
    ctx.moveTo(10, -18);
    ctx.lineTo(17, -32);
    ctx.stroke();

    circle(ctx, -17, -33, 6, '#ffe14d', INK, 2);
    circle(ctx, 17, -33, 6, '#ffe14d', INK, 2);

    triangle(ctx, [-7, -29, 0, -40, 7, -29], '#35e078');
  }
}

/** Draw a character centred on (0, 0). The body radius is 24.*/
export function drawCharacter(ctx, slot, { fx = 0, fy = 1, time = 0, moving = false, hurt = false } = {}) {
  const color = PALETTE[slot % PALETTE.length];
  const bounce = moving ? Math.abs(Math.sin(time * 12)) * 4 : Math.sin(time * 3) * 1.5;

  ellipse(ctx, 0, 22, 23, 8, '#0003');

  const step = moving ? Math.sin(time * 12) * 5 : 0;
  ellipse(ctx, -11, 21 + Math.min(0, step), 9, 6, color.dark, INK, 3);
  ellipse(ctx, 11, 21 + Math.min(0, -step), 9, 6, color.dark, INK, 3);

  ctx.save();
  ctx.translate(0, -bounce);

  drawHeadgear(ctx, slot, color);
  circle(ctx, 0, 0, 24, color.main, INK);

  // Unique character body details
  if (slot === 0) {
    // BLAZE: Ninja scarf and chest emblem
    ctx.fillStyle = '#a91528';
    ctx.beginPath();
    ctx.moveTo(-18, 10);
    ctx.lineTo(18, 10);
    ctx.lineTo(13, 19);
    ctx.lineTo(-13, 19);
    ctx.closePath();
    ctx.fill();

    triangle(ctx, [-5, -5, 5, -5, 0, 7], '#ffe14d');
  } else if (slot === 1) {
    // TITAN: Armoured chest plate
    ellipse(ctx, 0, 7, 17, 11, '#174a9e', INK, 3);
    circle(ctx, 0, 7, 6, '#8deaff', INK, 2);
    circle(ctx, -19, 2, 5, '#8deaff', INK, 2);
    circle(ctx, 19, 2, 5, '#8deaff', INK, 2);
  } else if (slot === 2) {
    // PHANTOM: Mysterious cloak
    triangle(ctx, [-17, 5, 17, 5, 0, 25], '#5725a8');
    circle(ctx, 0, 12, 5, '#d8b5ff');
  } else {
    // VOLT: Electric chest emblem
    triangle(ctx, [-3, -13, 9, 0, 1, 1], '#ffe14d');
    triangle(ctx, [1, 0, -9, 14, 3, 7], '#ffe14d');
    circle(ctx, -19, 8, 4, '#ffe14d');
    circle(ctx, 19, 8, 4, '#ffe14d');
  }

  ellipse(ctx, -9, -13, 8, 4, '#ffffff66');
  ellipse(ctx, 0, 12, 13, 8, '#ffffff55');

  const lookX = fx * 7;
  const lookY = fy * 5 - 3;

  for (const s of [-1, 1]) {
    const ex = lookX + s * 8;

    if (hurt) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ex - 4, lookY - 4);
      ctx.lineTo(ex + 4, lookY + 4);
      ctx.moveTo(ex + 4, lookY - 4);
      ctx.lineTo(ex - 4, lookY + 4);
      ctx.stroke();
    } else {
      ellipse(ctx, ex, lookY, 6, 7.5, '#fff', INK, 2);
      circle(ctx, ex + fx * 2.5, lookY + fy * 3, 3.2, INK);
    }
  }

  ctx.beginPath();
  if (hurt) ctx.arc(lookX, lookY + 15, 4, 0, TAU);
  else ctx.arc(lookX, lookY + 9, 6, 0.15, Math.PI - 0.15);

  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.restore();
}

const PICKUPS = {
  speed: { color: '#ffe14d', icon: '⚡' },
  shield: { color: '#6ee7ff', icon: '🛡️' },
  heart: { color: '#ff9ac1', icon: '❤️' },
};

export function drawPickup(ctx, pickup, time) {
  const style = PICKUPS[pickup.type];
  const float = Math.sin(time * 4 + pickup.id) * 4;
  ellipse(ctx, pickup.x, pickup.y + 18, 16, 5, '#0003');
  ctx.globalAlpha = 0.35;
  circle(ctx, pickup.x, pickup.y + float, 27 + Math.sin(time * 6) * 3, style.color);
  ctx.globalAlpha = 1;
  circle(ctx, pickup.x, pickup.y + float, 20, style.color, INK);
  ctx.font = '21px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.fillText(style.icon, pickup.x, pickup.y + float + 1);
}

export function drawSaw(ctx, saw, time) {
  ellipse(ctx, saw.x, saw.y + 10, saw.r, saw.r * 0.7, '#0003');
  ctx.save();
  ctx.translate(saw.x, saw.y);
  ctx.rotate(time * 9);
  ctx.beginPath();
  const teeth = 10;
  for (let i = 0; i < teeth * 2; i++) {
    const r = i % 2 ? saw.r * 0.75 : saw.r + 5;
    const a = (i / (teeth * 2)) * TAU;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#e4e9f2';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  circle(ctx, 0, 0, 10, '#ff5d6c', INK, 3);
  circle(ctx, 4, 0, 2, '#fff');
  ctx.restore();
}

export function drawLava(ctx, pool, time) {
  circle(ctx, pool.x, pool.y, pool.r + 8, '#5a3b32', INK);
  circle(ctx, pool.x, pool.y, pool.r, '#ff6b1f');
  circle(ctx, pool.x, pool.y, pool.r * 0.65 + Math.sin(time * 2) * 3, '#ff9a1f');
  for (let i = 0; i < 4; i++) {
    const phase = (time * 0.7 + i / 4) % 1;
    const a = i * 2.3 + pool.x;
    circle(ctx, pool.x + Math.cos(a) * pool.r * 0.5, pool.y + Math.sin(a) * pool.r * 0.5,
      3 + phase * 8, `rgba(255, 235, 100, ${1 - phase})`);
  }
}

function drawObstacle(ctx, o) {
  if (o.type === 'tree') {
    ellipse(ctx, o.x + 8, o.y + 14, o.r + 6, o.r, '#0003');
    circle(ctx, o.x, o.y, o.r, '#2f9e57', INK, 5);
    circle(ctx, o.x - 10, o.y - 10, o.r * 0.55, '#47c46b');
    circle(ctx, o.x + 13, o.y + 9, o.r * 0.3, '#47c46b');
    for (const [dx, dy] of [[-16, 8], [8, -20], [20, -2]]) circle(ctx, o.x + dx, o.y + dy, 6, '#ff5d6c', INK, 2);
  } else if (o.type === 'rock') {
    ellipse(ctx, o.x + 8, o.y + 12, o.r + 4, o.r - 4, '#0003');
    circle(ctx, o.x, o.y, o.r, '#9aa3bd', INK, 5);
    ellipse(ctx, o.x - 12, o.y - 14, 20, 12, '#c3cade');
    ellipse(ctx, o.x + 15, o.y + 14, 12, 8, '#7d86a3');
  } else {
    const crate = o.type === 'crate';
    ctx.fillStyle = '#0003';
    ctx.fillRect(o.x + 8, o.y + 10, o.w, o.h);
    ctx.fillStyle = crate ? '#d99545' : '#8d74c9';
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (crate) {
      ctx.rect(o.x + 10, o.y + 10, o.w - 20, o.h - 20);
      ctx.moveTo(o.x + 10, o.y + 10);
      ctx.lineTo(o.x + o.w - 10, o.y + o.h - 10);
    } else {
      for (let y = o.y + 30; y < o.y + o.h; y += 30) {
        ctx.moveTo(o.x, y);
        ctx.lineTo(o.x + o.w, y);
      }
    }
    ctx.stroke();
  }
}

/** Paint the things that never move onto one off-screen canvas (fast on phones). */
export function buildBackground(map) {
  const canvas = document.createElement('canvas');
  canvas.width = map.width;
  canvas.height = map.height;
  const ctx = canvas.getContext('2d');

  const tile = 100;
  for (let y = 0; y < map.height; y += tile) {
    for (let x = 0; x < map.width; x += tile) {
      ctx.fillStyle = (x / tile + y / tile) % 2 ? '#7ed957' : '#8ce466';
      ctx.fillRect(x, y, tile, tile);
    }
  }

  // Seeded random numbers: every player sees the same decorations.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // Centre ring
  ctx.globalAlpha = 0.45;
  circle(ctx, map.width / 2, map.height / 2, 150, null, '#fff', 12);
  ctx.globalAlpha = 1;

  for (let i = 0; i < 150; i++) {
    const x = 20 + random() * (map.width - 40);
    const y = 20 + random() * (map.height - 40);
    const kind = random();
    if (kind < 0.55) {
      ctx.strokeStyle = '#4fae3c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 7, y - 6); ctx.lineTo(x - 2, y + 4);
      ctx.moveTo(x, y - 10); ctx.lineTo(x, y + 4);
      ctx.moveTo(x + 7, y - 6); ctx.lineTo(x + 2, y + 4);
      ctx.stroke();
    } else if (kind < 0.82) {
      const petal = ['#fff', '#ffb3d1', '#ffe766', '#c9b6ff'][Math.floor(random() * 4)];
      for (let p = 0; p < 5; p++) {
        circle(ctx, x + Math.cos((p / 5) * TAU) * 5, y + Math.sin((p / 5) * TAU) * 5, 4, petal);
      }
      circle(ctx, x, y, 3, '#ff9a1f');
    } else if (kind < 0.93) {
      ellipse(ctx, x, y, 9, 6, '#c9d0c0', '#6d8a62', 2);
    } else {
      ctx.fillStyle = '#fff3d6';
      ctx.fillRect(x - 3, y, 6, 9);
      ellipse(ctx, x, y, 11, 8, '#ff5d6c', INK, 2);
      circle(ctx, x - 4, y - 2, 2, '#fff');
      circle(ctx, x + 4, y + 1, 2, '#fff');
    }
  }

  for (const o of map.obstacles) drawObstacle(ctx, o);
  return canvas;
}
