import { DoubleSide, LineBasicMaterial, MeshBasicMaterial, MeshPhongMaterial, type Texture } from "three";

export const glowMaterial = new MeshBasicMaterial({ color: 0x19f0ff, side: DoubleSide });

export function hullMaterial(panels: Texture): MeshPhongMaterial {
  return new MeshPhongMaterial({
    map: panels,
    vertexColors: true,
    side: DoubleSide,
    specular: 0x2a3340,
    shininess: 28,
    // Keeps the ink lines on top of the faces they outline.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

export const inkMaterial = new LineBasicMaterial({
  color: 0x05080d,
  transparent: true,
  opacity: 0.6,
});
