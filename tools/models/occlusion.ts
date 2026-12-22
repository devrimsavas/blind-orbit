import { DoubleSide, Ray, Vector3, type BufferGeometry } from "three";
import { MeshBVH } from "three-mesh-bvh";

const RAYS = 40;
const DARKEST = 0.16;

/**
 * Darkens the vertex colours in corners and under overhangs (ambient occlusion).
 * `reach` is how far away, in metres, a surface can still cast such a shadow.
 * Baked into the model file, so shadows cost nothing at run time.
 */
export function bakeOcclusion(geometry: BufferGeometry, reach: number): void {
  // The tree reorders triangles, so give it its own copy.
  const bvh = new MeshBVH(geometry.clone());
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const color = geometry.getAttribute("color");

  const n = new Vector3();
  const t = new Vector3();
  const b = new Vector3();
  const ray = new Ray();
  const cache = new Map<string, number>();

  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i).normalize();
    ray.origin.fromBufferAttribute(position, i);
    const key = [...ray.origin.toArray(), ...n.toArray()].map((v) => Math.round(v * 2000)).join();
    let light = cache.get(key);

    if (light === undefined) {
      ray.origin.addScaledVector(n, 0.002);
      t.set(Math.abs(n.x) < 0.8 ? 1 : 0, Math.abs(n.x) < 0.8 ? 0 : 1, 0).cross(n).normalize();
      b.crossVectors(n, t);
      let blocked = 0;
      for (let k = 0; k < RAYS; k++) {
        // Cosine-weighted golden-angle spiral over the hemisphere.
        const u = (k + 0.5) / RAYS;
        const r = Math.sqrt(u);
        const angle = k * 2.39996;
        ray.direction
          .set(0, 0, 0)
          .addScaledVector(t, r * Math.cos(angle))
          .addScaledVector(b, r * Math.sin(angle))
          .addScaledVector(n, Math.sqrt(1 - u));
        const hit = bvh.raycastFirst(ray, DoubleSide, 0, reach);
        if (hit) blocked += 1 - 0.6 * (hit.distance / reach);
      }
      light = Math.max(DARKEST, (1 - blocked / RAYS) ** 1.25);
      cache.set(key, light);
    }
    color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
  }
}
