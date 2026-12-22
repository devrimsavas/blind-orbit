import {
  BufferGeometry,
  Color,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Matrix4,
  Shape,
  Vector3,
} from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeGeometries, mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import type { ModelPart } from "../../src/view/modelFile";
import { bakeOcclusion } from "./occlusion";
import { metalness } from "./palette";

export type Point = [number, number, number];

export const mirror = ([x, y, z]: Point): Point => [-x, y, z];

export const lerp = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** A rectangle with cut corners, centred on the origin. */
export function chamferedRect(width: number, height: number, cut: number): Shape {
  const w = width / 2;
  const h = height / 2;
  const c = Math.min(cut, w * 0.95, h * 0.95);
  const s = new Shape();
  s.moveTo(-w + c, -h);
  s.lineTo(w - c, -h);
  s.lineTo(w, -h + c);
  s.lineTo(w, h - c);
  s.lineTo(w - c, h);
  s.lineTo(-w + c, h);
  s.lineTo(-w, h - c);
  s.lineTo(-w, -h + c);
  s.closePath();
  return s;
}

/** A shape pushed out along +Z with bevelled front and back edges, centred in Z. */
export function slab(shape: Shape, depth: number, bevel = 0.006): BufferGeometry {
  const core = Math.max(0.0005, depth - 2 * bevel);
  const g = new ExtrudeGeometry(shape, {
    depth: core,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
  });
  return g.translate(0, 0, -core / 2);
}

/** A box whose edges are all bevelled, so they catch the light. */
export function block(width: number, height: number, depth: number, bevel = 0.008): BufferGeometry {
  const b = Math.min(bevel, width * 0.3, height * 0.3, depth * 0.3);
  return slab(chamferedRect(width, height, b), depth, b);
}

/** Texture coordinates by projecting every face along its main axis. `size` is metres per tile. */
function projectUv(g: BufferGeometry, size: number, offset: number): void {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) [u, v] = [p.getZ(i), p.getY(i)];
    else if (ay >= az) [u, v] = [p.getZ(i), p.getX(i)];
    else [u, v] = [p.getX(i), p.getY(i)];
    uv[i * 2] = u / size + offset;
    uv[i * 2 + 1] = v / size + offset * 1.618;
  }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
}

const COCKPIT_BAKE = { reach: 0.42, maxEdge: 0.16 };

/**
 * Collects parts, then merges them into one textured surface with baked corner
 * shadows, plus ink lines and lights: three draw calls, however detailed.
 */
export class PartBuilder {
  private readonly solid: BufferGeometry[] = [];
  private readonly glowing: BufferGeometry[] = [];
  private readonly edges: BufferGeometry[] = [];
  /** Applied to every part added while it is set. */
  readonly frame = new Matrix4();

  /**
   * `tile` is how many metres one repeat of the panel texture covers.
   * `round` parts are shaded as true curves instead of flat facets.
   */
  add(geometry: BufferGeometry, color: number, matrix = new Matrix4(), tile = 0.55, round = false): void {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position") g.deleteAttribute(name);
    }
    g.computeVertexNormals();
    if (round) g = toCreasedNormals(g, 0.4);
    projectUv(g, tile, this.solid.length * 0.377);

    const c = new Color(color);
    const colors = new Float32Array(g.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute("color", new Float32BufferAttribute(colors, 3));

    // Travels as a second UV set: the only extra attribute tessellation keeps.
    const metal = new Float32Array((colors.length / 3) * 2);
    for (let i = 0; i < metal.length; i += 2) metal[i] = metalness(color);
    g.setAttribute("uv1", new Float32BufferAttribute(metal, 2));

    const place = new Matrix4().multiplyMatrices(this.frame, matrix);
    this.edges.push(new EdgesGeometry(g, 30).applyMatrix4(place));
    this.solid.push(g.applyMatrix4(place));
  }

  glow(geometry: BufferGeometry, matrix = new Matrix4()): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position") g.deleteAttribute(name);
    }
    this.glowing.push(g.applyMatrix4(new Matrix4().multiplyMatrices(this.frame, matrix)));
  }

  at(geometry: BufferGeometry, center: Point, color: number, tile?: number, round?: boolean): void {
    this.add(geometry, color, new Matrix4().makeTranslation(...center), tile, round);
  }

  /**
   * Adds corner shadows reaching `reach` metres, on faces no larger than
   * `maxEdge`. Pass null to skip them for parts seen only from afar.
   */
  build(bake: { reach: number; maxEdge: number } | null = COCKPIT_BAKE): ModelPart {
    let surface = mergeGeometries(this.solid);
    if (bake) {
      // Extra vertices on large faces give the shadows something to live on.
      surface = new TessellateModifier(bake.maxEdge, 5).modify(surface);
      bakeOcclusion(surface, bake.reach);
    }
    const pairs = surface.getAttribute("uv1");
    const metal = Float32Array.from({ length: pairs.count }, (_, i) => pairs.getX(i));
    surface.deleteAttribute("uv1");
    if (metal.some((m) => m > 0)) surface.setAttribute("metal", new Float32BufferAttribute(metal, 1));
    return {
      surface: mergeVertices(surface, 1e-5),
      edges: mergeGeometries(this.edges),
      glow: this.glowing.length > 0 ? mergeGeometries(this.glowing) : null,
    };
  }
}

/**
 * Coordinate frame for a bar from a to b: Z runs along the bar and Y points to
 * the pilot, so layered details always face the inside of the cockpit.
 */
export function barFrame(a: Point, b: Point, eye: Point): { matrix: Matrix4; length: number } {
  const start = new Vector3(...a);
  const end = new Vector3(...b);
  const mid = start.clone().add(end).multiplyScalar(0.5);
  const z = end.clone().sub(start);
  const length = z.length();
  z.divideScalar(length);
  const y = new Vector3(...eye).sub(mid);
  y.addScaledVector(z, -y.dot(z)).normalize();
  const x = new Vector3().crossVectors(y, z);
  return { matrix: new Matrix4().makeBasis(x, y, z).setPosition(mid), length };
}
