import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export type QualityLevel = 'high' | 'balanced' | 'performance';
export type QualityPreference = QualityLevel | 'auto';

export interface EngineStats {
  fps: number;
  avgFps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  quality: QualityLevel;
  pixelRatio: number;
  bloom: boolean;
  shadows: boolean;
}

type UpdateFn = (dt: number, elapsed: number, frameSeconds: number) => void;

/**
 * 渲染引擎：渲染器、相机、主循环、尺寸自适应、环境贴图、选择性 Bloom 后处理与画质管理。
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly timer = new THREE.Timer();
  readonly canvas: HTMLCanvasElement;
  readonly tablet = window.matchMedia('(any-pointer: coarse), (pointer: coarse)').matches;

  private updates = new Set<UpdateFn>();
  private running = false;
  private renderingEnabled = true;
  private rafId = 0;
  private contextLost = false;
  private environmentTarget: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private elapsed = 0;
  private quality: QualityLevel;
  private sampleFrames = 0;
  private sampleSeconds = 0;
  private currentFps = 60;
  private avgFps = 60;
  private preference: QualityPreference;
  private slowWindows = 0;
  onQualityChange: ((q: QualityLevel) => void) | null = null;
  onContextLost: (() => void) | null = null;
  onContextRestored: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.preference = this.loadQualityPreference();
    this.quality = this.preference === 'auto' ? this.defaultQuality : this.preference;
    document.documentElement.classList.toggle('tablet-rendering', this.tablet);
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.tablet,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setClearColor(0x070b12, 1);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.06, 160);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(-15.2, 1.68, 0);

    this.scene.background = new THREE.Color(0x070b12);
    this.scene.fog = new THREE.Fog(0x070b12, 18, 76);

    this.applyQuality();
    this.timer.connect(document);
    this.setupEnvironment();
    this.bindEvents();
    this.renderFrame();
  }

  private setupEnvironment(): void {
    this.environmentTarget?.dispose();
    this.environmentTarget = null;
    this.scene.environment = null;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    try {
      this.environmentTarget = pmrem.fromScene(envScene, 0.06, 0.1, 100, {
        size: this.tablet ? 64 : 256,
      });
      this.scene.environment = this.environmentTarget.texture;
      this.scene.environmentIntensity = 0.62;
    } catch (err) {
      console.warn('[engine] 环境贴图生成失败', err);
    } finally {
      pmrem.dispose();
      envScene.dispose();
    }
  }

  private setupPostProcessing(): void {
    const { width: w, height: h } = this.renderer.getSize(new THREE.Vector2());
    let composer: EffectComposer | null = null;
    try {
      composer = new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.36, 0.5, 1.55);
      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      this.composer = composer;
    } catch (err) {
      console.warn('[engine] 后处理管线初始化失败，回退直出渲染', err);
      composer?.passes.forEach((pass) => pass.dispose());
      composer?.dispose();
    }
  }

  private disposePostProcessing(): void {
    if (this.composer) {
      this.composer.passes.forEach((pass) => pass.dispose());
      this.composer.dispose();
      this.composer = null;
    }
  }

  private renderFrame(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    console.warn('[engine] WebGL 上下文丢失');
    this.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.disposePostProcessing();
    this.applyQuality();
    this.setupEnvironment();
    this.sampleFrames = 0;
    this.sampleSeconds = 0;
    this.slowWindows = 0;
    this.timer.reset();
    if (this.running) this.rafId = requestAnimationFrame(this.tick);
    console.warn('[engine] WebGL 上下文恢复');
    this.onContextRestored?.();
  };

  private handleResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.contextLost) {
      const pr = this.pixelRatioForQuality(w, h);
      this.renderer.setDrawingBufferSize(w, h, pr);
      if (this.composer) {
        this.composer.setPixelRatio(pr);
        this.composer.setSize(w, h);
      }
    }
  };

  private pixelRatioForQuality(width: number, height: number): number {
    const dpr = window.devicePixelRatio || 1;
    if (this.tablet) {
      // Keep the canvas at least one backing pixel per CSS pixel on a tablet.
      const limit = { high: 1.5, balanced: 1.25, performance: 1 }[this.quality];
      const pixelBudget = Math.sqrt(1_500_000 / (width * height));
      return Math.max(1, Math.min(dpr, limit, pixelBudget));
    }
    switch (this.quality) {
      case 'high':
        return Math.min(dpr, 1.75);
      case 'balanced':
        return Math.min(dpr * 0.95, 1.25);
      case 'performance':
        return Math.min(dpr, 0.85);
    }
  }

  private get defaultQuality(): QualityLevel {
    return this.tablet ? 'balanced' : 'high';
  }

  private loadQualityPreference(): QualityPreference {
    try {
      const value = localStorage.getItem('ccm.museum.quality');
      if (value === 'high' || value === 'balanced' || value === 'performance') return value;
    } catch { /* browser storage is optional */ }
    return 'auto';
  }

  setQuality(preference: QualityPreference): void {
    this.preference = preference;
    this.slowWindows = 0;
    this.changeQuality(preference === 'auto' ? this.defaultQuality : preference);
  }

  private changeQuality(level: QualityLevel): void {
    if (this.quality === level) return;
    this.quality = level;
    if (!this.contextLost) this.applyQuality();
    this.onQualityChange?.(level);
  }

  private applyQuality(): void {
    this.renderer.shadowMap.enabled = !this.tablet && this.quality !== 'performance';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.quality !== 'high') this.disposePostProcessing();
    this.handleResize();
    if (!this.tablet && this.quality === 'high' && !this.composer) this.setupPostProcessing();
  }

  getQuality(): QualityLevel {
    return this.quality;
  }

  getQualityPreference(): QualityPreference {
    return this.preference;
  }

  setRenderingEnabled(enabled: boolean): void {
    if (enabled === this.renderingEnabled) return;
    this.renderingEnabled = enabled;
    this.sampleFrames = 0;
    this.sampleSeconds = 0;
  }

  addUpdate(fn: UpdateFn): () => void {
    this.updates.add(fn);
    return () => this.updates.delete(fn);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer.reset();
    if (!this.contextLost) this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private tick = (now: number): void => {
    if (!this.running || this.contextLost) return;
    this.rafId = requestAnimationFrame(this.tick);
    if (document.hidden) return;
    this.timer.update(now);
    const frameSeconds = this.timer.getDelta();
    if (frameSeconds <= 0) return;
    const dt = Math.min(0.1, frameSeconds);
    this.elapsed += dt;

    for (const fn of this.updates) {
      try {
        fn(dt, this.elapsed, frameSeconds);
      } catch (err) {
        console.error('[engine] update 回调异常', err);
      }
    }

    if (this.renderingEnabled) {
      this.renderFrame();
      this.measureFps(frameSeconds);
    }
  };

  private measureFps(dt: number): void {
    this.sampleFrames++;
    this.sampleSeconds += Math.min(dt, 1);
    if (this.sampleSeconds < 2) return;
    this.currentFps = 1 / dt;
    this.avgFps = this.sampleFrames / this.sampleSeconds;
    this.sampleFrames = 0;
    this.sampleSeconds = 0;
    if (this.preference !== 'auto') return;
    if (this.tablet) {
      this.slowWindows = this.avgFps < 30 ? this.slowWindows + 1 : 0;
      if (this.quality === 'balanced' && this.slowWindows >= 2) this.changeQuality('performance');
    } else if (this.quality === 'high' && this.avgFps < 36) {
      this.changeQuality('balanced');
    } else if (this.quality === 'balanced' && this.avgFps < 28) {
      this.changeQuality('performance');
    }
  }

  getStats(): EngineStats {
    const info = this.renderer.info;
    return {
      fps: Math.round(this.currentFps),
      avgFps: Math.round(this.avgFps),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      quality: this.quality,
      pixelRatio: this.renderer.getPixelRatio(),
      bloom: this.composer !== null,
      shadows: this.renderer.shadowMap.enabled,
    };
  }

  getElapsed(): number {
    return this.elapsed;
  }

  renderOnce(): void {
    if (!this.contextLost) this.renderFrame();
  }

  /** 在加载遮罩期间预编译场景着色器并渲染首帧，消除首次进入场馆时的主线程黑屏冻结 */
  warmUp(): void {
    if (this.contextLost) return;
    try {
      this.renderer.compile(this.scene, this.camera);
      this.renderFrame();
    } catch (err) {
      console.warn('[engine] 着色器预热失败', err);
    }
  }

  dispose(): void {
    this.stop();
    this.timer.dispose();
    this.disposePostProcessing();
    this.environmentTarget?.dispose();
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        if (!m) continue;
        for (const v of Object.values(m)) {
          if (v instanceof THREE.Texture) v.dispose();
        }
        m.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
