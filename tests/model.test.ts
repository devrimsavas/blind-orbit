import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { BoxGeometry } from "three";
import { decodeModel, encodeModel } from "../src/view/modelFile";

it("survives a round trip through the model file", () => {
  const box = new BoxGeometry(1, 2, 3);
  const bytes = encodeModel({ part: { surface: box, edges: box, glow: null } });
  const { part } = decodeModel(bytes.buffer as ArrayBuffer);
  expect(part.glow).toBeNull();
  expect([...part.surface.index!.array]).toEqual([...box.index!.array]);
  const [a, b] = [part.surface, box].map((g) => g.getAttribute("position").array);
  for (let i = 0; i < b.length; i++) expect(a[i]).toBeCloseTo(b[i], 3);
});

it("ships a baked cockpit with every part the game needs", () => {
  const data = readFileSync("public/models/cockpit.bin");
  const model = decodeModel(data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer);
  expect(Object.keys(model).sort()).toEqual(["nose", "shell", "stick"]);
});
