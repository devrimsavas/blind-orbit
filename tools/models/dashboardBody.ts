import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  LatheGeometry,
  Matrix4,
  Shape,
  Vector2,
} from "three";
import {
  BUTTON_STEP,
  BUTTON_Y,
  GAUGE_HEIGHT,
  GAUGE_X,
  GAUGE_Y,
  NAV_Y,
  TRANSFER_HEIGHT,
  TRANSFER_WIDTH,
} from "../../src/view/dashboardLayout";
import { block, chamferedRect, mirror, type PartBuilder, type Point, slab } from "./geometry";
import { DARK, RUBBER, STEEL, WHITE } from "./palette";

/** The centre of the dashboard is a half circle around the radar. */
const ARCH_RADIUS = 0.205;
const SHOULDER_Y = 0.175;
const ARCH_START = Math.asin((SHOULDER_Y - NAV_Y) / ARCH_RADIUS);
const ARCH_STEPS = 48;
/** Steps of full circles; fine enough to look round from the pilot's seat. */
const ROUND = 96;

/** Points on a circle around the radar, from right to left over the top. */
function arch(radius: number, start = ARCH_START): [number, number][] {
  return Array.from({ length: ARCH_STEPS + 1 }, (_, i) => {
    const angle = start + (Math.PI - 2 * start) * (i / ARCH_STEPS);
    return [radius * Math.cos(angle), NAV_Y + radius * Math.sin(angle)];
  });
}

/** A curved bar that follows the arch. */
function archBar(inner: number, outer: number, start: number): Shape {
  return new Shape([...arch(outer, start), ...arch(inner, start).reverse()].map(([x, y]) => new Vector2(x, y)));
}

/** Upper right part of the outline, from the foot of the arch to the lower corner. */
const OUTLINE: [number, number][] = [
  [ARCH_RADIUS * Math.cos(ARCH_START), SHOULDER_Y],
  [0.49, 0.175],
  [0.65, 0.03],
  [0.65, -0.36],
];

function outlineShape(): Shape {
  const right = OUTLINE.slice(1);
  const left = right.map(([x, y]): [number, number] => [-x, y]);
  return new Shape([...right.reverse(), ...arch(ARCH_RADIUS), ...left].map(([x, y]) => new Vector2(x, y)));
}

/** A rectangular frame with a rectangular opening. */
function bezel(width: number, height: number, rim: number, depth: number, cut: number) {
  const shape = chamferedRect(width, height, cut);
  shape.holes.push(chamferedRect(width - 2 * rim, height - 2 * rim, cut * 0.6));
  return slab(shape, depth, Math.min(0.004, rim * 0.25));
}

/** Static dashboard body. Expects `b.frame` to be DASH_FRAME. */
export function buildDashboardBody(b: PartBuilder): void {
  b.at(slab(outlineShape(), 0.24, 0.012), [0, 0, -0.12], STEEL, 0.75);

  // Glare shield: a hood that reaches over the screens and shades them.
  const hood = (p: Point, q: Point) => {
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const m = new Matrix4()
      .makeRotationZ(Math.atan2(dy, dx))
      .setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, -0.03);
    b.add(block(Math.hypot(dx, dy) + 0.022, 0.03, 0.2, 0.008), WHITE, m, 0.6);
    const lip = m.clone().multiply(new Matrix4().makeTranslation(0, -0.004, 0.103));
    b.add(block(Math.hypot(dx, dy) + 0.004, 0.018, 0.014, 0.004), RUBBER, lip);
  };
  b.at(slab(archBar(ARCH_RADIUS - 0.015, ARCH_RADIUS + 0.015, ARCH_START - 0.05), 0.2, 0.008), [0, 0, -0.03], WHITE, 0.6, true);
  b.at(slab(archBar(ARCH_RADIUS - 0.013, ARCH_RADIUS + 0.005, ARCH_START - 0.02), 0.014, 0.004), [0, 0, 0.073], RUBBER, 0.55, true);
  for (let i = 0; i < OUTLINE.length - 1; i++) {
    const p: Point = [...OUTLINE[i], 0];
    const q: Point = [...OUTLINE[i + 1], 0];
    hood(p, q);
    hood(mirror(q), mirror(p));
  }

  // Centre plate with the stepped round bezel.
  b.at(new CylinderGeometry(0.2, 0.204, 0.02, ROUND).rotateX(Math.PI / 2), [0, NAV_Y, 0.006], DARK, 0.6, true);
  // From the outside in: this order makes the faces look at the pilot.
  const profile = [
    [0.192, 0.0],
    [0.188, 0.021],
    [0.182, 0.024],
    [0.178, 0.034],
    [0.156, 0.034],
    [0.149, 0.026],
    [0.147, 0.0],
  ].map(([r, y]) => new Vector2(r, y));
  b.at(new LatheGeometry(profile, ROUND).rotateX(Math.PI / 2), [0, NAV_Y, 0.014], WHITE, 0.5, true);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    b.at(
      new CylinderGeometry(0.0055, 0.0055, 0.006, 16).rotateX(Math.PI / 2),
      [0.167 * Math.cos(angle), NAV_Y + 0.167 * Math.sin(angle), 0.049],
      STEEL,
      0.55,
      true,
    );
  }

  for (const s of [-1, 1]) {
    // Tall gauge: outer plate, white bezel, rubber gasket.
    b.at(slab(chamferedRect(0.225, GAUGE_HEIGHT + 0.058, 0.03), 0.018, 0.005), [s * GAUGE_X, GAUGE_Y, 0.006], DARK, 0.6);
    b.at(bezel(0.21, GAUGE_HEIGHT + 0.038, 0.017, 0.028, 0.024), [s * GAUGE_X, GAUGE_Y, 0.022], WHITE, 0.5);
    b.at(bezel(0.18, GAUGE_HEIGHT + 0.008, 0.006, 0.014, 0.014), [s * GAUGE_X, GAUGE_Y, 0.022], RUBBER);

    // Housing of the wide energy key.
    b.at(block(0.208, 0.112, 0.06, 0.014), [s * (GAUGE_X + 0.012), BUTTON_Y, 0.022], WHITE, 0.6);
    b.at(
      bezel(TRANSFER_WIDTH + 0.014, TRANSFER_HEIGHT + 0.014, 0.008, 0.016, 0.012),
      [s * (GAUGE_X + 0.012), BUTTON_Y, 0.054],
      RUBBER,
    );

    // Outer wing: vented service panel with status lamps.
    const wing = new Shape();
    wing.moveTo(s * 0.455, -0.16);
    wing.lineTo(s * 0.615, -0.16);
    wing.lineTo(s * 0.615, 0.01);
    wing.lineTo(s * 0.505, 0.115);
    wing.lineTo(s * 0.455, 0.115);
    b.at(slab(wing, 0.018, 0.005), [0, 0, 0.012], WHITE, 0.6);
    for (let i = 0; i < 4; i++) {
      b.at(block(0.1, 0.011, 0.01, 0.002), [s * 0.535, -0.055 - i * 0.024, 0.022], RUBBER);
    }
    for (let i = 0; i < 3; i++) {
      const y = 0.055 - i * 0.03;
      b.at(new CylinderGeometry(0.011, 0.011, 0.01, 8).rotateX(Math.PI / 2), [s * 0.484, y, 0.023], RUBBER);
      if (i === 0) {
        b.glow(new CircleGeometry(0.007, 10), new Matrix4().makeTranslation(s * 0.484, y, 0.0285));
      }
    }
    for (const y of [0.05, 0.005]) {
      b.at(block(0.012, 0.03, 0.022, 0.003), [s * 0.545, y - 0.01, 0.03], STEEL);
    }
  }

  // Button housing.
  b.at(block(0.5, 0.118, 0.06, 0.014), [0, BUTTON_Y, 0.022], WHITE, 0.6);
  for (let i = 0; i < 5; i++) {
    b.at(bezel(0.085, 0.085, 0.008, 0.016, 0.012), [(i - 2) * BUTTON_STEP, BUTTON_Y, 0.054], RUBBER);
  }
  // Lower lip with a light strip.
  b.at(block(1.24, 0.05, 0.05, 0.012), [0, -0.27, 0.012], WHITE, 0.6);
  b.glow(new BoxGeometry(1.1, 0.006, 0.004), new Matrix4().makeTranslation(0, -0.27, 0.039));
}
