import * as THREE from 'three';
import type { MuseumApp } from '../app';
import type { Exhibit, PointerInfo } from './Exhibit';
import { FONT_DISPLAY, createCanvas } from '../world/textures';

interface Marker {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  discMat: THREE.MeshBasicMaterial;
  badge: THREE.Sprite;
  badgeMat: THREE.SpriteMaterial;
  phase: number;
  anchor: THREE.Vector3;
}

/**
 * 展品交互管理：靠近检测、准星/鼠标射线拾取、悬停反馈、
 * 探索模式的 E/点击交互、聚焦模式下的实验指针事件转发。
 */
export class InteractionManager {
  readonly exhibits: Exhibit[] = [];
  private markers = new Map<string, Marker>();
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private lastHoverKey = '';
  private nearest: Exhibit | null = null;
  private promptVisible = false;
  private draggingOrbit = false;
  private pointerCaptured = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private app: MuseumApp;
  private readonly centerNdc = new THREE.Vector2(0, 0);

  constructor(app: MuseumApp) {
    this.app = app;
  }

  register(exhibit: Exhibit): void {
    if (this.exhibits.some((e) => e.id === exhibit.id)) return;
    this.exhibits.push(exhibit);
  }

  /** 在场景加载完成后创建所有交互标记 */
  buildMarkers(): void {
    for (const exhibit of this.exhibits) {
      if (this.markers.has(exhibit.id)) continue;
      const color = new THREE.Color(exhibit.zone.accent);
      const colorCss = '#' + exhibit.zone.accent.toString(16).padStart(6, '0');
      const group = new THREE.Group();
      group.name = `marker:${exhibit.id}`;

      const ringMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 56), ringMat);
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const discMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), discMat);
      disc.rotation.x = -Math.PI / 2;
      group.add(disc);

      const badgeMat = new THREE.SpriteMaterial({
        map: this.makeBadgeTexture(colorCss),
        transparent: true,
        depthWrite: false,
        opacity: 0.92,
      });
      const badge = new THREE.Sprite(badgeMat);
      badge.scale.set(0.5, 0.5, 1);
      badge.position.y = exhibit.markerHeight;
      group.add(badge);

      group.position.copy(this.markerAnchor(exhibit));
      this.app.scene.add(group);
      this.markers.set(exhibit.id, {
        group,
        ringMat,
        discMat,
        badge,
        badgeMat,
        phase: Math.random() * Math.PI * 2,
        anchor: new THREE.Vector3(),
      });
    }
  }

  private makeBadgeTexture(color: string): THREE.CanvasTexture {
    const { ctx, texture } = createCanvas(128, 128);
    ctx.clearRect(0, 0, 128, 128);
    const halo = ctx.createRadialGradient(64, 64, 42, 64, 64, 63);
    halo.addColorStop(0, color);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(0, 0, 128, 128);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(64, 64, 50, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 15, 24, 0.92)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(64, 64, 42, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.stroke();
    ctx.fillStyle = '#f8f5ec';
    ctx.font = `700 58px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.app.player.touch.active ? '◎' : 'E', 64, 67);
    texture.needsUpdate = true;
    return texture;
  }

  private markerAnchor(exhibit: Exhibit): THREE.Vector3 {
    const v = exhibit.markerLocalOffset.clone();
    exhibit.group.localToWorld(v);
    return v;
  }

  /* ----------------------------- 探索模式 ----------------------------- */

  private updateExplore(dt: number, elapsed: number): void {
    const player = this.app.player;
    const camera = this.app.camera;
    const camPos = camera.position;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();

    let best: Exhibit | null = null;
    let bestScore = Infinity;
    for (const ex of this.exhibits) {
      const anchor = this.markerAnchor(ex);
      const dx = camPos.x - anchor.x;
      const dz = camPos.z - anchor.z;
      const dist = Math.hypot(dx, dz);
      if (dist > ex.interactRadius + 1.2) continue;
      const toX = -dx / (dist || 1);
      const toZ = -dz / (dist || 1);
      const facing = toX * fwd.x + toZ * fwd.z;
      if (facing < 0.05) continue;
      const score = dist - facing * 1.5;
      if (score < bestScore) {
        bestScore = score;
        best = ex;
      }
    }
    // 附近仍然保持选中，避免准星轻微移动导致提示闪烁
    if (this.nearest && best !== this.nearest) {
      const anchor = this.markerAnchor(this.nearest);
      const dist = Math.hypot(camPos.x - anchor.x, camPos.z - anchor.z);
      if (dist < this.nearest.interactRadius * 1.05) best = this.nearest;
    }
    const changed = this.nearest !== best;
    this.nearest = best;

    if (best) {
      if (!this.promptVisible || changed) {
        this.promptVisible = true;
        this.app.ui.showPrompt(best.name, best.promptVerb, best.zone.accentCss);
      }
    } else if (this.promptVisible) {
      this.promptVisible = false;
      this.app.ui.hidePrompt();
    }

    // 标记动画
    for (const [id, marker] of this.markers) {
      const ex = this.exhibits.find((e) => e.id === id);
      if (!ex) continue;
      const anchor = this.markerAnchor(ex);
      marker.group.position.copy(anchor);
      const dist = Math.hypot(camPos.x - anchor.x, camPos.z - anchor.z);
      const inRange = dist < 22;
      marker.group.visible = inRange && this.app.mode === 'explore';
      if (!inRange) continue;
      const near = dist < ex.interactRadius + 1.0;
      const isNearest = ex === best;
      marker.phase += dt;
      const pulse = 0.5 + 0.5 * Math.sin(marker.phase * 2.2);
      marker.ringMat.opacity = isNearest ? 0.75 : near ? 0.45 : 0.22;
      marker.discMat.opacity = isNearest ? 0.18 : 0.06;
      const scale = isNearest ? 1.12 + pulse * 0.06 : 1;
      marker.group.scale.setScalar(scale);
      marker.badge.position.y = ex.markerHeight + Math.sin(marker.phase * 1.6) * 0.06;
      marker.badgeMat.opacity = isNearest ? 1 : near ? 0.85 : 0.5;
      marker.badge.scale.setScalar(isNearest ? 0.58 : 0.46);
    }

    // 准星
    this.app.ui.setCrosshair((player.locked || player.touch.active) && this.app.mode === 'explore', !!best);
    this.app.ui.setFacing(this.nearest?.name ?? null, this.nearest?.zone.name ?? null);
  }

  private hideMarkers(): void {
    for (const marker of this.markers.values()) marker.group.visible = false;
  }

  /* ----------------------------- 聚焦模式 ----------------------------- */

  private updateFocusPick(event: PointerEvent | null): PointerInfo {
    const rect = this.app.canvas.getBoundingClientRect();
    let nx = 0;
    let ny = 0;
    if (event) {
      nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      this.ndc.set(nx, ny);
    } else {
      this.ndc.set(0, 0);
    }
    const raycaster = this.raycaster;
    raycaster.setFromCamera(this.ndc, this.app.camera);
    const active = this.app.focusController.active;
    let hit: THREE.Intersection | null = null;
    if (active) {
      const roots = active.pickables.length > 0 ? active.pickables : [active.group];
      const hits = raycaster.intersectObjects(roots, true);
      for (const h of hits) {
        if (!this.isPickable(h.object)) continue;
        hit = h;
        break;
      }
    }
    return { ndc: new THREE.Vector2(nx, ny), raycaster, hit };
  }

  private isPickable(obj: THREE.Object3D): boolean {
    let current: THREE.Object3D | null = obj;
    while (current) {
      if (current.userData.noPick === true) return false;
      if (current.visible === false) return false;
      current = current.parent;
    }
    return true;
  }

  /* ----------------------------- 对外接口 ----------------------------- */

  update(dt: number, elapsed: number): void {
    if (this.app.mode === 'explore' && !this.app.cinema.isActive) {
      this.updateExplore(dt, elapsed);
    } else if (this.app.mode === 'focus') {
      this.hideMarkers();
      this.app.ui.hidePrompt();
      this.promptVisible = false;
      this.nearest = null;
      this.app.ui.setCrosshair(false);
      this.app.ui.setFacing(null);
    } else {
      this.hideMarkers();
      this.app.ui.setCrosshair(false);
      this.app.ui.hidePrompt();
      this.promptVisible = false;
    }
  }

  /** E 键 / 点击：与最近的展品交互 */
  tryInteract(): boolean {
    if (this.app.mode !== 'explore') return false;
    if (!this.nearest) return false;
    const ex = this.nearest;
    this.app.focusExhibit(ex);
    return true;
  }

  /** 探索模式下点击画布（准星命中时） */
  handleClick(): void {
    if (this.app.mode !== 'explore' || !this.app.player.locked) return;
    if (this.nearest) this.app.focusExhibit(this.nearest);
  }

  handlePointerDown(e: PointerEvent): void {
    if (this.app.mode !== 'focus') return;
    const active = this.app.focusController.active;
    if (!active) return;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const info = this.updateFocusPick(e);
    this.pointerCaptured = active.onPointerDown(e, info);
    if (!this.pointerCaptured) {
      this.draggingOrbit = this.app.focusController.beginDrag();
      this.app.canvas.style.cursor = this.draggingOrbit ? 'grabbing' : 'default';
    }
  }

  handlePointerMove(e: PointerEvent): void {
    if (this.app.mode !== 'focus') return;
    const active = this.app.focusController.active;
    if (!active) return;
    const info = this.updateFocusPick(e);

    if (this.draggingOrbit) {
      this.app.focusController.dragLook(e.clientX - this.lastPointerX, e.clientY - this.lastPointerY);
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      return;
    }

    const key = info.hit
      ? `${info.hit.object.uuid}:${info.hit.object.id}:${info.hit.faceIndex ?? -1}`
      : '';
    if (key !== this.lastHoverKey) {
      this.lastHoverKey = key;
      active.onHover(info.hit);
      this.app.canvas.style.cursor = info.hit ? 'pointer' : active.focusPose.orbit ? 'grab' : 'default';
    }
    active.onPointerMove(e, info);
  }

  handlePointerUp(e: PointerEvent): void {
    if (this.app.mode !== 'focus') return;
    const active = this.app.focusController.active;
    if (!active) return;
    const info = this.updateFocusPick(e);
    active.onPointerUp(e, info);
    this.pointerCaptured = false;
    this.draggingOrbit = false;
    this.app.focusController.endDrag();
    this.app.canvas.style.cursor = info.hit ? 'pointer' : active.focusPose.orbit ? 'grab' : 'default';
  }

  handleWheel(e: WheelEvent): boolean {
    if (this.app.mode !== 'focus') return false;
    const active = this.app.focusController.active;
    if (!active) return false;
    if (active.onWheel(e)) return true;
    this.app.focusController.zoom(e.deltaY);
    return true;
  }

  /** 聚焦模式键盘事件转发（实验内的输入） */
  handleKeyDown(e: KeyboardEvent): boolean {
    if (this.app.mode !== 'focus') return false;
    const active = this.app.focusController.active;
    if (!active) return false;
    return active.onKeyDown(e);
  }

  handleKeyUp(e: KeyboardEvent): void {
    if (this.app.mode !== 'focus') return;
    this.app.focusController.active?.onKeyUp(e);
  }

  /** 进入聚焦状态后调用 */
  onFocusChanged(active: Exhibit | null): void {
    this.lastHoverKey = '';
    this.promptVisible = false;
    this.app.ui.hidePrompt();
    if (active) {
      this.hideMarkers();
      this.app.canvas.style.cursor = 'default';
    } else {
      this.app.canvas.style.cursor = 'default';
      this.nearest = null;
    }
  }

  /** 调试：返回所有展品状态 */
  debugList(): { id: string; zone: string; name: string; active: boolean }[] {
    return this.exhibits.map((e) => ({
      id: e.id,
      zone: e.zone.id,
      name: e.name,
      active: e.active,
    }));
  }

  getNearest(): Exhibit | null {
    return this.nearest;
  }

  getMarkerPositions(): { id: string; x: number; z: number }[] {
    return this.exhibits.map((e) => {
      const p = this.markerAnchor(e);
      return { id: e.id, x: p.x, z: p.z };
    });
  }

  dispose(): void {
    for (const marker of this.markers.values()) {
      this.app.scene.remove(marker.group);
      marker.group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        mats.forEach((m) => m?.dispose());
      });
    }
    this.markers.clear();
  }
}
