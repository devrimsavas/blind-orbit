import { Quaternion, Vector3 } from "three";
import { wrapPosition } from "./arena";
import type { ShipCommand } from "./command";
import {
  BRAKE,
  DRIFT_ASSIST,
  MAX_PITCH_RATE,
  MAX_ROLL_RATE,
  MAX_SPEED,
  MAX_STEP,
  MAX_YAW_RATE,
  PLANET_RADIUS,
  PLANET_SURFACE_GRAVITY,
  SHIP_RADIUS,
  THRUST,
  TURN_RESPONSE,
} from "./constants";

export interface ShipState {
  position: Vector3;
  velocity: Vector3;
  orientation: Quaternion;
  /** Turn rates in the ship frame: x pitch, y yaw, z roll. */
  spin: Vector3;
}

export interface ShipEvents {
  crossings: number;
  /** Speed of the hardest planet impact during the update, 0 if none. */
  impact: number;
  /** Seconds spent touching the ground. */
  contact: number;
}

export function createShip(): ShipState {
  return {
    position: new Vector3(),
    velocity: new Vector3(),
    orientation: new Quaternion(),
    spin: new Vector3(),
  };
}

const forward = new Vector3();
const drift = new Vector3();
const normal = new Vector3();
const turn = new Quaternion();

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Adds the planet's pull to a velocity. Shared by ships and, unlike in 1962, torpedoes. */
export function applyGravity(position: Vector3, velocity: Vector3, dt: number): void {
  const r = Math.max(position.length(), PLANET_RADIUS);
  const g = PLANET_SURFACE_GRAVITY * (PLANET_RADIUS / r) ** 2;
  velocity.addScaledVector(position, (-g * dt) / r);
}

export function updateShip(ship: ShipState, command: ShipCommand, dt: number): ShipEvents {
  const events: ShipEvents = { crossings: 0, impact: 0, contact: 0 };
  const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
  for (let i = 0; i < steps; i++) step(ship, command, dt / steps, events);
  return events;
}

function step(ship: ShipState, cmd: ShipCommand, dt: number, events: ShipEvents): void {
  const { position, velocity, orientation, spin } = ship;

  // Rotation: ease towards the requested rate; letting go stops the turn.
  const k = 1 - Math.exp(-dt / TURN_RESPONSE);
  spin.x += (clamp(cmd.pitch, -1, 1) * MAX_PITCH_RATE - spin.x) * k;
  spin.y += (-clamp(cmd.yaw, -1, 1) * MAX_YAW_RATE - spin.y) * k;
  spin.z += (-clamp(cmd.roll, -1, 1) * MAX_ROLL_RATE - spin.z) * k;
  const rate = spin.length();
  if (rate > 1e-6) {
    turn.setFromAxisAngle(normal.copy(spin).divideScalar(rate), rate * dt);
    orientation.multiply(turn).normalize();
  }

  applyGravity(position, velocity, dt);

  const throttle = clamp(cmd.throttle, 0, 1);
  if (throttle > 0) {
    forward.set(0, 0, -1).applyQuaternion(orientation);
    drift.copy(velocity).addScaledVector(forward, -velocity.dot(forward));
    velocity.addScaledVector(drift, -(1 - Math.exp(-DRIFT_ASSIST * throttle * dt)));
    velocity.addScaledVector(forward, THRUST * throttle * dt);
  }

  const brake = clamp(cmd.brake, 0, 1);
  let speed = velocity.length();
  if (brake > 0 && speed > 0) {
    velocity.multiplyScalar(Math.max(0, speed - BRAKE * brake * dt) / speed);
  }

  speed = velocity.length();
  if (speed > MAX_SPEED) velocity.multiplyScalar(MAX_SPEED / speed);

  position.addScaledVector(velocity, dt);
  if (wrapPosition(position, velocity)) events.crossings++;

  const floor = PLANET_RADIUS + SHIP_RADIUS;
  // The hand's breadth above the ground counts too: a resting ship hops a little.
  if (position.lengthSq() < (floor + 0.5) ** 2) events.contact += dt;
  if (position.lengthSq() < floor * floor) {
    normal.copy(position).normalize();
    const into = -velocity.dot(normal);
    position.copy(normal).multiplyScalar(floor);
    if (into > 0) {
      velocity.addScaledVector(normal, into * 1.5);
      events.impact = Math.max(events.impact, into);
    }
  }
}
