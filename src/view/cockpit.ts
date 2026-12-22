import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RingGeometry,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from "three";
import type { ShipCommand } from "../sim/command";
import { mirror, PartBuilder, type Point } from "./geometry";
import type { Instruments } from "./instruments";

// Same palette as the exterior concept art.
const lambert = (color: number) =>
  new MeshLambertMaterial({ color, flatShading: true, side: DoubleSide });
const WHITE = lambert(0xe6ecf4);
const STEEL = lambert(0x76828f);
const DARK = lambert(0x1c232d);
const BLUE = lambert(0x0f66ff);
const GLOW = new MeshBasicMaterial({ color: 0x19f0ff });

const BUTTONS = ["PHASER", "TORPEDO", "LOCK", "CLOAK", "HYPER"];
const HUD_DISTANCE = 12;

/** The real 3D cockpit. The pilot's eye is the origin, looking along -Z. Metres. */
export class Cockpit extends Group {
  private readonly stick = new Group();
  private readonly aim = new Group();
  private readonly drift = new Group();
  private readonly flashMaterial: MeshBasicMaterial;
  private flashLevel = 0;

  constructor(instruments: Instruments) {
    super();
    this.add(buildFrame());
    this.add(buildDashboard(instruments));
    this.buildStick();
    this.buildHud();

    this.flashMaterial = new MeshBasicMaterial({
      color: 0x19d8ff,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    });
    const flash = new Mesh(new SphereGeometry(0.3, 12, 8), this.flashMaterial);
    flash.renderOrder = 20;
    this.add(flash);
  }

  /** A soft light burst: cyan for a crossing, orange for an impact. */
  flash(color: number, level: number): void {
    this.flashMaterial.color.set(color);
    this.flashLevel = level;
  }

  /**
   * @param cursor virtual stick position to draw on the windscreen, or null in VR
   * @param localVelocity ship velocity in the ship frame
   */
  update(
    dt: number,
    command: ShipCommand,
    cursor: { x: number; y: number } | null,
    localVelocity: Vector3,
  ): void {
    const k = 1 - Math.exp(-dt * 14);
    this.stick.rotation.x += (command.pitch * 0.32 - this.stick.rotation.x) * k;
    this.stick.rotation.z += (-(command.yaw * 0.32 + command.roll * 0.15) - this.stick.rotation.z) * k;

    this.aim.visible = cursor !== null;
    if (cursor) this.aim.position.set(cursor.x * 2.6, cursor.y * 2.6, -HUD_DISTANCE);

    // Shows where the ship is really going, as opposed to where the nose points.
    const speed = localVelocity.length();
    this.drift.visible = speed > 4 && localVelocity.z < -0.2 * speed;
    if (this.drift.visible) {
      this.drift.position.copy(localVelocity).multiplyScalar(HUD_DISTANCE / -localVelocity.z);
    }

    this.flashLevel *= Math.exp(-dt * 5);
    this.flashMaterial.opacity = this.flashLevel;
    this.flashMaterial.visible = this.flashLevel > 0.01;
  }

  private buildStick(): void {
    const b = new PartBuilder();
    b.add(new CylinderGeometry(0.02, 0.028, 0.2, 8), STEEL, new Matrix4().makeTranslation(0, 0.1, 0));
    b.add(new BoxGeometry(0.055, 0.1, 0.055), DARK, new Matrix4().makeTranslation(0, 0.23, 0));
    b.box([0, 0.285, 0], [0.065, 0.02, 0.065], WHITE);
    b.box([0, 0.3, -0.005], [0.028, 0.014, 0.028], GLOW);
    this.stick.add(b.build());
    this.stick.position.set(0, -0.86, -0.68);
    this.add(this.stick);
  }

  private buildHud(): void {
    const material = (color: number, opacity = 0.95) =>
      new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: DoubleSide });
    const cyan = material(0x19f0ff);
    const white = material(0xffffff);

    const reticle = new Group();
    for (const [x, y, w, h] of [
      [0.42, 0, 0.34, 0.075],
      [-0.42, 0, 0.34, 0.075],
      [0, 0.42, 0.075, 0.34],
      [0, -0.42, 0.075, 0.34],
      [0, 0, 0.1, 0.1],
    ]) {
      const bar = new Mesh(new PlaneGeometry(w, h), cyan);
      bar.position.set(x, y, 0);
      reticle.add(bar);
    }
    reticle.position.z = -HUD_DISTANCE;
    this.add(reticle);

    // Virtual stick: a solid diamond.
    const diamond = new Mesh(new CircleGeometry(0.17, 4), white);
    this.aim.add(diamond);
    this.add(this.aim);

    // Drift marker: a ring with three wings, so shape alone tells the two apart.
    this.drift.add(new Mesh(new RingGeometry(0.2, 0.26, 20), white));
    for (const [x, y, w, h] of [
      [0.42, 0, 0.3, 0.05],
      [-0.42, 0, 0.3, 0.05],
      [0, 0.4, 0.05, 0.26],
    ]) {
      const wing = new Mesh(new PlaneGeometry(w, h), white);
      wing.position.set(x, y, 0);
      this.drift.add(wing);
    }
    this.add(this.drift);
  }
}

function buildFrame(): Group {
  const b = new PartBuilder();

  // Right-hand corner points of the canopy; the left side is mirrored.
  const top: Point = [0.62, 0.56, -1.12];
  const nose: Point = [0.52, -0.4, -1.5];
  const sill: Point = [0.92, -0.46, -0.72];
  const rearTop: Point = [0.62, 0.66, 0.55];
  const rearSill: Point = [0.95, -0.46, 0.6];

  b.beam(mirror(top), top, 0.09, 0.09, WHITE);
  b.beam(mirror(top), top, 0.1, 0.1, STEEL, 0.28, 0.72);
  b.beam(mirror(nose), nose, 0.09, 0.09, WHITE);
  b.beam([-0.62, 0.68, 0.0], [0.62, 0.68, 0.0], 0.09, 0.06, STEEL);

  for (const side of [(p: Point) => p, mirror]) {
    const [t, n, s, rt, rs] = [top, nose, sill, rearTop, rearSill].map(side);
    b.beam(t, n, 0.07, 0.08, STEEL);
    b.beam(t, n, 0.078, 0.088, BLUE, 0.38, 0.62);
    b.beam(t, s, 0.09, 0.09, WHITE);
    b.beam(t, s, 0.098, 0.098, BLUE, 0.4, 0.66);
    b.beam(t, rt, 0.09, 0.08, WHITE);
    b.beam(t, rt, 0.098, 0.088, BLUE, 0.22, 0.42);
    b.beam(n, s, 0.1, 0.09, WHITE);
    b.beam(s, rs, 0.17, 0.1, WHITE);
    b.beam(s, rs, 0.178, 0.108, BLUE, 0.12, 0.36);
    b.beam(rt, rs, 0.12, 0.12, STEEL);

    // Thin light strips along the inner edges.
    const inward = (p: Point, dy: number): Point => [p[0] * 0.93, p[1] + dy, p[2]];
    b.beam(inward(t, -0.05), inward(s, 0.06), 0.012, 0.012, GLOW, 0.05, 0.95);
    b.beam(inward(s, 0.06), inward(rs, 0.06), 0.012, 0.012, GLOW, 0, 1);

    // Side wall and console below the window.
    const x = Math.sign(t[0]);
    b.box([x * 0.97, -0.86, -0.1], [0.06, 0.8, 1.7], DARK);
    b.box([x * 0.74, -0.86, -0.05], [0.34, 0.22, 1.1], STEEL);
    b.box([x * 0.74, -0.745, -0.05], [0.24, 0.015, 0.8], DARK);
  }

  // Floor, pedestal, bulkhead and seat back: what you see when you turn around in VR.
  b.box([0, -1.22, -0.3], [2, 0.06, 2.4], DARK);
  b.box([0, -1.02, -0.72], [0.3, 0.34, 0.4], STEEL);
  b.box([0, -0.1, 0.66], [2, 2, 0.08], DARK);
  b.box([0, -0.42, 0.42], [0.56, 1, 0.14], STEEL);
  b.box([0, 0.06, 0.36], [0.32, 0.24, 0.1], BLUE);

  // The needle nose reaching out in front of the windscreen.
  const cone = new CylinderGeometry(0.02, 0.5, 8, 8);
  const alongNose = new Matrix4().makeRotationX(-Math.PI / 2 - 0.035);
  alongNose.setPosition(0, -1.12, -5.4);
  b.add(cone, WHITE, alongNose);

  return b.build();
}

function buildDashboard(instruments: Instruments): Group {
  const dash = new Group();
  dash.position.set(0, -0.5, -0.95);
  dash.rotation.x = -0.3;

  const outline = new Shape();
  const right: [number, number][] = [
    [0.18, 0.25],
    [0.25, 0.17],
    [0.5, 0.17],
    [0.64, 0.02],
    [0.64, -0.34],
  ];
  outline.moveTo(-right[0][0], right[0][1]);
  for (const [x, y] of right) outline.lineTo(x, y);
  for (const [x, y] of [...right].reverse()) outline.lineTo(-x, y);

  const b = new PartBuilder();
  b.add(
    new ExtrudeGeometry(outline, { depth: 0.24, bevelEnabled: false }),
    STEEL,
    new Matrix4().makeTranslation(0, 0, -0.24),
  );
  // Rim along the top edge.
  for (let i = 0; i < right.length - 1; i++) {
    const p: Point = [...right[i], 0];
    const q: Point = [...right[i + 1], 0];
    b.beam(p, q, 0.022, 0.05, WHITE);
    b.beam(mirror(p), mirror(q), 0.022, 0.05, WHITE);
  }
  b.beam([-0.18, 0.25, 0], [0.18, 0.25, 0], 0.05, 0.022, WHITE);

  b.add(new TorusGeometry(0.155, 0.015, 6, 20), WHITE, new Matrix4().makeTranslation(0, 0.065, 0.004));
  for (const x of [-0.33, 0.33]) {
    b.box([x, 0.0, 0], [0.205, 0.295, 0.02], WHITE);
    b.box([x, 0.0, 0.002], [0.188, 0.278, 0.02], DARK);
  }
  b.box([0, -0.16, 0.012], [0.46, 0.105, 0.05], WHITE);
  dash.add(b.build());

  const show = (texture: CanvasTexture) => new MeshBasicMaterial({ map: texture, toneMapped: false });
  const nav = new Mesh(new CircleGeometry(0.146, 32), show(instruments.nav.texture));
  nav.position.set(0, 0.065, 0.004);
  const speed = new Mesh(new PlaneGeometry(0.175, 0.265), show(instruments.speed.texture));
  speed.position.set(-0.33, 0, 0.014);
  const altitude = new Mesh(new PlaneGeometry(0.175, 0.265), show(instruments.altitude.texture));
  altitude.position.set(0.33, 0, 0.014);
  dash.add(nav, speed, altitude);

  BUTTONS.forEach((label, i) => {
    const button = new Mesh(new BoxGeometry(0.078, 0.07, 0.03), DARK);
    button.position.set((i - 2) * 0.087, -0.16, 0.045);
    const face = new Mesh(new PlaneGeometry(0.072, 0.064), show(labelTexture(label)));
    face.position.z = 0.0155;
    button.add(face);
    dash.add(button);
  });
  return dash;
}

/** Weapon buttons stay dark until their systems are installed. */
function labelTexture(label: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 144;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#101a26";
  ctx.fillRect(0, 0, 144, 128);
  ctx.fillStyle = "#7f9bb5";
  ctx.font = "900 34px 'Arial Black', Impact, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 72, 66, 130);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
