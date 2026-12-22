import { Vector3 } from "three";
import { ARENA_RADIUS, PLANET_RADIUS } from "./constants";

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

const point = new Vector3();
const heading = new Vector3();

/**
 * Where a target appears to be when looked at through the wall: flying straight
 * from `from` to the returned point crosses the membrane and ends at `to`.
 *
 * The path after a crossing is the mirror image (through the centre) of the
 * path before it. So the first leg must run along the line through -to.
 */
export function imageThroughWall(from: Vector3, to: Vector3, out: Vector3): Vector3 {
  heading.copy(to).negate().sub(from);
  const along = heading.length();
  if (along < 1e-6) heading.set(0, 1, 0);
  else heading.divideScalar(along);
  const b = from.dot(heading);
  const root = Math.sqrt(Math.max(0, b * b - from.lengthSq() + ARENA_RADIUS ** 2));
  // Both directions along that line lead to the target; take the shorter way.
  const ahead = 2 * (root - b) - along;
  const back = 2 * (root + b) + along;
  return out.copy(from).addScaledVector(heading, ahead <= back ? ahead : -back);
}

/** True when the planet stands between two points. */
export function planetBetween(a: Vector3, b: Vector3): boolean {
  heading.copy(b).sub(a);
  const t = Math.min(1, Math.max(0, -a.dot(heading) / Math.max(1e-6, heading.lengthSq())));
  return point.copy(a).addScaledVector(heading, t).lengthSq() < PLANET_RADIUS ** 2;
}
