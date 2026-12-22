import {
  AdditiveBlending,
  CircleGeometry,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type MeshPhongMaterial,
  type Texture,
} from "three";
import type { ShipCommand } from "../sim/command";
import { glowMaterial, hullMaterial, inkMaterial } from "./cockpitMaterials";
import { buildScreens } from "./dashboard";
import type { Instruments } from "./instruments";
import type { Model, ModelPart } from "./modelFile";

const HUD_DISTANCE = 12;

/** The real 3D cockpit. The pilot's eye is the origin, looking along -Z. Metres. */
export class Cockpit extends Group {
  private readonly stick = new Group();
  private readonly aim = new Group();
  private readonly drift = new Group();
  private readonly flashMaterial: MeshBasicMaterial;
  private flashLevel = 0;

  constructor(instruments: Instruments, model: Model, panels: Texture) {
    super();
    const hull = hullMaterial(panels);
    this.add(createPart(model.shell, hull), createPart(model.nose, hull));
    this.stick.add(createPart(model.stick, hull));
    this.add(buildScreens(instruments));
    this.stick.position.set(0, -0.895, -0.66);
    this.add(this.stick);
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

function createPart(part: ModelPart, hull: MeshPhongMaterial): Group {
  const group = new Group();
  group.add(new Mesh(part.surface, hull), new LineSegments(part.edges, inkMaterial));
  if (part.glow) group.add(new Mesh(part.glow, glowMaterial));
  return group;
}
