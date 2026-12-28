'use strict';

/** All balance numbers live here, so the game is easy to tweak. */
module.exports = {
  MAX_PLAYERS: 4,
  MIN_PLAYERS: 2,
  TICK_RATE: 30, // server updates per second
  SUBSTEPS: 2, // physics steps per update (stops fast dashes passing through)
  COUNTDOWN_SECONDS: 3,

  PLAYER_RADIUS: 24,
  PLAYER_SPEED: 250, // world units per second
  MAX_HP: 100,

  DASH_SPEED: 820,
  DASH_TIME: 0.2,
  DASH_COOLDOWN: 1.1,
  DASH_DAMAGE: 25,
  KNOCKBACK: 560,
  HIT_INVULNERABLE: 0.6,

  SPEED_BOOST_MULTIPLIER: 1.5,
  SPEED_BOOST_TIME: 6,
  SHIELD_TIME: 6,
  HEAL_AMOUNT: 35,
  POWERUP_RADIUS: 20,
  POWERUP_MAX: 4,
  POWERUP_MIN_DELAY: 3,
  POWERUP_MAX_DELAY: 5.5,

  LAVA_DPS: 20,
  SAW_DAMAGE: 20,

  MATCH_SECONDS: 120, // the on-screen timer
  ZONE_START: 50, // the storm starts shrinking after this many seconds
  ZONE_END_RADIUS: 130, // storm radius when the timer reaches zero
  ZONE_COLLAPSE_SECONDS: 15, // after the timer, the storm closes completely
  ZONE_DPS: 9,
  END_DELAY: 1.3, // pause after the last knockout so everyone sees it
};
