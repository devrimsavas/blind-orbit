import {
  AdditiveBlending,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  type MeshPhongMaterial,
  type Texture,
} from "three";
import type { ShipCommand } from "../sim/command";
import { glowMaterial, hullMaterial, inkMaterial, type Surroundings } from "./cockpitMaterials";
import { buildScreens, type PanelState, type Screens } from "./dashboard";
import type { Instruments } from "./instruments";
import type { Model, ModelPart } from "./modelFile";

/** The real 3D cockpit. The pilot's eye is the origin, looking along -Z. Metres. */
export class Cockpit extends Group {
  private readonly stick = new Group();
  private readonly screens: Screens;
  private readonly flashMaterial: MeshBasicMaterial;
  private flashLevel = 0;

  constructor(instruments: Instruments, model: Model, panels: Texture, around: Surroundings) {
    super();
    const hull = hullMaterial(panels, around);
    this.add(createPart(model.shell, hull), createPart(model.nose, hull));
    this.stick.add(createPart(model.stick, hull));
    this.stick.position.set(0, -0.915, -0.575);
    this.add(this.stick);
    this.screens = buildScreens(instruments);
    this.add(this.screens.group);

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

  update(dt: number, command: ShipCommand, panel: PanelState, vr: boolean, time: number): void {
    this.screens.update(panel, vr, time);
    const k = 1 - Math.exp(-dt * 14);
    this.stick.rotation.x += (command.pitch * 0.32 - this.stick.rotation.x) * k;
    this.stick.rotation.z += (-(command.yaw * 0.32 + command.roll * 0.15) - this.stick.rotation.z) * k;

    this.flashLevel *= Math.exp(-dt * 5);
    this.flashMaterial.opacity = this.flashLevel;
    this.flashMaterial.visible = this.flashLevel > 0.01;
  }
}

function createPart(part: ModelPart, hull: MeshPhongMaterial): Group {
  const group = new Group();
  group.add(new Mesh(part.surface, hull), new LineSegments(part.edges, inkMaterial));
  if (part.glow) group.add(new Mesh(part.glow, glowMaterial));
  return group;
}
