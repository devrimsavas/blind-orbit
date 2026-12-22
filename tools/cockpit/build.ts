import { DASH_FRAME } from "../../src/view/dashboardLayout";
import { encodeModel } from "../../src/view/modelFile";
import { buildDashboardBody } from "./dashboardBody";
import { PartBuilder } from "./geometry";
import { buildCanopy, buildInterior, buildNose } from "./shell";
import { buildStick } from "./stick";

export function buildCockpitFile(): Uint8Array {
  const shell = new PartBuilder();
  buildCanopy(shell);
  buildInterior(shell);
  shell.frame.copy(DASH_FRAME);
  buildDashboardBody(shell);

  const nose = new PartBuilder();
  buildNose(nose);

  const model = { shell: shell.build(), nose: nose.build(false), stick: buildStick().build() };
  for (const [name, { surface }] of Object.entries(model)) {
    console.log(`${name}: ${surface.index!.count / 3} triangles`);
  }
  return encodeModel(model);
}
