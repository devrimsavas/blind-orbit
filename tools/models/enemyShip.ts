import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Matrix4,
  ShapeUtils,
  Vector2,
} from "three";
import { block, PartBuilder } from "./geometry";

// Measured from public/images/enemy_ship.jpeg, in drawing pixels.
// X is to the right wing, Y up, Z towards the engines.
const PIXEL = 0.0377;
const GRAPHITE = 0x59616c;
const PLATE = 0x4a525d;
const BLACK = 0x15181d;
const YELLOW = 0xffc400;
const TILE = 560;

type Triangle = [number[], number[], number[]];

function solid(triangles: Triangle[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(triangles.flat(2), 3));
  return g;
}

/** Mirrors a part to the other wing, keeping its faces outward. */
function mirrored(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute("position").array;
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 9) {
    for (const k of [0, 6, 3]) out.push(-p[i + k], p[i + k + 1], p[i + k + 2]);
  }
  const m = new BufferGeometry();
  m.setAttribute("position", new Float32BufferAttribute(out, 3));
  return m;
}

/** The wing droops towards its tip. */
const wingHeight = (x: number) => 14 - 0.235 * (x - 70);

interface WingPoint {
  x: number;
  z: number;
  /** Half thickness. */
  t: number;
}

/** A plate following the wing's surface. */
function plate(points: WingPoint[]): BufferGeometry {
  const contour = points.map((p) => new Vector2(p.x, p.z));
  if (ShapeUtils.isClockWise(contour)) {
    contour.reverse();
    points = [...points].reverse();
  }
  const top = points.map((p) => [p.x, wingHeight(p.x) + p.t, p.z]);
  const bottom = points.map((p) => [p.x, wingHeight(p.x) - p.t, p.z]);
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

/** Skin over a row of eight-sided cross sections, closed at both ends. */
interface Section {
  z: number;
  x?: number;
  top: number;
  mid: number;
  bottom: number;
  yTop: number;
  yMid: number;
  yBottom: number;
}

function loft(sections: Section[]): BufferGeometry {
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

export function buildEnemyShip(): PartBuilder {
  const b = new PartBuilder();
  b.frame.makeScale(PIXEL, PIXEL, PIXEL);
  const add = (g: BufferGeometry, color: number) => b.add(g, color, undefined, TILE);
  const both = (g: BufferGeometry, color: number) => {
    const flat = g.index ? g.toNonIndexed() : g;
    add(flat, color);
    add(mirrored(flat), color);
  };
  const tube = (r1: number, r2: number, length: number, x: number, y: number, z: number, sides = 8) =>
    new CylinderGeometry(r1, r2, length, sides).rotateX(-Math.PI / 2).translate(x, y, z);

  // Wing with its long forward prong.
  const wing: WingPoint[] = [
    { x: 78, z: -435, t: 2 },
    { x: 110, z: -380, t: 5 },
    { x: 180, z: -50, t: 12 },
    { x: 330, z: 65, t: 8 },
    { x: 345, z: 75, t: 8 },
    { x: 345, z: 173, t: 7 },
    { x: 157, z: 268, t: 14 },
    { x: 60, z: 270, t: 20 },
    { x: 55, z: -60, t: 20 },
    { x: 80, z: -110, t: 14 },
  ];
  both(plate(wing), GRAPHITE);

  // Yellow leading edge, with the hazard stripes in its middle.
  const strip = (from: [number, number, number], to: [number, number, number], width: number) => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const l = Math.hypot(dx, dz);
    const [nx, nz] = [(-dz / l) * width, (dx / l) * width];
    // Slightly thicker than the wing, so the paint sits on top of it.
    both(
      plate([
        { x: from[0], z: from[1], t: from[2] + 1.2 },
        { x: to[0], z: to[1], t: to[2] + 1.2 },
        { x: to[0] + nx, z: to[1] + nz, t: to[2] + 2.2 },
        { x: from[0] + nx, z: from[1] + nz, t: from[2] + 2.2 },
      ]),
      YELLOW,
    );
  };
  const edge = (t: number): [number, number, number] => [110 + 70 * t, -380 + 330 * t, 5 + 7 * t];
  strip([81, -430, 2.2], [110, -380, 5], 14);
  strip(edge(0), edge(0.56), 20);
  for (const t of [0.61, 0.69, 0.77]) strip(edge(t), edge(t + 0.045), 24);
  strip(edge(0.86), edge(1), 24);
  strip([180, -50, 12], [330, 65, 8], 24);
  strip([343, 176, 7], [160, 268, 14], 34);

  // Fuselage, canopy hump and the glowing eye.
  add(
    loft([
      { z: -202, top: 26, yTop: 14, mid: 35, yMid: -8, bottom: 26, yBottom: -32 },
      { z: -110, top: 30, yTop: 40, mid: 62, yMid: -4, bottom: 36, yBottom: -46 },
      { z: 15, top: 43, yTop: 80, mid: 76, yMid: 4, bottom: 44, yBottom: -52 },
      { z: 120, top: 41, yTop: 78, mid: 73, yMid: 4, bottom: 44, yBottom: -50 },
      { z: 303, top: 27, yTop: 50, mid: 46, yMid: 4, bottom: 30, yBottom: -40 },
    ]),
    GRAPHITE,
  );
  add(
    loft([
      { z: -120, top: 22, yTop: 42, mid: 34, yMid: 32, bottom: 20, yBottom: 10 },
      { z: 8, top: 34, yTop: 86, mid: 46, yMid: 66, bottom: 20, yBottom: 30 },
      { z: 40, top: 34, yTop: 84, mid: 46, yMid: 68, bottom: 20, yBottom: 30 },
    ]),
    BLACK,
  );
  for (const [z, w] of [[150, 44], [230, 36]]) add(block(w, 8, 46, 3).translate(0, z === 150 ? 74 : 63, z), PLATE);
  b.glow(block(66, 13, 8, 2).translate(0, 6, -204));
  for (const s of [1, -1]) {
    const slant = new Matrix4().makeRotationY(s * 0.3).setPosition(s * 47, 14, -158);
    b.glow(block(7, 10, 96, 2), slant);
  }

  // Engines.
  const engine = (z: number, scale: number): Section => ({
    z,
    x: 108,
    top: 28 * scale,
    yTop: 8 + 50 * scale,
    mid: 50 * scale,
    yMid: 4,
    bottom: 28 * scale,
    yBottom: 2 - 54 * scale,
  });
  both(loft([engine(80, 0.86), engine(112, 1), engine(284, 1)]), PLATE);
  both(loft([engine(72, 0.66), engine(84, 0.7)]), BLACK);
  both(tube(44, 36, 42, 108, 3, 304, 10), GRAPHITE);
  for (const s of [1, -1]) b.glow(tube(30, 30, 8, s * 108, 3, 326, 10));
  both(block(34, 7, 62, 3).translate(108, 60, 232), GRAPHITE);

  // Guns: phasers at the wing tips and under the prongs, torpedo tube below.
  both(tube(9, 12, 60, 332, wingHeight(332) - 16, 62), PLATE);
  both(tube(5, 5, 70, 332, wingHeight(332) - 16, -2), BLACK);
  both(tube(8, 6, 26, 332, wingHeight(332) - 16, -48), PLATE);
  both(tube(5, 7, 78, 72, wingHeight(72) - 12, -318), BLACK);
  add(tube(16, 19, 96, 0, -62, -110), PLATE);
  add(tube(11, 14, 44, 0, -62, -178), BLACK);
  add(block(26, 26, 110, 6).translate(0, -52, -30), PLATE);
  return b;
}
