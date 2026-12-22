import { Matrix4, Quaternion, Vector3 } from "three";
import { ARENA_RADIUS, PLANET_RADIUS } from "../sim/constants";
import type { ShipState } from "../sim/ship";

/** Cockpit time before the picture cuts to the outside, seconds. */
const CUT_DELAY = 0.3;
const VICTORY_DELAY = 1.5;
/** How long the wreck burns before it blows up. */
const BURN_TIME = 1.25;
const DISTANCE = 44;

const toCamera = new Vector3();
const side = new Vector3();
const look = new Matrix4();
const turn = new Quaternion();

export type OutsideEvent = "burning" | "explosion";

/** The outside camera: your ship being shot down, or a victory lap around it. */
export class OutsideView {
  mode: "off" | "death" | "victory" = "off";
  /** Camera place and heading in world space. */
  readonly position = new Vector3();
  readonly orientation = new Quaternion();
  /** Where to draw the player's ship. */
  readonly ship = { position: new Vector3(), orientation: new Quaternion(), visible: true };

  private time = 0;
  private nextFire = 0;
  private exploded = false;
  private readonly drift = new Vector3();
  private readonly tumble = new Vector3();
  private readonly offset = new Vector3();

  /** True once the picture has cut away from the cockpit. */
  get active(): boolean {
    return this.mode !== "off" && this.time > (this.mode === "death" ? CUT_DELAY : VICTORY_DELAY);
  }

  reset(): void {
    this.mode = "off";
  }

  start(mode: "death" | "victory", player: ShipState): void {
    this.mode = mode;
    this.time = 0;
    this.nextFire = CUT_DELAY;
    this.exploded = false;
    this.ship.visible = true;
    this.ship.position.copy(player.position);
    this.ship.orientation.copy(player.orientation);
    this.drift.copy(player.velocity).clampLength(6, 22);
    this.tumble.randomDirection();

    // Look past the ship at the planet, a little from the side and from above.
    toCamera.copy(player.position).normalize();
    side.set(0, 1, 0).cross(toCamera);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    const outward = player.position.length() + DISTANCE > ARENA_RADIUS - 15 ? -0.5 : 0.75;
    this.offset.copy(toCamera).multiplyScalar(outward).add(side).setLength(DISTANCE);
    this.offset.y += 9;
  }

  /** `still` keeps the camera from moving: a must in VR. */
  update(dt: number, player: ShipState, still: boolean, emit: (event: OutsideEvent) => void): void {
    if (this.mode === "off") return;
    this.time += dt;
    const { ship } = this;

    if (this.mode === "death") {
      // With a camera that cannot follow, the wreck must stay in the picture.
      ship.position.addScaledVector(this.drift, still ? dt * 0.25 : dt);
      ship.orientation.premultiply(turn.setFromAxisAngle(this.tumble, dt * 1.7));
      if (!this.exploded) {
        if (this.time > this.nextFire) {
          this.nextFire = this.time + 0.1 + 0.1 * Math.random();
          emit("burning");
        }
        if (this.time > CUT_DELAY + BURN_TIME) {
          this.exploded = true;
          ship.visible = false;
          emit("explosion");
        }
      }
    } else {
      ship.position.copy(player.position);
      ship.orientation.copy(player.orientation);
      if (!still) this.offset.applyQuaternion(turn.setFromAxisAngle(side.set(0, 1, 0), dt * 0.32));
    }

    if (still && this.mode === "death") {
      if (this.time <= dt * 1.5) this.position.copy(ship.position).add(this.offset);
    } else {
      this.position.copy(ship.position).add(this.offset);
    }
    // Stay out of the planet.
    if (this.position.length() < PLANET_RADIUS + 12) this.position.setLength(PLANET_RADIUS + 12);
    if (still && this.time > dt * 1.5) return;
    look.lookAt(this.position, ship.position, side.set(0, 1, 0));
    this.orientation.setFromRotationMatrix(look);
  }
}
