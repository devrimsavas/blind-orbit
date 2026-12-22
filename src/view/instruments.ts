import { CanvasTexture, Quaternion, SRGBColorSpace, Vector3 } from "three";
import {
  ARENA_RADIUS,
  LOW_SHIELD,
  MAX_ENERGY,
  MAX_SHIELD,
  PLANET_RADIUS,
  SHIP_RADIUS,
} from "../sim/constants";
import { ENEMY, PLAYER, type Duel } from "../sim/duel";

const FONT = "'Arial Black', Impact, system-ui, sans-serif";
const CYAN = "#19f0ff";
const YELLOW = "#ffd500";
const ORANGE = "#ff5a00";

function screen(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return { ctx: canvas.getContext("2d")!, texture, width, height };
}

/** Everything the cockpit screens show, painted to canvases. */
export class Instruments {
  readonly nav = screen(384, 384);
  readonly shield = screen(224, 276);
  readonly energy = screen(224, 276);
  planetColor = ORANGE;

  private readonly toShip = new Quaternion();
  private readonly planet = new Vector3();
  private readonly velocity = new Vector3();
  private readonly blip = new Vector3();

  update(duel: Duel, blink: boolean): void {
    const ship = duel.fighters[PLAYER];
    this.toShip.copy(ship.orientation).invert();
    this.planet.copy(ship.position).negate().applyQuaternion(this.toShip);
    this.velocity.copy(ship.velocity).applyQuaternion(this.toShip);

    this.drawNav(duel);
    const altitude = Math.max(0, ship.position.length() - PLANET_RADIUS - SHIP_RADIUS);
    const low = ship.shield < LOW_SHIELD;
    this.drawGauge(this.shield, "SHIELD", ship.shield / MAX_SHIELD, ship.shield, CYAN, low && blink, [
      "SPEED",
      ship.velocity.length(),
      false,
    ]);
    this.drawGauge(this.energy, "ENERGY", ship.energy / MAX_ENERGY, ship.energy, YELLOW, ship.energy < 4 && blink, [
      "PLANET",
      altitude,
      altitude < 90,
    ]);
  }

  /** Top-down scope in the ship's frame: you in the middle, nose up. */
  private drawNav(duel: Duel): void {
    const { ctx, texture, width: w } = this.nav;
    const c = w / 2;
    const scale = (c - 14) / (ARENA_RADIUS * 1.25);
    ctx.fillStyle = "#020a14";
    ctx.fillRect(0, 0, w, w);

    ctx.strokeStyle = "#0b4a66";
    ctx.lineWidth = 2;
    for (const r of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(c, c, (c - 14) * r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(c, 14);
    ctx.lineTo(c, w - 14);
    ctx.moveTo(14, c);
    ctx.lineTo(w - 14, c);
    ctx.stroke();

    const px = c + this.planet.x * scale;
    const py = c + this.planet.z * scale;

    // Where the membrane cuts through the ship's own horizontal plane.
    const cut = Math.sqrt(Math.max(0, ARENA_RADIUS ** 2 - this.planet.y ** 2));
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 6;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.arc(px, py, cut * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Planet: disc in the plane, stalk showing how far above or below it really is.
    const height = -this.planet.y * scale;
    ctx.fillStyle = this.planetColor;
    ctx.beginPath();
    ctx.arc(px, py + height, PLANET_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py + height);
    ctx.stroke();

    // Drift direction.
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + this.velocity.x * 0.45, c + this.velocity.z * 0.45);
    ctx.stroke();

    this.drawContacts(duel, c, scale);

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(c, c - 17);
    ctx.lineTo(c + 11, c + 13);
    ctx.lineTo(c - 11, c + 13);
    ctx.fill();
    texture.needsUpdate = true;
  }

  /** The enemy shows up only with a sensor lock; torpedoes also when they are close. */
  private drawContacts(duel: Duel, c: number, scale: number): void {
    const { ctx } = this.nav;
    const ship = duel.fighters[PLAYER];
    const locked = duel.hasLock(PLAYER);
    const place = (position: Vector3) => {
      this.blip.copy(position).sub(ship.position).applyQuaternion(this.toShip);
      return {
        x: c + this.blip.x * scale,
        y: c + this.blip.z * scale,
        height: -this.blip.y * scale,
        distance: this.blip.length(),
      };
    };
    for (const t of duel.torpedoes) {
      const p = place(t.position);
      if (!locked && p.distance > 260) continue;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(p.x - 4, p.y + p.height - 4, 8, 8);
    }
    if (!locked) return;
    const p = place(duel.fighters[ENEMY].position);
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y + p.height);
    ctx.stroke();
    ctx.fillStyle = YELLOW;
    ctx.save();
    ctx.translate(p.x, p.y + p.height);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-10, -10, 20, 20);
    ctx.restore();
  }

  private drawGauge(
    target: ReturnType<typeof screen>,
    label: string,
    fraction: number,
    value: number,
    color: string,
    alarm: boolean,
    [footLabel, footValue, footWarning]: [string, number, boolean],
  ): void {
    const { ctx, texture, width: w, height: h } = target;
    ctx.fillStyle = "#020a14";
    ctx.fillRect(0, 0, w, h);
    if (alarm) {
      ctx.fillStyle = ORANGE;
      ctx.fillRect(0, 0, w, 60);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = alarm ? "#ffffff" : color;
    ctx.font = `900 38px ${FONT}`;
    ctx.fillText(label, w / 2, 44, w - 16);

    const segments = 6;
    // Any remaining charge lights at least one segment.
    const lit = Math.ceil(Math.min(1, Math.max(0, fraction)) * segments);
    for (let i = 0; i < segments; i++) {
      ctx.fillStyle = i < lit ? color : "#0e2a3d";
      ctx.fillRect(24, 170 - i * 21, 88, 15);
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 62px ${FONT}`;
    ctx.fillText(String(Math.ceil(value)), 164, 142, 86);

    ctx.fillStyle = footWarning ? ORANGE : "#0b2438";
    ctx.fillRect(0, h - 84, w, 84);
    ctx.fillStyle = footWarning ? "#ffffff" : "#9fd6ff";
    ctx.font = `900 24px ${FONT}`;
    ctx.fillText(footLabel, w / 2, h - 56);
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 46px ${FONT}`;
    ctx.fillText(String(Math.round(footValue)), w / 2, h - 13, w - 16);
    texture.needsUpdate = true;
  }
}
