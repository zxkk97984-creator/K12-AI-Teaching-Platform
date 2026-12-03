import * as THREE from "three";
import { createReticleMaterial } from "../core/shaders";

type FlightPath = {
  curve: THREE.CubicBezierCurve3;
  elapsed: number;
  duration: number;
  onArrive?: () => void;
};

export type ShuanglingAnimState = "idle" | "flying" | "thinking" | "speaking" | "happy";

const SHEET_COLS = 8;
const SHEET_ROWS = 11;
const SPRITE_URL = "/spritesheet-extended.webp";

const ANIM_SPECS: Record<ShuanglingAnimState, { row: number; frames: number; fps: number }> = {
  idle: { row: 0, frames: 6, fps: 4.5 },
  flying: { row: 1, frames: 8, fps: 9.5 },
  speaking: { row: 3, frames: 4, fps: 5.5 },
  happy: { row: 4, frames: 5, fps: 7.5 },
  thinking: { row: 8, frames: 6, fps: 5.0 },
};

const TRAIL_VERTEX = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (110.0 / max(-mvPosition.z, 1.0)), 1.0, 22.0);
    vAlpha = aAlpha;
    vColor = aColor;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const TRAIL_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    if (vAlpha <= 0.004) discard;
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * tex.rgb, a);
  }
`;

/**
 * 3D Shuangling ("霜铃") starlight navigator:
 * The platform's real silver-haired Shuangling companion sprite riding a refined
 * 3D crystal hover-skiff with holographic astral rune disc, orbiting star-motes,
 * and shimmering cyan-to-gold stardust wake.
 */
export class ShuanglingShip {
  readonly group = new THREE.Group();
  readonly trailGroup = new THREE.Group();

  private readonly skiffGroup = new THREE.Group();
  private readonly runeDisc: THREE.Mesh;
  private readonly runeMat: THREE.ShaderMaterial;
  private readonly outerRing: THREE.Mesh;
  private readonly motesGroup = new THREE.Group();
  private readonly coreGlow: THREE.Sprite;
  private readonly avatarSprite: THREE.Sprite;
  private avatarTexture: THREE.Texture | null = null;
  private avatarLoaded = false;

  private readonly trailMaxPoints = 48;
  private readonly trailPoints: THREE.Vector3[] = [];
  private readonly trailPositions: Float32Array;
  private readonly trailColors: Float32Array;
  private readonly trailAlphas: Float32Array;
  private readonly trailSizes: Float32Array;
  private readonly trailPointsGeo: THREE.BufferGeometry;
  private readonly trailPointsMat: THREE.ShaderMaterial;
  private readonly trailLineGeo: THREE.BufferGeometry;
  private readonly trailLineMat: THREE.LineBasicMaterial;

  private readonly hoverAnchor = new THREE.Vector3(6, 3.5, 6);
  private flight: FlightPath | null = null;
  private pathGuideLine: THREE.Line | null = null;
  private readonly guideSparks: THREE.Sprite[] = [];
  private readonly sparkleTexture: THREE.CanvasTexture;

  private speaking = false;
  private thinking = false;
  private happyUntil = 0;
  private animElapsed = 0;
  private lastFrameKey = "";

  constructor(glowTexture: THREE.CanvasTexture, sparkleTexture: THREE.CanvasTexture) {
    this.sparkleTexture = sparkleTexture;

    // 1. Sleek 3D translucent ice-crystal hover-skiff beneath Shuangling's feet
    const crystalDeckMat = new THREE.MeshStandardMaterial({
      color: 0xe2f6ff,
      metalness: 0.45,
      roughness: 0.16,
      emissive: 0x1b5d8c,
      emissiveIntensity: 0.58,
      transparent: true,
      opacity: 0.88,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf7d682,
      metalness: 0.82,
      roughness: 0.18,
      emissive: 0x825916,
      emissiveIntensity: 0.48,
    });

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.50, 0.14, 32), crystalDeckMat);
    deck.position.y = -0.06;
    this.skiffGroup.add(deck);

    const trimRing = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.036, 12, 48), goldTrimMat);
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = -0.01;
    this.skiffGroup.add(trimRing);

    const underGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({
        color: 0xbaf6ff,
        emissive: 0x5be3ff,
        emissiveIntensity: 1.15,
        roughness: 0.14,
        metalness: 0.35,
        transparent: true,
        opacity: 0.92,
      }),
    );
    underGem.position.y = -0.25;
    this.skiffGroup.add(underGem);

    // Holographic astral rune disc radiating beneath the hover-skiff
    this.runeMat = createReticleMaterial({
      innerRadius: 0.86,
      outerRadius: 1.56,
      color: 0x6eeeff,
      accentColor: 0xffe496,
      segments: 6,
      opacity: 0.72,
      pulseSpeed: 2.8,
    });
    this.runeDisc = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.56, 64, 1), this.runeMat);
    this.runeDisc.rotation.x = Math.PI * 0.5;
    this.runeDisc.position.y = -0.08;
    this.skiffGroup.add(this.runeDisc);

    // Delicate tilted champagne-gold halo arc
    this.outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.016, 8, 56),
      new THREE.MeshBasicMaterial({
        color: 0xffe49c,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.outerRing.rotation.x = Math.PI * 0.45;
    this.skiffGroup.add(this.outerRing);

    // 6 orbiting miniature starlight motes around the skiff
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const mote = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: sparkleTexture,
          color: i % 2 === 0 ? 0x8beeff : 0xffe69c,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      mote.position.set(Math.cos(a) * 1.28, (i % 3 - 1) * 0.16, Math.sin(a) * 1.28);
      mote.scale.setScalar(0.32 + (i % 2) * 0.12);
      this.motesGroup.add(mote);
    }
    this.skiffGroup.add(this.motesGroup);

    // Soft thruster aura glow underneath the hover-skiff
    this.coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0x7ceeff,
        transparent: true,
        opacity: 0.54,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.coreGlow.position.set(0, -0.18, 0);
    this.coreGlow.scale.set(2.9, 2.2, 1);
    this.skiffGroup.add(this.coreGlow);

    this.group.add(this.skiffGroup);

    // 2. Real animated Shuangling character billboard standing on the hover-skiff
    const avatarMat = new THREE.SpriteMaterial({
      color: 0xdce4f0, // Slightly under 1.0 so bright silver hair stays crisp below bloom threshold
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
      opacity: 0,
    });
    this.avatarSprite = new THREE.Sprite(avatarMat);
    this.avatarSprite.scale.set(2.3, 2.5, 1);
    this.avatarSprite.position.set(0, 1.24, 0);
    this.group.add(this.avatarSprite);

    const loader = new THREE.TextureLoader();
    loader.load(
      SPRITE_URL,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.repeat.set(1 / SHEET_COLS - 0.002, 1 / SHEET_ROWS - 0.002);
        this.avatarTexture = tex;
        this.avatarLoaded = true;
        avatarMat.map = tex;
        avatarMat.opacity = 1;
        avatarMat.needsUpdate = true;
        this.applySpriteFrame("idle", 0);
      },
      undefined,
      () => {
        this.avatarLoaded = false;
      },
    );

    this.group.position.copy(this.hoverAnchor);

    // 3. Tapered cyan-to-gold stardust wake + subtle translucent flight filament
    this.trailPositions = new Float32Array(this.trailMaxPoints * 3);
    this.trailColors = new Float32Array(this.trailMaxPoints * 3);
    this.trailAlphas = new Float32Array(this.trailMaxPoints);
    this.trailSizes = new Float32Array(this.trailMaxPoints);

    this.trailPointsGeo = new THREE.BufferGeometry();
    this.trailPointsGeo.setAttribute("position", new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailPointsGeo.setAttribute("aColor", new THREE.BufferAttribute(this.trailColors, 3));
    this.trailPointsGeo.setAttribute("aAlpha", new THREE.BufferAttribute(this.trailAlphas, 1));
    this.trailPointsGeo.setAttribute("aSize", new THREE.BufferAttribute(this.trailSizes, 1));

    this.trailPointsMat = new THREE.ShaderMaterial({
      vertexShader: TRAIL_VERTEX,
      fragmentShader: TRAIL_FRAGMENT,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uMap: { value: sparkleTexture },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stardust = new THREE.Points(this.trailPointsGeo, this.trailPointsMat);
    stardust.frustumCulled = false;
    this.trailGroup.add(stardust);

    this.trailLineGeo = new THREE.BufferGeometry();
    this.trailLineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.trailMaxPoints * 3), 3)
      .setUsage(THREE.DynamicDrawUsage));
    this.trailLineGeo.setDrawRange(0, 0);
    this.trailLineMat = new THREE.LineBasicMaterial({
      color: 0x8beeff,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const filament = new THREE.Line(this.trailLineGeo, this.trailLineMat);
    filament.frustumCulled = false;
    this.trailGroup.add(filament);
  }

  setSpeaking(active: boolean): void {
    this.speaking = active;
  }

  setThinking(active: boolean): void {
    this.thinking = active;
  }

  celebrate(durationSec = 4.5): void {
    this.happyUntil = this.animElapsed + durationSec;
  }

  teleportNear(target: THREE.Vector3): void {
    this.flight = null;
    this.clearGuideLine();
    this.hoverAnchor.set(target.x - 2.35, target.y + 1.15, target.z + 1.65);
    this.group.position.copy(this.hoverAnchor);
    this.trailPoints.length = 0;
    this.syncTrailGeometry();
  }

  flyToStar(target: THREE.Vector3, durationSec = 1.55, onArrive?: () => void): void {
    const start = this.group.position.clone();
    const end = new THREE.Vector3(target.x - 2.35, target.y + 1.15, target.z + 1.65);
    const dist = start.distanceTo(end);
    if (dist < 0.8) {
      this.hoverAnchor.copy(end);
      onArrive?.();
      return;
    }

    const mid = start.clone().lerp(end, 0.5);
    const lift = Math.min(10, Math.max(3.2, dist * 0.28));
    const ctrl1 = start.clone().lerp(mid, 0.6);
    ctrl1.y += lift;
    const ctrl2 = end.clone().lerp(mid, 0.6);
    ctrl2.y += lift * 0.85;

    const curve = new THREE.CubicBezierCurve3(start, ctrl1, ctrl2, end);
    this.hoverAnchor.copy(end);
    this.flight = {
      curve,
      elapsed: 0,
      duration: Math.max(0.85, Math.min(2.3, durationSec)),
      onArrive,
    };

    this.clearGuideLine();
    const arcPoints = curve.getPoints(56);
    const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPoints);
    const arcMat = new THREE.LineBasicMaterial({
      color: 0xffdf86,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pathGuideLine = new THREE.Line(arcGeo, arcMat);
    this.trailGroup.add(this.pathGuideLine);

    for (let i = 0; i < 3; i++) {
      const spark = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.sparkleTexture,
          color: i === 0 ? 0xfff3cc : 0x8beeff,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      spark.scale.setScalar(0.85);
      this.trailGroup.add(spark);
      this.guideSparks.push(spark);
    }
  }

  private clearGuideLine(): void {
    if (this.pathGuideLine) {
      this.trailGroup.remove(this.pathGuideLine);
      this.pathGuideLine.geometry.dispose();
      (this.pathGuideLine.material as THREE.Material).dispose();
      this.pathGuideLine = null;
    }
    for (const spark of this.guideSparks) {
      this.trailGroup.remove(spark);
      spark.material.dispose();
    }
    this.guideSparks.length = 0;
  }

  private currentAnimState(): ShuanglingAnimState {
    if (this.flight) return "flying";
    if (this.animElapsed < this.happyUntil) return "happy";
    if (this.speaking) return "speaking";
    if (this.thinking) return "thinking";
    return "idle";
  }

  private applySpriteFrame(state: ShuanglingAnimState, frameIndex: number): void {
    if (!this.avatarLoaded || !this.avatarTexture) return;
    const spec = ANIM_SPECS[state];
    const col = frameIndex % spec.frames;
    const key = `${spec.row}:${col}`;
    if (key === this.lastFrameKey) return;
    this.lastFrameKey = key;
    const u = col / SHEET_COLS + 0.001;
    const v = 1 - (spec.row + 1) / SHEET_ROWS + 0.001;
    this.avatarTexture.offset.set(u, v);
  }

  private syncTrailGeometry(): void {
    const headCol = new THREE.Color(0x88f0ff);
    const tailCol = new THREE.Color(0xffdc80);
    const c = new THREE.Color();
    const len = this.trailPoints.length;
    const linePositions = this.trailLineGeo.getAttribute("position") as THREE.BufferAttribute;

    for (let i = 0; i < this.trailMaxPoints; i++) {
      if (i >= len) {
        this.trailAlphas[i] = 0;
        this.trailSizes[i] = 0;
        continue;
      }
      const pt = this.trailPoints[i];
      linePositions.setXYZ(i, pt.x, pt.y, pt.z);
      const frac = len > 1 ? i / (len - 1) : 1; // 0 = oldest tail, 1 = newest near skiff
      const jitterX = Math.sin(i * 1.9 + this.animElapsed * 2.4) * (1 - frac) * 0.14;
      const jitterY = Math.cos(i * 2.3 + this.animElapsed * 2.1) * (1 - frac) * 0.10;
      this.trailPositions[i * 3] = pt.x + jitterX;
      this.trailPositions[i * 3 + 1] = pt.y + jitterY;
      this.trailPositions[i * 3 + 2] = pt.z;

      c.lerpColors(tailCol, headCol, frac);
      this.trailColors[i * 3] = c.r;
      this.trailColors[i * 3 + 1] = c.g;
      this.trailColors[i * 3 + 2] = c.b;

      const flyingBoost = this.flight ? 0.92 : 0.42;
      this.trailAlphas[i] = Math.pow(frac, 1.8) * flyingBoost;
      this.trailSizes[i] = (0.38 + frac * 0.92) * (this.flight ? 1.25 : 0.85);
    }

    (this.trailPointsGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailPointsGeo.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailPointsGeo.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailPointsGeo.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;

    this.trailLineMat.opacity = this.flight ? 0.36 : 0.12;
    linePositions.needsUpdate = true;
    this.trailLineGeo.setDrawRange(0, len);
  }

  update(dt: number, elapsed: number): void {
    this.animElapsed = elapsed;
    const state = this.currentAnimState();
    const spec = ANIM_SPECS[state];
    const frameIdx = Math.floor(elapsed * spec.fps) % spec.frames;
    this.applySpriteFrame(state, frameIdx);

    const activeBoost = this.speaking || this.flight ? 1.75 : 1.0;
    this.runeDisc.rotation.z = elapsed * 0.85 * activeBoost;
    this.runeMat.uniforms.uTime.value = elapsed;
    this.runeMat.uniforms.uOpacity.value = this.speaking || this.flight ? 0.88 : 0.68;
    this.outerRing.rotation.z = -elapsed * 1.1 * activeBoost;
    this.motesGroup.rotation.y = elapsed * 1.05 * activeBoost;

    const glowScale =
      (this.speaking ? 3.25 : 2.75) +
      Math.sin(elapsed * (this.speaking ? 8.5 : 3.2)) * (this.speaking ? 0.38 : 0.18);
    this.coreGlow.scale.set(glowScale, glowScale * 0.78, 1);

    if (this.flight) {
      this.flight.elapsed += dt;
      const raw = Math.min(this.flight.elapsed / this.flight.duration, 1);
      const t = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      const pos = this.flight.curve.getPoint(t);
      this.group.position.copy(pos);
      this.skiffGroup.rotation.z = Math.sin(raw * Math.PI) * 0.14;

      for (let i = 0; i < this.guideSparks.length; i++) {
        const gt = Math.min(1, (t + 0.08 + i * 0.14) % 1);
        this.guideSparks[i].position.copy(this.flight.curve.getPoint(gt));
      }

      if (raw >= 1) {
        const done = this.flight.onArrive;
        this.flight = null;
        this.skiffGroup.rotation.z = 0;
        this.clearGuideLine();
        done?.();
      }
    } else {
      const x = this.hoverAnchor.x + Math.sin(elapsed * 1.05) * 0.26;
      const y = this.hoverAnchor.y + Math.sin(elapsed * 1.75) * 0.20;
      const z = this.hoverAnchor.z + Math.cos(elapsed * 1.05) * 0.26;
      this.group.position.set(x, y, z);
      this.skiffGroup.rotation.y = elapsed * 0.38;
      this.skiffGroup.rotation.z = Math.sin(elapsed * 1.45) * 0.045;
    }

    this.trailPoints.push(
      new THREE.Vector3(this.group.position.x, this.group.position.y - 0.14, this.group.position.z),
    );
    if (this.trailPoints.length > this.trailMaxPoints) {
      this.trailPoints.shift();
    }
    this.syncTrailGeometry();
  }

  dispose(): void {
    this.clearGuideLine();
    this.trailPointsGeo.dispose();
    this.trailPointsMat.dispose();
    this.trailLineGeo.dispose();
    this.trailLineMat.dispose();
    this.avatarTexture?.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
        else materials.add(obj.material);
      } else if (obj instanceof THREE.Sprite) {
        materials.add(obj.material);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  }
}
