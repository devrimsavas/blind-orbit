/** All tuning values of the simulation. One unit is one metre. */
export const ARENA_RADIUS = 1000;

export const PLANET_RADIUS = 160;
/** Gravitational acceleration at the planet surface. Falls off with 1/r^2. */
export const PLANET_SURFACE_GRAVITY = 36;

export const SHIP_RADIUS = 6;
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
