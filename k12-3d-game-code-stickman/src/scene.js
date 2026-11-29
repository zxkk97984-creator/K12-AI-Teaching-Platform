// ============================================================================
// 3D 舞台：还原《火柴人 vs 编程》的黑色虚空 + 黄色火柴人 + 浮动代码
// ============================================================================
import * as THREE from 'three';
import { tokenizeForHighlight } from './highlight.js';

const YELLOW = 0xffc21a;
const YELLOW_DARK = 0xd99e00;
const MONO = '"Cascadia Mono", "Cascadia Code", Consolas, "Courier New", monospace';
const SANS = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';

const TOKEN_COLORS = {
  kw: '#ffd84a',
  builtin: '#ffd84a',
  str: '#ff8c66',
  num: '#ffb454',
  name: '#8fd0e8',
  op: '#d8d8d8',
  comment: '#6e6e6e',
  plain: '#e8e8e8',
};

// ---------------------------------------------------------------------------
// canvas 工具
// ---------------------------------------------------------------------------
function createCanvasTexture(width, height, dpr = 2) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.floor(width * dpr));
  canvas.height = Math.max(2, Math.floor(height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 8;
  return { canvas, ctx, texture, width, height, dpr };
}

function makeGlowTexture(inner = 'rgba(255, 205, 60, 0.55)', outer = 'rgba(255, 190, 30, 0)') {
  const size = 256;
  const { texture, ctx } = createCanvasTexture(size, size, 1);
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.45, 'rgba(255, 200, 40, 0.18)');
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  texture.needsUpdate = true;
  return texture;
}

function makeStarTexture() {
  const size = 256;
  const { texture, ctx } = createCanvasTexture(size, size, 1);
  ctx.translate(size / 2, size / 2);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  const spikes = 8;
  for (let i = 0; i < spikes * 2; i += 1) {
    const radius = i % 2 === 0 ? size * 0.42 : size * 0.13;
    const angle = (Math.PI * i) / spikes - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  texture.needsUpdate = true;
  return texture;
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function makeTextTexture(text, { color = '#ffffff', font = 58, bg = null, padding = 18 } = {}) {
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = `600 ${font}px ${MONO}`;
  const width = Math.min(1200, Math.ceil(measure.measureText(text).width) + padding * 2);
  const height = Math.ceil(font * 1.55) + padding;
  const { texture, ctx } = createCanvasTexture(width, height, 2);
  if (bg) {
    ctx.fillStyle = bg;
    roundRect(ctx, 2, 2, width - 4, height - 4, 14);
    ctx.fill();
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 10;
  }
  ctx.font = `600 ${font}px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, width / 2, height / 2 + 2);
  texture.needsUpdate = true;
  return { texture, width, height };
}

// ---------------------------------------------------------------------------
// 场景
// ---------------------------------------------------------------------------
export class GameScene {
  constructor(container) {
    this.container = container;
    this.width = container.clientWidth || window.innerWidth;
    this.height = container.clientHeight || window.innerHeight;
    this.time = 0;
    this.mode = 'stage';
    this.stageTargetX = 0;
    this.poseName = 'idle';
    this.pose = makePose('idle');
    this.poseTarget = makePose('idle');
    this.pointer = { x: 0, y: 0 };
    this.cameraBase = new THREE.Vector3(0.7, 4.55, 12.2);
    this.cameraLook = new THREE.Vector3(0.7, 3.8, 0);
    this.cameraDistanceBoost = 0;
    this.shakeAmount = 0;
    this.shakeTime = 0;
    this.outputs = [];
    this.errorGroup = null;
    this.errorTime = 0;
    this.celebrateParticles = null;
    this.celebrateTime = -1;
    this.codeActiveLine = 0;
    this.codeVisible = true;
    this.sparkles = [];

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x030303, 1);
    this.renderer.domElement.className = 'three-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030303);
    this.scene.fog = new THREE.FogExp2(0x030303, 0.022);

    this.camera = new THREE.PerspectiveCamera(38, this.width / this.height, 0.1, 80);
    this.camera.position.copy(this.cameraBase);

    this._createLights();
    this._createBackdrop();
    this._createPlatform();
    this._createStickman();
    this._createLaptop();
    this._createCodePanel();
    this._createTurtleLayer();
    this._createDust();
    this._createCelebrateParticles();
    this._createErrorCard();

    this.handleResize = this.handleResize.bind(this);
    this.handlePointer = this.handlePointer.bind(this);
    this.tick = this.tick.bind(this);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointer, { passive: true });
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.running = true;
    requestAnimationFrame(this.tick);
  }

  // -------------------------------------------------------------------------
  // 基础场景
  // -------------------------------------------------------------------------
  _createLights() {
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.35));
    const key = new THREE.DirectionalLight(0xfff2cf, 1.5);
    key.position.set(4, 9, 8);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffcc33, 0.55);
    fill.position.set(-6, 3, 6);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x6d7dff, 0.55);
    rim.position.set(-3, 6, -8);
    this.scene.add(rim);
  }

  _createBackdrop() {
    const { texture, ctx } = createCanvasTexture(64, 64, 1);
    const gradient = ctx.createRadialGradient(32, 34, 2, 32, 34, 64);
    gradient.addColorStop(0, '#151515');
    gradient.addColorStop(0.55, '#070707');
    gradient.addColorStop(1, '#000000');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    texture.needsUpdate = true;
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 30),
      new THREE.MeshBasicMaterial({ map: texture, depthWrite: false }),
    );
    backdrop.position.set(0, 3, -10);
    this.scene.add(backdrop);
  }

  _createPlatform() {
    this.stage = new THREE.Group();
    this.stage.position.set(0, 2.45, 0);
    this.scene.add(this.stage);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.45, 2.6, 0.22, 64),
      new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.75, metalness: 0.15 }),
    );
    disc.position.y = -0.11;
    this.stage.add(disc);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.34, 2.42, 96),
      new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    this.stage.add(ring);

    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 5.4),
      new THREE.MeshBasicMaterial({
        map: makeGlowTexture('rgba(255, 190, 30, 0.20)', 'rgba(255, 170, 20, 0)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.02;
    this.stage.add(glow);

    // 角色脚下的影子
    const shadowTexture = makeGlowTexture('rgba(0, 0, 0, 0.75)', 'rgba(0, 0, 0, 0)');
    this.charShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.2),
      new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.charShadow.rotation.x = -Math.PI / 2;
    this.charShadow.position.set(-0.85, 0.015, 0.2);
    this.stage.add(this.charShadow);

    // 矮桌
    const desk = new THREE.Group();
    desk.position.set(0.72, 0, 0.98);
    desk.rotation.y = -0.16;
    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.10, 0.95),
      new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8, metalness: 0.2 }),
    );
    deskTop.position.y = 0.62;
    const deskBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.58, 0.75),
      new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 }),
    );
    deskBody.position.y = 0.29;
    const deskEdge = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.012, 0.96),
      new THREE.MeshBasicMaterial({ color: 0x2a2a2a }),
    );
    deskEdge.position.y = 0.675;
    desk.add(deskTop, deskBody, deskEdge);
    this.stage.add(desk);
    this.desk = desk;
  }

  // -------------------------------------------------------------------------
  // 火柴人
  // -------------------------------------------------------------------------
  _createStickman() {
    const mat = new THREE.MeshLambertMaterial({ color: YELLOW, emissive: 0x2a1d00 });
    this.stickMaterial = mat;
    const radius = 0.093;
    const makeLimb = (length, r = radius) => {
      const geometry = new THREE.CapsuleGeometry(r, Math.max(0.02, length - r * 2), 6, 14);
      geometry.translate(0, -length / 2, 0);
      return new THREE.Mesh(geometry, mat);
    };
    const makeJoint = (r) => new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat);

    this.charRoot = new THREE.Group();
    this.charRoot.position.set(-0.85, 0.02, 0.22);
    this.charRoot.rotation.y = 0.2;
    this.stage.add(this.charRoot);

    this.hips = new THREE.Group();
    this.hips.position.y = 1.34;
    this.charRoot.add(this.hips);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.128, 1.06, 20), mat);
    torso.position.y = 0.53;
    this.hips.add(torso);

    this.chest = new THREE.Group();
    this.chest.position.y = 1.06;
    this.hips.add(this.chest);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.16, 12), mat);
    neck.position.y = 0.08;
    this.chest.add(neck);

    this.head = new THREE.Group();
    this.head.position.y = 0.43;
    this.chest.add(this.head);
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.33, 32, 24), mat);
    headMesh.position.y = 0.18;
    this.head.add(headMesh);

    this.armL = new THREE.Group();
    this.armL.position.set(-0.185, 0.14, 0);
    this.chest.add(this.armL);
    this.armL.add(makeJoint(radius * 1.1));
    this.armL.add(makeLimb(0.58));
    this.elbowL = new THREE.Group();
    this.elbowL.position.y = -0.58;
    this.armL.add(this.elbowL);
    this.elbowL.add(makeJoint(radius * 1.05));
    this.elbowL.add(makeLimb(0.54));
    const handL = makeJoint(0.115);
    handL.position.y = -0.54;
    this.elbowL.add(handL);

    this.armR = new THREE.Group();
    this.armR.position.set(0.185, 0.14, 0);
    this.chest.add(this.armR);
    this.armR.add(makeJoint(radius * 1.1));
    this.armR.add(makeLimb(0.58));
    this.elbowR = new THREE.Group();
    this.elbowR.position.y = -0.58;
    this.armR.add(this.elbowR);
    this.elbowR.add(makeJoint(radius * 1.05));
    this.elbowR.add(makeLimb(0.54));
    const handR = makeJoint(0.115);
    handR.position.y = -0.54;
    this.elbowR.add(handR);

    this.legL = new THREE.Group();
    this.legL.position.set(-0.135, 0, 0);
    this.hips.add(this.legL);
    this.legL.add(makeJoint(radius * 1.15));
    this.legL.add(makeLimb(0.68, 0.12));
    this.kneeL = new THREE.Group();
    this.kneeL.position.y = -0.68;
    this.legL.add(this.kneeL);
    this.kneeL.add(makeJoint(radius * 1.1));
    this.kneeL.add(makeLimb(0.64, 0.11));
    const footL = makeJoint(0.135);
    footL.position.y = -0.64;
    this.kneeL.add(footL);

    this.legR = new THREE.Group();
    this.legR.position.set(0.135, 0, 0);
    this.hips.add(this.legR);
    this.legR.add(makeJoint(radius * 1.15));
    this.legR.add(makeLimb(0.68, 0.12));
    this.kneeR = new THREE.Group();
    this.kneeR.position.y = -0.68;
    this.legR.add(this.kneeR);
    this.kneeR.add(makeJoint(radius * 1.1));
    this.kneeR.add(makeLimb(0.64, 0.11));
    const footR = makeJoint(0.135);
    footR.position.y = -0.64;
    this.kneeR.add(footR);
  }

  // -------------------------------------------------------------------------
  // 笔记本
  // -------------------------------------------------------------------------
  _createLaptop() {
    this.laptop = new THREE.Group();
    this.laptop.position.set(0.66, 0.67, 0.93);
    this.laptop.rotation.y = -2.86;
    this.stage.add(this.laptop);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd9d9d9, roughness: 0.55, metalness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.07, 0.76), bodyMat);
    base.position.y = 0.035;
    this.laptop.add(base);

    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.012, 0.5), darkMat);
    keyboard.position.set(0, 0.072, 0.06);
    this.laptop.add(keyboard);

    this.laptopScreenGroup = new THREE.Group();
    this.laptopScreenGroup.position.set(0, 0.07, -0.36);
    this.laptopScreenGroup.rotation.x = -0.35;
    this.laptop.add(this.laptopScreenGroup);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.78, 0.05), bodyMat);
    lid.position.y = 0.39;
    this.laptopScreenGroup.add(lid);

    // 屏幕背面（朝向镜头的一面）：视频里那个洋红色的 $
    const { texture: backTexture, ctx: backCtx } = createCanvasTexture(512, 360, 2);
    backCtx.fillStyle = '#d9d9d9';
    backCtx.fillRect(0, 0, 512, 360);
    backCtx.fillStyle = '#e8449a';
    backCtx.font = `700 150px ${MONO}`;
    backCtx.textAlign = 'center';
    backCtx.textBaseline = 'middle';
    backCtx.fillText('$', 256, 190);
    backTexture.needsUpdate = true;
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(1.02, 0.7),
      new THREE.MeshBasicMaterial({ map: backTexture }),
    );
    back.position.set(0, 0.39, -0.028);
    back.rotation.y = Math.PI;
    this.laptopScreenGroup.add(back);

    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.1),
      new THREE.MeshBasicMaterial({
        map: makeGlowTexture('rgba(120, 220, 255, 0.22)', 'rgba(80, 160, 255, 0)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    screenGlow.position.set(0, 0.4, -0.12);
    this.laptopScreenGroup.add(screenGlow);
  }

  // -------------------------------------------------------------------------
  // 浮动代码面板
  // -------------------------------------------------------------------------
  _createCodePanel() {
    this.codePanel = new THREE.Group();
    this.codePanel.position.set(3.45, 6.7, -1.1);
    this.scene.add(this.codePanel);

    this.codeCanvasWidth = 700;
    this.codeCanvasHeight = 800;
    const created = createCanvasTexture(this.codeCanvasWidth, this.codeCanvasHeight, 2);
    this.codeCanvas = created.canvas;
    this.codeCtx = created.ctx;
    this.codeTexture = created.texture;

    this.codePlaneWidth = 4.9;
    const planeHeight = (this.codePlaneWidth * this.codeCanvasHeight) / this.codeCanvasWidth;
    this.codeGeometry = new THREE.PlaneGeometry(this.codePlaneWidth, planeHeight);
    this.codeMaterial = new THREE.MeshBasicMaterial({
      map: this.codeTexture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.codeMesh = new THREE.Mesh(this.codeGeometry, this.codeMaterial);
    this.codePanel.add(this.codeMesh);
    this.codePlaneFullHeight = planeHeight;
    this.codeContentHeight = 0;
    this.setCode([''], 0);
  }

  setCode(lines, activeLine = -1) {
    const displayLines = lines.length ? lines : [''];
    const width = this.codeCanvasWidth;
    const padX = 30;
    const padY = 28;
    const maxLines = 13;
    const shown = displayLines.slice(0, maxLines);
    const ctx = this.codeCtx;
    ctx.clearRect(0, 0, width, this.codeCanvasHeight);
    ctx.save();

    // 根据最长一行自动缩小字号，保证长代码也不会被裁切
    let font = 28;
    ctx.font = `500 ${font}px ${MONO}`;
    ctx.textAlign = 'left';
    let widest = 1;
    for (const line of shown) widest = Math.max(widest, ctx.measureText(line).width);
    const maxTextWidth = width - padX * 2 - 10;
    if (widest > maxTextWidth) font = Math.max(15, Math.floor((font * maxTextWidth) / widest));
    const lineHeight = Math.round(font * 1.55);
    const height = padY * 2 + Math.max(1, shown.length) * lineHeight;

    ctx.fillStyle = 'rgba(9, 9, 10, 0.62)';
    roundRect(ctx, 4, 4, width - 8, height - 8, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `500 ${font}px ${MONO}`;
    ctx.textBaseline = 'middle';
    for (let i = 0; i < shown.length; i += 1) {
      const y = padY + lineHeight * i + lineHeight / 2;
      if (i === activeLine) {
        ctx.fillStyle = 'rgba(255, 205, 40, 0.12)';
        roundRect(ctx, 14, padY + lineHeight * i + 3, width - 28, lineHeight - 6, 8);
        ctx.fill();
        ctx.fillStyle = '#ffd21a';
        roundRect(ctx, 14, padY + lineHeight * i + 7, 4, lineHeight - 14, 2);
        ctx.fill();
      }
      let x = padX;
      const tokens = tokenizeForHighlight(shown[i]);
      for (const token of tokens) {
        ctx.fillStyle = TOKEN_COLORS[token.type] ?? TOKEN_COLORS.plain;
        ctx.fillText(token.text, x, y);
        x += ctx.measureText(token.text).width;
      }
      if (i === activeLine) {
        ctx.fillStyle = '#ffd21a';
        ctx.fillRect(x + 3, y - font * 0.62, font * 0.16, font * 1.24);
      }
    }

    if (displayLines.length > maxLines) {
      ctx.fillStyle = '#666';
      ctx.font = `400 18px ${SANS}`;
      ctx.fillText(`…… 还有 ${displayLines.length - maxLines} 行`, padX, padY + maxLines * lineHeight + 10);
    }
    ctx.restore();
    this.codeTexture.needsUpdate = true;

    const ratio = Math.min(1, height / this.codeCanvasHeight);
    this.codeTexture.repeat.set(1, ratio);
    this.codeTexture.offset.set(0, 1 - ratio);
    this.codeTexture.needsUpdate = true;

    const planeHeight = (this.codePlaneWidth * height) / this.codeCanvasWidth;
    this.codeMesh.geometry.dispose();
    this.codeMesh.geometry = new THREE.PlaneGeometry(this.codePlaneWidth, planeHeight);
    this.codeMesh.position.y = -planeHeight / 2;
    this.codeActiveLine = activeLine;
    this.codePanel.position.y = 6.7;
  }

  setCodeHighlight(line) {
    this.setCode(this.currentCodeLines ?? [''], line);
  }

  setCodeVisible(visible) {
    this.codeVisible = visible;
    this.codePanel.visible = visible;
  }

  // -------------------------------------------------------------------------
  // 海龟画布
  // -------------------------------------------------------------------------
  _createTurtleLayer() {
    this.turtleGroup = new THREE.Group();
    this.turtleGroup.visible = false;
    this.scene.add(this.turtleGroup);

    this.turtleLines = new THREE.Group();
    this.turtleGroup.add(this.turtleLines);

    this.turtleMarker = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeStarTexture(),
        transparent: true,
        depthWrite: false,
        color: 0xffffff,
      }),
    );
    this.turtleMarker.scale.set(0.42, 0.42, 1);
    this.turtleGroup.add(this.turtleMarker);

    this.turtleGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 6.2),
      new THREE.MeshBasicMaterial({
        map: makeGlowTexture('rgba(90, 160, 255, 0.10)', 'rgba(40, 90, 255, 0)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.turtleGlow.position.set(2.4, 4.1, -1.6);
    this.turtleGroup.add(this.turtleGlow);

    this.turtleScale = 0.012;
    this.turtleFit = { scale: 0.012, cx: 100, cy: 100, offsetX: 2.4, offsetY: 4.0 };
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.turtleGroup.visible = mode === 'turtle';
    this.setCodeVisible(mode !== 'turtle');
    this.stageTargetX = mode === 'turtle' ? -1.15 : 0;
    this.cameraDistanceBoost = mode === 'turtle' ? 0.5 : 0;
  }

  planTurtle(segments) {
    this.clearTurtleLines();
    if (!segments || segments.length === 0) {
      this.turtleFit = { scale: 0.02, cx: 100, cy: 100, offsetX: 2.55, offsetY: 4.45 };
      this.turtleMarker.position.set(2.55, 4.45, 0.2);
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const segment of segments) {
      for (const point of [
        [segment.x1, segment.y1],
        [segment.x2, segment.y2],
      ]) {
        minX = Math.min(minX, point[0]);
        maxX = Math.max(maxX, point[0]);
        minY = Math.min(minY, point[1]);
        maxY = Math.max(maxY, point[1]);
      }
    }
    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);
    const scale = Math.min(5.1 / width, 4.0 / height, 0.06);
    this.turtleFit = {
      scale,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      offsetX: 2.55,
      offsetY: 4.45,
    };
    const start = segments[0];
    const point = this.turtlePoint(start.x1, start.y1);
    this.turtleMarker.position.set(point.x, point.y, 0.3);
    this.turtleMarker.scale.set(0.42, 0.42, 1);
  }

  turtlePoint(x, y) {
    const fit = this.turtleFit;
    return {
      x: fit.offsetX + (x - fit.cx) * fit.scale,
      y: fit.offsetY + (y - fit.cy) * fit.scale,
    };
  }

  revealTurtleSegment(segment, instant = false) {
    const a = this.turtlePoint(segment.x1, segment.y1);
    const b = this.turtlePoint(segment.x2, segment.y2);
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(a.x, a.y, 0.3),
      new THREE.Vector3(b.x, b.y, 0.3),
    ]);
    const material = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
    });
    const line = new THREE.Line(geometry, material);
    this.turtleLines.add(line);
    this.turtleMarker.position.set(b.x, b.y, 0.34);
    if (instant) {
      line.material.opacity = 1;
    } else {
      line.scale.set(1, 1, 1);
      this.sparkles.push({ line, age: 0 });
    }
    return line;
  }

  showTurtle(segments) {
    this.planTurtle(segments);
    for (const segment of segments) this.revealTurtleSegment(segment, true);
  }

  clearTurtleLines() {
    for (const line of [...this.turtleLines.children]) {
      this.turtleLines.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
    this.sparkles = [];
  }

  // -------------------------------------------------------------------------
  // 输出气泡 / 错误卡 / 粒子
  // -------------------------------------------------------------------------
  spawnOutput(text, index = 0) {
    const content = text.length > 46 ? `${text.slice(0, 45)}…` : text;
    const { texture, width, height } = makeTextTexture(content || ' ', {
      color: '#f7f6f1',
      font: 64,
    });
    const scale = 0.0052;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width * scale, height * scale), material);
    const target = this.laptop.getWorldPosition(new THREE.Vector3());
    mesh.position.set(target.x + 1.05 + (index % 3) * 0.22, target.y + 1.05, target.z + 0.75);
    mesh.rotation.z = (Math.random() - 0.5) * 0.12;
    this.scene.add(mesh);
    this.outputs.push({
      mesh,
      age: 0,
      life: 2.12,
      vx: 0.55 + Math.random() * 0.18,
      vy: 1.05 + Math.random() * 0.22,
      rot: (Math.random() - 0.5) * 0.4,
    });
    if (this.outputs.length > 16) {
      const old = this.outputs.shift();
      this.scene.remove(old.mesh);
      old.mesh.geometry.dispose();
      old.mesh.material.map.dispose();
      old.mesh.material.dispose();
    }
    return mesh;
  }

  _createErrorCard() {
    this.errorGroup = new THREE.Group();
    this.errorGroup.visible = false;
    this.scene.add(this.errorGroup);
    this.errorTime = 0;
    this.errorBasePosition = new THREE.Vector3(0.2, 4.55, 1.7);
    this.errorGroup.position.copy(this.errorBasePosition);
  }

  showError(error) {
    if (this.errorGroup) {
      this.scene.remove(this.errorGroup);
      this.errorGroup.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (child.material.map) child.material.map.dispose();
          child.material.dispose();
        }
      });
    }
    const width = 900;
    const height = 300;
    const { texture, ctx } = createCanvasTexture(900, 300, 2);
    ctx.fillStyle = 'rgba(38, 7, 7, 0.92)';
    roundRect(ctx, 6, 6, 888, 288, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190, 40, 40, 0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ff4d4d';
    ctx.font = `700 78px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(error.type ?? 'Error', 46, 92);
    ctx.fillStyle = '#ffb0b0';
    ctx.font = `400 30px ${MONO}`;
    const message = error.message ?? '出错了';
    const lines = wrapText(ctx, message, 800).slice(0, 2);
    lines.forEach((line, index) => ctx.fillText(line, 48, 168 + index * 44));
    if (error.line) {
      ctx.fillStyle = '#ff8a8a';
      ctx.font = `500 26px ${MONO}`;
      ctx.fillText(`第 ${error.line} 行`, 48, 260);
    } else {
      ctx.fillStyle = '#ff8a8a';
      ctx.font = `500 26px ${SANS}`;
      ctx.fillText(error.friendly ?? '', 48, 260);
    }
    texture.needsUpdate = true;

    const group = new THREE.Group();
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(5.4, 5.4 * (height / width)),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
    );
    group.add(panel);
    group.position.copy(this.errorBasePosition);
    group.scale.set(0.6, 0.6, 0.6);
    this.scene.add(group);
    this.errorGroup = group;
    this.errorTime = 0;
  }

  clearError() {
    if (!this.errorGroup) return;
    this.scene.remove(this.errorGroup);
    this.errorGroup.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    });
    this.errorGroup = null;
  }

  _createDust() {
    const count = 240;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = Math.random() * 9 - 1;
      positions[i * 3 + 2] = -6 + Math.random() * 10;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.032,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dust = new THREE.Points(geometry, material);
    this.scene.add(this.dust);
    this.dustSpeed = new Float32Array(count).map(() => 0.02 + Math.random() * 0.06);
  }

  _createCelebrateParticles() {
    const count = 160;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const velocities = [];
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xffd24a,
      size: 0.09,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.celebrateParticles = new THREE.Points(geometry, material);
    this.celebrateParticles.visible = false;
    this.scene.add(this.celebrateParticles);
    this.celebrateVelocities = velocities;
    this.celebrateOrigin = new THREE.Vector3();
    this.celebrateBase = positions;
  }

  celebrate() {
    const count = 160;
    const positions = this.celebrateBase;
    const origin = this.charRoot.getWorldPosition(new THREE.Vector3());
    origin.y += 2.6;
    this.celebrateOrigin.copy(origin);
    this.celebrateVelocities.length = 0;
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = origin.x;
      positions[i * 3 + 1] = origin.y;
      positions[i * 3 + 2] = origin.z;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 3.4;
      this.celebrateVelocities.push({
        x: Math.cos(angle) * speed,
        y: 1.6 + Math.random() * 3.6,
        z: Math.sin(angle) * speed * 0.4,
      });
    }
    this.celebrateParticles.geometry.attributes.position.needsUpdate = true;
    this.celebrateParticles.material.opacity = 1;
    this.celebrateParticles.visible = true;
    this.celebrateTime = 0;
  }

  // -------------------------------------------------------------------------
  // 姿态 / 相机 / 更新
  // -------------------------------------------------------------------------
  setPose(name) {
    this.poseName = name;
    this.poseTarget = makePose(name);
    if (name === 'typing') {
      this.typingPhase = 0;
    }
  }

  shake(amount = 0.22) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
    this.shakeTime = 0;
  }

  flashError() {
    this.shake(0.3);
  }

  handlePointer(event) {
    this.pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    this.pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
  }

  handleResize() {
    this.width = this.container.clientWidth || window.innerWidth;
    this.height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.fov = this.width / this.height < 1.1 ? 52 : 38;
    this.camera.updateProjectionMatrix();
  }

  tick(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.time += dt;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.tick);
  }

  update(dt) {
    this.stage.position.x += (this.stageTargetX - this.stage.position.x) * (1 - Math.exp(-3.2 * dt));
    this.updatePose(dt);
    this.updateCamera(dt);
    this.updateDust(dt);
    this.updateOutputs(dt);
    this.updateError(dt);
    this.updateCelebrate(dt);
    this.updateSparkles(dt);
  }

  updatePose(dt) {
    const damp = 1 - Math.exp(-8 * dt);
    const pose = this.pose;
    const target = this.poseTarget;

    const lerpAngle = (key) => {
      pose[key] += (target[key] - pose[key]) * damp;
    };
    for (const key of ['rootY', 'rootRotY', 'rootX']) lerpAngle(key);
    for (const key of ['hipsX', 'hipsZ', 'chestX', 'chestZ', 'headX', 'headY', 'headZ']) lerpAngle(key);
    for (const key of [
      'armLx', 'armLz', 'armLy', 'elbowLx', 'elbowLz',
      'armRx', 'armRz', 'armRy', 'elbowRx', 'elbowRz',
      'legLx', 'legLz', 'kneeLx',
      'legRx', 'legRz', 'kneeRx',
    ]) {
      lerpAngle(key);
    }

    this.hips.position.y = 1.34 + pose.rootY + Math.sin(this.time * 1.8) * 0.012;
    this.hips.rotation.x = pose.hipsX;
    this.hips.rotation.z = pose.hipsZ;
    this.chest.rotation.x = pose.chestX;
    this.chest.rotation.z = pose.chestZ;
    this.head.rotation.x = pose.headX;
    this.head.rotation.y = pose.headY;
    this.head.rotation.z = pose.headZ;

    this.armL.rotation.x = pose.armLx;
    this.armL.rotation.y = pose.armLy;
    this.armL.rotation.z = pose.armLz;
    this.elbowL.rotation.x = pose.elbowLx;
    this.elbowL.rotation.z = pose.elbowLz;
    this.armR.rotation.x = pose.armRx;
    this.armR.rotation.y = pose.armRy;
    this.armR.rotation.z = pose.armRz;
    this.elbowR.rotation.x = pose.elbowRx;
    this.elbowR.rotation.z = pose.elbowRz;

    this.legL.rotation.x = pose.legLx;
    this.legL.rotation.z = pose.legLz;
    this.kneeL.rotation.x = pose.kneeLx;
    this.legR.rotation.x = pose.legRx;
    this.legR.rotation.z = pose.legRz;
    this.kneeR.rotation.x = pose.kneeRx;

    this.charRoot.rotation.y = pose.rootRotY;
    this.charRoot.position.x = -0.85 + pose.rootX;

    if (this.poseName === 'typing') {
      this.typingPhase = (this.typingPhase ?? 0) + dt * 10;
      const jitter = Math.sin(this.typingPhase) * 0.07;
      this.elbowL.rotation.x = pose.elbowLx + jitter;
      this.elbowR.rotation.x = pose.elbowRx - jitter;
      this.head.rotation.x = pose.headX + Math.sin(this.time * 4) * 0.02;
    }
    if (this.poseName === 'idle') {
      this.armL.rotation.z = pose.armLz + Math.sin(this.time * 1.4) * 0.03;
      this.armR.rotation.z = pose.armRz - Math.sin(this.time * 1.4) * 0.03;
    }
    if (this.poseName === 'celebrate') {
      const jump = Math.abs(Math.sin(this.time * 6.5)) * 0.28;
      this.hips.position.y += jump;
      this.armL.rotation.x = pose.armLx + Math.sin(this.time * 7) * 0.15;
      this.armR.rotation.x = pose.armRx - Math.sin(this.time * 7) * 0.15;
    }
    if (this.poseName === 'error') {
      this.chest.rotation.z = pose.chestZ + Math.sin(this.time * 22) * 0.03;
      this.head.rotation.z = pose.headZ + Math.sin(this.time * 26) * 0.05;
    }
    if (this.poseName === 'run') {
      const swing = Math.sin(this.time * 9);
      this.legL.rotation.x = pose.legLx + swing * 0.75;
      this.legR.rotation.x = pose.legRx - swing * 0.75;
      this.kneeL.rotation.x = pose.kneeLx + Math.max(0, -swing) * 0.9;
      this.kneeR.rotation.x = pose.kneeRx + Math.max(0, swing) * 0.9;
      this.armL.rotation.x = pose.armLx - swing * 0.6;
      this.armR.rotation.x = pose.armRx + swing * 0.6;
      this.hips.position.y = 1.34 + pose.rootY + Math.abs(swing) * 0.07;
    }
  }

  updateCamera(dt) {
    const damp = 1 - Math.exp(-2.6 * dt);
    const parallaxX = this.pointer.x * 0.32;
    const parallaxY = -this.pointer.y * 0.18;
    const targetPos = new THREE.Vector3(
      this.cameraBase.x + parallaxX,
      this.cameraBase.y + parallaxY,
      this.cameraBase.z + this.cameraDistanceBoost,
    );
    this.camera.position.lerp(targetPos, damp);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeAmount > 0.001) {
      this.shakeTime += dt;
      const decay = Math.exp(-7 * Math.max(0, this.shakeTime - 0.05));
      shakeX = (Math.random() - 0.5) * this.shakeAmount * decay;
      shakeY = (Math.random() - 0.5) * this.shakeAmount * decay;
      if (decay < 0.02) this.shakeAmount = 0;
    }
    const look = this.cameraLook.clone();
    look.x += shakeX;
    look.y += shakeY;
    this.camera.lookAt(look);
  }

  updateDust(dt) {
    const positions = this.dust.geometry.attributes.position.array;
    for (let i = 0; i < positions.length / 3; i += 1) {
      positions[i * 3 + 1] += this.dustSpeed[i] * dt;
      if (positions[i * 3 + 1] > 8) {
        positions[i * 3 + 1] = -1.5;
        positions[i * 3] = (Math.random() - 0.5) * 26;
      }
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
  }

  updateOutputs(dt) {
    for (let i = this.outputs.length - 1; i >= 0; i -= 1) {
      const item = this.outputs[i];
      item.age += dt;
      const t = item.age / item.life;
      item.mesh.position.x += item.vx * dt;
      item.mesh.position.y += item.vy * dt * (1 - t * 0.5);
      item.mesh.rotation.z += item.rot * dt;
      const pop = Math.min(1, t * 6);
      item.mesh.scale.setScalar(0.6 + 0.4 * pop);
      item.mesh.material.opacity = t < 0.12 ? t / 0.12 : t > 0.7 ? Math.max(0, (1 - t) / 0.3) : 1;
      if (t >= 1) {
        this.scene.remove(item.mesh);
        item.mesh.geometry.dispose();
        item.mesh.material.map.dispose();
        item.mesh.material.dispose();
        this.outputs.splice(i, 1);
      }
    }
  }

  updateError(dt) {
    if (!this.errorGroup) return;
    this.errorTime += dt;
    const intro = Math.min(1, this.errorTime * 5);
    const scale = 0.6 + 0.4 * intro;
    this.errorGroup.scale.setScalar(scale);
    const shake = Math.exp(-4 * Math.max(0, this.errorTime - 0.15)) * 0.06;
    this.errorGroup.position.x = this.errorBasePosition.x + (Math.random() - 0.5) * shake;
    this.errorGroup.position.y = this.errorBasePosition.y + Math.sin(this.time * 2) * 0.04;
  }

  updateCelebrate(dt) {
    if (this.celebrateTime < 0) return;
    this.celebrateTime += dt;
    const positions = this.celebrateBase;
    for (let i = 0; i < this.celebrateVelocities.length; i += 1) {
      const velocity = this.celebrateVelocities[i];
      positions[i * 3] += velocity.x * dt;
      positions[i * 3 + 1] += velocity.y * dt;
      positions[i * 3 + 2] += velocity.z * dt;
      velocity.y -= 6.5 * dt;
    }
    this.celebrateParticles.geometry.attributes.position.needsUpdate = true;
    this.celebrateParticles.material.opacity = Math.max(0, 1 - this.celebrateTime / 1.7);
    if (this.celebrateTime > 1.8) {
      this.celebrateTime = -1;
      this.celebrateParticles.visible = false;
    }
  }

  updateSparkles(dt) {
    for (let i = this.sparkles.length - 1; i >= 0; i -= 1) {
      const sparkle = this.sparkles[i];
      sparkle.age += dt;
      if (sparkle.age > 0.35) {
        this.sparkles.splice(i, 1);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 姿态预设
// ---------------------------------------------------------------------------
function makePose(name) {
  const base = {
    rootY: 0,
    rootX: 0,
    rootRotY: 0.2,
    hipsX: 0,
    hipsZ: 0,
    chestX: 0,
    chestZ: 0,
    headX: 0,
    headY: 0,
    headZ: 0,
    armLx: 0.05,
    armLy: 0,
    armLz: -0.13,
    elbowLx: -0.16,
    elbowLz: 0,
    armRx: 0.05,
    armRy: 0,
    armRz: 0.13,
    elbowRx: -0.16,
    elbowRz: 0,
    legLx: 0.02,
    legLz: -0.04,
    kneeLx: 0.03,
    legRx: -0.02,
    legRz: 0.04,
    kneeRx: 0.03,
  };
  if (name === 'idle') return base;
  if (name === 'typing') {
    return {
      ...base,
      rootY: -0.16,
      chestX: 0.24,
      headX: 0.26,
      armLx: -0.98,
      armLz: -0.26,
      elbowLx: -0.66,
      armRx: -0.98,
      armRz: 0.26,
      elbowRx: -0.66,
      legLx: -0.32,
      legLz: -0.12,
      kneeLx: 0.4,
      legRx: -0.12,
      legRz: 0.12,
      kneeRx: 0.2,
    };
  }
  if (name === 'celebrate') {
    return {
      ...base,
      rootY: 0.02,
      chestX: -0.16,
      headX: -0.22,
      armLx: -0.4,
      armLz: -2.55,
      elbowLx: -0.35,
      armRx: -0.4,
      armRz: 2.55,
      elbowRx: -0.35,
      legLx: 0.16,
      legRx: 0.16,
    };
  }
  if (name === 'error') {
    return {
      ...base,
      rootY: 0.04,
      rootRotY: 0.05,
      chestX: -0.22,
      chestZ: 0.06,
      headX: 0.1,
      armLx: -2.2,
      armLz: -0.75,
      elbowLx: -0.6,
      armRx: -2.2,
      armRz: 0.75,
      elbowRx: -0.6,
      legLx: 0.12,
      legLz: -0.1,
      kneeLx: 0.22,
      legRx: 0.08,
      legRz: 0.1,
      kneeRx: 0.18,
    };
  }
  if (name === 'run') {
    return {
      ...base,
      rootY: 0.02,
      chestX: 0.24,
      headX: -0.1,
      armLx: -0.6,
      armLz: -0.2,
      elbowLx: -1.1,
      armRx: -0.6,
      armRz: 0.2,
      elbowRx: -1.1,
      legLx: 0.3,
      legRx: -0.3,
    };
  }
  if (name === 'watch') {
    return {
      ...base,
      rootRotY: 0.75,
      chestX: 0.02,
      headY: -0.35,
      headX: -0.08,
      armLx: -0.2,
      armLz: -0.1,
      elbowLx: -1.5,
      armRx: -0.2,
      armRz: 0.1,
      elbowRx: -1.5,
    };
  }
  return base;
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let current = '';
  for (const char of text) {
    const test = current + char;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = char;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export { makeGlowTexture };
