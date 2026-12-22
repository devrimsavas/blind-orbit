import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Texture,
} from "three";

const SKY_RADIUS = 3500;
const STAR_COUNT = 2600;

/** The unreachable background: painted nebulae plus sharp stars. Never moves, only turns. */
export function createSky(texture: Texture): Group {
  const sky = new Group();

  const dome = new Mesh(
    new SphereGeometry(SKY_RADIUS, 48, 32),
    new MeshBasicMaterial({ map: texture, side: BackSide, depthWrite: false, toneMapped: false }),
  );
  dome.material.color.setScalar(0.8);
  dome.renderOrder = -2;
  sky.add(dome);

  const positions: number[] = [];
  const sizes: number[] = [];
  const direction = new Vector3();
  for (let i = 0; i < STAR_COUNT; i++) {
    direction.randomDirection().multiplyScalar(SKY_RADIUS * 0.95);
    positions.push(direction.x, direction.y, direction.z);
    // Many faint stars, few bright ones.
    sizes.push(1 + 2.6 * Math.random() ** 7);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("size", new Float32BufferAttribute(sizes, 1));

  const stars = new Points(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float size;
        varying float vBrightness;
        void main() {
          vBrightness = clamp(size / 2.4, 0.35, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * 1.6;
        }`,
      fragmentShader: /* glsl */ `
        varying float vBrightness;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * vBrightness, smoothstep(1.0, 0.25, d));
        }`,
    }),
  );
  stars.renderOrder = -1;
  sky.add(stars);
  return sky;
}
