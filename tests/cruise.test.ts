import { Vector3 } from "three";
import { expect, it } from "vitest";
import { holdSpeed } from "../src/input/cruise";

it("reaches the speed of the lever, then lets the ship coast in silence", () => {
  expect(holdSpeed(1, 0, 0)).toEqual({ throttle: 1, brake: 0 });
  expect(holdSpeed(0.54, 100, 100)).toEqual({ throttle: 0, brake: 0 });
});

it("brakes when too fast and stops at the bottom of the lever", () => {
  expect(holdSpeed(0.2, 180, 180)).toEqual({ throttle: 0, brake: 1 });
  expect(holdSpeed(0, 50, 50)).toEqual({ throttle: 0, brake: 1 });
  expect(holdSpeed(0, 0, 0)).toEqual({ throttle: 0, brake: 0 });
});

it("pushes along the nose after a turn, although the ship is still fast", () => {
  const velocity = new Vector3(100, 0, 0);
  const nose = new Vector3(0, 0, -1);
  expect(holdSpeed(0.54, velocity.dot(nose), velocity.length()).throttle).toBe(1);
});
