import {
  BoxGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  Matrix4,
  TubeGeometry,
  Vector3,
} from "three";
import {
  barFrame,
  block,
  chamferedRect,
  lerp,
  mirror,
  type PartBuilder,
  type Point,
  slab,
} from "./geometry";
import { BLUE, DARK, RUBBER, STEEL, WHITE } from "./palette";

/** Point inside the cabin that all frame details face. */
const EYE: Point = [0, -0.12, -0.2];

// Right-hand corner points of the canopy; the left side is mirrored.
const TOP: Point = [0.62, 0.57, -1.12];
const NOSE: Point = [0.53, -0.4, -1.5];
const SILL: Point = [0.93, -0.46, -0.72];
const REAR_TOP: Point = [0.6, 0.68, 0.55];
const REAR_SILL: Point = [0.96, -0.46, 0.62];

interface StrutOptions {
  width: number;
  height: number;
  color?: number;
  /** Painted stretches as fractions of the length. */
  bands?: [number, number][];
  /** Puts a light strip along the edge that faces this point. */
  lightToward?: Point;
}

/** A layered window strut: rubber seal outside, body, raised cover plate inside. */
function strut(b: PartBuilder, from: Point, to: Point, options: StrutOptions): void {
  const { width: w, height: h, color = WHITE, bands = [], lightToward } = options;
  const { matrix, length } = barFrame(from, to, EYE);
  const put = (
    width: number,
    height: number,
    y: number,
    tint: number,
    start = 0,
    end = 1,
    cut = 0.012,
  ) => {
    const stretch = length * (end - start);
    const local = new Matrix4().makeTranslation(0, y, length * ((start + end) / 2 - 0.5));
    b.add(slab(chamferedRect(width, height, cut), stretch, 0), tint, matrix.clone().multiply(local), 0.95);
  };

  put(w * 1.55, h * 0.3, -h * 0.5, RUBBER);
  put(w * 1.3, h * 0.3, -h * 0.3, STEEL);
  put(w, h, 0, color, 0, 1, w * 0.2);
  put(w * 0.52, h * 0.3, h * 0.52, STEEL, 0.13, 0.87);
  for (const [start, end] of bands) {
    put(w * 1.05, h * 1.04, 0, BLUE, start, end, w * 0.2);
    put(w * 0.56, h * 0.32, h * 0.53, BLUE, start, end);
  }

  if (lightToward) {
    const x = new Vector3().setFromMatrixColumn(matrix, 0);
    const mid = new Vector3().setFromMatrixPosition(matrix);
    const side = Math.sign(x.dot(new Vector3(...lightToward).sub(mid)));
    const local = new Matrix4().makeTranslation(side * w * 0.575, -h * 0.12, 0);
    b.glow(new BoxGeometry(w * 0.09, h * 0.08, length * 0.86), matrix.clone().multiply(local));
  }
}

/** The bolted hexagonal plate where struts meet. */
function joint(b: PartBuilder, at: Point, radius: number, height: number): void {
  const y = new Vector3(...EYE).sub(new Vector3(...at)).normalize();
  const x = new Vector3(0, 0, 1).cross(y).normalize();
  const z = new Vector3().crossVectors(x, y);
  const m = new Matrix4().makeBasis(x, y, z).setPosition(...at);
  const move = (dx: number, dy: number, dz: number) =>
    m.clone().multiply(new Matrix4().makeTranslation(dx, dy, dz));

  b.add(new CylinderGeometry(radius * 0.86, radius, height, 8), WHITE, m, 0.9);
  b.add(new CylinderGeometry(radius * 0.58, radius * 0.66, 0.016, 8), STEEL, move(0, height / 2 + 0.006, 0), 0.7);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2;
    const r = radius * 0.44;
    b.add(
      new CylinderGeometry(0.0055, 0.0065, 0.01, 6),
      DARK,
      move(Math.sin(a) * r, height / 2 + 0.017, Math.cos(a) * r),
    );
  }
}

function pipe(b: PartBuilder, points: Point[], radius: number, color: number): void {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  b.add(new TubeGeometry(curve, points.length * 7, radius, 7), color);
}

export function buildCanopy(b: PartBuilder): void {
  const front = { width: 0.1, height: 0.1 };
  const topMiddle: Point = [0, 0.57, -1.12];
  strut(b, mirror(TOP), TOP, { ...front, lightToward: [0, 0, -1.12] });
  // Thicker centre housing on the top beam, as in the drawing.
  b.at(block(0.56, 0.13, 0.13, 0.025), topMiddle, STEEL);
  b.at(block(0.42, 0.075, 0.03, 0.01), [0, 0.565, -1.045], DARK);
  for (const x of [-0.15, -0.09, 0.09, 0.15]) {
    b.at(new CylinderGeometry(0.009, 0.009, 0.012, 8).rotateX(Math.PI / 2), [x, 0.565, -1.026], STEEL);
  }
  b.glow(new BoxGeometry(0.075, 0.018, 0.006), new Matrix4().makeTranslation(0, 0.565, -1.029));

  strut(b, mirror(NOSE), NOSE, { width: 0.1, height: 0.09 });
  strut(b, [-0.62, 0.7, -0.02], [0.62, 0.7, -0.02], { width: 0.09, height: 0.07, color: STEEL });

  for (const side of [(p: Point) => p, mirror]) {
    const [top, nose, sill, rearTop, rearSill] = [TOP, NOSE, SILL, REAR_TOP, REAR_SILL].map(side);
    const windowCenter = side([0.95, 0.1, 0]);
    const quarterCenter = side([0.7, -0.05, -1.1]);

    strut(b, top, nose, {
      width: 0.075,
      height: 0.085,
      color: STEEL,
      bands: [[0.36, 0.6]],
      lightToward: quarterCenter,
    });
    strut(b, top, sill, {
      width: 0.1,
      height: 0.1,
      bands: [[0.38, 0.64]],
      lightToward: windowCenter,
    });
    strut(b, top, rearTop, {
      width: 0.1,
      height: 0.09,
      bands: [[0.2, 0.42]],
      lightToward: windowCenter,
    });
    strut(b, nose, sill, { width: 0.11, height: 0.1 });
    strut(b, sill, rearSill, {
      width: 0.17,
      height: 0.11,
      bands: [[0.13, 0.36]],
      lightToward: windowCenter,
    });
    strut(b, rearTop, rearSill, { width: 0.13, height: 0.12, color: STEEL });

    joint(b, top, 0.1, 0.15);
    joint(b, sill, 0.125, 0.15);
    joint(b, nose, 0.085, 0.115);
    joint(b, rearTop, 0.11, 0.13);
  }
}

export function buildInterior(b: PartBuilder): void {
  for (const s of [1, -1]) {
    // Side wall: ribbed, with a padded lower half and a conduit running along it.
    b.at(block(0.05, 0.78, 1.75, 0.01), [s * 0.99, -0.88, -0.08], STEEL, 0.8);
    for (const z of [-0.8, -0.4, 0, 0.4]) {
      b.at(block(0.07, 0.6, 0.06, 0.012), [s * 0.955, -0.85, z], DARK);
    }
    pipe(b, [[s * 0.93, -0.6, 0.6], [s * 0.925, -0.6, 0.1], [s * 0.925, -0.6, -0.5], [s * 0.8, -0.63, -0.95]], 0.016, RUBBER);
    pipe(b, [[s * 0.94, -0.645, 0.6], [s * 0.935, -0.645, 0.1], [s * 0.935, -0.645, -0.5], [s * 0.82, -0.68, -0.95]], 0.012, BLUE);

    // Side console.
    b.at(block(0.3, 0.3, 1.16, 0.025), [s * 0.75, -0.9, -0.06], STEEL, 0.7);
    b.at(block(0.24, 0.02, 1.02, 0.008), [s * 0.75, -0.745, -0.06], DARK, 0.6);
    b.at(block(0.2, 0.03, 0.26, 0.01), [s * 0.75, -0.728, -0.4], WHITE, 0.6);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const at: Point = [s * 0.75 + (col - 1.5) * 0.042, -0.707, -0.47 + row * 0.066];
        b.at(block(0.028, 0.018, 0.04, 0.005), at, (row + col) % 5 === 0 ? BLUE : RUBBER);
      }
    }
    // Lever in its slot.
    b.at(block(0.05, 0.014, 0.3, 0.005), [s * 0.75, -0.731, -0.04], RUBBER);
    b.at(block(0.022, 0.09, 0.022, 0.005), [s * 0.75, -0.69, -0.1], STEEL);
    b.at(block(0.085, 0.034, 0.036, 0.01), [s * 0.75, -0.64, -0.1], WHITE);
    b.glow(new BoxGeometry(0.008, 0.004, 0.25), new Matrix4().makeTranslation(s * 0.79, -0.722, -0.04));
    for (const z of [0.2, 0.28, 0.36]) {
      b.at(new CylinderGeometry(0.022, 0.026, 0.034, 10), [s * 0.75, -0.72, z], WHITE);
    }

    // Lower dashboard flank down to the floor, pedals in the footwell.
    b.at(block(0.34, 0.5, 0.05, 0.012), [s * 0.45, -1.0, -1.12], DARK, 0.8);
    b.at(block(0.13, 0.17, 0.03, 0.012).rotateX(-0.5), [s * 0.36, -1.06, -0.98], STEEL);
    for (const dy of [-0.045, 0, 0.045]) {
      b.at(block(0.11, 0.012, 0.014, 0.003), [s * 0.36, -1.06 + dy * 0.88, -0.962 + dy * 0.48], RUBBER);
    }
    // Seat bolsters.
    b.at(block(0.1, 0.8, 0.2, 0.03), [s * 0.29, -0.5, 0.42], WHITE, 0.8);
    b.at(block(0.09, 0.07, 0.5, 0.02), [s * 0.4, -0.72, 0.18], RUBBER);
  }

  // Hull below the front windows.
  b.at(block(1.2, 0.85, 0.05, 0.01), [0, -0.83, -1.52], DARK, 0.9);
  for (const s of [1, -1]) {
    const m = new Matrix4().makeRotationY(s * 0.474).setPosition(s * 0.76, -0.87, -1.12);
    b.add(block(0.05, 0.8, 0.96, 0.01), DARK, m, 0.9);
  }

  b.at(block(2, 0.05, 2.5, 0.01), [0, -1.25, -0.3], DARK, 0.9);
  // Pedestal between the pilot's legs, carrying the stick.
  b.at(block(0.27, 0.42, 0.46, 0.03), [0, -1.06, -0.75], STEEL, 0.6);
  b.at(block(0.2, 0.02, 0.24, 0.008), [0, -0.845, -0.69], DARK, 0.5);

  // Rear bulkhead with door frame, and the seat.
  b.at(block(2.1, 2.1, 0.06, 0.01), [0, -0.2, 0.74], DARK, 0.9);
  for (const s of [1, -1]) b.at(block(0.1, 1.9, 0.08, 0.02), [s * 0.52, -0.25, 0.7], STEEL);
  b.at(block(1.14, 0.1, 0.08, 0.02), [0, 0.62, 0.7], STEEL);
  b.at(block(0.52, 0.95, 0.13, 0.035), [0, -0.5, 0.46], DARK, 0.6);
  b.at(block(0.34, 0.24, 0.12, 0.035), [0, 0.12, 0.42], BLUE, 0.6);
  b.at(block(0.56, 0.13, 0.55, 0.03), [0, -0.9, 0.2], DARK, 0.6);
}

/** The needle nose reaching out in front of the windscreen. */
export function buildNose(b: PartBuilder): void {
  const alongNose = new Matrix4().makeRotationX(-Math.PI / 2 - 0.035).setPosition(0, -1.12, -5.4);
  const section = (from: number, to: number, color: number, swell = 0) => {
    const radius = (t: number) => 0.5 - 0.48 * t + swell;
    const g = new CylinderGeometry(radius(to), radius(from), 8 * (to - from), 8, 1);
    const shift = new Matrix4().makeTranslation(0, 8 * ((from + to) / 2 - 0.5), 0);
    b.add(g, color, alongNose.clone().multiply(shift), 1.6);
  };
  section(0, 1, WHITE);
  section(0.52, 0.64, BLUE, 0.006);
  const tip = lerp([0, -1.12, -1.4], [0, -1.26, -9.4], 1);
  b.at(new CylinderGeometry(0.004, 0.02, 0.5, 5).rotateX(-Math.PI / 2), tip, STEEL);
}
