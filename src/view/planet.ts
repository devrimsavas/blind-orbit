import {
  AdditiveBlending,
  BackSide,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
} from "three";
import { PLANET_RADIUS } from "../sim/constants";

/** The lava world. Bright parts of the texture emit light, dark rock stays dark. */
export class Planet extends Group {
  private readonly surface: ShaderMaterial;
  private readonly body: Mesh;

  constructor(texture: Texture) {
    super();
    this.surface = new ShaderMaterial({
      uniforms: { map: { value: texture }, time: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vView;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalMatrix * normal;
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform float time;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vView;
        void main() {
          vec3 tex = texture2D(map, vUv).rgb;
          float lava = smoothstep(0.06, 0.45, tex.r - tex.b);
          float pulse = 1.0 + 0.22 * sin(time * 0.9 + vUv.x * 38.0 + vUv.y * 23.0);
          float facing = clamp(dot(normalize(vNormalView), normalize(vView)), 0.0, 1.0);
          vec3 rock = tex * (0.35 + 1.1 * facing);
          vec3 color = rock + tex * lava * 1.5 * pulse;
          color += vec3(1.0, 0.24, 0.02) * pow(1.0 - facing, 3.0) * 0.75;
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.body = new Mesh(new SphereGeometry(PLANET_RADIUS, 96, 64), this.surface);
    this.add(this.body);

    const halo = new Mesh(
      new SphereGeometry(PLANET_RADIUS * 1.14, 64, 40),
      new ShaderMaterial({
        side: BackSide,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
          varying vec3 vNormalView;
          varying vec3 vView;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalMatrix * normal;
            vView = -mv.xyz;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vNormalView;
          varying vec3 vView;
          void main() {
            float d = clamp(-dot(normalize(vNormalView), normalize(vView)), 0.0, 1.0);
            gl_FragColor = vec4(1.0, 0.3, 0.04, pow(d, 2.2) * 1.3);
          }`,
      }),
    );
    this.add(halo);
  }

  update(time: number): void {
    this.surface.uniforms.time.value = time;
    this.body.rotation.y = time * 0.012;
  }
}
