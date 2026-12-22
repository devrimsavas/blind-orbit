import type { Vector3 } from "three";
import { ARENA_RADIUS } from "./constants";

/**
 * Spherical wrap-around. Whatever leaves the sphere at point P re-enters at -P
 * with the same velocity. Without gravity, a shot therefore passes through the
 * exact point it was fired from after two crossings.
 *
 * Mutates `position` and returns true when a crossing happened.
 */
export function wrapPosition(
  position: Vector3,
  velocity: Vector3,
  radius = ARENA_RADIUS,
): boolean {
  const excess = position.lengthSq() - radius * radius;
  if (excess <= 0) return false;

  const speedSq = velocity.lengthSq();
  const outward = position.dot(velocity);
  if (speedSq === 0 || outward <= 0) {
    // Outside but not leaving: put it back on the surface.
    position.setLength(radius);
    return false;
  }

  // Step back along the velocity to the exit point P: |position - v * t| = radius.
  const disc = outward * outward - speedSq * excess;
  if (disc < 0) {
    position.setLength(radius);
    return false;
  }
  const t = (outward - Math.sqrt(disc)) / speedSq;
  // position = P + v * t   becomes   -P + v * t
  position.negate().addScaledVector(velocity, 2 * t);
  // A grazing exit can cross the thin rim twice within one step.
  if (position.lengthSq() > radius * radius) position.setLength(radius);
  return true;
}
