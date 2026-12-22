import { DASH_FRAME } from "../../src/view/dashboardLayout";
import { encodeModel } from "../../src/view/modelFile";
import { buildDashboardBody } from "./dashboardBody";
import { buildEnemyShip } from "./enemyShip";
import { PartBuilder } from "./geometry";
import { buildPlayerShip } from "./playerShip";
import { buildCanopy, buildInterior, buildNose } from "./shell";
import { buildStick } from "./stick";

/** All model files, by name. */
export function buildModels(): Record<string, Uint8Array> {
  const shell = new PartBuilder();
  buildCanopy(shell);
  buildInterior(shell);
  shell.frame.copy(DASH_FRAME);
  buildDashboardBody(shell);

  const nose = new PartBuilder();
  buildNose(nose);

  const model = { shell: shell.build(), nose: nose.build(null), stick: buildStick().build() };
  const shipBake = { reach: 4, maxEdge: 2.5 };
  const enemy = { hull: buildEnemyShip().build(shipBake) };
  const player = { hull: buildPlayerShip().build(shipBake) };
  for (const [name, { surface }] of Object.entries({ ...model, enemy: enemy.hull, player: player.hull })) {
    console.log(`${name}: ${surface.index!.count / 3} triangles`);
  }
  return { cockpit: encodeModel(model), enemy: encodeModel(enemy), player: encodeModel(player) };
}
