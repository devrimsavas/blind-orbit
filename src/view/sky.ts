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
export class Sky extends Group {
  private readonly dome: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly stars: Points<BufferGeometry, ShaderMaterial>;

  constructor() {
    super();
    this.dome = new Mesh(
      new SphereGeometry(SKY_RADIUS, 48, 32),
      new MeshBasicMaterial({ side: BackSide, depthWrite: false, toneMapped: false }),
    );
    this.dome.material.color.setScalar(0.8);
    this.dome.renderOrder = -2;

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(STAR_COUNT * 3), 3));
    geometry.setAttribute("size", new Float32BufferAttribute(new Float32Array(STAR_COUNT), 1));
    this.stars = new Points(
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
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -1;
    this.add(this.dome, this.stars);
  }

  /** Another place: other nebulae and other constellations. */
  show(nebulae: Texture): void {
    const { material } = this.dome;
    const first = material.map === null;
    material.map = nebulae;
    if (first) material.needsUpdate = true;

    const position = this.stars.geometry.getAttribute("position");
    const size = this.stars.geometry.getAttribute("size");
    const direction = new Vector3();
    for (let i = 0; i < STAR_COUNT; i++) {
      direction.randomDirection().multiplyScalar(SKY_RADIUS * 0.95);
      position.setXYZ(i, direction.x, direction.y, direction.z);
      // Many faint stars, few bright ones.
      size.setX(i, 1 + 2.6 * Math.random() ** 7);
    }
    position.needsUpdate = true;
    size.needsUpdate = true;
  }
}
