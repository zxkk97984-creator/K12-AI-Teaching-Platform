import * as THREE from "three";
import type { QualityTier } from "../core/Engine";
import { createAstralRingMaterial, createSkyDomeMaterial } from "../core/shaders";
import type { GalaxyTheme } from "../themes";

const GALAXY_VERTEX = /* glsl */ `
  attribute float aScale;
  attribute float aPhase;
  attribute float aHero;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHero;

  void main() {
    float radius = length(position.xz);
    float spin = uTime * (0.016 / (1.0 + radius * 0.065));
    float c = cos(spin);
    float s = sin(spin);
    vec3 pos = vec3(
      position.x * c - position.z * s,
      position.y + sin(uTime * 0.42 + aPhase * 6.2831) * 0.07,
      position.x * s + position.z * c
    );
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float twinkle = 0.74 + 0.26 * sin(uTime * 1.85 + aPhase * 6.2831);
    float maxPt = aHero > 0.5 ? 16.0 : 8.5;
    gl_PointSize = clamp(aScale * uPixelRatio * (142.0 / max(-mvPosition.z, 1.0)), 1.0, maxPt);
    vColor = aColor * twinkle;
    vAlpha = clamp((aHero > 0.5 ? 0.52 : 0.24) + 0.40 * twinkle, 0.14, 0.84);
    vHero = aHero;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const GALAXY_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHero;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    float core = pow(1.0 - d, 2.5);
    float shape = core;
    if (vHero > 0.5) {
      float spikeX = exp(-abs(uv.y) * 26.0) * pow(max(0.0, 1.0 - abs(uv.x) * 2.0), 1.6);
      float spikeY = exp(-abs(uv.x) * 26.0) * pow(max(0.0, 1.0 - abs(uv.y) * 2.0), 1.6);
      shape = clamp(core * 1.15 + (spikeX + spikeY) * 0.52, 0.0, 1.0);
    }
    gl_FragColor = vec4(vColor, shape * vAlpha);
  }
`;

const FAR_STARS_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.72 + 0.28 * sin(uTime * 1.15 + aPhase * 6.2831);
    gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / max(-mvPosition.z, 1.0)), 1.2, 7.5);
    vColor = aColor;
    vAlpha = (0.42 + 0.44 * twinkle) * (1.0 - smoothstep(220.0, 460.0, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FAR_STARS_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float alpha = tex.a * vAlpha;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(vColor * tex.rgb, alpha);
  }
`;

export type BackgroundTextures = {
  glow: THREE.CanvasTexture;
  nebula: THREE.CanvasTexture;
  starDot: THREE.CanvasTexture;
  sparkle: THREE.CanvasTexture;
};

/**
 * Procedural deep-space sky dome + multi-arm spiral galaxy starfield & volumetric dust clouds
 * + sculpted accretion galactic core + refined astronomical astrolabe observatory rings.
 */
export class GalaxyBackground {
  readonly group = new THREE.Group();
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly spiralMaterial: THREE.ShaderMaterial;
  private readonly farStarsMaterial: THREE.ShaderMaterial;
  private readonly coreDiscMat: THREE.ShaderMaterial;
  private readonly coreTiltMat: THREE.ShaderMaterial;
  private readonly coreDisc: THREE.Mesh;
  private readonly coreTiltRing: THREE.Mesh;
  private readonly spiralCloudGroup = new THREE.Group();
  private readonly astrolabe = new THREE.Group();

  constructor(
    theme: GalaxyTheme,
    quality: QualityTier,
    armCount: number,
    outerRadius: number,
    textures: BackgroundTextures,
    private readonly touch: boolean,
  ) {
    // 1. Procedural deep-space cosmic sky dome (replaces flat solid background)
    this.skyMaterial = createSkyDomeMaterial(theme, touch);
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(430, 36, 24), this.skyMaterial);
    skyDome.renderOrder = -10;
    this.group.add(skyDome);

    // 2. Multi-arm spiral galaxy dust & hero star clusters
    const starCount = touch || quality === "performance" ? 11_000 : quality === "high" ? 44_000 : 26_000;
    const branches = Math.max(3, Math.min(armCount || 3, 6));
    const maxR = Math.max(outerRadius * 1.18, 50);

    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const scales = new Float32Array(starCount);
    const phases = new Float32Array(starCount);
    const heroes = new Float32Array(starCount);

    const coreColor = new THREE.Color(theme.coreColor);
    const midColor = new THREE.Color(theme.coreOuterColor);
    const warmWhite = new THREE.Color(0xfff6e5);
    const outerPalette = theme.armPalette.map((hex) => new THREE.Color(hex));
    const tmpColor = new THREE.Color();

    let seed = 7919;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < starCount; i++) {
      const i3 = i * 3;
      const t = Math.pow(rand(), 1.48);
      const r = 1.6 + t * maxR;
      const armIdx = i % branches;
      const armAngle = (armIdx / branches) * Math.PI * 2 + 0.35;
      const spinAngle = r * 0.088;
      const scatter = (0.32 + t * 1.15) * (rand() - 0.5) * 2.15;
      const spreadX = Math.pow(rand(), 2.25) * (rand() < 0.5 ? 1 : -1) * (1.7 + r * 0.14);
      const spreadY = Math.pow(rand(), 2.65) * (rand() < 0.5 ? 1 : -1) * (2.5 * (1 - t * 0.52) + 0.55);
      const spreadZ = Math.pow(rand(), 2.25) * (rand() < 0.5 ? 1 : -1) * (1.7 + r * 0.14);

      const angle = armAngle + spinAngle + scatter * 0.22;
      positions[i3] = Math.cos(angle) * r + spreadX;
      positions[i3 + 1] = spreadY;
      positions[i3 + 2] = Math.sin(angle) * r + spreadZ;

      const armTint = outerPalette[armIdx % outerPalette.length];
      if (t < 0.22) {
        tmpColor.lerpColors(coreColor, midColor, t / 0.22);
      } else {
        tmpColor.lerpColors(midColor, armTint, (t - 0.22) / 0.78);
      }

      const isHero = rand() > 0.935 && t > 0.14;
      heroes[i] = isHero ? 1.0 : 0.0;
      if (isHero) {
        tmpColor.lerp(warmWhite, 0.42);
      }

      // Keep galaxy dust safely under bloom blowout so core stays golden & crisp up close
      const boost = isHero ? 0.82 + rand() * 0.14 : 0.42 + rand() * 0.40;
      colors[i3] = Math.min(0.94, tmpColor.r * boost);
      colors[i3 + 1] = Math.min(0.94, tmpColor.g * boost);
      colors[i3 + 2] = Math.min(0.98, tmpColor.b * boost);

      scales[i] = isHero
        ? 1.85 + rand() * 1.45
        : t < 0.12
          ? 0.46 + rand() * 0.82
          : 0.38 + Math.pow(rand(), 3) * 1.65;
      phases[i] = rand();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute("aHero", new THREE.BufferAttribute(heroes, 1));

    this.spiralMaterial = new THREE.ShaderMaterial({
      vertexShader: GALAXY_VERTEX,
      fragmentShader: GALAXY_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geometry, this.spiralMaterial);
    this.group.add(points);

    // 3. Volumetric spiral arm nebula clouds (gives gaseous Milky Way depth across the disc)
    const cloudsPerArm = touch ? 3 : quality === "performance" ? 4 : 6;
    for (let armIdx = 0; armIdx < branches; armIdx++) {
      const armAngle = (armIdx / branches) * Math.PI * 2 + 0.35;
      const armTint = outerPalette[armIdx % outerPalette.length];
      for (let step = 0; step < cloudsPerArm; step++) {
        const frac = (step + 0.65) / (cloudsPerArm + 0.6);
        const r = 7.5 + frac * (maxR * 0.82);
        const angle = armAngle + r * 0.088 + (rand() - 0.5) * 0.18;
        const cloudColor = new THREE.Color().lerpColors(
          step === 0 ? coreColor : midColor,
          armTint,
          Math.min(1, frac * 1.15),
        );
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: textures.nebula,
            color: cloudColor,
            transparent: true,
            opacity: (quality === "performance" ? 0.085 : 0.105) * (1.08 - frac * 0.32),
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            rotation: rand() * Math.PI * 2,
          }),
        );
        sprite.position.set(
          Math.cos(angle) * r,
          (rand() - 0.5) * 1.4,
          Math.sin(angle) * r,
        );
        const size = 14 + frac * 13 + rand() * 5;
        sprite.scale.set(size, size * 0.68, 1);
        this.spiralCloudGroup.add(sprite);
      }
    }
    this.group.add(this.spiralCloudGroup);

    // 4. Sculpted galactic core: feathered accretion disc + tilted orbital halo + balanced glow
    this.coreDiscMat = createAstralRingMaterial({
      innerRadius: 1.6,
      outerRadius: 7.4,
      innerColor: theme.coreColor,
      outerColor: theme.coreOuterColor,
      opacity: 0.36,
      bandFrequency: 20.0,
    });
    this.coreDisc = new THREE.Mesh(new THREE.RingGeometry(1.6, 7.4, 96, 1), this.coreDiscMat);
    this.coreDisc.rotation.x = Math.PI * 0.5;
    this.group.add(this.coreDisc);

    this.coreTiltMat = createAstralRingMaterial({
      innerRadius: 3.1,
      outerRadius: 4.5,
      innerColor: 0xfff3cc,
      outerColor: theme.coreColor,
      opacity: 0.36,
      bandFrequency: 14.0,
    });
    this.coreTiltRing = new THREE.Mesh(new THREE.RingGeometry(3.1, 4.5, 72, 1), this.coreTiltMat);
    this.coreTiltRing.rotation.x = Math.PI * 0.44;
    this.coreTiltRing.rotation.y = 0.25;
    this.group.add(this.coreTiltRing);

    const coreInner = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.glow,
        color: theme.coreColor,
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    coreInner.scale.set(6.8, 6.8, 1);
    this.group.add(coreInner);

    const coreOuter = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.nebula,
        color: theme.coreOuterColor,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    coreOuter.scale.set(22, 15, 1);
    this.group.add(coreOuter);

    // 5. Far deep-space dome stars (circular starDot texture + gentle twinkle, zero square pixels!)
    const farCount = touch || quality === "performance" ? 1500 : 3600;
    const farPos = new Float32Array(farCount * 3);
    const farCol = new Float32Array(farCount * 3);
    const farSizes = new Float32Array(farCount);
    const farPhases = new Float32Array(farCount);
    const farTint = [
      new THREE.Color(0xc4e2ff),
      new THREE.Color(0xfff1d6),
      new THREE.Color(0xdccaff),
      new THREE.Color(0xf7fbff),
      new THREE.Color(0xffd8be),
    ];
    for (let i = 0; i < farCount; i++) {
      const u = rand();
      const v = rand();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const dist = 215 + rand() * 145;
      farPos[i * 3] = dist * Math.sin(phi) * Math.cos(theta);
      farPos[i * 3 + 1] = dist * Math.cos(phi);
      farPos[i * 3 + 2] = dist * Math.sin(phi) * Math.sin(theta);
      const col = farTint[i % farTint.length];
      const mag = 0.65 + rand() * 0.35;
      farCol[i * 3] = col.r * mag;
      farCol[i * 3 + 1] = col.g * mag;
      farCol[i * 3 + 2] = col.b * mag;
      farSizes[i] = 0.8 + Math.pow(rand(), 3.2) * 3.4;
      farPhases[i] = rand();
    }
    const farGeo = new THREE.BufferGeometry();
    farGeo.setAttribute("position", new THREE.BufferAttribute(farPos, 3));
    farGeo.setAttribute("aColor", new THREE.BufferAttribute(farCol, 3));
    farGeo.setAttribute("aSize", new THREE.BufferAttribute(farSizes, 1));
    farGeo.setAttribute("aPhase", new THREE.BufferAttribute(farPhases, 1));

    this.farStarsMaterial = new THREE.ShaderMaterial({
      vertexShader: FAR_STARS_VERTEX,
      fragmentShader: FAR_STARS_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uMap: { value: textures.starDot },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.group.add(new THREE.Points(farGeo, this.farStarsMaterial));

    // 6. Refined astronomical astrolabe observatory rings (no cluttered crossing spokes!)
    const maxAstroR = Math.max(46, Math.round(outerRadius));
    const ringSpecs: Array<{ radius: number; opacity: number; color: number }> = [
      { radius: 11.5, opacity: theme.astrolabeOpacity * 0.82, color: theme.astrolabeAccent },
      { radius: 22.0, opacity: theme.astrolabeOpacity * 0.72, color: theme.astrolabeColor },
      { radius: 34.0, opacity: theme.astrolabeOpacity * 0.62, color: theme.astrolabeColor },
      { radius: maxAstroR, opacity: theme.astrolabeOpacity * 0.88, color: theme.astrolabeColor },
    ];
    for (const spec of ringSpecs) {
      const segs = 144;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * spec.radius, -0.4, Math.sin(a) * spec.radius));
      }
      const lineMat = new THREE.LineBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: spec.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.astrolabe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    }

    // Subtle astronomical degree tick marks around outer and inner compass rims
    const minorTicks: number[] = [];
    const majorTicks: number[] = [];
    const tickCount = 72;
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      const isMajor = i % 6 === 0;
      const innerR = maxAstroR - (isMajor ? 2.1 : 0.95);
      const outerR = maxAstroR + (isMajor ? 0.9 : 0.25);
      const targetArr = isMajor ? majorTicks : minorTicks;
      targetArr.push(
        Math.cos(a) * innerR,
        -0.4,
        Math.sin(a) * innerR,
        Math.cos(a) * outerR,
        -0.4,
        Math.sin(a) * outerR,
      );
    }
    // Delicate ticks on the inner golden compass ring
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      minorTicks.push(
        Math.cos(a) * 10.95,
        -0.4,
        Math.sin(a) * 10.95,
        Math.cos(a) * 11.95,
        -0.4,
        Math.sin(a) * 11.95,
      );
    }

    const minorGeo = new THREE.BufferGeometry();
    minorGeo.setAttribute("position", new THREE.Float32BufferAttribute(minorTicks, 3));
    this.astrolabe.add(
      new THREE.LineSegments(
        minorGeo,
        new THREE.LineBasicMaterial({
          color: theme.astrolabeColor,
          transparent: true,
          opacity: theme.astrolabeOpacity * 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );

    const majorGeo = new THREE.BufferGeometry();
    majorGeo.setAttribute("position", new THREE.Float32BufferAttribute(majorTicks, 3));
    this.astrolabe.add(
      new THREE.LineSegments(
        majorGeo,
        new THREE.LineBasicMaterial({
          color: theme.astrolabeAccent,
          transparent: true,
          opacity: theme.astrolabeOpacity * 1.15,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );

    // 4 subtle cardinal sparkle beacons on the outer astrolabe rim
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const node = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.sparkle,
          color: theme.astrolabeAccent,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      node.position.set(Math.cos(a) * maxAstroR, -0.35, Math.sin(a) * maxAstroR);
      node.scale.set(2.4, 2.4, 1);
      this.astrolabe.add(node);
    }

    this.group.add(this.astrolabe);
  }

  update(elapsed: number, pixelRatio: number): void {
    this.skyMaterial.uniforms.uTime.value = elapsed;
    if (this.touch) {
      this.spiralMaterial.uniforms.uPixelRatio.value = pixelRatio;
      this.farStarsMaterial.uniforms.uPixelRatio.value = pixelRatio;
    }
    this.spiralMaterial.uniforms.uTime.value = elapsed;
    this.farStarsMaterial.uniforms.uTime.value = elapsed;
    this.coreDiscMat.uniforms.uTime.value = elapsed;
    this.coreTiltMat.uniforms.uTime.value = elapsed;
    this.coreDisc.rotation.z = elapsed * 0.08;
    this.coreTiltRing.rotation.z = -elapsed * 0.14;
    this.spiralCloudGroup.rotation.y = elapsed * 0.0055;
    this.astrolabe.rotation.y = elapsed * 0.006;
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (
        obj instanceof THREE.Points ||
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.LineSegments
      ) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      } else if (obj instanceof THREE.Sprite) {
        obj.material.dispose();
      }
    });
  }
}
