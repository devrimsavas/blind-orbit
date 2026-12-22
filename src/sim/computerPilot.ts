import { Quaternion, Vector3 } from "three";
import { leadPoint } from "./aim";
import { imageThroughWall, planetBetween } from "./arena";
import { neutralCommand, type ShipCommand } from "./command";
import { ARENA_RADIUS, HIT_RADIUS, MAX_SHIELD, PHASER_RANGE, PLANET_RADIUS } from "./constants";
import { forwardOf, other, type Duel, type Fighter, type Side, type Torpedo } from "./duel";

export type Difficulty = "easy" | "normal" | "hard";

interface Skill {
  /** Seconds between seeing something and acting on it. */
  reaction: number;
  /** Radians of wandering aim error. */
  aimError: number;
  /** Share of the ship's turn rate it dares to use. */
  agility: number;
  /** Pause between torpedoes, seconds. */
  trigger: number;
  /** Length of a phaser burst and of the pause after it, seconds. */
  burst: number;
  pause: number;
  /** Remembers that shots and ships can pass through the wall. */
  usesWall: boolean;
  /** Chance to react to an incoming torpedo at all. */
  alertness: number;
  usesCloak: boolean;
}

const SKILLS: Record<Difficulty, Skill> = {
  easy: { reaction: 0.9, aimError: 0.085, agility: 0.5, trigger: 2.4, burst: 0.35, pause: 1.5, usesWall: false, alertness: 0.3, usesCloak: false },
  normal: { reaction: 0.5, aimError: 0.045, agility: 0.75, trigger: 1.3, burst: 0.5, pause: 1.0, usesWall: false, alertness: 0.65, usesCloak: true },
  hard: { reaction: 0.25, aimError: 0.018, agility: 1, trigger: 0.7, burst: 0.75, pause: 0.65, usesWall: true, alertness: 0.95, usesCloak: true },
};

/** What a pilot can see without sensors. */
const SIGHT_RANGE = 450;
const SIGHT_COSINE = Math.cos(1.0);
const FLASH_RANGE = 800;

const aim = new Vector3();
const image = new Vector3();
const local = new Vector3();
const nose = new Vector3();
const offset = new Vector3();
const inverse = new Quaternion();

/**
 * The computer captain. It reads the foe's position only through `look()`, so
 * it is as blind as the player when both fly with their sensors off.
 */
export class ComputerPilot {
  private readonly skill: Skill;
  /** Last confirmed contact, extrapolated while the foe is out of sight. */
  private readonly contact = { position: new Vector3(), velocity: new Vector3(), age: Infinity };
  /** Sightings wait here until the reaction time has passed. */
  private readonly sightings: { time: number; position: Vector3; velocity: Vector3 }[] = [];
  private readonly error = new Vector3();
  private readonly errorGoal = new Vector3();
  private readonly waypoint = new Vector3();
  private readonly judged = new Set<number>();
  private clock = 0;
  private nextError = 0;
  private nextTorpedo = 2;
  private burstEnd = 0;
  private nextBurst = 0;
  private nextSensorCheck = 3;
  private sensorOff = 0;
  private evadeUntil = 0;
  private hideUntil = 0;
  private readonly dodge = new Vector3();

  constructor(
    difficulty: Difficulty,
    private readonly side: Side,
    private readonly random: () => number = Math.random,
  ) {
    this.skill = SKILLS[difficulty];
    this.pickWaypoint();
  }

  think(duel: Duel, dt: number): ShipCommand {
    const cmd = neutralCommand();
    const me = duel.fighters[this.side];
    if (!me.alive) return cmd;
    this.clock += dt;
    this.look(duel, me, dt);
    this.wander(dt);
    this.manageEnergy(me, cmd);
    this.manageSensors(me, cmd);

    forwardOf(me, nose);
    const threat = this.findThreat(duel, me);
    if (threat) this.react(me, threat, cmd);

    const hasContact = this.contact.age < 6;
    if (me.shield < 8 && this.skill.usesCloak && me.energy > 14 && !me.cloaked && this.contact.age < 1.5) {
      cmd.toggleCloak = true;
      this.hideUntil = this.clock + 4 + 2 * this.random();
      this.pickWaypoint();
    }
    if (me.cloaked && this.clock > this.hideUntil) cmd.toggleCloak = true;

    if (this.clock < this.evadeUntil) {
      aim.copy(me.position).addScaledVector(this.dodge, 300);
      this.fly(me, aim, 1, cmd);
      cmd.throttle = 1;
    } else if (hasContact && this.clock > this.hideUntil) {
      this.attack(me, cmd);
    } else {
      if (me.position.distanceTo(this.waypoint) < 130) this.pickWaypoint();
      this.fly(me, this.waypoint, 0.7, cmd);
      cmd.throttle = me.velocity.length() < 95 ? 0.7 : 0;
    }
    this.avoidPlanet(me, cmd);
    return cmd;
  }

  /** The only place that touches the foe's real position. */
  private look(duel: Duel, me: Fighter, dt: number): void {
    const foe = duel.fighters[other(this.side)];
    let seen = false;
    if (foe.alive && !foe.cloaked) {
      offset.copy(foe.position).sub(me.position);
      const distance = offset.length();
      const clear = !planetBetween(me.position, foe.position);
      const ahead = offset.dot(forwardOf(me, nose)) / Math.max(1, distance) > SIGHT_COSINE;
      seen =
        duel.hasLock(this.side) ||
        // The foe's own sensor beam gives it away.
        foe.locking ||
        (clear && ahead && distance < SIGHT_RANGE) ||
        (clear && foe.sinceShot < 0.5 && distance < FLASH_RANGE);
    }
    if (seen) {
      this.sightings.push({
        time: this.clock,
        position: foe.position.clone(),
        velocity: foe.velocity.clone(),
      });
    }

    this.contact.age += dt;
    this.contact.position.addScaledVector(this.contact.velocity, dt);
    while (this.sightings.length > 0 && this.sightings[0].time <= this.clock - this.skill.reaction) {
      const s = this.sightings.shift()!;
      this.contact.velocity.copy(s.velocity);
      this.contact.position.copy(s.position).addScaledVector(s.velocity, this.clock - s.time);
      this.contact.age = 0;
    }
    // Lost: go and search around the last known place.
    if (this.contact.age >= 6 && this.contact.age - dt < 6) {
      this.waypoint.copy(this.contact.position).clampLength(PLANET_RADIUS + 120, ARENA_RADIUS - 120);
    }
  }

  private wander(dt: number): void {
    if (this.clock > this.nextError) {
      this.nextError = this.clock + 0.6 + this.random();
      const r = () => (this.random() - 0.5) * 2 * this.skill.aimError;
      this.errorGoal.set(r(), r(), r());
    }
    this.error.lerp(this.errorGoal, 1 - Math.exp(-dt * 2));
  }

  private manageEnergy(me: Fighter, cmd: ShipCommand): void {
    if (me.shield < MAX_SHIELD * 0.45 && me.energy > 11) cmd.toShield = true;
    else if (me.energy < 4 && me.shield > MAX_SHIELD * 0.6) cmd.toEnergy = true;
  }

  /** Short sensor sweeps when contact is lost, then dark again. */
  private manageSensors(me: Fighter, cmd: ShipCommand): void {
    if (me.cloaked) return;
    if (me.locking) {
      if (this.clock > this.sensorOff) {
        cmd.toggleLock = true;
        this.nextSensorCheck = this.clock + 3 + 4 * this.random();
      }
    } else if (this.contact.age > 3 && this.clock > this.nextSensorCheck && me.energy > 6) {
      cmd.toggleLock = true;
      this.sensorOff = this.clock + 1.8 + 1.6 * this.random();
    }
  }

  private findThreat(duel: Duel, me: Fighter): Torpedo | null {
    let worst: Torpedo | null = null;
    let soonest = 1.6;
    for (const t of duel.torpedoes) {
      if (t.side === this.side && t.age < 2) continue;
      offset.copy(me.position).sub(t.position);
      const distance = offset.length();
      if (distance > 420) continue;
      local.copy(t.velocity).sub(me.velocity);
      const speed = local.length();
      const time = offset.dot(local) / Math.max(1, speed * speed);
      if (time < 0 || time > soonest) continue;
      const miss = offset.addScaledVector(local, -time).length();
      if (miss < HIT_RADIUS * 1.6) {
        worst = t;
        soonest = time;
      }
    }
    return worst;
  }

  private react(me: Fighter, threat: Torpedo, cmd: ShipCommand): void {
    offset.copy(threat.position).sub(me.position);
    const distance = offset.length();
    // Shoot it down if it happens to be right ahead.
    const angle = offset.angleTo(nose);
    if (distance < PHASER_RANGE && angle < 9 / distance + 0.01) cmd.phaser = true;

    if (this.judged.has(threat.id)) return;
    this.judged.add(threat.id);
    if (this.random() > this.skill.alertness) return;
    if (this.skill.usesWall && me.shield < 6 && me.energy > 16 && this.random() < 0.5) {
      cmd.hyperspace = true;
      return;
    }
    // Break sideways, across the torpedo's path.
    this.dodge.copy(threat.velocity).cross(me.position).normalize();
    if (this.dodge.dot(nose) < 0) this.dodge.negate();
    this.evadeUntil = this.clock + 1.1 + 0.6 * this.random();
  }

  private attack(me: Fighter, cmd: ShipCommand): void {
    const { position, velocity } = this.contact;
    let target = position;
    let throughWall = false;
    if (this.skill.usesWall) {
      imageThroughWall(me.position, position, image);
      const direct = me.position.distanceTo(position) * (planetBetween(me.position, position) ? 2.5 : 1);
      if (me.position.distanceTo(image) < direct * 0.8) {
        target = image;
        throughWall = true;
      }
    }
    const distance = me.position.distanceTo(target);
    const blocked = !throughWall && planetBetween(me.position, target);

    if (blocked) {
      // Go around: aim beside the planet, on the side already closer.
      offset.copy(target).sub(me.position).normalize();
      aim.copy(me.position).addScaledVector(offset, -me.position.dot(offset));
      if (aim.lengthSq() < 1) aim.set(0, 1, 0);
      aim.setLength(PLANET_RADIUS + 130);
      this.fly(me, aim, 1, cmd);
      cmd.throttle = me.velocity.length() < 130 ? 1 : 0;
      return;
    }

    leadPoint(me.position, me.velocity, target, velocity, aim);
    // Up close the phaser wants the ship itself, not the lead point.
    if (distance < PHASER_RANGE * 0.6) aim.lerp(target, 0.5);
    aim.addScaledVector(this.error, distance);
    this.fly(me, aim, 1, cmd);

    offset.copy(aim).sub(me.position);
    const off = offset.angleTo(nose);
    const closing = offset.copy(target).sub(me.position).normalize().dot(me.velocity);
    // Keep torpedo distance; the closer, the more it matters not to rush in.
    if (distance > 340) cmd.throttle = closing < 120 ? 1 : 0;
    else if (distance < 220 && closing > 10) cmd.brake = 1;
    else cmd.throttle = closing < 20 ? 0.6 : 0;

    const fresh = this.contact.age < 1.2;
    if (fresh && distance < PHASER_RANGE && off < 0.035 + 10 / distance && me.energy > 5) {
      if (this.clock > this.nextBurst) {
        this.burstEnd = this.clock + this.skill.burst;
        this.nextBurst = this.burstEnd + this.skill.pause * (0.7 + 0.6 * this.random());
      }
      cmd.phaser = this.clock < this.burstEnd;
    }
    if (this.contact.age < 2.5 && distance > 110 && distance < 850 && off < 0.05 && me.energy > 4 && this.clock > this.nextTorpedo) {
      cmd.torpedo = true;
      this.nextTorpedo = this.clock + this.skill.trigger * (0.7 + 0.6 * this.random());
    }
  }

  /** Points the nose at a world position. */
  private fly(me: Fighter, target: Vector3, effort: number, cmd: ShipCommand): void {
    inverse.copy(me.orientation).invert();
    local.copy(target).sub(me.position).applyQuaternion(inverse).normalize();
    const limit = this.skill.agility * effort;
    const steer = (sine: number) => {
      const angle = local.z < 0 ? Math.asin(Math.max(-1, Math.min(1, sine))) : Math.sign(sine || 1) * 1.5;
      return Math.max(-limit, Math.min(limit, angle * 3));
    };
    cmd.yaw = steer(local.x);
    cmd.pitch = steer(local.y);
  }

  private avoidPlanet(me: Fighter, cmd: ShipCommand): void {
    for (const t of [0.8, 1.6, 2.6]) {
      local.copy(me.position).addScaledVector(me.velocity, t);
      if (local.length() > PLANET_RADIUS + 45) continue;
      // Climb: straight up, blended with where we are already going.
      offset.copy(me.position).normalize();
      aim.copy(me.position).addScaledVector(offset, 300).addScaledVector(me.velocity, 0.5);
      this.fly(me, aim, 1, cmd);
      const climbing = forwardOf(me, nose).dot(offset) > 0.1;
      cmd.throttle = climbing ? 1 : 0;
      cmd.brake = climbing ? 0 : 1;
      cmd.torpedo = false;
      return;
    }
  }

  private pickWaypoint(): void {
    const r = () => this.random() * 2 - 1;
    this.waypoint
      .set(r(), r(), r())
      .setLength(PLANET_RADIUS + 200 + this.random() * (ARENA_RADIUS - PLANET_RADIUS - 400));
  }
}
