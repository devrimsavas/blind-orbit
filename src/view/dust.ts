import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  LineSegments,
  ShaderMaterial,
  Vector3,
} from "three";

const BOX = 260;
const COUNT = 520;

/**
 * Sparse dust that streams past the ship. The far stars never move, so this is
 * what tells the pilot how fast, and in which direction, the ship is drifting.
 */
export class Dust extends LineSegments<BufferGeometry, ShaderMaterial> {
  constructor() {
    const positions: number[] = [];
    const ends: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      const p = [Math.random() * BOX, Math.random() * BOX, Math.random() * BOX];
      positions.push(...p, ...p);
      ends.push(0, 1);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("end", new Float32BufferAttribute(ends, 1));
    super(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: {
          ship: { value: new Vector3() },
          streak: { value: new Vector3() },
        },
        vertexShader: /* glsl */ `
          attribute float end;
          uniform vec3 ship;
          uniform vec3 streak;
          varying float vAlpha;
          void main() {
            const float BOX = ${BOX.toFixed(1)};
            vec3 p = mod(position - ship, BOX) - BOX * 0.5;
            float d = length(p);
            vAlpha = smoothstep(BOX * 0.5, BOX * 0.2, d) * smoothstep(5.0, 14.0, d);
            p += streak * (end - 0.5);
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying float vAlpha;
          void main() { gl_FragColor = vec4(0.75, 0.9, 1.0, vAlpha * 0.85); }`,
      }),
    );
    this.frustumCulled = false;
  }

  update(position: Vector3, velocity: Vector3): void {
    this.material.uniforms.ship.value.copy(position);
    const streak = this.material.uniforms.streak.value as Vector3;
    streak.copy(velocity).multiplyScalar(0.045);
    // Keep motionless dust visible as short specks.
    if (streak.lengthSq() < 0.16) streak.set(0, 0.4, 0);
  }
}
