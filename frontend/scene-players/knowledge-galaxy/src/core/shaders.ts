import * as THREE from "three";
import type { GalaxyTheme } from "../themes";

const NOISE_GLSL = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, u.x);
    float nx10 = mix(n010, n110, u.x);
    float nx01 = mix(n001, n101, u.x);
    float nx11 = mix(n011, n111, u.x);

    float nxy0 = mix(nx00, nx10, u.y);
    float nxy1 = mix(nx01, nx11, u.y);
    return mix(nxy0, nxy1, u.z);
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 3; i++) {
      v += a * noise3(p);
      p = p * 2.07 + vec3(13.1, 7.7, 5.3);
      a *= 0.48;
    }
    return v;
  }

  float ridged3(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      float n = 1.0 - abs(noise3(p) * 2.0 - 1.0);
      v += a * n * n;
      p = p * 2.18 + vec3(5.9, 11.3, 3.7);
      a *= 0.48;
    }
    return v;
  }
`;

/**
 * Procedural deep-space cosmic sky dome: soft vertical zenith/horizon depth,
 * gently tilted Milky Way dust band, and layered indigo/cyan/violet cosmic mist.
 */
export function createSkyDomeMaterial(theme: GalaxyTheme, vertexLighting: boolean): THREE.ShaderMaterial {
  const skyColor = /* glsl */ `
    ${NOISE_GLSL}
    uniform float uTime;
    uniform vec3 uZenith;
    uniform vec3 uHorizon;
    uniform vec3 uNebulaA;
    uniform vec3 uNebulaB;
    uniform vec3 uDustGold;

    vec3 sampleSky(vec3 dir) {
      vec3 d = normalize(dir);
      float elev = abs(d.y);
      vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.72, elev));
      vec3 beltNormal = normalize(vec3(0.22, 0.93, -0.29));
      float beltDist = abs(dot(d, beltNormal));
      float belt = exp(-pow(beltDist * 3.1, 2.0));

      vec3 drift = vec3(uTime * 0.0022, -uTime * 0.0014, uTime * 0.0018);
      float cloudA = fbm3(d * 2.7 + drift);
      float cloudB = fbm3(d * 4.4 - drift * 1.3 + vec3(4.2, 1.7, 9.1));
      float rift = smoothstep(0.46, 0.78, fbm3(d * 6.0 + vec3(1.5, 3.1, 6.4)));

      float cyanMask = smoothstep(0.32, 0.82, cloudA) * (0.28 + 0.72 * belt);
      float violetMask = smoothstep(0.38, 0.85, cloudB) * (0.22 + 0.58 * (1.0 - elev));
      float goldCore = belt * smoothstep(0.48, 0.88, cloudA * 0.65 + (1.0 - cloudB) * 0.35);

      col += uNebulaA * cyanMask * 0.34;
      col += uNebulaB * violetMask * 0.28;
      col += uDustGold * goldCore * 0.22;
      col *= 1.0 - belt * rift * 0.30;
      return min(col, vec3(0.26, 0.32, 0.42));
    }
  `;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color(theme.skyZenith) },
      uHorizon: { value: new THREE.Color(theme.skyHorizon) },
      uNebulaA: { value: new THREE.Color(theme.skyNebulaA) },
      uNebulaB: { value: new THREE.Color(theme.skyNebulaB) },
      uDustGold: { value: new THREE.Color(theme.skyDustGold) },
    },
    vertexShader: /* glsl */ `
      ${vertexLighting ? skyColor : ""}
      varying vec3 vDir;
      void main() {
        vDir = ${vertexLighting ? "sampleSky(position)" : "normalize(position)"};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${vertexLighting ? "" : skyColor}
      varying vec3 vDir;

      void main() {
        gl_FragColor = vec4(${vertexLighting ? "vDir" : "sampleSky(vDir)"}, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

export type StarShaderMode = 0 | 1 | 2 | 3 | 4;

/**
 * Living procedural 3D star photosphere shader.
 * Modes:
 *   0 = UNEXPLORED (frosted sapphire crystal proto-star)
 *   1 = READ       (warm amber-gold awakening star)
 *   2 = EMERGING   (electric cyan-cerulean plasma star)
 *   3 = CONSISTENT (radiant champagne-gold supergiant with fine granulation)
 *   4 = MISTAKE    (starquake obsidian crust with pulsing molten magma fissures)
 */
export function createStarSurfaceMaterial(params: {
  mode: StarShaderMode;
  primaryColor: THREE.Color;
  secondaryColor: THREE.Color;
  rimColor: THREE.Color;
  seed: number;
  intensity: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStateMode: { value: params.mode },
      uSeed: { value: params.seed },
      uPrimaryColor: { value: params.primaryColor.clone() },
      uSecondaryColor: { value: params.secondaryColor.clone() },
      uRimColor: { value: params.rimColor.clone() },
      uIntensity: { value: params.intensity },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uStateMode;
      uniform float uSeed;
      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 pos = position;
        if (uStateMode > 3.5) {
          float tremor = sin(uTime * 7.2 + position.y * 9.0 + uSeed * 6.2831) * 0.016
                       + cos(uTime * 5.4 + position.x * 7.0) * 0.010;
          pos += normal * tremor;
        }
        vObjPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      ${NOISE_GLSL}
      uniform float uTime;
      uniform float uStateMode;
      uniform float uSeed;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform vec3 uRimColor;
      uniform float uIntensity;

      varying vec3 vObjPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vViewDir);
        float ndotv = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.35);

        vec3 seedOff = vec3(uSeed * 17.3, uSeed * 9.1, uSeed * 23.7);
        vec3 p = vObjPos;
        vec3 col = uPrimaryColor;

        if (uStateMode < 0.5) {
          // UNEXPLORED: deep frosted sapphire crystal proto-star with icy rim & subtle starlight veins
          float swirl = fbm3(p * 3.2 + seedOff + vec3(uTime * 0.06, -uTime * 0.04, 0.0));
          float veins = smoothstep(0.66, 0.94, ridged3(p * 4.1 + seedOff));
          float coreDepth = pow(ndotv, 0.78);
          col = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.24, 0.86, swirl) * 0.78);
          col = mix(col, uRimColor * 1.12, veins * 0.36);
          col *= 0.58 + 0.42 * coreDepth;
          col += uRimColor * fresnel * 0.82;
        } else if (uStateMode < 1.5) {
          // READ: warm amber-gold awakening photosphere
          vec3 flow = vec3(uTime * 0.12, -uTime * 0.07, uTime * 0.09);
          float gran = fbm3(p * 3.6 + seedOff + flow);
          float flare = fbm3(p * 6.8 + seedOff - flow * 1.4);
          col = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.2, 0.85, gran));
          col += uRimColor * smoothstep(0.58, 0.9, flare) * 0.28;
          col += uRimColor * fresnel * 0.82;
        } else if (uStateMode < 2.5) {
          // EMERGING: vibrant cerulean-cyan flowing plasma
          vec3 flow = vec3(uTime * 0.22, uTime * 0.11, -uTime * 0.16);
          float warp = fbm3(p * 3.2 + seedOff + flow);
          float plasma = fbm3(p * 4.8 + seedOff + vec3(warp * 1.4) - flow * 0.8);
          float bright = smoothstep(0.42, 0.88, plasma);
          col = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.18, 0.78, warp));
          col = mix(col, vec3(0.82, 0.98, 1.0), bright * 0.44);
          col += uRimColor * fresnel * 0.96;
        } else if (uStateMode < 3.5) {
          // CONSISTENT: radiant champagne-gold supergiant with fine solar granulation
          vec3 drift = vec3(uTime * 0.15, -uTime * 0.09, uTime * 0.11);
          float cell = fbm3(p * 5.2 + seedOff + drift);
          float fine = fbm3(p * 9.5 + seedOff - drift * 1.3);
          float hotSpot = smoothstep(0.52, 0.88, cell * 0.65 + fine * 0.35);
          col = mix(uSecondaryColor, uPrimaryColor, smoothstep(0.2, 0.82, cell));
          col = mix(col, vec3(1.0, 0.97, 0.86), hotSpot * 0.46);
          // Warm limb brightening without washing out granulation
          col += uRimColor * fresnel * 0.74;
        } else {
          // MISTAKE (Starquake): dark crimson-obsidian crust cracked by pulsing molten magma
          vec3 pulseShift = vec3(uTime * 0.14, -uTime * 0.10, uTime * 0.08);
          float crust = fbm3(p * 4.2 + seedOff);
          float magmaNoise = ridged3(p * 3.5 + seedOff + pulseShift * 0.45);
          float pulse = 0.84 + 0.16 * sin(uTime * 4.8 + uSeed * 6.2831);
          float fissure = smoothstep(0.56, 0.86, magmaNoise);
          float hotCore = smoothstep(0.76, 0.94, magmaNoise) * pulse;

          vec3 darkCrust = mix(vec3(0.14, 0.03, 0.05), uSecondaryColor, 0.35 + crust * 0.45);
          vec3 lavaMid = uPrimaryColor * (1.05 * pulse);
          vec3 lavaWhite = vec3(1.0, 0.82, 0.38);

          col = mix(darkCrust, lavaMid, fissure);
          col = mix(col, lavaWhite, hotCore * 0.85);
          col += uRimColor * fresnel * (0.78 + 0.25 * pulse);
        }

        // Gentle soft 3D depth shading so stars feel spherical up close
        float limbDepth = 0.82 + 0.18 * pow(ndotv, 0.55);
        col *= limbDepth * uIntensity;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    fog: false,
  });
}

/**
 * Silky atmospheric Fresnel corona shell around a star.
 * Peaks near the limb and smoothly fades back to 0 at the exact silhouette edge
 * so there is never a hard geometric sphere rim.
 */
export function createCoronaShellMaterial(
  color: THREE.Color | number,
  power = 2.6,
  opacity = 0.55,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uPower: { value: power },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uPower;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
        float rim = pow(1.0 - ndotv, uPower);
        float softEdge = smoothstep(0.0, 0.34, ndotv);
        float shimmer = 0.92 + 0.08 * sin(uTime * 2.2);
        float alpha = rim * softEdge * uOpacity * shimmer;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    fog: false,
  });
}

/**
 * Soft volumetric light beam for recommended-star beacon and Star Core Forge vortex.
 * Fades cleanly to zero at cylinder silhouette edges and both vertical ends.
 */
export function createVolumetricBeamMaterial(
  color: THREE.Color | number,
  coreColor: THREE.Color | number,
  opacity = 0.38,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uCoreColor: { value: new THREE.Color(coreColor) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;

      void main() {
        float viewEdge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.75);
        float vFade = smoothstep(0.0, 0.14, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 2.15);
        float waveA = 0.5 + 0.5 * sin(vUv.y * 16.0 - uTime * 2.8 + sin(vUv.x * 6.2831 * 2.0));
        float waveB = 0.5 + 0.5 * sin(vUv.x * 6.2831 * 4.0 + uTime * 0.9 - vUv.y * 6.0);
        float shimmer = 0.68 + 0.32 * (waveA * 0.65 + waveB * 0.35);

        vec3 col = mix(uCoreColor, uColor, smoothstep(0.0, 0.55, vUv.y));
        float alpha = viewEdge * vFade * shimmer * uOpacity;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}

/**
 * Feathered multi-band planetary/astral ring shader (for CONSISTENT star rings & galactic core disc).
 * Uses exact XY local coordinates on RingGeometry(innerR, outerR).
 */
export function createAstralRingMaterial(params: {
  innerRadius: number;
  outerRadius: number;
  innerColor: THREE.Color | number;
  outerColor: THREE.Color | number;
  opacity?: number;
  bandFrequency?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: params.innerRadius },
      uOuterR: { value: params.outerRadius },
      uInnerColor: { value: new THREE.Color(params.innerColor) },
      uOuterColor: { value: new THREE.Color(params.outerColor) },
      uOpacity: { value: params.opacity ?? 0.68 },
      uBandFreq: { value: params.bandFrequency ?? 24.0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uInnerR;
      uniform float uOuterR;
      varying float vRad;
      varying float vAngle;
      void main() {
        float r = length(position.xy);
        vRad = clamp((r - uInnerR) / max(uOuterR - uInnerR, 0.0001), 0.0, 1.0);
        vAngle = atan(position.y, position.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      uniform float uOpacity;
      uniform float uBandFreq;
      uniform float uTime;
      varying float vRad;
      varying float vAngle;

      void main() {
        float feather = smoothstep(0.0, 0.16, vRad) * smoothstep(1.0, 0.78, vRad);
        float bands = 0.54 + 0.46 * (0.62 * sin(vRad * uBandFreq) + 0.38 * sin(vRad * uBandFreq * 2.1 + 1.3));
        float innerRim = exp(-pow((vRad - 0.18) * 11.0, 2.0)) * 0.75;
        float shimmer = 0.78 + 0.22 * sin(vAngle * 2.0 - uTime * 0.85 + vRad * 4.5);

        vec3 col = mix(uInnerColor, uOuterColor, vRad);
        col += vec3(1.0, 0.96, 0.88) * innerRim * 0.45;
        float alpha = feather * (bands * 0.72 + innerRim * 0.55) * shimmer * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}

/**
 * Precision segmented holographic compass/reticle ring shader
 * (selection target, hover ring, recommended base reticle, forge rune rings, Shuangling skiff rune).
 */
export function createReticleMaterial(params: {
  innerRadius: number;
  outerRadius: number;
  color: THREE.Color | number;
  accentColor?: THREE.Color | number;
  segments?: number;
  opacity?: number;
  pulseSpeed?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInnerR: { value: params.innerRadius },
      uOuterR: { value: params.outerRadius },
      uColor: { value: new THREE.Color(params.color) },
      uAccent: { value: new THREE.Color(params.accentColor ?? params.color) },
      uSegments: { value: params.segments ?? 4.0 },
      uOpacity: { value: params.opacity ?? 0.78 },
      uPulseSpeed: { value: params.pulseSpeed ?? 2.4 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uInnerR;
      uniform float uOuterR;
      varying float vRad;
      varying float vAngle;
      void main() {
        float r = length(position.xy);
        vRad = clamp((r - uInnerR) / max(uOuterR - uInnerR, 0.0001), 0.0, 1.0);
        vAngle = atan(position.y, position.x);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uAccent;
      uniform float uSegments;
      uniform float uOpacity;
      uniform float uPulseSpeed;
      uniform float uTime;
      varying float vRad;
      varying float vAngle;

      void main() {
        float normAngle = fract((vAngle + 3.14159265) / 6.2831853);
        float segPhase = fract(normAngle * uSegments);
        // Clean luminous segmented arcs with crisp soft gaps
        float arcMask = smoothstep(0.06, 0.13, segPhase) * smoothstep(0.94, 0.87, segPhase);
        // Fine continuous outer hairline + soft middle band
        float mainBand = exp(-pow((vRad - 0.50) * 4.4, 2.0));
        float fineTrack = exp(-pow((vRad - 0.82) * 14.0, 2.0)) * 0.48;
        float tickPhase = fract(normAngle * uSegments * 6.0);
        float ticks = smoothstep(0.40, 0.50, tickPhase) * smoothstep(0.60, 0.50, tickPhase)
                    * exp(-pow((vRad - 0.24) * 9.0, 2.0)) * 0.55;

        float pulse = 0.86 + 0.14 * sin(uTime * uPulseSpeed);
        float shape = (mainBand * arcMask + fineTrack + ticks) * smoothstep(0.0, 0.1, vRad) * smoothstep(1.0, 0.9, vRad);
        vec3 col = mix(uColor, uAccent, smoothstep(0.35, 0.85, vRad) * 0.65 + ticks * 0.5);
        float alpha = shape * uOpacity * pulse;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}

/**
 * Expanding feathered supernova plasma shockwave shader on a PlaneGeometry(2, 2).
 * Produces an incandescent leading wavefront with soft trailing plasma wake and ripples
 * (zero flat geometric ring edges).
 */
export function createShockwaveMaterial(
  color: THREE.Color | number,
  coreColor: THREE.Color | number = 0xfff8e2,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uCoreColor: { value: new THREE.Color(coreColor) },
      uProgress: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      uniform float uProgress;
      uniform float uTime;
      varying vec2 vLocal;

      void main() {
        float r = length(vLocal);
        if (r > 1.0) discard;
        float angle = atan(vLocal.y, vLocal.x);
        float p = clamp(uProgress, 0.0, 1.0);
        float front = mix(0.08, 0.90, pow(p, 0.72));

        // Incandescent thin leading ridge + feathered trailing plasma wake
        float ridge = exp(-pow((r - front) * 21.0, 2.0));
        float wake = smoothstep(max(0.0, front - 0.28), front, r)
                   * (1.0 - smoothstep(front, front + 0.06, r)) * 0.24;
        float innerEcho = exp(-pow((r - front * 0.70) * 24.0, 2.0)) * 0.22;

        float ripple = 0.78 + 0.22 * sin(angle * 8.0 + r * 16.0 - uTime * 5.5)
                           * cos(angle * 5.0 - r * 9.0 + uTime * 3.0);

        float edgeFade = smoothstep(1.0, 0.86, r);
        float lifeFade = smoothstep(0.0, 0.07, p) * pow(1.0 - p, 1.45);

        vec3 col = mix(uColor, uCoreColor, clamp(ridge * 0.72, 0.0, 1.0));
        float alpha = (ridge + wake + innerEcho) * ripple * edgeFade * lifeFade * 0.72;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}
