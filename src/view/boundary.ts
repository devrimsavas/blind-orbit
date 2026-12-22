import {
  AdditiveBlending,
  BackSide,
  Color,
  Group,
  IcosahedronGeometry,
  LineSegments,
  Mesh,
  ShaderMaterial,
  WireframeGeometry,
} from "three";
import { ARENA_RADIUS } from "../sim/constants";

/** The energy membrane around the arena. Invisible from afar, it lights up as you approach. */
export function createBoundary(): Group {
  const group = new Group();
  const material = (strength: number, far: number) =>
    new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        color: { value: new Color(0x12d8ff) },
        strength: { value: strength },
        far: { value: far },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform float strength;
        uniform float far;
        varying vec3 vWorld;
        void main() {
          float near = 1.0 - smoothstep(20.0, far, distance(vWorld, cameraPosition));
          gl_FragColor = vec4(color, near * strength);
        }`,
    });

  const shell = new IcosahedronGeometry(ARENA_RADIUS, 18);
  group.add(new Mesh(shell, material(0.2, 330)));
  group.add(new LineSegments(new WireframeGeometry(shell), material(0.95, 480)));
  return group;
}
