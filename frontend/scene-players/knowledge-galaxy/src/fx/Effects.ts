import * as THREE from "three";
import {
  createReticleMaterial,
  createShockwaveMaterial,
  createVolumetricBeamMaterial,
} from "../core/shaders";

type IgniteBurst = {
  group: THREE.Group;
  primaryWave: THREE.Mesh;
  primaryWaveMat: THREE.ShaderMaterial;
  secondaryWave: THREE.Mesh;
  secondaryWaveMat: THREE.ShaderMaterial;
  coreFlash: THREE.Sprite;
  flareBurst: THREE.Sprite;
  particles: THREE.Points;
  velocities: Float32Array;
  elapsed: number;
  duration: number;
};

/**
 * Radial perspective warp streaks, holographic Star Core Forge rings & volumetric vortex,
 * and dual-wavefront plasma Supernova Ignite celebrations.
 */
export class GalaxyEffects {
  readonly group = new THREE.Group();

  // Radial perspective warp-in streaks with vertex alpha fade (fades completely to 0 after intro)
  private readonly warpLines: THREE.LineSegments;
  private readonly warpMat: THREE.LineBasicMaterial;
  private warpIntensity = 0;

  // Star Core Forge assembly (active during AI quiz generation)
  private readonly forgeGroup = new THREE.Group();
  private readonly forgeRingA: THREE.Mesh;
  private readonly forgeRingAMat: THREE.ShaderMaterial;
  private readonly forgeRingB: THREE.Mesh;
  private readonly forgeRingBMat: THREE.ShaderMaterial;
  private readonly forgeGimbal: THREE.Mesh;
  private readonly forgeBeam: THREE.Mesh;
  private readonly forgeBeamMat: THREE.ShaderMaterial;
  private readonly forgeParticles: THREE.Points;
  private readonly forgeParticleBase: Float32Array;
  private forgeActive = false;

  // Active Ignite supernova explosions
  private readonly ignites: IgniteBurst[] = [];

  constructor(
    private readonly glowTexture: THREE.CanvasTexture,
    private readonly flareTexture: THREE.CanvasTexture,
    private readonly sparkleTexture: THREE.CanvasTexture,
  ) {
    // 1. Radial perspective warp streaks (tapered color from dark tail to bright head)
    const streakCount = 190;
    const warpPositions = new Float32Array(streakCount * 6);
    const warpColors = new Float32Array(streakCount * 6);
    const cyanHead = new THREE.Color(0x9eeeff);
    const goldHead = new THREE.Color(0xffe49c);

    let s = 31337;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < streakCount; i++) {
      const a = rand() * Math.PI * 2;
      const rad = 11 + rand() * 44;
      const z0 = -20 + rand() * 145;
      const len = 7 + rand() * 12;
      const flareOut = 1.09;
      const x0 = Math.cos(a) * rad;
      const y0 = Math.sin(a) * rad * 0.62;
      warpPositions[i * 6] = x0;
      warpPositions[i * 6 + 1] = y0;
      warpPositions[i * 6 + 2] = z0;
      warpPositions[i * 6 + 3] = x0 * flareOut;
      warpPositions[i * 6 + 4] = y0 * flareOut;
      warpPositions[i * 6 + 5] = z0 + len;

      // Tail fades to black (additive = invisible), head glows cyan or champagne gold
      const head = i % 4 === 0 ? goldHead : cyanHead;
      warpColors[i * 6] = 0;
      warpColors[i * 6 + 1] = 0;
      warpColors[i * 6 + 2] = 0;
      warpColors[i * 6 + 3] = head.r;
      warpColors[i * 6 + 4] = head.g;
      warpColors[i * 6 + 5] = head.b;
    }
    const warpGeo = new THREE.BufferGeometry();
    warpGeo.setAttribute("position", new THREE.BufferAttribute(warpPositions, 3));
    warpGeo.setAttribute("color", new THREE.BufferAttribute(warpColors, 3));
    this.warpMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.warpLines = new THREE.LineSegments(warpGeo, this.warpMat);
    this.warpLines.visible = false;
    this.group.add(this.warpLines);

    // 2. Holographic Star Core Forge assembly
    this.forgeRingAMat = createReticleMaterial({
      innerRadius: 1.72,
      outerRadius: 2.48,
      color: 0xffd670,
      accentColor: 0xfff6d8,
      segments: 6,
      opacity: 0.88,
      pulseSpeed: 3.8,
    });
    this.forgeRingA = new THREE.Mesh(
      new THREE.RingGeometry(1.72, 2.48, 72, 1),
      this.forgeRingAMat,
    );

    this.forgeRingBMat = createReticleMaterial({
      innerRadius: 2.34,
      outerRadius: 3.04,
      color: 0x52e2ff,
      accentColor: 0xd0f7ff,
      segments: 4,
      opacity: 0.84,
      pulseSpeed: 4.4,
    });
    this.forgeRingB = new THREE.Mesh(
      new THREE.RingGeometry(2.34, 3.04, 72, 1),
      this.forgeRingBMat,
    );

    this.forgeGimbal = new THREE.Mesh(
      new THREE.TorusGeometry(2.92, 0.022, 8, 72),
      new THREE.MeshBasicMaterial({
        color: 0xffe49c,
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    this.forgeBeamMat = createVolumetricBeamMaterial(0x5ae2ff, 0xffe596, 0.25);
    this.forgeBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.42, 9.2, 32, 1, true),
      this.forgeBeamMat,
    );

    const pCount = 180;
    const pPos = new Float32Array(pCount * 3);
    const pCol = new Float32Array(pCount * 3);
    this.forgeParticleBase = new Float32Array(pCount * 3);
    const forgePalette = [
      new THREE.Color(0xffe596),
      new THREE.Color(0x6ae6ff),
      new THREE.Color(0xffffff),
    ];
    for (let i = 0; i < pCount; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.65 + rand() * 3.9;
      const y = (rand() - 0.5) * 4.4;
      this.forgeParticleBase[i * 3] = a;
      this.forgeParticleBase[i * 3 + 1] = r;
      this.forgeParticleBase[i * 3 + 2] = y;
      pPos[i * 3] = Math.cos(a) * r;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = Math.sin(a) * r;
      const c = forgePalette[i % forgePalette.length];
      pCol[i * 3] = c.r;
      pCol[i * 3 + 1] = c.g;
      pCol[i * 3 + 2] = c.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
    this.forgeParticles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        size: 0.42,
        map: sparkleTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    this.forgeGroup.add(
      this.forgeRingA,
      this.forgeRingB,
      this.forgeGimbal,
      this.forgeBeam,
      this.forgeParticles,
    );
    this.forgeGroup.visible = false;
    this.group.add(this.forgeGroup);
  }

  triggerWarp(intensity = 1.0): void {
    this.warpIntensity = Math.max(this.warpIntensity, intensity);
  }

  setForgeTarget(position: THREE.Vector3 | null): void {
    if (!position) {
      this.forgeActive = false;
      this.forgeGroup.visible = false;
      return;
    }
    this.forgeActive = true;
    this.forgeGroup.position.copy(position);
    this.forgeGroup.visible = true;
  }

  triggerIgnite(position: THREE.Vector3, colorHex = 0xffdf80): void {
    const burstGroup = new THREE.Group();
    burstGroup.position.copy(position);

    // Primary golden/theme feathered plasma shockwave (replaces flat solid RingGeometry)
    const primaryWaveMat = createShockwaveMaterial(colorHex, 0xfff8e6);
    const primaryWave = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), primaryWaveMat);
    primaryWave.rotation.x = Math.PI * 0.48;
    burstGroup.add(primaryWave);

    // Secondary tilted cyan harmonic shockwave
    const secondaryColor = colorHex === 0x7ef0ff ? 0xffdf80 : 0x6ae6ff;
    const secondaryWaveMat = createShockwaveMaterial(secondaryColor, 0xe8fbff);
    const secondaryWave = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), secondaryWaveMat);
    secondaryWave.rotation.x = Math.PI * 0.34;
    secondaryWave.rotation.y = 0.48;
    burstGroup.add(secondaryWave);

    const coreFlash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: colorHex,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    coreFlash.scale.set(1.8, 1.8, 1);
    burstGroup.add(coreFlash);

    const flareBurst = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.flareTexture,
        color: 0xfff4d4,
        transparent: true,
        opacity: 0.54,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    flareBurst.scale.set(2.2, 2.2, 1);
    burstGroup.add(flareBurst);

    const count = 240;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const sparkPalette = [
      new THREE.Color(colorHex),
      new THREE.Color(0xfff6dc),
      new THREE.Color(0x7beeff),
    ];
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const speed = 2.4 + Math.random() * 6.8;
      vel[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      vel[i * 3 + 1] = Math.cos(phi) * speed * 0.72;
      vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
      const c = sparkPalette[i % sparkPalette.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const particles = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.52,
        map: this.sparkleTexture,
        vertexColors: true,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    burstGroup.add(particles);
    this.group.add(burstGroup);

    this.ignites.push({
      group: burstGroup,
      primaryWave,
      primaryWaveMat,
      secondaryWave,
      secondaryWaveMat,
      coreFlash,
      flareBurst,
      particles,
      velocities: vel,
      elapsed: 0,
      duration: 2.35,
    });
  }

  update(dt: number, elapsed: number): void {
    // 1. Update radial warp streaks (fade smoothly to 0 right as intro lands)
    if (this.warpIntensity > 0.008) {
      this.warpIntensity = Math.max(0, this.warpIntensity - dt * 1.25);
      this.warpMat.opacity = Math.pow(this.warpIntensity, 1.55) * 0.52;
      this.warpLines.position.z = ((elapsed * 125) % 58) - 29;
      this.warpLines.visible = true;
    } else {
      this.warpIntensity = 0;
      this.warpLines.visible = false;
    }

    // 2. Update Star Core Forge
    if (this.forgeActive) {
      this.forgeRingA.rotation.x = elapsed * 1.65;
      this.forgeRingA.rotation.y = elapsed * 1.15;
      this.forgeRingB.rotation.x = -elapsed * 1.35;
      this.forgeRingB.rotation.z = elapsed * 1.85;
      this.forgeGimbal.rotation.y = elapsed * 0.95;
      this.forgeGimbal.rotation.x = Math.PI * 0.42 + Math.sin(elapsed * 1.4) * 0.25;

      this.forgeRingAMat.uniforms.uTime.value = elapsed;
      this.forgeRingBMat.uniforms.uTime.value = elapsed;
      this.forgeBeamMat.uniforms.uTime.value = elapsed;

      const attr = this.forgeParticles.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const count = this.forgeParticleBase.length / 3;
      for (let i = 0; i < count; i++) {
        const baseA = this.forgeParticleBase[i * 3];
        const baseR = this.forgeParticleBase[i * 3 + 1];
        const baseY = this.forgeParticleBase[i * 3 + 2];
        const cycle = (elapsed * 0.82 + i * 0.037) % 1;
        const r = baseR * (1 - cycle * 0.86);
        const a = baseA + elapsed * 3.0 + cycle * 4.5;
        arr[i * 3] = Math.cos(a) * r;
        arr[i * 3 + 1] = baseY * (1 - cycle * 0.75);
        arr[i * 3 + 2] = Math.sin(a) * r;
      }
      attr.needsUpdate = true;
    }

    // 3. Update dual-wavefront Supernova Ignite bursts
    for (let i = this.ignites.length - 1; i >= 0; i--) {
      const burst = this.ignites[i];
      burst.elapsed += dt;
      const t = Math.min(burst.elapsed / burst.duration, 1);

      const primaryScale = 2.6 + t * 15.5;
      burst.primaryWave.scale.setScalar(primaryScale);
      burst.primaryWaveMat.uniforms.uProgress.value = t;
      burst.primaryWaveMat.uniforms.uTime.value = elapsed;

      const t2 = Math.max(0, Math.min(1, (t - 0.08) / 0.92));
      burst.secondaryWave.visible = t2 > 0;
      burst.secondaryWave.scale.setScalar(2.2 + t2 * 13.0);
      burst.secondaryWaveMat.uniforms.uProgress.value = t2;
      burst.secondaryWaveMat.uniforms.uTime.value = elapsed;

      const flashScale = 1.8 + Math.sin(Math.min(t * 2.8, 1) * Math.PI) * 3.4;
      burst.coreFlash.scale.set(flashScale, flashScale, 1);
      (burst.coreFlash.material as THREE.SpriteMaterial).opacity = Math.max(0, 0.42 * (1 - t * 1.65));

      const flareScale = 2.2 + Math.sin(Math.min(t * 2.4, 1) * Math.PI) * 6.4;
      burst.flareBurst.scale.set(flareScale, flareScale, 1);
      (burst.flareBurst.material as THREE.SpriteMaterial).rotation = t * 0.6;
      (burst.flareBurst.material as THREE.SpriteMaterial).opacity = Math.max(0, 0.54 * (1 - t * 1.55));

      const attr = burst.particles.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const drag = Math.pow(0.952, dt * 60);
      for (let j = 0; j < arr.length; j++) {
        arr[j] += burst.velocities[j] * dt;
        burst.velocities[j] *= drag;
      }
      attr.needsUpdate = true;
      (burst.particles.material as THREE.PointsMaterial).opacity = Math.pow(1 - t, 1.3);

      if (t >= 1) {
        this.group.remove(burst.group);
        burst.primaryWave.geometry.dispose();
        burst.primaryWaveMat.dispose();
        burst.secondaryWave.geometry.dispose();
        burst.secondaryWaveMat.dispose();
        burst.coreFlash.material.dispose();
        burst.flareBurst.material.dispose();
        burst.particles.geometry.dispose();
        (burst.particles.material as THREE.Material).dispose();
        this.ignites.splice(i, 1);
      }
    }
  }

  dispose(): void {
    this.warpLines.geometry.dispose();
    this.warpMat.dispose();
    this.forgeGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    for (const burst of this.ignites) {
      burst.primaryWave.geometry.dispose();
      burst.primaryWaveMat.dispose();
      burst.secondaryWave.geometry.dispose();
      burst.secondaryWaveMat.dispose();
      burst.coreFlash.material.dispose();
      burst.flareBurst.material.dispose();
      burst.particles.geometry.dispose();
      (burst.particles.material as THREE.Material).dispose();
    }
    this.ignites.length = 0;
  }
}
