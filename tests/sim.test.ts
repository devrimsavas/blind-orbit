import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { wrapPosition } from "../src/sim/arena";
import { neutralCommand } from "../src/sim/command";
import { ARENA_RADIUS, MAX_SPEED, MAX_YAW_RATE, PLANET_RADIUS } from "../src/sim/constants";
import { applyGravity, createShip, updateShip } from "../src/sim/ship";
import { VirtualStick } from "../src/input/virtualStick";

describe("spherical wrap-around", () => {
  it("re-enters at the opposite point with unchanged velocity", () => {
    const p = new Vector3(ARENA_RADIUS + 1, 0, 0);
    const v = new Vector3(100, 0, 0);
    expect(wrapPosition(p, v)).toBe(true);
    expect(p.x).toBeCloseTo(-ARENA_RADIUS + 1);
    expect(v.toArray()).toEqual([100, 0, 0]);
  });

  it("brings a missed shot back through its firing point after two crossings", () => {
    const start = new Vector3(310, -220, 400);
    const p = start.clone();
    const v = new Vector3(120, 340, -90);
    let crossings = 0;
    let closest = Infinity;
    for (let i = 0; i < 40000 && crossings < 3; i++) {
      p.addScaledVector(v, 0.001);
      if (wrapPosition(p, v)) crossings++;
      if (crossings === 2) closest = Math.min(closest, p.distanceTo(start));
    }
    expect(crossings).toBe(3);
    expect(closest).toBeLessThan(0.5);
  });

  it("always lands inside, whatever the exit angle", () => {
    for (let i = 0; i < 2000; i++) {
      const p = new Vector3().randomDirection().multiplyScalar(ARENA_RADIUS);
      const v = new Vector3().randomDirection().multiplyScalar(MAX_SPEED);
      p.addScaledVector(v, 1 / 120);
      wrapPosition(p, v);
      expect(p.length()).toBeLessThanOrEqual(ARENA_RADIUS + 1e-6);
    }
  });
});

describe("ship", () => {
  it("falls towards the planet", () => {
    const v = new Vector3();
    applyGravity(new Vector3(0, 0, 500), v, 1);
    expect(v.z).toBeLessThan(0);
  });

  it("keeps coasting without throttle and never exceeds the speed limit", () => {
    const ship = createShip();
    ship.position.set(0, 0, 900);
    ship.velocity.set(80, 0, 0);
    updateShip(ship, neutralCommand(), 1);
    expect(ship.velocity.x).toBeGreaterThan(79);
    for (let i = 0; i < 1200; i++) {
      updateShip(ship, { ...neutralCommand(), throttle: 1, yaw: 0.3 }, 1 / 60);
      expect(ship.velocity.length()).toBeLessThanOrEqual(MAX_SPEED + 1e-6);
      expect(ship.position.length()).toBeLessThanOrEqual(ARENA_RADIUS + 1e-6);
    }
  });

  it("limits the turn rate, stops turning when released", () => {
    const ship = createShip();
    ship.position.set(0, 0, 900);
    updateShip(ship, { ...neutralCommand(), yaw: 50 }, 2);
    expect(Math.abs(ship.spin.y)).toBeLessThanOrEqual(MAX_YAW_RATE);
    updateShip(ship, neutralCommand(), 2);
    expect(ship.spin.length()).toBeLessThan(0.001);
  });

  it("bounces off the planet and reports the impact", () => {
    const ship = createShip();
    ship.position.set(0, 0, PLANET_RADIUS + 30);
    ship.velocity.set(0, 0, -100);
    const events = updateShip(ship, neutralCommand(), 0.5);
    expect(events.impact).toBeGreaterThan(90);
    expect(ship.velocity.z).toBeGreaterThan(0);
    expect(ship.position.length()).toBeGreaterThan(PLANET_RADIUS);
  });
});

describe("virtual stick", () => {
  it("cannot be thrown past the rim by a wild flick", () => {
    const stick = new VirtualStick();
    stick.move(99999, -5000, 2);
    const { x, y } = stick.read();
    expect(Math.hypot(x, y)).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("ignores tiny jitters around the centre", () => {
    const stick = new VirtualStick();
    stick.move(8, 5, 1);
    expect(stick.read()).toEqual({ x: 0, y: 0 });
  });
});
