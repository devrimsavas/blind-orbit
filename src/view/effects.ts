import {
  AdditiveBlending,
  BufferGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { PLAYER, type Side, type Torpedo } from "../sim/duel";
import { glowTexture } from "./textures";

const TRAIL_POINTS = 14;
const TRAIL_INTERVAL = 0.035;
const BEAM_TIME = 0.12;
const SPARKS = 140;

const UP = new Vector3(0, 1, 0);
const span = new Vector3();

/** One flying torpedo: a glowing ball with a light trail. */
class TorpedoView extends Group {
  private readonly core: Sprite;
  private readonly halo: Sprite;
  private readonly trail: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly history: Vector3[] = [];
  private crossings = 0;
  private sinceTrail = 0;

  constructor(side: Side) {
    super();
    const sprite = (color: number, size: number) => {
      const s = new Sprite(
        new SpriteMaterial({
          map: glowTexture(),
          color,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      );
      s.scale.setScalar(size);
      return s;
    };
    const color = side === PLAYER ? 0x18c8ff : 0xffa200;
    this.core = sprite(0xffffff, 10);
    this.halo = sprite(color, 34);
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(new Float32Array(TRAIL_POINTS * 6), 3).setUsage(DynamicDrawUsage),
    );
    this.trail = new LineSegments(
      geometry,
      new LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.trail.frustumCulled = false;
    this.add(this.core, this.halo, this.trail);
  }

  update(dt: number, time: number, torpedo: Torpedo): void {
    if (torpedo.crossings !== this.crossings) {
      // Never draw a trail right across the arena.
      this.history.length = 0;
      this.crossings = torpedo.crossings;
    }
    this.sinceTrail += dt;
    if (this.sinceTrail > TRAIL_INTERVAL || this.history.length === 0) {
      this.sinceTrail = 0;
      this.history.unshift(torpedo.position.clone());
      if (this.history.length > TRAIL_POINTS) this.history.pop();
    }
    this.core.position.copy(torpedo.position);
    this.halo.position.copy(torpedo.position);
    this.halo.scale.setScalar(33 + 8 * Math.sin(time * 31 + torpedo.id));

    const position = this.trail.geometry.getAttribute("position");
    let previous = torpedo.position;
    this.history.forEach((p, i) => {
      position.setXYZ(i * 2, previous.x, previous.y, previous.z);
      position.setXYZ(i * 2 + 1, p.x, p.y, p.z);
      previous = p;
    });
    position.needsUpdate = true;
    this.trail.geometry.setDrawRange(0, this.history.length * 2);
  }

  dispose(): void {
    this.trail.geometry.dispose();
    this.trail.material.dispose();
    this.core.material.dispose();
    this.halo.material.dispose();
  }
}

interface Fading {
  object: Group;
  age: number;
  duration: number;
  animate: (t: number, dt: number) => void;
  dispose: () => void;
}

/** Torpedoes, phaser beams, sparks and explosions. Lives in world space. */
export class Effects extends Group {
  private readonly torpedoes = new Map<number, TorpedoView>();
  private fading: Fading[] = [];
  /** Thin at the pilot's end, so the beam has an even width on screen. */
  private readonly beamAway = new CylinderGeometry(1, 0.085, 1, 6, 1, true);
  private readonly beamToward = new CylinderGeometry(0.085, 1, 1, 6, 1, true);

  update(dt: number, time: number, torpedoes: Torpedo[]): void {
    const alive = new Set(torpedoes.map((t) => t.id));
    for (const [id, view] of this.torpedoes) {
      if (alive.has(id)) continue;
      this.remove(view);
      view.dispose();
      this.torpedoes.delete(id);
    }
    for (const t of torpedoes) {
      let view = this.torpedoes.get(t.id);
      if (!view) {
        view = new TorpedoView(t.side);
        this.torpedoes.set(t.id, view);
        this.add(view);
      }
      view.update(dt, time, t);
    }

    this.fading = this.fading.filter((f) => {
      f.age += dt;
      if (f.age >= f.duration) {
        this.remove(f.object);
        f.dispose();
        return false;
      }
      f.animate(f.age / f.duration, dt);
      return true;
    });
  }

  /** One shot from one muzzle: a hot core in a wide glow, with a flash at both ends. */
  phaser(from: Vector3, end: Vector3, side: Side): void {
    const object = new Group();
    const beam = side === PLAYER ? this.beamAway : this.beamToward;
    const color = side === PLAYER ? 0x00c8ff : 0xffb000;
    const materials = [color, color, 0xffffff].map(
      (c) =>
        new MeshBasicMaterial({
          color: c,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
    );
    span.copy(end).sub(from);
    const length = span.length();
    const radii = [2.6, 1.2, 0.55];
    const beams = materials.map((material, i) => {
      const mesh = new Mesh(beam, material);
      mesh.position.copy(from).addScaledVector(span, 0.5);
      mesh.quaternion.setFromUnitVectors(UP, span.clone().divideScalar(length || 1));
      mesh.scale.set(radii[i], length, radii[i]);
      object.add(mesh);
      return mesh;
    });
    const flare = new SpriteMaterial({
      map: glowTexture(),
      color,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const near = side === PLAYER ? from : end;
    const far = side === PLAYER ? end : from;
    for (const [at, size] of [[near, 1.6], [far, 15]] as const) {
      const sprite = new Sprite(flare);
      sprite.position.copy(at);
      sprite.scale.setScalar(size);
      object.add(sprite);
    }
    this.fade(object, BEAM_TIME, (t) => {
      const left = 1 - t;
      materials[0].opacity = 0.35 * left;
      materials[1].opacity = 0.9 * left;
      materials[2].opacity = left;
      flare.opacity = left;
      // The beam collapses to a thread as it dies.
      beams.forEach((mesh, i) => mesh.scale.set(radii[i] * left, length, radii[i] * left));
    }, () => [...materials, flare].forEach((m) => m.dispose()));
  }

  /** `size` 1 is a torpedo burst, 4 a ship blowing up. */
  explosion(at: Vector3, size: number, color = 0xff8a00): void {
    const object = new Group();
    object.position.copy(at);
    const flash = new SpriteMaterial({
      map: glowTexture(),
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const fire = flash.clone();
    fire.color.set(color);
    const flashSprite = new Sprite(flash);
    const fireSprite = new Sprite(fire);

    const count = Math.round(SPARKS * Math.min(3, size));
    const velocities: Vector3[] = [];
    const geometry = new BufferGeometry();
    const position = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute("position", position);
    for (let i = 0; i < count; i++) {
      velocities.push(
        new Vector3().randomDirection().multiplyScalar(size * (8 + 46 * Math.random() ** 2)),
      );
    }
    const sparks = new PointsMaterial({
      map: glowTexture(),
      color,
      size: 2.2 + size * 1.1,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const points = new Points(geometry, sparks);
    points.frustumCulled = false;
    object.add(fireSprite, flashSprite, points);

    const duration = 0.6 + 0.45 * size;
    this.fade(object, duration, (t) => {
      const seconds = t * duration;
      flashSprite.scale.setScalar(size * 26 * (1 + t));
      flash.opacity = Math.max(0, 1 - t * 4);
      fireSprite.scale.setScalar(size * (20 + 44 * Math.sqrt(t)));
      fire.opacity = (1 - t) ** 2;
      sparks.opacity = 1 - t;
      velocities.forEach((v, i) => position.setXYZ(i, v.x * seconds, v.y * seconds, v.z * seconds));
      position.needsUpdate = true;
    }, () => {
      geometry.dispose();
      for (const m of [flash, fire, sparks]) m.dispose();
    });
  }

  reset(): void {
    for (const f of this.fading) {
      this.remove(f.object);
      f.dispose();
    }
    this.fading = [];
  }

  private fade(
    object: Group,
    duration: number,
    animate: (t: number, dt: number) => void,
    dispose: () => void,
  ): void {
    animate(0, 0);
    this.add(object);
    this.fading.push({ object, age: 0, duration, animate, dispose });
  }
}
