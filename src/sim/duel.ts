import { Vector3 } from "three";
import { planetBetween, wrapPosition } from "./arena";
import { neutralCommand, type ShipCommand } from "./command";
import {
  ARENA_RADIUS,
  CLOAK_COST,
  HIT_RADIUS,
  HYPERSPACE_COST,
  HYPERSPACE_RELOAD,
  LOCK_COST,
  MAX_ENERGY,
  MAX_SHIELD,
  MAX_STEP,
  PHASER_COST,
  PHASER_DAMAGE,
  PHASER_RANGE,
  PHASER_RELOAD,
  PLANET_BURN,
  PLANET_DAMAGE,
  PLANET_HIT,
  PLANET_RADIUS,
  RECHARGE,
  TORPEDO_ARMING,
  TORPEDO_COST,
  TORPEDO_CROSSINGS,
  TORPEDO_DAMAGE,
  TORPEDO_LIFETIME,
  TORPEDO_LIMIT,
  TORPEDO_RELOAD,
  TORPEDO_SPEED,
  TRANSFER_RATE,
} from "./constants";
import { applyGravity, createShip, updateShip, type ShipState } from "./ship";

export type Side = 0 | 1;
export const PLAYER: Side = 0;
export const ENEMY: Side = 1;
export const other = (side: Side): Side => (side === 0 ? 1 : 0);

export interface Fighter extends ShipState {
  side: Side;
  alive: boolean;
  shield: number;
  energy: number;
  /** Sensor lock is on: sees the other ship, but gives itself away. */
  locking: boolean;
  cloaked: boolean;
  throttle: number;
  phaserReload: number;
  torpedoReload: number;
  hyperspaceReload: number;
  /** Seconds since this ship last fired; muzzle flashes can be seen. */
  sinceShot: number;
}

export interface Torpedo {
  id: number;
  side: Side;
  position: Vector3;
  velocity: Vector3;
  age: number;
  crossings: number;
}

export type DuelEvent =
  | { type: "torpedo"; side: Side; position: Vector3 }
  /** `end` is where the beam stops; `hit` tells what it struck. */
  | { type: "phaser"; side: Side; end: Vector3; hit: "ship" | "torpedo" | null }
  | { type: "hit"; side: Side; position: Vector3; damage: number; ownTorpedo: boolean }
  | { type: "burst"; position: Vector3 }
  | { type: "crash"; side: Side; speed: number; damage: number; position: Vector3 }
  /** Scraping along the ground; reported on every step. */
  | { type: "scrape"; side: Side }
  | { type: "crossing"; side: Side }
  | { type: "lock"; side: Side; on: boolean }
  | { type: "cloak"; side: Side; on: boolean }
  | { type: "hyperspace"; side: Side; from: Vector3 }
  /** Not enough energy, or still reloading. */
  | { type: "refused"; side: Side }
  | { type: "destroyed"; side: Side; position: Vector3 };

const forward = new Vector3();
const toTarget = new Vector3();

export const forwardOf = (ship: ShipState, out: Vector3): Vector3 =>
  out.set(0, 0, -1).applyQuaternion(ship.orientation);

function createFighter(side: Side): Fighter {
  return {
    ...createShip(),
    side,
    alive: true,
    shield: MAX_SHIELD,
    energy: MAX_ENERGY,
    locking: false,
    cloaked: false,
    throttle: 0,
    phaserReload: 0,
    torpedoReload: 0,
    hyperspaceReload: 0,
    sinceShot: Infinity,
  };
}

/** The complete rules of one round. Knows nothing about drawing, sound or input. */
export class Duel {
  readonly fighters: [Fighter, Fighter] = [createFighter(0), createFighter(1)];
  torpedoes: Torpedo[] = [];
  time = 0;
  private nextId = 1;

  constructor(private readonly random: () => number = Math.random) {
    this.reset();
  }

  reset(): void {
    this.torpedoes = [];
    this.time = 0;
    const [player, enemy] = this.fighters;
    Object.assign(player, { ...createFighter(0) });
    Object.assign(enemy, { ...createFighter(1) });
    player.position.set(60, -30, 640);
    player.velocity.set(18, 0, -10);
    enemy.position.set(-200 + 400 * this.random(), -150 + 300 * this.random(), -640);
    enemy.velocity.set(-18, 0, 10);
    enemy.orientation.set(0, 1, 0, 0);
  }

  /** Whether `side` can currently see the other ship on its sensors. */
  hasLock(side: Side): boolean {
    const target = this.fighters[other(side)];
    return this.fighters[side].locking && target.alive && !target.cloaked;
  }

  update(dt: number, commands: [ShipCommand, ShipCommand]): DuelEvent[] {
    const events: DuelEvent[] = [];
    for (const f of this.fighters) if (f.alive) this.switches(f, commands[f.side], events);

    const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.time += h;
      for (const f of this.fighters) if (f.alive) this.stepFighter(f, commands[f.side], h, events);
      this.stepTorpedoes(h, events);
    }
    return events;
  }

  private switches(f: Fighter, cmd: ShipCommand, events: DuelEvent[]): void {
    const refuse = () => events.push({ type: "refused", side: f.side });
    if (cmd.toggleLock) {
      if (!f.locking && (f.energy < 1 || f.cloaked)) refuse();
      else {
        f.locking = !f.locking;
        events.push({ type: "lock", side: f.side, on: f.locking });
      }
    }
    if (cmd.toggleCloak) {
      if (!f.cloaked && f.energy < 3) refuse();
      else this.setCloak(f, !f.cloaked, events);
    }
    if (cmd.hyperspace) {
      if (f.energy < HYPERSPACE_COST || f.hyperspaceReload > 0) refuse();
      else this.jump(f, events);
    }
  }

  private setCloak(f: Fighter, on: boolean, events: DuelEvent[]): void {
    if (f.cloaked === on) return;
    f.cloaked = on;
    events.push({ type: "cloak", side: f.side, on });
    // Active sensors would give a cloaked ship away.
    if (on && f.locking) {
      f.locking = false;
      events.push({ type: "lock", side: f.side, on: false });
    }
  }

  private jump(f: Fighter, events: DuelEvent[]): void {
    events.push({ type: "hyperspace", side: f.side, from: f.position.clone() });
    f.energy -= HYPERSPACE_COST;
    f.hyperspaceReload = HYPERSPACE_RELOAD;
    const z = 2 * this.random() - 1;
    const angle = 2 * Math.PI * this.random();
    const flat = Math.sqrt(1 - z * z);
    const distance = PLANET_RADIUS + 130 + this.random() * (ARENA_RADIUS - PLANET_RADIUS - 230);
    f.position
      .set(flat * Math.cos(angle), flat * Math.sin(angle), z)
      .multiplyScalar(distance);
    f.velocity.multiplyScalar(0.3);
  }

  private stepFighter(f: Fighter, cmd: ShipCommand, dt: number, events: DuelEvent[]): void {
    const motion = updateShip(f, cmd, dt);
    f.throttle = cmd.throttle;
    if (motion.crossings > 0) events.push({ type: "crossing", side: f.side });
    if (motion.impact > 3) {
      const damage = PLANET_HIT + motion.impact * PLANET_DAMAGE;
      events.push({ type: "crash", side: f.side, speed: motion.impact, damage, position: f.position.clone() });
      this.damage(f, damage, events);
    } else if (motion.contact > 0) {
      events.push({ type: "scrape", side: f.side });
      this.damage(f, motion.contact * PLANET_BURN, events);
    }
    if (!f.alive) return;

    f.phaserReload = Math.max(0, f.phaserReload - dt);
    f.torpedoReload = Math.max(0, f.torpedoReload - dt);
    f.hyperspaceReload = Math.max(0, f.hyperspaceReload - dt);
    f.sinceShot += dt;

    f.energy = Math.min(MAX_ENERGY, f.energy + RECHARGE * dt);
    if (f.locking) f.energy -= LOCK_COST * dt;
    if (f.cloaked) f.energy -= CLOAK_COST * dt;
    if (cmd.toShield !== cmd.toEnergy) {
      const amount = TRANSFER_RATE * dt;
      if (cmd.toShield) {
        const moved = Math.min(amount, f.energy, MAX_SHIELD - f.shield);
        f.energy -= Math.max(0, moved);
        f.shield += Math.max(0, moved);
      } else {
        const moved = Math.min(amount, f.shield, MAX_ENERGY - f.energy);
        f.shield -= Math.max(0, moved);
        f.energy += Math.max(0, moved);
      }
    }
    if (f.energy <= 0) {
      f.energy = 0;
      this.setCloak(f, false, events);
      if (f.locking) {
        f.locking = false;
        events.push({ type: "lock", side: f.side, on: false });
      }
    }

    if (cmd.phaser && f.phaserReload === 0) this.firePhaser(f, events);
    if (cmd.torpedo && f.torpedoReload === 0) this.fireTorpedo(f, events);
  }

  private fireTorpedo(f: Fighter, events: DuelEvent[]): void {
    f.torpedoReload = TORPEDO_RELOAD;
    const inFlight = this.torpedoes.filter((t) => t.side === f.side).length;
    if (f.energy < TORPEDO_COST || inFlight >= TORPEDO_LIMIT) {
      events.push({ type: "refused", side: f.side });
      return;
    }
    f.energy -= TORPEDO_COST;
    f.sinceShot = 0;
    this.setCloak(f, false, events);
    forwardOf(f, forward);
    const torpedo: Torpedo = {
      id: this.nextId++,
      side: f.side,
      position: f.position.clone().addScaledVector(forward, HIT_RADIUS),
      velocity: f.velocity.clone().addScaledVector(forward, TORPEDO_SPEED),
      age: 0,
      crossings: 0,
    };
    this.torpedoes.push(torpedo);
    events.push({ type: "torpedo", side: f.side, position: torpedo.position.clone() });
  }

  private firePhaser(f: Fighter, events: DuelEvent[]): void {
    f.phaserReload = PHASER_RELOAD;
    if (f.energy < PHASER_COST) {
      events.push({ type: "refused", side: f.side });
      return;
    }
    f.energy -= PHASER_COST;
    f.sinceShot = 0;
    this.setCloak(f, false, events);
    forwardOf(f, forward);

    // The beam strikes the nearest thing close to its line.
    let best = PHASER_RANGE;
    let hit: "ship" | "torpedo" | null = null;
    let victim: Torpedo | null = null;
    const end = new Vector3();
    const test = (position: Vector3, radius: number): number | null => {
      toTarget.copy(position).sub(f.position);
      const along = toTarget.dot(forward);
      if (along <= 0 || along > best) return null;
      const miss = Math.sqrt(Math.max(0, toTarget.lengthSq() - along * along));
      return miss <= radius && !planetBetween(f.position, position) ? along : null;
    };
    const foe = this.fighters[other(f.side)];
    if (foe.alive) {
      const d = test(foe.position, HIT_RADIUS);
      if (d !== null) {
        best = d;
        hit = "ship";
        end.copy(foe.position);
      }
    }
    for (const t of this.torpedoes) {
      if (t.side === f.side && t.age < TORPEDO_ARMING) continue;
      const d = test(t.position, 9);
      if (d !== null) {
        best = d;
        hit = "torpedo";
        victim = t;
        end.copy(t.position);
      }
    }
    if (!hit) {
      end.copy(f.position).addScaledVector(forward, PHASER_RANGE);
      // Stops at the planet and at the wall.
      const b = f.position.dot(forward);
      const c = f.position.lengthSq();
      const wall = -b + Math.sqrt(Math.max(0, b * b - c + ARENA_RADIUS ** 2));
      const disc = b * b - c + PLANET_RADIUS ** 2;
      const ground = disc > 0 && b < 0 ? -b - Math.sqrt(disc) : Infinity;
      end.copy(f.position).addScaledVector(forward, Math.min(PHASER_RANGE, wall, ground));
    }
    events.push({ type: "phaser", side: f.side, end: end.clone(), hit });
    if (victim) {
      this.torpedoes = this.torpedoes.filter((t) => t !== victim);
      events.push({ type: "burst", position: victim.position.clone() });
    } else if (hit === "ship") {
      this.hit(foe, PHASER_DAMAGE, foe.position, false, events);
    }
  }

  private stepTorpedoes(dt: number, events: DuelEvent[]): void {
    this.torpedoes = this.torpedoes.filter((t) => {
      t.age += dt;
      applyGravity(t.position, t.velocity, dt);
      t.position.addScaledVector(t.velocity, dt);
      if (wrapPosition(t.position, t.velocity)) t.crossings++;
      if (t.crossings > TORPEDO_CROSSINGS || t.age > TORPEDO_LIFETIME) {
        return false;
      }
      if (t.position.lengthSq() < PLANET_RADIUS ** 2) {
        events.push({ type: "burst", position: t.position.clone() });
        return false;
      }
      for (const f of this.fighters) {
        if (!f.alive || (f.side === t.side && t.age < TORPEDO_ARMING)) continue;
        if (f.position.distanceToSquared(t.position) < HIT_RADIUS ** 2) {
          this.hit(f, TORPEDO_DAMAGE, t.position, f.side === t.side, events);
          return false;
        }
      }
      return true;
    });
  }

  private hit(
    f: Fighter,
    damage: number,
    position: Vector3,
    ownTorpedo: boolean,
    events: DuelEvent[],
  ): void {
    events.push({ type: "hit", side: f.side, position: position.clone(), damage, ownTorpedo });
    // A hit makes the cloak collapse.
    this.setCloak(f, false, events);
    this.damage(f, damage, events);
  }

  /** As in the original: shields absorb everything, the first hit without shields kills. */
  private damage(f: Fighter, amount: number, events: DuelEvent[]): void {
    if (f.shield > 0) {
      f.shield = Math.max(0, f.shield - amount);
      return;
    }
    f.alive = false;
    f.locking = false;
    f.cloaked = false;
    f.throttle = 0;
    events.push({ type: "destroyed", side: f.side, position: f.position.clone() });
  }
}

export const idle: [ShipCommand, ShipCommand] = [neutralCommand(), neutralCommand()];
