import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export type QualityLevel = 'high' | 'balanced' | 'performance';

export interface EngineStats {
  fps: number;
  avgFps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  quality: QualityLevel;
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

  private updates = new Set<UpdateFn>();
  private running = false;
  private renderingEnabled = true;
  private rafId = 0;
  private contextLost = false;
  private environmentTarget: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private elapsed = 0;
  private quality: QualityLevel = 'high';
  private sampleFrames = 0;
  private sampleSeconds = 0;
  private currentFps = 60;
  private avgFps = 60;
  private automaticQuality = true;
  onQualityChange: ((q: QualityLevel) => void) | null = null;
  onContextLost: (() => void) | null = null;
  onContextRestored: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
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
    this.setupPostProcessing();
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
      this.environmentTarget = pmrem.fromScene(envScene, 0.06);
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
    this.disposePostProcessing();
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    try {
      const composer = new EffectComposer(this.renderer);
      composer.setPixelRatio(this.pixelRatioForQuality());
      composer.setSize(w, h);
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.36, 0.5, 1.55);
      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      this.composer = composer;
      this.bloomPass = bloomPass;
    } catch (err) {
      console.warn('[engine] 后处理管线初始化失败，回退直出渲染', err);
      this.disposePostProcessing();
    }
  }

  private disposePostProcessing(): void {
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
  }

  private useBloom(): boolean {
    return this.quality === 'high' && this.composer !== null;
  }

  private renderFrame(): void {
    if (this.useBloom()) {
      this.composer!.render();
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
    this.applyQuality();
    this.setupEnvironment();
    this.setupPostProcessing();
    this.sampleFrames = 0;
    this.sampleSeconds = 0;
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
      const pr = this.pixelRatioForQuality();
      this.renderer.setDrawingBufferSize(w, h, pr);
      if (this.composer) {
        this.composer.setPixelRatio(pr);
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        this.bloomPass.resolution.set(w, h);
      }
    }
  };

  private pixelRatioForQuality(): number {
    const dpr = window.devicePixelRatio || 1;
    switch (this.quality) {
      case 'high':
        return Math.min(dpr, 1.75);
      case 'balanced':
        return Math.min(dpr * 0.95, 1.25);
      case 'performance':
        return Math.min(dpr, 0.85);
    }
  }

  setQuality(level: QualityLevel): void {
    this.automaticQuality = false;
    this.changeQuality(level);
  }

  private changeQuality(level: QualityLevel): void {
    if (this.quality === level) return;
    this.quality = level;
    if (!this.contextLost) this.applyQuality();
    this.onQualityChange?.(level);
  }

  private applyQuality(): void {
    this.renderer.shadowMap.enabled = this.quality !== 'performance';
    this.renderer.shadowMap.type = this.quality === 'performance' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.handleResize();
  }

  getQuality(): QualityLevel {
    return this.quality;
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

  private tick = (): void => {
    if (!this.running || this.contextLost) return;
    this.rafId = requestAnimationFrame(this.tick);
    this.timer.update();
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
    this.sampleSeconds += dt;
    if (this.sampleSeconds < 2) return;
    this.currentFps = 1 / dt;
    this.avgFps = this.sampleFrames / this.sampleSeconds;
    this.sampleFrames = 0;
    this.sampleSeconds = 0;
    if (this.automaticQuality && this.quality === 'high' && this.avgFps < 36) {
      this.changeQuality('balanced');
    } else if (this.automaticQuality && this.quality === 'balanced' && this.avgFps < 28) {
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
