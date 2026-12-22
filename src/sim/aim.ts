import type { Vector3 } from "three";
import { TORPEDO_SPEED } from "./constants";

/**
 * Point to aim at so that a torpedo meets a moving target. A torpedo inherits
 * the ship's own velocity, so only the relative velocity matters. Ignores gravity.
 */
export function leadPoint(
  from: Vector3,
  fromVelocity: Vector3,
  target: Vector3,
  targetVelocity: Vector3,
  out: Vector3,
): Vector3 {
  const rx = target.x - from.x;
  const ry = target.y - from.y;
  const rz = target.z - from.z;
  const vx = targetVelocity.x - fromVelocity.x;
  const vy = targetVelocity.y - fromVelocity.y;
  const vz = targetVelocity.z - fromVelocity.z;
  const a = vx * vx + vy * vy + vz * vz - TORPEDO_SPEED ** 2;
  const b = 2 * (rx * vx + ry * vy + rz * vz);
  const c = rx * rx + ry * ry + rz * rz;
  const disc = b * b - 4 * a * c;
  let t = Math.sqrt(c) / TORPEDO_SPEED;
  if (disc >= 0 && Math.abs(a) > 1e-3) {
    const root = Math.sqrt(disc);
    const times = [(-b - root) / (2 * a), (-b + root) / (2 * a)].filter((x) => x > 0);
    if (times.length > 0) t = Math.min(...times);
  }
  t = Math.min(t, 8);
  return out.set(target.x + vx * t, target.y + vy * t, target.z + vz * t);
}
