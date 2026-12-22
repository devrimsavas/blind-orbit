import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { leadPoint } from "../src/sim/aim";
import { imageThroughWall, wrapPosition } from "../src/sim/arena";
import { neutralCommand, type ShipCommand } from "../src/sim/command";
import { ComputerPilot, type Difficulty } from "../src/sim/computerPilot";
import {
  ARENA_RADIUS,
  MAX_ENERGY,
  MAX_SHIELD,
  PHASER_DAMAGE,
  PLANET_RADIUS,
  SHIP_RADIUS,
  TORPEDO_DAMAGE,
  TORPEDO_SPEED,
} from "../src/sim/constants";
import { Duel, idle, type DuelEvent, type Side } from "../src/sim/duel";

const cmd = (part: Partial<ShipCommand> = {}): ShipCommand => ({ ...neutralCommand(), ...part });

/** Small seeded generator, so every run plays the same fights. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Both ships far from the planet, the player looking straight at the enemy. */
function faceOff(distance = 200) {
  const duel = new Duel(seeded(1));
  const [a, b] = duel.fighters;
  a.position.set(0, 800, 0);
  b.position.set(0, 800, -distance);
  a.velocity.set(0, 0, 0);
  b.velocity.set(0, 0, 0);
  a.orientation.identity();
  return { duel, a, b };
}

describe("weapons", () => {
  it("phaser and torpedo cost energy and take shields", () => {
    const { duel, a, b } = faceOff();
    duel.update(1 / 60, [cmd({ phaser: true }), cmd()]);
    expect(b.shield).toBe(MAX_SHIELD - PHASER_DAMAGE);
    expect(a.energy).toBeLessThan(MAX_ENERGY);
    duel.update(1 / 60, [cmd({ torpedo: true }), cmd()]);
    for (let i = 0; i < 90; i++) duel.update(1 / 60, [cmd(), cmd()]);
    expect(b.shield).toBe(MAX_SHIELD - PHASER_DAMAGE - TORPEDO_DAMAGE);
  });

  it("a phaser can shoot down a torpedo", () => {
    const { duel, a } = faceOff(600);
    duel.torpedoes.push({
      id: 99, side: 1, position: new Vector3(0, 800, -200), velocity: new Vector3(0, 0, 100), age: 3, crossings: 0,
    });
    const events = duel.update(1 / 60, [cmd({ phaser: true }), cmd()]);
    expect(events.some((e) => e.type === "phaser" && e.hit === "torpedo")).toBe(true);
    expect(duel.torpedoes).toHaveLength(0);
    expect(a.shield).toBe(MAX_SHIELD);
  });

  it("only the hit after the shields are gone destroys the ship", () => {
    const { duel, b } = faceOff();
    b.shield = 1;
    duel.update(1 / 60, [cmd({ phaser: true }), cmd()]);
    expect([b.shield, b.alive]).toEqual([0, true]);
    for (let i = 0; i < 40; i++) duel.update(1 / 60, [cmd({ phaser: true }), cmd()]);
    expect(b.alive).toBe(false);
  });

  it("your own missed torpedo can come back and hit you", () => {
    // Search for a shot whose gravity-bent path returns; the rules must allow it.
    let ownHits = 0;
    for (let i = 0; i < 60; i++) {
      const duel = new Duel(seeded(i));
      const [a, b] = duel.fighters;
      b.alive = false;
      a.position.set(0, 960, 0);
      a.velocity.set(0, 0, 0);
      a.orientation.setFromAxisAngle(new Vector3(0, 1, 0), i * 0.1);
      const events: DuelEvent[] = duel.update(1 / 60, [cmd({ torpedo: true }), cmd()]);
      for (let k = 0; k < 1500; k++) {
        events.push(...duel.update(1 / 60, [cmd(), cmd()]));
        a.position.set(0, 960, 0);
        a.velocity.set(0, 0, 0);
      }
      ownHits += events.filter((e) => e.type === "hit" && e.ownTorpedo).length;
      expect(duel.torpedoes).toHaveLength(0);
    }
    expect(ownHits).toBeGreaterThan(0);
  });
});

describe("systems", () => {
  it("cloaking breaks the lock, firing breaks the cloak", () => {
    const { duel, a } = faceOff();
    duel.update(1 / 60, [cmd({ toggleLock: true }), cmd()]);
    expect(duel.hasLock(0)).toBe(true);
    duel.update(1 / 60, [cmd(), cmd({ toggleCloak: true })]);
    expect(duel.hasLock(0)).toBe(false);
    duel.update(1 / 60, [cmd({ toggleCloak: true }), cmd()]);
    expect([a.cloaked, a.locking]).toEqual([true, false]);
    duel.update(1 / 60, [cmd({ torpedo: true }), cmd()]);
    expect(a.cloaked).toBe(false);
  });

  it("the cloak collapses when the energy runs out", () => {
    const { duel, a } = faceOff();
    a.energy = 3.5;
    duel.update(1 / 60, [cmd({ toggleCloak: true }), cmd()]);
    for (let i = 0; i < 240; i++) duel.update(1 / 60, [cmd(), cmd()]);
    expect(a.cloaked).toBe(false);
    expect(a.energy).toBeGreaterThanOrEqual(0);
  });

  it("moving energy neither creates nor loses any", () => {
    const { duel, a } = faceOff();
    a.shield = 5;
    a.energy = 20;
    duel.update(0.5, [cmd({ toShield: true }), cmd()]);
    expect(a.shield).toBeCloseTo(9);
    expect(a.shield + a.energy).toBeCloseTo(25.2);
  });

  it("hyperspace lands inside the arena and clear of the planet", () => {
    const duel = new Duel(seeded(5));
    const a = duel.fighters[0];
    for (let i = 0; i < 300; i++) {
      a.energy = MAX_ENERGY;
      a.hyperspaceReload = 0;
      duel.update(1 / 60, [cmd({ hyperspace: true }), cmd()]);
      expect(a.position.length()).toBeGreaterThan(250);
      expect(a.position.length()).toBeLessThan(ARENA_RADIUS);
    }
  });
});

describe("aiming", () => {
  it("lead point makes a torpedo meet a crossing target", () => {
    const target = new Vector3(100, 50, -500);
    const v = new Vector3(80, -20, 30);
    const own = new Vector3(20, 0, -40);
    const aim = leadPoint(new Vector3(), own, target, v, new Vector3());
    const shot = aim.clone().normalize().multiplyScalar(TORPEDO_SPEED).add(own);
    let closest = Infinity;
    for (let t = 0; t < 6; t += 0.002) {
      closest = Math.min(
        closest,
        shot.clone().multiplyScalar(t).distanceTo(target.clone().addScaledVector(v, t)),
      );
    }
    expect(closest).toBeLessThan(2);
  });

  it("aiming at the image in the wall reaches the real target", () => {
    const random = seeded(3);
    const point = () =>
      new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).setLength(300 + 600 * random());
    let worst = 0;
    for (let i = 0; i < 100; i++) {
      const from = point();
      const to = point();
      const image = imageThroughWall(from, to, new Vector3());
      const v = image.clone().sub(from).normalize().multiplyScalar(300);
      const p = from.clone();
      let closest = Infinity;
      let crossed = false;
      for (let k = 0; k < 4000; k++) {
        p.addScaledVector(v, 0.004);
        if (wrapPosition(p, v)) crossed = true;
        if (crossed) closest = Math.min(closest, p.distanceTo(to));
      }
      worst = Math.max(worst, closest);
    }
    expect(worst).toBeLessThan(15);
  });
});

describe("planet", () => {
  const above = (height: number, speed: number) => {
    const duel = new Duel(seeded(1));
    const [player, enemy] = duel.fighters;
    enemy.position.set(0, 800, 0);
    player.position.set(0, 0, PLANET_RADIUS + SHIP_RADIUS + height);
    player.velocity.set(0, 0, -speed);
    return { duel, player };
  };

  it("takes shield for every crash, more when faster", () => {
    const loss = (speed: number) => {
      const { duel, player } = above(1, speed);
      const events = duel.update(0.1, idle);
      expect(events.some((e) => e.type === "crash")).toBe(true);
      return MAX_SHIELD - player.shield;
    };
    expect(loss(10)).toBeGreaterThan(4);
    expect(loss(100)).toBeGreaterThan(loss(10) + 10);
  });

  it("nobody can rest on the ground: the shield burns away, then the ship", () => {
    const { duel, player } = above(0, 0);
    let time = 0;
    while (player.alive && time < 20) {
      duel.update(1 / 60, idle);
      time += 1 / 60;
    }
    expect(player.alive).toBe(false);
    expect(time).toBeGreaterThan(3);
    expect(time).toBeLessThan(8);
  });
});

/** Lets two computer pilots fight; returns the winner and the length of the fight. */
function fight(a: Difficulty, b: Difficulty, seed: number): { winner: Side | null; time: number; crashes: number } {
  const random = seeded(seed);
  const duel = new Duel(random);
  const pilots = [new ComputerPilot(a, 0, random), new ComputerPilot(b, 1, random)];
  const dt = 1 / 60;
  let crashes = 0;
  while (duel.time < 600) {
    const events = duel.update(dt, [pilots[0].think(duel, dt), pilots[1].think(duel, dt)]);
    crashes += events.filter((e) => e.type === "crash").length;
    for (const f of duel.fighters) {
      if (!Number.isFinite(f.position.x + f.velocity.x + f.energy)) throw new Error("not a number");
      if (!f.alive) return { winner: f.side === 0 ? 1 : 0, time: duel.time, crashes };
    }
  }
  return { winner: null, time: duel.time, crashes };
}

describe("computer pilot", () => {
  it("finds, fights and gets better with difficulty", { timeout: 60000 }, () => {
    const report = (a: Difficulty, b: Difficulty) => {
      const results = Array.from({ length: 24 }, (_, i) => fight(a, b, i + 1));
      const wins = results.filter((r) => r.winner === 0).length;
      const open = results.filter((r) => r.winner === null).length;
      const time = results.reduce((s, r) => s + r.time, 0) / results.length;
      const crashes = results.reduce((s, r) => s + r.crashes, 0) / results.length;
      if (process.env.REPORT) console.log(a, "vs", b, { wins, open, time, crashes });
      return { wins, open };
    };
    const hard = report("hard", "easy");
    const normal = report("normal", "easy");
    report("hard", "normal");
    report("easy", "easy");
    expect(hard.wins).toBeGreaterThan(19);
    expect(normal.wins).toBeGreaterThan(14);
    expect(hard.open).toBeLessThan(3);
  });

  it("does not see a silent foe behind its back", () => {
    const duel = new Duel(seeded(2));
    const [player, enemy] = duel.fighters;
    enemy.position.set(0, 800, 0);
    enemy.orientation.identity();
    player.position.set(0, 800, 300);
    const pilot = new ComputerPilot("hard", 1, seeded(2));
    for (let i = 0; i < 60; i++) {
      const c = pilot.think(duel, 1 / 60);
      expect(c.torpedo || c.phaser).toBe(false);
    }
  });
});
