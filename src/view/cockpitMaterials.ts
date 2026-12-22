import {
  Color,
  DoubleSide,
  LineBasicMaterial,
  Matrix3,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Vector3,
  type Texture,
} from "three";

export const glowMaterial = new MeshBasicMaterial({ color: 0x19f0ff, side: DoubleSide });

export const inkMaterial = new LineBasicMaterial({
  color: 0x05080d,
  transparent: true,
  opacity: 0.6,
});

/** What the bare metal reflects. Updated every frame. */
export class Surroundings {
  readonly planetDirection = { value: new Vector3(0, 0, -1) };
  /** Cosine of the planet's apparent radius. */
  readonly planetSize = { value: 1 };
  /** Turns world directions into the cockpit's own frame. */
  readonly toCockpit = { value: new Matrix3() };
  readonly sky: { value: Texture };

  constructor(sky: Texture) {
    this.sky = { value: sky };
  }
}

/**
 * Painted panels and satin metal in one material. White and blue stay paint,
 * with only a thin gloss at grazing angles; the steel parts mirror the sky, the
 * cabin light and the lava. The planet's reflection is computed, not rendered,
 * so it costs next to nothing, also in VR.
 */
export function hullMaterial(panels: Texture, around: Surroundings): MeshPhongMaterial {
  const material = new MeshPhongMaterial({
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
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      planetDirection: around.planetDirection,
      planetSize: around.planetSize,
      toCockpit: around.toCockpit,
      skyMap: around.sky,
      lavaColor: { value: new Color(1.0, 0.2, 0.01) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float metal;
        varying float vMetal;
        varying vec3 vWorldNormal;
        varying vec3 vFromEye;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vMetal = metal;
        vWorldNormal = mat3(modelMatrix) * normal;
        vFromEye = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 planetDirection;
        uniform float planetSize;
        uniform mat3 toCockpit;
        uniform sampler2D skyMap;
        uniform vec3 lavaColor;
        varying float vMetal;
        varying vec3 vWorldNormal;
        varying vec3 vFromEye;

        vec3 surroundings(vec3 ray) {
          // Cabin light in bands: the bright-dark-bright sweep is what makes metal read as metal.
          vec3 inside = toCockpit * ray;
          float h = inside.y + 0.25 * inside.x;
          float bands = 0.10
            + 0.85 * smoothstep(0.02, 0.22, h) * (1.0 - 0.75 * smoothstep(0.34, 0.52, h))
            + 1.25 * smoothstep(0.68, 0.86, h)
            + 0.30 * smoothstep(-0.45, -0.60, h);
          vec3 light = vec3(0.82, 0.93, 1.10) * bands;
          // Sky, blurred by reading a coarse level of the texture.
          vec2 at = vec2(atan(ray.z, -ray.x) / PI2 + 0.5, asin(clamp(ray.y, -1.0, 1.0)) / PI + 0.5);
          light += textureLod(skyMap, at, 5.0).rgb * 2.2;
          // The lava planet replaces what is behind it, so its orange stays pure.
          float toward = dot(ray, planetDirection);
          float disc = smoothstep(planetSize - 0.30, planetSize + 0.10, toward);
          light = mix(light, lavaColor * 2.6, disc * 0.92);
          return light;
        }`,
      )
      .replace(
        "#include <opaque_fragment>",
        `vec3 eyeRay = normalize(vFromEye);
        vec3 worldNormal = normalize(vWorldNormal);
        if (dot(worldNormal, eyeRay) > 0.0) worldNormal = -worldNormal;
        // Brushed surface: fine streaks spread the reflection along the panel.
        float streak = fract(sin(floor(vMapUv.y * 700.0) * 12.9898) * 43758.5453) - 0.5;
        vec3 mirrored = surroundings(normalize(reflect(eyeRay, worldNormal) + vec3(0.0, streak * 0.05, 0.0)));
        float grazing = pow(1.0 - max(0.0, -dot(worldNormal, eyeRay)), 4.0);
        // The baked corner shadows are part of the colour, so they darken reflections too.
        vec3 bare = diffuseColor.rgb * mirrored * 2.1 + mirrored * grazing * 0.10;
        float shade = clamp(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) * 1.4, 0.0, 1.0);
        vec3 gloss = mirrored * (0.02 + 0.10 * grazing) * shade;
        outgoingLight = mix(outgoingLight + gloss, outgoingLight * 0.22 + bare, vMetal * 0.9);
        #include <opaque_fragment>`,
      );
  };
  return material;
}
