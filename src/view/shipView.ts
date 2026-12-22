import {
  AdditiveBlending,
  ConeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Texture,
} from "three";
import { HIT_RADIUS } from "../sim/constants";
import type { Fighter } from "../sim/duel";
import type { Model } from "./modelFile";
import { glowTexture } from "./textures";

export interface ShipLook {
  /** Lamps and engine rings. */
  light: number;
  flame: number;
  halo: number;
  shield: number;
  /** Where the flames leave the hull. */
  engines: Vector3[];
  engineRadius: number;
}

export const HUNTER_LOOK: ShipLook = {
  light: 0xffd21c,
  flame: 0xffb400,
  halo: 0xffb000,
  shield: 0xffc81e,
  engines: [new Vector3(-4.07, 0.1, 12.4), new Vector3(4.07, 0.1, 12.4)],
  engineRadius: 1.1,
};

export const NEEDLE_LOOK: ShipLook = {
  light: 0x19f0ff,
  flame: 0x12b8ff,
  halo: 0x19d8ff,
  shield: 0x19f0ff,
  engines: [new Vector3(0, 0.24, 13.3)],
  engineRadius: 1.5,
};

/** A ship seen from outside: hull, engine fire, shield and cloak. */
export class ShipView extends Group {
  private readonly hull: MeshPhongMaterial;
  private readonly lines: LineSegments;
  private readonly ink = new LineBasicMaterial({ color: 0x05070a, transparent: true });
  private readonly glow: MeshBasicMaterial;
  private readonly flames: Mesh[] = [];
  private readonly flameMaterial: MeshBasicMaterial;
  private readonly halo: SpriteMaterial;
  private readonly shield: Mesh<SphereGeometry, MeshBasicMaterial>;
  /** 1 fully visible, 0 fully cloaked. */
  private visibility = 1;
  private thrust = 0;

  constructor({ hull }: Model, panels: Texture, look: ShipLook) {
    super();
    const { surface, edges, glow } = hull;
    this.glow = new MeshBasicMaterial({ color: look.light, transparent: true });
    this.flameMaterial = new MeshBasicMaterial({
      color: look.flame,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.hull = new MeshPhongMaterial({
      map: panels,
      vertexColors: true,
      transparent: true,
      specular: 0x3a4048,
      shininess: 35,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    this.lines = new LineSegments(edges, this.ink);
    this.add(new Mesh(surface, this.hull), this.lines, new Mesh(glow!, this.glow));

    this.halo = new SpriteMaterial({
      map: glowTexture(),
      color: look.halo,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const cone = new ConeGeometry(look.engineRadius, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    for (const engine of look.engines) {
      const flame = new Mesh(cone, this.flameMaterial);
      flame.position.copy(engine);
      this.flames.push(flame);
      const halo = new Sprite(this.halo);
      halo.position.copy(engine);
      halo.position.z += 0.6;
      halo.scale.setScalar(8 * look.engineRadius);
      this.add(flame, halo);
    }

    this.shield = new Mesh(
      new SphereGeometry(HIT_RADIUS, 24, 16),
      new MeshBasicMaterial({
        color: look.shield,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
        wireframe: true,
      }),
    );
    this.add(this.shield);
  }

  /** Lets the shield flare up after a hit. */
  struck(heavy: boolean): void {
    const level = heavy ? 0.8 : 0.28;
    this.shield.material.opacity = Math.max(this.shield.material.opacity, level);
  }

  update(dt: number, time: number, fighter: Fighter, viewer: Vector3): void {
    this.visible = fighter.alive;
    if (!fighter.alive) return;
    this.position.copy(fighter.position);
    this.quaternion.copy(fighter.orientation);

    const ease = 1 - Math.exp(-dt * 5);
    this.visibility += ((fighter.cloaked ? 0 : 1) - this.visibility) * ease;
    this.thrust += (fighter.throttle - this.thrust) * ease;

    // A cloaked ship is only a faint shimmer, and only from close by.
    const distance = viewer.distanceTo(fighter.position);
    const shimmer = 0.05 * Math.max(0, 1 - distance / 260) * (1 + Math.sin(time * 9));
    const shown = Math.max(shimmer, this.visibility);
    this.hull.opacity = shown;
    this.hull.depthWrite = this.visibility > 0.95;
    this.glow.opacity = this.visibility;
    this.ink.opacity = 0.65 * this.visibility * Math.min(1, Math.max(0, (330 - distance) / 150));
    this.lines.visible = this.ink.opacity > 0.02;
    this.halo.opacity = this.visibility * (0.45 + 0.5 * this.thrust);
    this.flameMaterial.opacity = this.visibility * 0.85;
    const flicker = 0.9 + 0.2 * Math.random();
    for (const flame of this.flames) flame.scale.set(1, 1, (0.8 + 9 * this.thrust) * flicker);

    this.shield.material.opacity *= Math.exp(-dt * 4);
    this.shield.visible = this.shield.material.opacity > 0.02;
  }
}
