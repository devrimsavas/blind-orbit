import {
  BoxGeometry,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  Object3D,
  Vector3,
  type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Point = [number, number, number];

export const mirror = ([x, y, z]: Point): Point => [-x, y, z];

const lerp = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/**
 * Collects low-poly parts and merges them into one mesh per material, so a
 * detailed model still costs only a handful of draw calls (important in VR).
 */
export class PartBuilder {
  private readonly parts = new Map<Material, BufferGeometry[]>();
  /** Applied to every part added while it is set. */
  readonly frame = new Matrix4();

  add(geometry: BufferGeometry, material: Material, matrix?: Matrix4): void {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    }
    if (matrix) g = g.applyMatrix4(matrix);
    g.applyMatrix4(this.frame);
    const list = this.parts.get(material);
    if (list) list.push(g);
    else this.parts.set(material, [g]);
  }

  box(center: Point, size: Point, material: Material): void {
    this.add(
      new BoxGeometry(...size),
      material,
      new Matrix4().makeTranslation(...center),
    );
  }

  /** A box-shaped bar from a to b, optionally only the stretch between two fractions. */
  beam(a: Point, b: Point, width: number, height: number, material: Material, from = 0, to = 1): void {
    const start = new Vector3(...lerp(a, b, from));
    const end = new Vector3(...lerp(a, b, to));
    const o = new Object3D();
    o.position.addVectors(start, end).multiplyScalar(0.5);
    o.lookAt(end);
    o.updateMatrix();
    this.add(new BoxGeometry(width, height, start.distanceTo(end)), material, o.matrix);
  }

  build(): Group {
    const group = new Group();
    for (const [material, list] of this.parts) {
      group.add(new Mesh(mergeGeometries(list), material));
    }
    return group;
  }
}
