import {
  AdditiveBlending,
  BackSide,
  Color,
  Group,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type Texture,
} from "three";
import { PLANET_RADIUS } from "../sim/constants";
import type { World } from "./worlds";

/** The planet in the middle. Some colours of its texture shine by themselves, set per world. */
export class Planet extends Group {
  private readonly surface: ShaderMaterial;
  private readonly body: Mesh;

  private readonly halo: ShaderMaterial;

  constructor() {
    super();
    this.surface = new ShaderMaterial({
      uniforms: {
        map: { value: null },
        time: { value: 0 },
        rim: { value: new Color() },
        glowWeights: { value: new Vector3() },
        glowRange: { value: new Vector2() },
        glowStrength: { value: 1 },
        daylight: { value: 1 },
      },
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
        uniform vec3 rim;
        uniform vec3 glowWeights;
        uniform vec2 glowRange;
        uniform float glowStrength;
        uniform float daylight;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vView;
        void main() {
          vec3 tex = texture2D(map, vUv).rgb;
          float glow = smoothstep(glowRange.x, glowRange.y, dot(tex, glowWeights));
          float pulse = 1.0 + 0.22 * sin(time * 0.9 + vUv.x * 38.0 + vUv.y * 23.0);
          float facing = clamp(dot(normalize(vNormalView), normalize(vView)), 0.0, 1.0);
          vec3 rock = tex * (0.35 + 1.1 * facing) * daylight;
          vec3 color = rock + tex * glow * glowStrength * pulse;
          color += rim * pow(1.0 - facing, 3.0) * 0.75;
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.body = new Mesh(new SphereGeometry(PLANET_RADIUS, 96, 64), this.surface);
    this.add(this.body);

    this.halo = new ShaderMaterial({
        uniforms: { rim: { value: new Color() } },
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
          uniform vec3 rim;
          varying vec3 vNormalView;
          varying vec3 vView;
          void main() {
            float d = clamp(-dot(normalize(vNormalView), normalize(vView)), 0.0, 1.0);
            gl_FragColor = vec4(rim, pow(d, 2.2) * 1.3);
            #include <colorspace_fragment>
          }`,
      });
    this.add(new Mesh(new SphereGeometry(PLANET_RADIUS * 1.14, 64, 40), this.halo));
  }

  show(world: World, texture: Texture): void {
    const u = this.surface.uniforms;
    u.map.value = texture;
    u.rim.value.set(world.rim);
    u.glowWeights.value.fromArray(world.glowWeights);
    u.glowRange.value.fromArray(world.glowRange);
    u.glowStrength.value = world.glowStrength;
    u.daylight.value = world.daylight;
    this.halo.uniforms.rim.value.set(world.rim);
  }

  update(time: number): void {
    this.surface.uniforms.time.value = time;
    this.body.rotation.y = time * 0.012;
  }
}
