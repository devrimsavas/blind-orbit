/** All tuning values of the simulation. One unit is one metre. */
export const ARENA_RADIUS = 1000;

export const PLANET_RADIUS = 160;
/** Gravitational acceleration at the planet surface. Falls off with 1/r^2. */
export const PLANET_SURFACE_GRAVITY = 36;

export const SHIP_RADIUS = 10;
export const THRUST = 55;
export const BRAKE = 75;
export const MAX_SPEED = 200;
/** While thrusting, sideways drift fades at this rate (1/s). Coasting is pure Newton. */
export const DRIFT_ASSIST = 0.45;

/** Maximum turn rates in rad/s. Nobody can exceed them, whatever the input device. */
export const MAX_PITCH_RATE = 1.15;
export const MAX_YAW_RATE = 1.0;
export const MAX_ROLL_RATE = 1.7;
/** Time constant (s) of the ship reaching the requested turn rate. */
export const TURN_RESPONSE = 0.16;

/** Longest physics step (s). Longer frames are split. */
export const MAX_STEP = 1 / 120;

// Combat. The energy prices and torpedo damage follow the 1985 original.
export const MAX_SHIELD = 32;
export const MAX_ENERGY = 32;
export const LOW_SHIELD = 10;
/** Energy per second produced by the reactor. */
export const RECHARGE = 0.4;
/** Units per second moved between shields and energy. */
export const TRANSFER_RATE = 8;

/** Generous on purpose: hitting anything in open 3D space is hard enough. */
export const HIT_RADIUS = 16;

export const TORPEDO_COST = 1;
export const TORPEDO_DAMAGE = 4;
export const TORPEDO_SPEED = 270;
export const TORPEDO_RELOAD = 0.3;
export const TORPEDO_LIMIT = 6;
/** Seconds before a torpedo can hit the ship that fired it. */
export const TORPEDO_ARMING = 0.8;
/** It survives this many crossings and burns out at the wall after that. */
export const TORPEDO_CROSSINGS = 2;
export const TORPEDO_LIFETIME = 24;

/** Many small shots: about 7 a second. */
export const PHASER_COST = 0.35;
export const PHASER_DAMAGE = 1;
export const PHASER_RANGE = 300;
export const PHASER_RELOAD = 0.14;

/** Energy per second. */
export const LOCK_COST = 0.5;
export const CLOAK_COST = 1.6;
export const HYPERSPACE_COST = 8;
export const HYPERSPACE_RELOAD = 4;

/** Hitting the planet always costs this much shield ... */
export const PLANET_HIT = 4;
/** ... plus this much per m/s of speed. */
export const PLANET_DAMAGE = 0.15;
/** Shield lost per second while scraping along or resting on the ground. */
export const PLANET_BURN = 6;
