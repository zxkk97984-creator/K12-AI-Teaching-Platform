import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { GalaxyTheme } from "../themes";

export type QualityTier = "high" | "balanced" | "performance";

type CameraTween = {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
  onComplete?: () => void;
};

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function detectQualityTier(): QualityTier {
  try {
    const saved =
      window.localStorage.getItem("k12.galaxy.quality") ??
      window.localStorage.getItem("ccm.museum.quality");
    if (saved === "high" || saved === "balanced" || saved === "performance") return saved;
  } catch {
    // Ignore storage errors.
  }
  const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) return "performance";
  const cores = navigator.hardwareConcurrency ?? 4;
  return cores >= 8 ? "high" : "balanced";
}

export class GalaxyEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly quality: QualityTier;
  readonly reducedMotion: boolean;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private tween: CameraTween | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private disposed = false;
  private updateCb: ((dt: number, elapsed: number) => void) | null = null;
  private elapsedTotal = 0;
  private readonly resizeObserver: ResizeObserver | null;

  constructor(private readonly canvas: HTMLCanvasElement, theme: GalaxyTheme) {
    this.quality = detectQualityTier();
    this.reducedMotion = Boolean(
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality !== "performance",
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    const maxDpr = this.quality === "high" ? 2 : this.quality === "balanced" ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.bgColor);
    this.scene.fog = new THREE.FogExp2(theme.fogColor, 0.0018);

    const width = Math.max(canvas.clientWidth || window.innerWidth, 1);
    const height = Math.max(canvas.clientHeight || window.innerHeight, 1);
    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 850);
    this.camera.position.set(0, 34, 58);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.85;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 160;
    this.controls.maxPolarAngle = Math.PI * 0.82;
    this.controls.minPolarAngle = Math.PI * 0.08;
    this.controls.target.set(0, 0, 0);

    // Cancel camera tween if user grabs the canvas directly.
    this.controls.addEventListener("start", () => {
      this.tween = null;
    });

    // Balanced three-point cosmic illumination for moons, shards & Shuangling crystal skiff
    const hemi = new THREE.HemisphereLight(theme.hemiSkyColor, theme.hemiGroundColor, 0.9);
    this.scene.add(hemi);
    const ambient = new THREE.AmbientLight(0x88a8dc, 0.42);
    this.scene.add(ambient);
    const coreLight = new THREE.PointLight(theme.coreColor, 3.5, 130, 1.08);
    coreLight.position.set(0, 2.2, 0);
    this.scene.add(coreLight);
    const rimLight = new THREE.DirectionalLight(theme.rimLightColor, 1.05);
    rimLight.position.set(-28, 36, 22);
    this.scene.add(rimLight);
    const warmFill = new THREE.DirectionalLight(0xffd28c, 0.35);
    warmFill.position.set(24, -14, -26);
    this.scene.add(warmFill);

    this.renderer.setSize(width, height, false);
    if (this.quality !== "performance") {
      try {
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.bloomPass = new UnrealBloomPass(
          new THREE.Vector2(width, height),
          theme.bloomStrength,
          theme.bloomRadius,
          theme.bloomThreshold,
        );
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(new OutputPass());
      } catch {
        this.composer = null;
        this.bloomPass = null;
      }
    }

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas.parentElement ?? canvas);
    } else {
      this.resizeObserver = null;
      window.addEventListener("resize", this.onWindowResize);
    }
    document.addEventListener("visibilitychange", this.onVisibilityChange);
  }

  private readonly onWindowResize = () => this.resize();
  private readonly onVisibilityChange = () => {
    if (!document.hidden) {
      this.lastTime = performance.now();
    }
  };

  resize(): void {
    if (this.disposed) return;
    const parent = this.canvas.parentElement;
    const width = Math.max(parent?.clientWidth ?? window.innerWidth, 1);
    const height = Math.max(parent?.clientHeight ?? window.innerHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setSize(width, height);
      this.bloomPass?.resolution.set(width, height);
    }
  }

  flyTo(
    target: THREE.Vector3,
    cameraPos: THREE.Vector3,
    durationSec = 1.25,
    onComplete?: () => void,
  ): void {
    const duration = this.reducedMotion ? Math.min(durationSec, 0.35) : durationSec;
    this.tween = {
      fromPos: this.camera.position.clone(),
      toPos: cameraPos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: target.clone(),
      elapsed: 0,
      duration: Math.max(duration, 0.05),
      onComplete,
    };
  }

  playWarpIntro(heroRadius: number, onComplete?: () => void): void {
    const endPos = new THREE.Vector3(heroRadius * 0.25, heroRadius * 0.66, heroRadius * 1.14);
    if (this.reducedMotion) {
      this.camera.position.copy(endPos);
      this.controls.target.set(0, 0, 0);
      onComplete?.();
      return;
    }
    const startPos = new THREE.Vector3(0, heroRadius * 0.45, heroRadius * 2.85);
    this.camera.position.copy(startPos);
    this.controls.target.set(0, 0, 0);
    this.flyTo(new THREE.Vector3(0, 0, 0), endPos, 1.65, onComplete);
  }

  resetView(heroRadius: number): void {
    this.flyTo(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(heroRadius * 0.25, heroRadius * 0.66, heroRadius * 1.14),
      1.1,
    );
  }

  start(onUpdate: (dt: number, elapsed: number) => void): void {
    this.updateCb = onUpdate;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = window.requestAnimationFrame(tick);
      if (document.hidden) {
        this.lastTime = now;
        return;
      }
      const dt = Math.min(Math.max((now - this.lastTime) / 1000, 0.001), 0.08);
      this.lastTime = now;
      this.elapsedTotal += dt;

      if (this.tween) {
        this.tween.elapsed += dt;
        const p = Math.min(this.tween.elapsed / this.tween.duration, 1);
        const eased = easeOutCubic(p);
        this.camera.position.lerpVectors(this.tween.fromPos, this.tween.toPos, eased);
        this.controls.target.lerpVectors(this.tween.fromTarget, this.tween.toTarget, eased);
        if (p >= 1) {
          const done = this.tween.onComplete;
          this.tween = null;
          done?.();
        }
      }

      this.controls.update();
      this.updateCb?.(dt, this.elapsedTotal);

      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  renderOnce(): void {
    if (this.disposed) return;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.onWindowResize);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
