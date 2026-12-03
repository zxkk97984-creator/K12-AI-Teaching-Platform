import * as THREE from "three";
import {
  createAstralRingMaterial,
  createCoronaShellMaterial,
  createReticleMaterial,
  createStarSurfaceMaterial,
  createVolumetricBeamMaterial,
  type StarShaderMode,
} from "../core/shaders";
import type { GalaxyTheme } from "../themes";
import {
  chapterVisualKind,
  hashUnit,
  pointVisualKind,
  type GalaxyLayout,
  type PlacedChapter,
  type PlacedKnowledgePoint,
  type PlacedNebula,
  type StarVisualKind,
} from "./layout";

export type HitTarget =
  | { kind: "chapter"; chapterId: string }
  | { kind: "moon"; chapterId: string; kpId: string; slug: string }
  | { kind: "nebula"; interestId: string };

export type ProjectedLabel = {
  id: string;
  kind: "chapter" | "nebula";
  targetId: string;
  title: string;
  dotColor: string;
  visualKind?: StarVisualKind;
  badgeText?: string;
  badgeTone?: "danger" | "gold" | "nebula";
  x: number;
  y: number;
  priority: number;
  dim: boolean;
};

type StatePalette = {
  shaderMode: StarShaderMode;
  primary: number;
  secondary: number;
  rim: number;
  intensity: number;
  coronaColor: number;
  coronaOpacity: number;
  surface: number;
  emissive: number;
  emissiveIntensity: number;
  haloColor: number;
  haloScale: number;
  haloOpacity: number;
  dotCss: string;
  starScale: number;
};

const STATE_STYLES: Record<StarVisualKind, StatePalette> = {
  UNEXPLORED: {
    shaderMode: 0,
    primary: 0x4b80cc,
    secondary: 0x102044,
    rim: 0x76ccff,
    intensity: 0.88,
    coronaColor: 0x52a4f0,
    coronaOpacity: 0.38,
    surface: 0x7ba4e3,
    emissive: 0x264475,
    emissiveIntensity: 0.5,
    haloColor: 0x5f9ae8,
    haloScale: 2.65,
    haloOpacity: 0.28,
    dotCss: "#8eb2e6",
    starScale: 0.80,
  },
  READ: {
    shaderMode: 1,
    primary: 0xf4bd5a,
    secondary: 0x8f4912,
    rim: 0xffe49e,
    intensity: 1.04,
    coronaColor: 0xffc057,
    coronaOpacity: 0.48,
    surface: 0xf4be63,
    emissive: 0xc27b1d,
    emissiveIntensity: 0.62,
    haloColor: 0xffc057,
    haloScale: 3.35,
    haloOpacity: 0.38,
    dotCss: "#ffcf70",
    starScale: 0.96,
  },
  EMERGING: {
    shaderMode: 2,
    primary: 0x47d4ff,
    secondary: 0x0b5899,
    rim: 0xb8f6ff,
    intensity: 1.08,
    coronaColor: 0x42d2ff,
    coronaOpacity: 0.56,
    surface: 0x4cd4ff,
    emissive: 0x0e8cd4,
    emissiveIntensity: 0.76,
    haloColor: 0x3ec8ff,
    haloScale: 3.85,
    haloOpacity: 0.44,
    dotCss: "#54dcff",
    starScale: 1.04,
  },
  CONSISTENT: {
    shaderMode: 3,
    primary: 0xffeab6,
    secondary: 0xc58524,
    rim: 0xfff7dc,
    intensity: 1.06,
    coronaColor: 0xffdf80,
    coronaOpacity: 0.58,
    surface: 0xfff0c4,
    emissive: 0xe6b44c,
    emissiveIntensity: 0.88,
    haloColor: 0xffdf85,
    haloScale: 4.45,
    haloOpacity: 0.46,
    dotCss: "#fff0b3",
    starScale: 1.15,
  },
  MISTAKE: {
    shaderMode: 4,
    primary: 0xff5238,
    secondary: 0x52121b,
    rim: 0xff8d52,
    intensity: 1.12,
    coronaColor: 0xff4632,
    coronaOpacity: 0.62,
    surface: 0xff7054,
    emissive: 0xd92f1e,
    emissiveIntensity: 0.92,
    haloColor: 0xff4b36,
    haloScale: 4.3,
    haloOpacity: 0.48,
    dotCss: "#ff5c4d",
    starScale: 1.1,
  },
};

type MoonVisual = {
  placed: PlacedKnowledgePoint;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  hit: THREE.Mesh;
  currentKind: StarVisualKind;
};

type ChapterVisual = {
  placed: PlacedChapter;
  group: THREE.Group;
  starMesh: THREE.Mesh;
  starMat: THREE.ShaderMaterial;
  coronaMesh: THREE.Mesh;
  coronaMat: THREE.ShaderMaterial;
  haloSprite: THREE.Sprite;
  flareSprite: THREE.Sprite;
  consistentRingA: THREE.Mesh;
  consistentRingAMat: THREE.ShaderMaterial;
  consistentRingB: THREE.Mesh;
  consistentRingBMat: THREE.ShaderMaterial;
  mistakeShards: THREE.Group;
  mistakeRing: THREE.Mesh;
  mistakeRingMat: THREE.ShaderMaterial;
  beaconGroup: THREE.Group | null;
  beaconBeamMat: THREE.ShaderMaterial | null;
  beaconReticleMat: THREE.ShaderMaterial | null;
  orbitLines: THREE.Line[];
  moons: MoonVisual[];
  currentKind: StarVisualKind;
};

type ConstellationSegment = {
  fromId: string;
  toId: string;
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  effects?: {
    ribbon: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
    curve: THREE.CatmullRomCurve3;
    pulseSprite: THREE.Sprite;
    pulseTail: THREE.Sprite;
    pulseOffset: number;
  };
};

type NebulaFilament = {
  line: THREE.Line;
  curve: THREE.QuadraticBezierCurve3;
  spark: THREE.Sprite;
  offset: number;
};

type NebulaVisual = {
  placed: PlacedNebula;
  group: THREE.Group;
  clouds: THREE.Sprite[];
  clusterPoints: THREE.Points;
  filaments: NebulaFilament[];
};

export type StarTextures = {
  glow: THREE.CanvasTexture;
  flare: THREE.CanvasTexture;
  surface: THREE.CanvasTexture;
  quake: THREE.CanvasTexture;
  nebula: THREE.CanvasTexture;
  starDot: THREE.CanvasTexture;
  sparkle: THREE.CanvasTexture;
};

export class GalaxyStarSystems {
  readonly group = new THREE.Group();
  readonly hitMeshes: THREE.Object3D[] = [];

  private readonly chapterVisuals = new Map<string, ChapterVisual>();
  private readonly segments: ConstellationSegment[] = [];
  private readonly nebulae: NebulaVisual[] = [];
  private readonly selectionReticle: THREE.Group;
  private readonly selectionReticleMat: THREE.ShaderMaterial;
  private readonly hoverReticle: THREE.Mesh;
  private readonly hoverReticleMat: THREE.ShaderMaterial;
  private readonly projVec = new THREE.Vector3();
  private readonly starGeometry: THREE.SphereGeometry;
  private readonly focusGeometry: THREE.SphereGeometry;

  private selectedChapterId: string | null = null;
  private hoveredChapterId: string | null = null;
  private cutoffMs: number | null = null;

  constructor(
    private readonly layout: GalaxyLayout,
    _theme: GalaxyTheme,
    private readonly textures: StarTextures,
    private readonly touch: boolean,
  ) {
    this.starGeometry = new THREE.SphereGeometry(1, touch ? 18 : 40, touch ? 12 : 32);
    this.focusGeometry = touch ? new THREE.SphereGeometry(1, 30, 22) : this.starGeometry;
    const coronaGeo = new THREE.SphereGeometry(1, touch ? 18 : 28, touch ? 12 : 20);
    const moonGeo = new THREE.SphereGeometry(1, touch ? 12 : 20, touch ? 9 : 16);
    const hitGeo = new THREE.SphereGeometry(1, touch ? 10 : 12, touch ? 8 : 10);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const shardGeo = new THREE.OctahedronGeometry(0.15, 0);

    // 1. Build every Chapter star system + living GLSL photosphere + Fresnel corona + orbiting moons
    for (const placed of layout.chapters) {
      const chGroup = new THREE.Group();
      chGroup.position.set(placed.position[0], placed.position[1], placed.position[2]);

      const kind = chapterVisualKind(placed.chapter, null);
      const style = STATE_STYLES[kind];
      const armTint = new THREE.Color(placed.armColor);
      const seed = hashUnit(`${placed.chapter.chapter_id}:shader`);

      const primaryColor =
        kind === "UNEXPLORED"
          ? new THREE.Color(style.primary).lerp(armTint, 0.36)
          : new THREE.Color(style.primary);
      const secondaryColor =
        kind === "UNEXPLORED"
          ? new THREE.Color(style.secondary).lerp(armTint, 0.24)
          : new THREE.Color(style.secondary);
      const rimColor =
        kind === "UNEXPLORED"
          ? new THREE.Color(style.rim).lerp(armTint, 0.32)
          : new THREE.Color(style.rim);
      const coronaColor =
        kind === "UNEXPLORED"
          ? new THREE.Color(style.coronaColor).lerp(armTint, 0.42)
          : new THREE.Color(style.coronaColor);
      const haloColor =
        kind === "UNEXPLORED"
          ? new THREE.Color(style.haloColor).lerp(armTint, 0.42)
          : new THREE.Color(style.haloColor);

      const starMat = createStarSurfaceMaterial({
        mode: style.shaderMode,
        primaryColor,
        secondaryColor,
        rimColor,
        seed,
        intensity: style.intensity,
      });
      const starMesh = new THREE.Mesh(this.starGeometry, starMat);
      starMesh.scale.setScalar(placed.starRadius * style.starScale);
      chGroup.add(starMesh);

      const coronaMat = createCoronaShellMaterial(coronaColor, 2.4, style.coronaOpacity);
      const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
      coronaMesh.scale.setScalar(placed.starRadius * style.starScale * 1.24);
      chGroup.add(coronaMesh);

      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.scale.setScalar(Math.max(placed.starRadius * 1.9, 1.45));
      hit.userData.hitTarget = { kind: "chapter", chapterId: placed.chapter.chapter_id } as HitTarget;
      chGroup.add(hit);
      this.hitMeshes.push(hit);

      // Balanced volumetric corona halo
      const haloSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.glow,
          color: haloColor,
          transparent: true,
          opacity: style.haloOpacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      haloSprite.scale.setScalar(placed.starRadius * style.haloScale);
      chGroup.add(haloSprite);

      // Refined optical diffraction starlight flare (CONSISTENT)
      const flareSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.flare,
          color: 0xfff0c8,
          transparent: true,
          opacity: kind === "CONSISTENT" ? 0.62 : 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      flareSprite.scale.setScalar(placed.starRadius * 5.6);
      flareSprite.visible = kind === "CONSISTENT";
      chGroup.add(flareSprite);

      // Twin feathered gradient astral rings (CONSISTENT)
      const ringAInner = placed.starRadius * 1.46;
      const ringAOuter = placed.starRadius * 2.06;
      const consistentRingAMat = createAstralRingMaterial({
        innerRadius: ringAInner,
        outerRadius: ringAOuter,
        innerColor: 0xffe8a0,
        outerColor: 0xe3a840,
        opacity: 0.72,
        bandFrequency: 24.0,
      });
      const consistentRingA = new THREE.Mesh(
        new THREE.RingGeometry(ringAInner, ringAOuter, 72, 1),
        consistentRingAMat,
      );
      consistentRingA.rotation.x = Math.PI * 0.43;
      consistentRingA.visible = kind === "CONSISTENT";
      chGroup.add(consistentRingA);

      const ringBInner = placed.starRadius * 2.08;
      const ringBOuter = placed.starRadius * 2.48;
      const consistentRingBMat = createAstralRingMaterial({
        innerRadius: ringBInner,
        outerRadius: ringBOuter,
        innerColor: placed.armColor,
        outerColor: 0x9ce8ff,
        opacity: 0.46,
        bandFrequency: 18.0,
      });
      const consistentRingB = new THREE.Mesh(
        new THREE.RingGeometry(ringBInner, ringBOuter, 72, 1),
        consistentRingBMat,
      );
      consistentRingB.rotation.x = Math.PI * 0.60;
      consistentRingB.rotation.y = Math.PI * 0.26;
      consistentRingB.visible = kind === "CONSISTENT";
      chGroup.add(consistentRingB);

      // Orbiting crystalline volcanic shards & pulsing quake warning ring (MISTAKE)
      const mistakeShards = new THREE.Group();
      const shardMat = new THREE.MeshStandardMaterial({
        color: 0x3b1018,
        emissive: 0xff5236,
        emissiveIntensity: 1.35,
        roughness: 0.24,
        metalness: 0.58,
      });
      const shardCount = touch ? 3 : 7;
      for (let i = 0; i < shardCount; i++) {
        const a = (i / shardCount) * Math.PI * 2;
        const dist = placed.starRadius * (1.58 + (i % 2) * 0.24);
        const shard = new THREE.Mesh(shardGeo, shardMat);
        shard.position.set(
          Math.cos(a) * dist,
          ((i % 3) - 1) * 0.38,
          Math.sin(a) * dist,
        );
        shard.rotation.set(i * 0.7, i * 1.1, i * 0.5);
        shard.scale.set(0.85, 1.35, 0.85);
        mistakeShards.add(shard);

        if (!touch && i % 2 === 0) {
          const ember = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: textures.sparkle,
              color: 0xff9b54,
              transparent: true,
              opacity: 0.75,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          ember.position.copy(shard.position);
          ember.scale.setScalar(0.68);
          mistakeShards.add(ember);
        }
      }
      mistakeShards.visible = kind === "MISTAKE";
      chGroup.add(mistakeShards);

      const mRingIn = placed.starRadius * 1.48;
      const mRingOut = placed.starRadius * 1.94;
      const mistakeRingMat = createReticleMaterial({
        innerRadius: mRingIn,
        outerRadius: mRingOut,
        color: 0xff4c38,
        accentColor: 0xffa65e,
        segments: 3,
        opacity: 0.58,
        pulseSpeed: 4.2,
      });
      const mistakeRing = new THREE.Mesh(
        new THREE.RingGeometry(mRingIn, mRingOut, 64, 1),
        mistakeRingMat,
      );
      mistakeRing.rotation.x = Math.PI * 0.5;
      mistakeRing.visible = kind === "MISTAKE";
      chGroup.add(mistakeRing);

      // Soft volumetric golden beacon + faceted crystal + holographic base compass on recommended star
      let beaconGroup: THREE.Group | null = null;
      let beaconBeamMat: THREE.ShaderMaterial | null = null;
      let beaconReticleMat: THREE.ShaderMaterial | null = null;
      if (placed.recommended) {
        beaconGroup = new THREE.Group();
        beaconBeamMat = createVolumetricBeamMaterial(0xffcf5e, 0xfff5d4, 0.32);
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.28, 8.6, 32, 1, true),
          beaconBeamMat,
        );
        pillar.position.y = 4.35;
        beaconGroup.add(pillar);

        const topDiamond = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.28, 0),
          new THREE.MeshStandardMaterial({
            color: 0xfff2c2,
            emissive: 0xf0b542,
            emissiveIntensity: 0.95,
            roughness: 0.16,
            metalness: 0.72,
          }),
        );
        topDiamond.position.y = 2.65;
        topDiamond.scale.set(0.85, 1.35, 0.85);
        beaconGroup.add(topDiamond);

        const diamondGlow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: textures.sparkle,
            color: 0xffe48f,
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        diamondGlow.scale.set(1.55, 1.55, 1);
        topDiamond.add(diamondGlow);

        const bIn = placed.starRadius * 1.66;
        const bOut = placed.starRadius * 2.34;
        beaconReticleMat = createReticleMaterial({
          innerRadius: bIn,
          outerRadius: bOut,
          color: 0xffd56b,
          accentColor: 0xfff4d0,
          segments: 6,
          opacity: 0.76,
          pulseSpeed: 2.6,
        });
        const targetRing = new THREE.Mesh(
          new THREE.RingGeometry(bIn, bOut, 72, 1),
          beaconReticleMat,
        );
        targetRing.rotation.x = Math.PI / 2;
        beaconGroup.add(targetRing);

        chGroup.add(beaconGroup);
      }

      // Orbiting knowledge-point moons
      const moons: MoonVisual[] = [];
      const orbitLines: THREE.Line[] = [];
      for (const placedMoon of placed.moons) {
        const orbitPts: THREE.Vector3[] = [];
        for (let s = 0; s <= 56; s++) {
          const a = (s / 56) * Math.PI * 2;
          orbitPts.push(
            new THREE.Vector3(
              Math.cos(a) * placedMoon.orbitRadius,
              Math.sin(a) * placedMoon.orbitRadius * Math.sin(placedMoon.orbitTilt),
              Math.sin(a) * placedMoon.orbitRadius * Math.cos(placedMoon.orbitTilt),
            ),
          );
        }
        const orbitLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(orbitPts),
          new THREE.LineBasicMaterial({
            color: placed.armColor,
            transparent: true,
            opacity: 0.24,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        chGroup.add(orbitLine);
        orbitLines.push(orbitLine);

        const moonKind = pointVisualKind(placedMoon.point, null);
        const moonStyle = STATE_STYLES[moonKind];
        const mMat = new THREE.MeshStandardMaterial({
          color: moonStyle.surface,
          emissive: moonStyle.emissive,
          emissiveIntensity: moonStyle.emissiveIntensity * 0.92,
          roughness: 0.28,
          metalness: 0.22,
        });
        const mMesh = new THREE.Mesh(moonGeo, mMat);
        mMesh.scale.setScalar(placedMoon.moonRadius);
        chGroup.add(mMesh);

        const mHalo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: moonKind === "CONSISTENT" ? textures.sparkle : textures.glow,
            color: moonStyle.haloColor,
            transparent: true,
            opacity: moonStyle.haloOpacity * 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        mHalo.scale.setScalar(placedMoon.moonRadius * 4.1);
        mMesh.add(mHalo);

        const mHit = new THREE.Mesh(hitGeo, hitMat);
        mHit.scale.setScalar(0.55);
        mHit.userData.hitTarget = {
          kind: "moon",
          chapterId: placed.chapter.chapter_id,
          kpId: placedMoon.id,
          slug: placedMoon.point.slug,
        } as HitTarget;
        mMesh.add(mHit);
        this.hitMeshes.push(mHit);

        moons.push({
          placed: placedMoon,
          mesh: mMesh,
          mat: mMat,
          halo: mHalo,
          hit: mHit,
          currentKind: moonKind,
        });
      }

      this.group.add(chGroup);
      const vis: ChapterVisual = {
        placed,
        group: chGroup,
        starMesh,
        starMat,
        coronaMesh,
        coronaMat,
        haloSprite,
        flareSprite,
        consistentRingA,
        consistentRingAMat,
        consistentRingB,
        consistentRingBMat,
        mistakeShards,
        mistakeRing,
        mistakeRingMat,
        beaconGroup,
        beaconBeamMat,
        beaconReticleMat,
        orbitLines,
        moons,
        currentKind: kind,
      };
      this.chapterVisuals.set(placed.chapter.chapter_id, vis);
      this.syncChapterDetailVisibility(vis);
    }

    // 2. Constellation energy ribbons & dual-spark comets along each course spiral arm
    for (const course of layout.courses) {
      if (course.chapters.length > 0) {
        const sampleIndices = Array.from(
          new Set([0, Math.floor(course.chapters.length / 2), course.chapters.length - 1]),
        );
        for (const sIdx of sampleIndices) {
          const anchor = course.chapters[sIdx];
          const wisp = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: textures.nebula,
              color: course.color,
              transparent: true,
              opacity: layout.chapters.length > 24 ? 0.085 : 0.135,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              rotation: hashUnit(`${anchor.chapter.chapter_id}:wisp`) * Math.PI * 2,
            }),
          );
          wisp.position.set(anchor.position[0], anchor.position[1] - 0.85, anchor.position[2]);
          const sz = layout.chapters.length > 24 ? 12 : 15.5;
          wisp.scale.set(sz, sz * 0.68, 1);
          this.group.add(wisp);
        }
      }

      for (let i = 0; i < course.chapters.length - 1; i++) {
        const a = course.chapters[i];
        const b = course.chapters[i + 1];
        const p0 = new THREE.Vector3(...a.position);
        const p2 = new THREE.Vector3(...b.position);
        const mid = p0.clone().lerp(p2, 0.5);
        const bow = mid.clone().setY(0).normalize().multiplyScalar(0.85);
        mid.add(bow);
        mid.y += 0.35;

        const curve = new THREE.CatmullRomCurve3([p0, mid, p2]);
        const pts = curve.getPoints(touch ? 12 : 36);
        const explored =
          chapterVisualKind(a.chapter, null) !== "UNEXPLORED" &&
          chapterVisualKind(b.chapter, null) !== "UNEXPLORED";

        const dimColor = new THREE.Color(0x4b6285).lerp(new THREE.Color(course.color), 0.38);
        const mat = new THREE.LineBasicMaterial({
          color: explored ? course.color : dimColor,
          transparent: true,
          opacity: explored ? 0.68 : 0.26,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
        this.group.add(line);
        const segment: ConstellationSegment = { fromId: a.chapter.chapter_id, toId: b.chapter.chapter_id, line, mat };
        this.segments.push(segment);
        if (touch) continue;

        // Luminous silky energy tube surrounding explored constellation segments
        const ribbonMat = new THREE.MeshBasicMaterial({
          color: course.color,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ribbon = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.09, 6, false), ribbonMat);
        ribbon.visible = explored;
        this.group.add(ribbon);

        // Traveling starlight comet head + trailing soft bead
        const pulseSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: textures.sparkle,
            color: 0xfff4d8,
            transparent: true,
            opacity: explored ? 0.86 : 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        pulseSprite.scale.set(0.95, 0.95, 1);
        pulseSprite.visible = explored;
        this.group.add(pulseSprite);

        const pulseTail = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: textures.glow,
            color: course.color,
            transparent: true,
            opacity: explored ? 0.56 : 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        pulseTail.scale.set(0.68, 0.68, 1);
        pulseTail.visible = explored;
        this.group.add(pulseTail);

        segment.effects = {
          ribbon,
          curve,
          pulseSprite,
          pulseTail,
          pulseOffset: (i * 0.37 + course.armIndex * 0.23) % 1,
        };
      }
    }

    // 3. Multi-layered Interest Nebulae with embedded sparkling star clusters & animated filaments
    for (const neb of layout.nebulae) {
      const nGroup = new THREE.Group();
      nGroup.position.set(neb.position[0], neb.position[1], neb.position[2]);

      const primaryTint = new THREE.Color(neb.color);
      const coreTint = primaryTint.clone().lerp(new THREE.Color(0xfff1dc), 0.45);
      const accentTint = primaryTint.clone().offsetHSL(0.06, 0.08, 0.06);

      const clouds: THREE.Sprite[] = [];
      const cloudLayers: Array<{
        pos: [number, number, number];
        scale: [number, number];
        color: THREE.Color;
        opacity: number;
        rot: number;
      }> = [
        { pos: [0, 0, 0], scale: [neb.radius * 2.8, neb.radius * 1.95], color: primaryTint, opacity: 0.34, rot: 0.3 },
        {
          pos: [neb.radius * 0.42, neb.radius * 0.16, -neb.radius * 0.22],
          scale: [neb.radius * 2.15, neb.radius * 1.48],
          color: accentTint,
          opacity: 0.24,
          rot: 1.5,
        },
        {
          pos: [-neb.radius * 0.44, -neb.radius * 0.14, neb.radius * 0.28],
          scale: [neb.radius * 2.05, neb.radius * 1.42],
          color: primaryTint,
          opacity: 0.22,
          rot: 2.7,
        },
        {
          pos: [neb.radius * 0.12, -neb.radius * 0.2, neb.radius * 0.32],
          scale: [neb.radius * 1.55, neb.radius * 1.15],
          color: coreTint,
          opacity: 0.22,
          rot: 4.1,
        },
        {
          pos: [-neb.radius * 0.15, neb.radius * 0.14, -neb.radius * 0.12],
          scale: [neb.radius * 1.2, neb.radius * 1.05],
          color: coreTint,
          opacity: 0.28,
          rot: 5.2,
        },
      ];
      for (const layer of cloudLayers) {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: textures.nebula,
            color: layer.color,
            transparent: true,
            opacity: layer.opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            rotation: layer.rot,
          }),
        );
        sprite.position.set(layer.pos[0], layer.pos[1], layer.pos[2]);
        sprite.scale.set(layer.scale[0], layer.scale[1], 1);
        nGroup.add(sprite);
        clouds.push(sprite);
      }

      // Embedded miniature sparkling star cluster inside the interest nebula
      const clusterCount = 40;
      const cPos = new Float32Array(clusterCount * 3);
      const cCol = new Float32Array(clusterCount * 3);
      for (let i = 0; i < clusterCount; i++) {
        const u = hashUnit(`${neb.interest.id}:u:${i}`);
        const v = hashUnit(`${neb.interest.id}:v:${i}`);
        const w = hashUnit(`${neb.interest.id}:w:${i}`);
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const rad = Math.pow(w, 0.72) * neb.radius * 0.85;
        cPos[i * 3] = Math.sin(phi) * Math.cos(theta) * rad;
        cPos[i * 3 + 1] = Math.cos(phi) * rad * 0.58;
        cPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * rad;
        const starTint = i % 3 === 0 ? coreTint : i % 3 === 1 ? accentTint : new THREE.Color(0xffffff);
        cCol[i * 3] = starTint.r;
        cCol[i * 3 + 1] = starTint.g;
        cCol[i * 3 + 2] = starTint.b;
      }
      const cGeo = new THREE.BufferGeometry();
      cGeo.setAttribute("position", new THREE.BufferAttribute(cPos, 3));
      cGeo.setAttribute("color", new THREE.BufferAttribute(cCol, 3));
      const clusterPoints = new THREE.Points(
        cGeo,
        new THREE.PointsMaterial({
          size: 0.42,
          map: textures.sparkle,
          vertexColors: true,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      nGroup.add(clusterPoints);

      const nHit = new THREE.Mesh(hitGeo, hitMat);
      nHit.scale.setScalar(neb.radius * 0.82);
      nHit.userData.hitTarget = { kind: "nebula", interestId: neb.interest.id } as HitTarget;
      nGroup.add(nHit);
      this.hitMeshes.push(nHit);

      this.group.add(nGroup);

      const filaments: NebulaFilament[] = [];
      const nebPos = new THREE.Vector3(...neb.position);
      neb.relatedChapterIds.forEach((chId, fIdx) => {
        const target = layout.chapterById.get(chId);
        if (!target) return;
        const chPos = new THREE.Vector3(...target.position);
        const mid = nebPos.clone().lerp(chPos, 0.5);
        mid.y += 3.2;
        const curve = new THREE.QuadraticBezierCurve3(nebPos, mid, chPos);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)),
          new THREE.LineBasicMaterial({
            color: neb.highlighted ? 0xffd269 : neb.color,
            transparent: true,
            opacity: neb.highlighted ? 0.54 : 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        this.group.add(line);

        const spark = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: textures.sparkle,
            color: neb.highlighted ? 0xffe49c : coreTint,
            transparent: true,
            opacity: neb.highlighted ? 0.82 : 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        spark.scale.setScalar(0.76);
        this.group.add(spark);

        filaments.push({ line, curve, spark, offset: (fIdx * 0.41) % 1 });
      });

      this.nebulae.push({ placed: neb, group: nGroup, clouds, clusterPoints, filaments });
    }

    // 4. Holographic segmented selection & hover reticles (replaces flat solid RingGeometry)
    this.selectionReticle = new THREE.Group();
    this.selectionReticleMat = createReticleMaterial({
      innerRadius: 1.38,
      outerRadius: 2.04,
      color: 0x5ce8ff,
      accentColor: 0xffe496,
      segments: 4,
      opacity: 0.86,
      pulseSpeed: 2.6,
    });
    const selRing = new THREE.Mesh(
      new THREE.RingGeometry(1.38, 2.04, 72, 1),
      this.selectionReticleMat,
    );
    selRing.rotation.x = Math.PI / 2;
    this.selectionReticle.add(selRing);
    this.selectionReticle.visible = false;
    this.group.add(this.selectionReticle);

    this.hoverReticleMat = createReticleMaterial({
      innerRadius: 1.24,
      outerRadius: 1.72,
      color: 0xd8f3ff,
      accentColor: 0x72e2ff,
      segments: 6,
      opacity: 0.56,
      pulseSpeed: 3.0,
    });
    this.hoverReticle = new THREE.Mesh(
      new THREE.RingGeometry(1.24, 1.72, 64, 1),
      this.hoverReticleMat,
    );
    this.hoverReticle.rotation.x = Math.PI / 2;
    this.hoverReticle.visible = false;
    this.group.add(this.hoverReticle);
  }

  getChapterPosition(chapterId: string): THREE.Vector3 | null {
    const vis = this.chapterVisuals.get(chapterId);
    return vis ? vis.group.position.clone() : null;
  }

  private syncChapterDetailVisibility(vis: ChapterVisual): void {
    const dense = this.layout.chapters.length > 16;
    const id = vis.placed.chapter.chapter_id;
    const isFocused = id === this.selectedChapterId || id === this.hoveredChapterId;
    const isExplored = vis.currentKind !== "UNEXPLORED";
    if (this.touch) {
      vis.starMesh.geometry = isFocused ? this.focusGeometry : this.starGeometry;
      vis.coronaMesh.visible = isFocused || vis.placed.recommended;
    }

    const showOrbits = isFocused || (!dense && (isExplored || vis.placed.recommended));
    const orbitOpacity = isFocused ? 0.34 : 0.14;
    for (const line of vis.orbitLines) {
      line.visible = showOrbits;
      (line.material as THREE.LineBasicMaterial).opacity = orbitOpacity;
    }

    const showMoons = isFocused || vis.placed.recommended || (!this.touch && (!dense || isExplored));
    for (const moon of vis.moons) {
      moon.mesh.visible = showMoons;
    }
  }

  setSelectedChapter(chapterId: string | null): void {
    const prevId = this.selectedChapterId;
    this.selectedChapterId = chapterId;
    if (prevId) {
      const prevVis = this.chapterVisuals.get(prevId);
      if (prevVis) this.syncChapterDetailVisibility(prevVis);
    }
    const vis = chapterId ? this.chapterVisuals.get(chapterId) : null;
    if (!vis) {
      this.selectionReticle.visible = false;
      return;
    }
    this.syncChapterDetailVisibility(vis);
    this.selectionReticle.position.copy(vis.group.position);
    this.selectionReticle.scale.setScalar(vis.placed.starRadius);
    this.selectionReticle.visible = true;
  }

  setHoveredChapter(chapterId: string | null): void {
    const prevId = this.hoveredChapterId;
    this.hoveredChapterId = chapterId;
    if (prevId && prevId !== chapterId) {
      const prevVis = this.chapterVisuals.get(prevId);
      if (prevVis) this.syncChapterDetailVisibility(prevVis);
    }
    const vis =
      chapterId && chapterId !== this.selectedChapterId
        ? this.chapterVisuals.get(chapterId)
        : null;
    if (!vis) {
      this.hoverReticle.visible = false;
      return;
    }
    this.syncChapterDetailVisibility(vis);
    this.hoverReticle.position.copy(vis.group.position);
    this.hoverReticle.scale.setScalar(vis.placed.starRadius);
    this.hoverReticle.visible = true;
  }

  setTimelineCutoff(cutoffMs: number | null): void {
    this.cutoffMs = cutoffMs;
    for (const vis of this.chapterVisuals.values()) {
      const nextKind = chapterVisualKind(vis.placed.chapter, cutoffMs);
      if (nextKind !== vis.currentKind) {
        this.applyChapterStyle(vis, nextKind);
      }
      for (const moon of vis.moons) {
        const mKind = pointVisualKind(moon.placed.point, cutoffMs);
        if (mKind !== moon.currentKind) {
          this.applyMoonStyle(moon, mKind);
        }
      }
    }

    for (const seg of this.segments) {
      const fromVis = this.chapterVisuals.get(seg.fromId);
      const toVis = this.chapterVisuals.get(seg.toId);
      const explored =
        fromVis !== undefined &&
        toVis !== undefined &&
        fromVis.currentKind !== "UNEXPLORED" &&
        toVis.currentKind !== "UNEXPLORED";
      if (explored && fromVis) {
        seg.mat.color.setHex(fromVis.placed.armColor);
        seg.mat.opacity = 0.68;
        seg.effects?.ribbon.material.color.setHex(fromVis.placed.armColor);
      } else {
        const armTint = fromVis ? new THREE.Color(fromVis.placed.armColor) : new THREE.Color(0x52c7ff);
        seg.mat.color.copy(new THREE.Color(0x4b6285).lerp(armTint, 0.38));
        seg.mat.opacity = 0.26;
      }
      if (seg.effects) {
        seg.effects.ribbon.visible = explored;
        seg.effects.pulseSprite.visible = explored;
        seg.effects.pulseTail.visible = explored;
      }
    }
  }

  private applyChapterStyle(vis: ChapterVisual, kind: StarVisualKind): void {
    vis.currentKind = kind;
    const style = STATE_STYLES[kind];
    const armTint = new THREE.Color(vis.placed.armColor);

    vis.starMat.uniforms.uStateMode.value = style.shaderMode;
    vis.starMat.uniforms.uIntensity.value = style.intensity;
    if (kind === "UNEXPLORED") {
      vis.starMat.uniforms.uPrimaryColor.value.copy(
        new THREE.Color(style.primary).lerp(armTint, 0.36),
      );
      vis.starMat.uniforms.uSecondaryColor.value.copy(
        new THREE.Color(style.secondary).lerp(armTint, 0.24),
      );
      vis.starMat.uniforms.uRimColor.value.copy(new THREE.Color(style.rim).lerp(armTint, 0.32));
      vis.coronaMat.uniforms.uColor.value.copy(
        new THREE.Color(style.coronaColor).lerp(armTint, 0.42),
      );
    } else {
      vis.starMat.uniforms.uPrimaryColor.value.setHex(style.primary);
      vis.starMat.uniforms.uSecondaryColor.value.setHex(style.secondary);
      vis.starMat.uniforms.uRimColor.value.setHex(style.rim);
      vis.coronaMat.uniforms.uColor.value.setHex(style.coronaColor);
    }
    vis.coronaMat.uniforms.uOpacity.value = style.coronaOpacity;

    const scaledRadius = vis.placed.starRadius * style.starScale;
    vis.starMesh.scale.setScalar(scaledRadius);
    vis.coronaMesh.scale.setScalar(scaledRadius * 1.24);

    const haloMat = vis.haloSprite.material as THREE.SpriteMaterial;
    if (kind === "UNEXPLORED") {
      haloMat.color.copy(new THREE.Color(style.haloColor).lerp(armTint, 0.42));
    } else {
      haloMat.color.setHex(style.haloColor);
    }
    haloMat.opacity = style.haloOpacity;
    vis.haloSprite.scale.setScalar(vis.placed.starRadius * style.haloScale);

    const isConsistent = kind === "CONSISTENT";
    vis.flareSprite.visible = isConsistent;
    (vis.flareSprite.material as THREE.SpriteMaterial).opacity = isConsistent ? 0.62 : 0;
    vis.consistentRingA.visible = isConsistent;
    vis.consistentRingB.visible = isConsistent;
    vis.mistakeShards.visible = kind === "MISTAKE";
    vis.mistakeRing.visible = kind === "MISTAKE";
    this.syncChapterDetailVisibility(vis);
  }

  private applyMoonStyle(moon: MoonVisual, kind: StarVisualKind): void {
    moon.currentKind = kind;
    const style = STATE_STYLES[kind];
    moon.mat.color.setHex(style.surface);
    moon.mat.emissive.setHex(style.emissive);
    moon.mat.emissiveIntensity = style.emissiveIntensity * 0.92;
    const hMat = moon.halo.material as THREE.SpriteMaterial;
    hMat.map = kind === "CONSISTENT" ? this.textures.sparkle : this.textures.glow;
    hMat.color.setHex(style.haloColor);
    hMat.opacity = style.haloOpacity * 0.72;
    hMat.needsUpdate = true;
  }

  /** Compute crisp 2D screen-space positions for floating chapter & nebula pills. */
  projectLabels(camera: THREE.Camera, width: number, height: number): ProjectedLabel[] {
    const out: ProjectedLabel[] = [];
    const camPos = camera.position;

    for (const vis of this.chapterVisuals.values()) {
      const ch = vis.placed.chapter;
      this.projVec.copy(vis.group.position);
      this.projVec.y += vis.placed.starRadius * 1.55 + 0.65;
      const dist = camPos.distanceTo(vis.group.position);
      this.projVec.project(camera);

      const inFront = this.projVec.z >= -1 && this.projVec.z <= 1;
      const x = (this.projVec.x * 0.5 + 0.5) * width;
      const y = (-this.projVec.y * 0.5 + 0.5) * height;
      const inBounds = x > 40 && x < width - 40 && y > 68 && y < height - 74;
      if (!inFront || !inBounds || dist >= 145) continue;
      const isSelected = ch.chapter_id === this.selectedChapterId;
      const isHovered = ch.chapter_id === this.hoveredChapterId;
      const isArmAnchor = vis.placed.orderInCourse === 0;
      const priority =
        (isSelected ? 120 : 0) +
        (isHovered ? 95 : 0) +
        (vis.placed.recommended ? 75 : 0) +
        (vis.currentKind === "MISTAKE" ? 58 : 0) +
        (vis.currentKind === "CONSISTENT" ? 26 : vis.currentKind === "UNEXPLORED" ? 0 : 18) +
        (isArmAnchor ? 12 : 0) -
        dist * 0.16;

      const style = STATE_STYLES[vis.currentKind];
      const hasMistake = vis.currentKind === "MISTAKE" && ch.open_mistakes > 0;
      out.push({
        id: `ch:${ch.chapter_id}`,
        kind: "chapter",
        targetId: ch.chapter_id,
        title: ch.title,
        dotColor: style.dotCss,
        visualKind: vis.currentKind,
        badgeText: hasMistake
          ? `×${ch.open_mistakes} 待复习`
          : vis.placed.recommended
            ? "下一站"
            : undefined,
        badgeTone: hasMistake ? "danger" : vis.placed.recommended ? "gold" : undefined,
        x,
        y,
        priority,
        dim: !isSelected && !isHovered && !vis.placed.recommended && dist > 56,
      });
    }

    for (const neb of this.nebulae) {
      this.projVec.copy(neb.group.position);
      this.projVec.y += neb.placed.radius * 0.55 + 0.8;
      const dist = camPos.distanceTo(neb.group.position);
      this.projVec.project(camera);
      const inFront = this.projVec.z >= -1 && this.projVec.z <= 1;
      const x = (this.projVec.x * 0.5 + 0.5) * width;
      const y = (-this.projVec.y * 0.5 + 0.5) * height;
      const inBounds = x > 44 && x < width - 44 && y > 68 && y < height - 74;
      if (!inFront || !inBounds || dist >= 135) continue;
      const hex = `#${neb.placed.color.toString(16).padStart(6, "0")}`;
      out.push({
        id: `neb:${neb.placed.interest.id}`,
        kind: "nebula",
        targetId: neb.placed.interest.id,
        title: neb.placed.interest.label,
        dotColor: hex,
        badgeText: neb.placed.highlighted ? "兴趣匹配" : "兴趣星云",
        badgeTone: "nebula",
        x,
        y,
        priority: neb.placed.highlighted ? 52 : 22 - dist * 0.1,
        dim: dist > 78,
      });
    }

    return out.sort((a, b) => b.priority - a.priority);
  }

  update(elapsed: number): void {
    for (const vis of this.chapterVisuals.values()) {
      vis.starMesh.rotation.y = elapsed * 0.22 + vis.placed.orderInCourse;
      vis.starMat.uniforms.uTime.value = elapsed;
      if (vis.coronaMesh.visible) vis.coronaMat.uniforms.uTime.value = elapsed;

      if (vis.currentKind === "MISTAKE") {
        const quake = 1 + Math.sin(elapsed * 6.8) * 0.045;
        const r = vis.placed.starRadius * STATE_STYLES.MISTAKE.starScale * quake;
        vis.starMesh.scale.setScalar(r);
        vis.coronaMesh.scale.setScalar(r * 1.24);
        vis.mistakeShards.rotation.y = elapsed * 1.25;
        vis.mistakeShards.rotation.x = Math.sin(elapsed * 1.9) * 0.28;
        vis.mistakeRing.rotation.z = -elapsed * 0.65;
        vis.mistakeRingMat.uniforms.uTime.value = elapsed;
      } else if (vis.currentKind === "EMERGING") {
        const pulse = 1 + Math.sin(elapsed * 3.0 + vis.placed.orderInCourse) * 0.05;
        vis.haloSprite.scale.setScalar(vis.placed.starRadius * STATE_STYLES.EMERGING.haloScale * pulse);
      } else if (vis.currentKind === "CONSISTENT") {
        vis.consistentRingA.rotation.z = elapsed * 0.35;
        vis.consistentRingB.rotation.z = -elapsed * 0.28;
        vis.consistentRingAMat.uniforms.uTime.value = elapsed;
        vis.consistentRingBMat.uniforms.uTime.value = elapsed;
      }

      if (vis.beaconGroup) {
        vis.beaconGroup.rotation.y = elapsed * 0.85;
        const diamond = vis.beaconGroup.children[1];
        if (diamond) diamond.position.y = 2.65 + Math.sin(elapsed * 2.6) * 0.24;
        if (vis.beaconBeamMat) vis.beaconBeamMat.uniforms.uTime.value = elapsed;
        if (vis.beaconReticleMat) vis.beaconReticleMat.uniforms.uTime.value = elapsed;
      }

      for (const moon of vis.moons) {
        if (!moon.mesh.visible) continue;
        const a = moon.placed.initialPhase + elapsed * moon.placed.orbitSpeed;
        const r = moon.placed.orbitRadius;
        moon.mesh.position.set(
          Math.cos(a) * r,
          Math.sin(a) * r * Math.sin(moon.placed.orbitTilt),
          Math.sin(a) * r * Math.cos(moon.placed.orbitTilt),
        );
      }
    }

    for (const seg of this.segments) {
      const fx = seg.effects;
      if (!fx?.pulseSprite.visible) continue;
      const t = (elapsed * 0.22 + fx.pulseOffset) % 1;
      const tailT = (t + 0.962) % 1;
      fx.curve.getPoint(t, fx.pulseSprite.position);
      fx.curve.getPoint(tailT, fx.pulseTail.position);
    }

    for (let i = 0; i < this.nebulae.length; i++) {
      const neb = this.nebulae[i];
      neb.group.position.y = neb.placed.position[1] + Math.sin(elapsed * 0.5 + i * 1.4) * 0.5;
      neb.clusterPoints.rotation.y = elapsed * 0.055;
      for (let c = 0; c < neb.clouds.length; c++) {
        neb.clouds[c].material.rotation += (c % 2 === 0 ? 0.0007 : -0.0005);
      }
      for (const fil of neb.filaments) {
        const ft = (elapsed * 0.16 + fil.offset) % 1;
        fil.spark.position.copy(fil.curve.getPoint(ft));
      }
    }

    if (this.selectionReticle.visible) {
      this.selectionReticle.rotation.y = elapsed * 0.95;
      this.selectionReticleMat.uniforms.uTime.value = elapsed;
    }
    if (this.hoverReticle.visible) {
      this.hoverReticle.rotation.z = -elapsed * 1.1;
      this.hoverReticleMat.uniforms.uTime.value = elapsed;
    }
  }

  getActiveTimelineCutoff(): number | null {
    return this.cutoffMs;
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>([this.starGeometry, this.focusGeometry]);
    const materials = new Set<THREE.Material>();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) obj.material.forEach((m) => materials.add(m));
        else materials.add(obj.material);
      } else if (obj instanceof THREE.Sprite) {
        materials.add(obj.material);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());

    this.chapterVisuals.clear();
    this.segments.length = 0;
    this.nebulae.length = 0;
    this.hitMeshes.length = 0;
  }
}
