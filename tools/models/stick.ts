import { CylinderGeometry, LatheGeometry, Matrix4, Vector2 } from "three";
import { block, PartBuilder } from "./geometry";
import { DARK, RUBBER, STEEL, WHITE } from "./palette";

/** Flight stick with a rubber boot, trigger and thumb button. Pivots at its base. */
export function buildStick(): PartBuilder {
  const b = new PartBuilder();
  const boot = [0.07, 0.062, 0.066, 0.05, 0.054, 0.038, 0.042, 0.024].map(
    (r, i) => new Vector2(r, i * 0.0095),
  );
  b.add(new LatheGeometry(boot, 12), RUBBER);
  b.add(new CylinderGeometry(0.016, 0.02, 0.12, 8), STEEL, new Matrix4().makeTranslation(0, 0.11, 0));
  b.at(block(0.05, 0.022, 0.058, 0.007), [0, 0.165, 0], WHITE);
  const lean = new Matrix4().makeRotationX(-0.14).setPosition(0, 0.225, -0.006);
  b.add(block(0.046, 0.11, 0.054, 0.014), DARK, lean, 0.4);
  b.at(block(0.062, 0.046, 0.074, 0.014), [0, 0.292, -0.014], WHITE, 0.4);
  b.at(block(0.014, 0.036, 0.018, 0.004), [0, 0.262, -0.052], RUBBER);
  b.glow(
    new CylinderGeometry(0.013, 0.015, 0.012, 10),
    new Matrix4().makeTranslation(0, 0.319, -0.008),
  );
  return b;
}
