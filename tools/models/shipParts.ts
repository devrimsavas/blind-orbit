import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  ShapeUtils,
  Vector2,
} from "three";

// Building blocks for ship hulls. X is to the right, Y up, Z towards the engines.

export type Triangle = [number[], number[], number[]];

export function solid(triangles: Triangle[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(triangles.flat(2), 3));
  return g;
}

/** Mirrors a part to the other wing, keeping its faces outward. */
export function mirrored(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute("position").array;
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 9) {
    for (const k of [0, 6, 3]) out.push(-p[i + k], p[i + k + 1], p[i + k + 2]);
  }
  const m = new BufferGeometry();
  m.setAttribute("position", new Float32BufferAttribute(out, 3));
  return m;
}

export interface PlatePoint {
  x: number;
  z: number;
  /** Half thickness. */
  t: number;
}

/** A flat plate with sharp edges. `height` bends it along X, for drooping wings. */
export function plate(points: PlatePoint[], height: (x: number) => number = () => 0): BufferGeometry {
  const contour = points.map((p) => new Vector2(p.x, p.z));
  if (ShapeUtils.isClockWise(contour)) {
    contour.reverse();
    points = [...points].reverse();
  }
  const top = points.map((p) => [p.x, height(p.x) + p.t, p.z]);
  const bottom = points.map((p) => [p.x, height(p.x) - p.t, p.z]);
  const triangles: Triangle[] = [];
  for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
    // Seen from above, X to the right and Z towards the viewer turn the winding around.
    const area = ShapeUtils.area([contour[a], contour[b], contour[c]]);
    const [i, j] = area > 0 ? [c, b] : [b, c];
    triangles.push([top[a], top[i], top[j]], [bottom[a], bottom[j], bottom[i]]);
  }
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    triangles.push([top[i], top[j], bottom[i]], [top[j], bottom[j], bottom[i]]);
  }
  return solid(triangles);
}

/** One eight-sided cross section of a hull. */
export interface Section {
  z: number;
  x?: number;
  top: number;
  mid: number;
  bottom: number;
  yTop: number;
  yMid: number;
  yBottom: number;
}

/** Skin over a row of cross sections, closed at both ends. */
export function loft(sections: Section[]): BufferGeometry {
  const rings = sections.map((s) => {
    const cx = s.x ?? 0;
    return [
      [s.top, s.yTop],
      [s.mid, s.yMid + 8],
      [s.mid, s.yMid - 8],
      [s.bottom, s.yBottom],
      [-s.bottom, s.yBottom],
      [-s.mid, s.yMid - 8],
      [-s.mid, s.yMid + 8],
      [-s.top, s.yTop],
    ].map(([x, y]) => [cx + x, y, s.z]);
  });
  const triangles: Triangle[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < 8; k++) {
      const n = (k + 1) % 8;
      const [a, b, c, d] = [rings[i][k], rings[i][n], rings[i + 1][n], rings[i + 1][k]];
      triangles.push([a, c, b], [a, d, c]);
    }
  }
  const front = rings[0];
  const back = rings[rings.length - 1];
  for (let k = 1; k < 7; k++) {
    triangles.push([front[0], front[k], front[k + 1]], [back[0], back[k + 1], back[k]]);
  }
  return solid(triangles);
}

/** A round bar along Z, tapering from the front radius to the rear one. */
export const tube = (
  front: number,
  rear: number,
  length: number,
  x: number,
  y: number,
  z: number,
  sides = 8,
): BufferGeometry =>
  new CylinderGeometry(front, rear, length, sides).rotateX(-Math.PI / 2).translate(x, y, z);
