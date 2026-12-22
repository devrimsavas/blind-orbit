import { CanvasTexture, Quaternion, SRGBColorSpace, Vector3 } from "three";
import { ARENA_RADIUS, MAX_SPEED, PLANET_RADIUS, SHIP_RADIUS } from "../sim/constants";
import type { ShipState } from "../sim/ship";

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
  readonly speed = screen(224, 340);
  readonly altitude = screen(224, 340);

  private readonly toShip = new Quaternion();
  private readonly planet = new Vector3();
  private readonly velocity = new Vector3();

  update(ship: ShipState): void {
    this.toShip.copy(ship.orientation).invert();
    this.planet.copy(ship.position).negate().applyQuaternion(this.toShip);
    this.velocity.copy(ship.velocity).applyQuaternion(this.toShip);

    this.drawNav();
    const speed = ship.velocity.length();
    this.drawGauge(this.speed, "SPEED", speed, speed / MAX_SPEED, CYAN, false);
    const altitude = Math.max(0, ship.position.length() - PLANET_RADIUS - SHIP_RADIUS);
    const highest = ARENA_RADIUS - PLANET_RADIUS;
    this.drawGauge(this.altitude, "PLANET", altitude, altitude / highest, YELLOW, altitude < 90);
  }

  /** Top-down scope in the ship's frame: you in the middle, nose up. */
  private drawNav(): void {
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
    ctx.fillStyle = ORANGE;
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

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(c, c - 17);
    ctx.lineTo(c + 11, c + 13);
    ctx.lineTo(c - 11, c + 13);
    ctx.fill();
    texture.needsUpdate = true;
  }

  private drawGauge(
    target: ReturnType<typeof screen>,
    label: string,
    value: number,
    fraction: number,
    color: string,
    warning: boolean,
  ): void {
    const { ctx, texture, width: w, height: h } = target;
    ctx.fillStyle = "#020a14";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.fillStyle = color;
    ctx.font = `900 38px ${FONT}`;
    ctx.fillText(label, w / 2, 46, w - 16);

    const segments = 12;
    const lit = Math.round(Math.min(1, Math.max(0, fraction)) * segments);
    for (let i = 0; i < segments; i++) {
      ctx.fillStyle = i < lit ? color : "#0e2a3d";
      ctx.fillRect(34, 248 - i * 16, w - 68, 11);
    }

    if (warning) {
      ctx.fillStyle = ORANGE;
      ctx.fillRect(0, h - 76, w, 76);
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 62px ${FONT}`;
    ctx.fillText(String(Math.round(value)), w / 2, h - 16, w - 16);
    texture.needsUpdate = true;
  }
}
