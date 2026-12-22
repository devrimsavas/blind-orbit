import { Matrix4, type BufferGeometry } from "three";
import { block, PartBuilder } from "./geometry";
import { loft, mirrored, plate, tube, type PlatePoint, type Section } from "./shipParts";

// Measured from public/images/player_ship.jpeg, in drawing pixels.
const PIXEL = 0.035;
const TILE = 560;
const HULL = 0xf2f6fc;
const PANEL = 0xb4bfcc;
const STEEL = 0x66717f;
const BLACK = 0x161b22;
const BLUE = 0x0a5cff;
const GLASS = 0x2b5f8c;

/** The needle: from the tip to the start of the engine block. */
const BODY: Section[] = [
  { z: -465, top: 0.6, yTop: -10, mid: 1, yMid: -12, bottom: 0.6, yBottom: -14 },
  { z: -352, top: 9, yTop: 4, mid: 22, yMid: -11, bottom: 10, yBottom: -26 },
  { z: -220, top: 17, yTop: 18, mid: 40, yMid: -9, bottom: 19, yBottom: -36 },
  { z: -100, top: 24, yTop: 32, mid: 55, yMid: -6, bottom: 27, yBottom: -46 },
  { z: 30, top: 34, yTop: 46, mid: 66, yMid: -2, bottom: 36, yBottom: -62 },
  { z: 105, top: 38, yTop: 80, mid: 70, yMid: 2, bottom: 40, yBottom: -70 },
  { z: 300, top: 36, yTop: 74, mid: 66, yMid: 2, bottom: 40, yBottom: -68 },
];

/** The body's cross section anywhere along its length, slightly inflated for paint. */
function bodyAt(z: number, inflate = 0): Section {
  let i = 0;
  while (i < BODY.length - 2 && BODY[i + 1].z < z) i++;
  const [a, b] = [BODY[i], BODY[i + 1]];
  const t = (z - a.z) / (b.z - a.z);
  const mix = (key: keyof Section) => (a[key] ?? 0) + ((b[key] ?? 0) - (a[key] ?? 0)) * t;
  return {
    z,
    top: mix("top") + inflate * 0.5,
    yTop: mix("yTop") + inflate,
    mid: mix("mid") + inflate,
    yMid: mix("yMid"),
    bottom: mix("bottom") + inflate * 0.5,
    yBottom: mix("yBottom") - inflate,
  };
}

/** One of the four intake pods around the engine block. */
function pod(z: number, side: 1 | -1, scale: number): Section {
  const y = side * 33;
  return {
    z,
    x: 70,
    top: 17 * scale,
    yTop: y + 34 * scale,
    mid: 28 * scale,
    yMid: y,
    bottom: 17 * scale,
    yBottom: y - 34 * scale,
  };
}

export function buildPlayerShip(): PartBuilder {
  const b = new PartBuilder();
  b.frame.makeScale(PIXEL, PIXEL, PIXEL);
  const add = (g: BufferGeometry, color: number) => b.add(g, color, undefined, TILE);
  const both = (g: BufferGeometry, color: number) => {
    const flat = g.index ? g.toNonIndexed() : g;
    add(flat, color);
    add(mirrored(flat), color);
  };

  add(loft(BODY), HULL);
  // Paint: ring around the nose, band around the engine block, spine stripe.
  add(loft([bodyAt(-262, 1.5), bodyAt(-220, 1.5)]), BLUE);
  add(loft([bodyAt(158, 1.5), bodyAt(200, 1.5)]), BLUE);
  for (const [from, to] of [[-352, -220], [-220, -100]]) {
    const [p, q] = [bodyAt(from), bodyAt(to)];
    const stripe = (s: Section): Section => ({
      z: s.z,
      top: s.top * 0.62,
      yTop: s.yTop + 1.4,
      mid: s.top * 0.7,
      yMid: s.yTop - 8,
      bottom: s.top * 0.5,
      yBottom: s.yTop - 18,
    });
    add(loft([stripe(p), stripe(q)]), BLUE);
  }

  // Canopy: tinted glass between white ribs.
  const canopy = (z: number, height: number, width: number, grow = 0): Section => ({
    z,
    top: width * 0.62 + grow,
    yTop: height + grow,
    mid: width + grow,
    yMid: height * 0.42 + 6,
    bottom: width * 0.8,
    yBottom: 0,
  });
  add(loft([canopy(-98, 33, 34), canopy(8, 74, 45), canopy(92, 84, 46)]), GLASS);
  add(loft([canopy(2, 73, 45, 2.2), canopy(13, 76, 45, 2.2)]), HULL);
  add(loft([canopy(84, 84, 46, 2.4), canopy(100, 85, 47, 2.4)]), HULL);
  add(loft([canopy(-104, 31, 34, 2), canopy(-92, 36, 36, 2)]), HULL);
  const ridge = new Matrix4().makeRotationX(-0.375).setPosition(0, 55, -46);
  b.add(block(5, 5, 112, 1), HULL, ridge, TILE);

  // Intake pods with dark mouths.
  for (const side of [1, -1] as const) {
    both(loft([pod(104, side, 0.8), pod(132, side, 1), pod(306, side, 1)]), PANEL);
    both(loft([pod(98, side, 0.6), pod(108, side, 0.66)]), BLACK);
    both(loft([pod(158, side, 1.05), pod(200, side, 1.05)]), BLUE);
  }

  // Four fins, shorter than drawn, set in an X around the engine.
  const fin: PlatePoint[] = [
    { x: -14, z: 190, t: 5 },
    { x: 118, z: 272, t: 2.4 },
    { x: 124, z: 318, t: 2.4 },
    { x: -14, z: 306, t: 5 },
  ];
  const paint: PlatePoint[] = [
    { x: 58, z: 234.5, t: 4.4 },
    { x: 88, z: 253, t: 3.9 },
    { x: 90, z: 315.4, t: 3.9 },
    { x: 58, z: 312.6, t: 4.4 },
  ];
  for (const side of [1, -1]) {
    const place = new Matrix4().makeRotationZ(side * 0.56).setPosition(86, side * 46, 0);
    both(plate(fin).applyMatrix4(place), HULL);
    both(plate(paint).applyMatrix4(place), BLUE);
  }

  // Six-sided engine.
  add(tube(62, 60, 24, 0, 5, 316, 6), STEEL);
  add(tube(52, 52, 12, 0, 5, 332, 6), BLACK);
  add(tube(60, 50, 50, 0, 7, 360, 6), STEEL);
  b.glow(tube(42, 40, 6, 0, 7, 387, 6));

  // Weapons: phasers beside the nose, torpedo tube below.
  both(tube(4, 6, 46, 35, -10, -298), STEEL);
  add(tube(9, 12, 90, 0, -48, -128), STEEL);
  add(tube(6, 8, 22, 0, -48, -180), BLACK);
  // Service hatches.
  both(block(20, 3, 26, 1).translate(16, 78, 240), PANEL);
  return b;
}
