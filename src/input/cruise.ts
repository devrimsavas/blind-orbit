import { MAX_SPEED } from "../sim/constants";

/** Speeds this close (m/s) to the wanted one are left alone, so the ship can coast in silence. */
const SLACK = 6;
/** Difference in speed (m/s) at which the engine or the brake works at full power. */
const FULL = 30;
/** The lowest part of the lever means stop. */
const STOP_ZONE = 0.08;

/**
 * Turns a lever that stays where it is put into thrust and brake.
 * `forward` is the speed along the nose, `speed` the speed in any direction.
 */
export function holdSpeed(lever: number, forward: number, speed: number): { throttle: number; brake: number } {
  if (lever <= STOP_ZONE) return { throttle: 0, brake: Math.min(1, speed / 10) };
  const missing = ((lever - STOP_ZONE) / (1 - STOP_ZONE)) * MAX_SPEED - forward;
  const power = Math.min(1, Math.max(0, Math.abs(missing) - SLACK) / FULL);
  return missing > 0 ? { throttle: power, brake: 0 } : { throttle: 0, brake: power };
}
