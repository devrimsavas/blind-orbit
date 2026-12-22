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

const ENGINE_X = 4.07;
const ENGINE_Z = 12.6;

export class EnemyShip extends Group {
  private readonly hull: MeshPhongMaterial;
  private readonly lines: LineSegments;
  private readonly ink = new LineBasicMaterial({ color: 0x05070a, transparent: true });
  private readonly glow = new MeshBasicMaterial({ color: 0xffd21c, transparent: true });
  private readonly flames: Mesh[] = [];
  private readonly flameMaterial = new MeshBasicMaterial({
    color: 0xffb400,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  private readonly halo: SpriteMaterial;
  private readonly shield: Mesh<SphereGeometry, MeshBasicMaterial>;
  /** 1 fully visible, 0 fully cloaked. */
  private visibility = 1;
  private thrust = 0;

  constructor(model: Model, panels: Texture) {
    super();
    const { surface, edges, glow } = model.hull;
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
      color: 0xffb000,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const cone = new ConeGeometry(1.1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    for (const x of [-ENGINE_X, ENGINE_X]) {
      const flame = new Mesh(cone, this.flameMaterial);
      flame.position.set(x, 0.1, ENGINE_Z - 0.2);
      this.flames.push(flame);
      const halo = new Sprite(this.halo);
      halo.position.set(x, 0.1, ENGINE_Z + 0.4);
      halo.scale.setScalar(9);
      this.add(flame, halo);
    }

    this.shield = new Mesh(
      new SphereGeometry(HIT_RADIUS, 24, 16),
      new MeshBasicMaterial({
        color: 0xffc81e,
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
