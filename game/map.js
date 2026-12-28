'use strict';

/**
 * The arena layout. The server is the single source of truth and sends this
 * to every client when a match starts, so what you see is what you collide with.
 */
module.exports = {
  width: 1400,
  height: 900,

  // Solid objects. Circles use x/y/r, boxes use x/y (top-left) plus w/h.
  obstacles: [
    { type: 'tree', x: 300, y: 250, r: 42 },
    { type: 'tree', x: 1100, y: 650, r: 42 },
    { type: 'rock', x: 1100, y: 250, r: 48 },
    { type: 'rock', x: 300, y: 650, r: 48 },
    { type: 'crate', x: 660, y: 190, w: 80, h: 80 },
    { type: 'crate', x: 660, y: 630, w: 80, h: 80 },
    { type: 'wall', x: 430, y: 390, w: 46, h: 120 },
    { type: 'wall', x: 924, y: 390, w: 46, h: 120 },
  ],

  // Hazard: standing in lava drains health.
  lava: [
    { x: 700, y: 450, r: 62 },
    { x: 110, y: 450, r: 50 },
    { x: 1290, y: 450, r: 50 },
  ],

  // Hazard: spinning saws that slide back and forth between two points.
  saws: [
    { x1: 470, y1: 90, x2: 930, y2: 90, r: 30, period: 5 },
    { x1: 930, y1: 810, x2: 470, y2: 810, r: 30, period: 5 },
  ],

  spawns: [
    { x: 120, y: 120 },
    { x: 1280, y: 780 },
    { x: 1280, y: 120 },
    { x: 120, y: 780 },
  ],
};
