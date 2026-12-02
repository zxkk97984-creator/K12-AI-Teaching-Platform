import * as THREE from 'three';
import type { MuseumApp } from '../app';

/**
 * 小智的世界内引导：目标光柱、脉冲光环、悬浮菱形，以及脚前的方向箭头。
 * 只做视觉提示，不参与碰撞，不遮挡交互射线。
 */
export class GuideVisuals {
  private app: MuseumApp;
  private root = new THREE.Group();
  private beacon = new THREE.Group();
  private beam: THREE.Mesh;
  private ring: THREE.Mesh;
  private outerRing: THREE.Mesh;
  private diamond: THREE.Mesh;
  private glow: THREE.Sprite;
  private footArrow: THREE.Group;
  private cone: THREE.Mesh;
  private target = new THREE.Vector3();
  private hasTarget = false;
  private visible = false;
  private time = 0;

  constructor(app: MuseumApp) {
    this.app = app;
    this.root.name = 'guide-visuals';
    this.root.visible = false;
    app.scene.add(this.root);

    this.beacon.position.y = 0;
    this.root.add(this.beacon);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd88a,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 4.6, 16, 1, true), beamMat);
    this.beam.position.y = 4.1;
    this.beacon.add(this.beam);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd88a,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.96, 48), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.04;
    this.beacon.add(this.ring);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x6cd8ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.outerRing = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.24, 48), outerRingMat);
    this.outerRing.rotation.x = -Math.PI / 2;
    this.outerRing.position.y = 0.036;
    this.beacon.add(this.outerRing);

    const diamondMat = new THREE.MeshStandardMaterial({
      color: 0xffe8b8,
      emissive: 0xffbc54,
      emissiveIntensity: 2.4,
      roughness: 0.22,
      metalness: 0.5,
    });
    this.diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), diamondMat);
    this.diamond.position.y = 2.5;
    this.beacon.add(this.diamond);

    this.glow = makeGlow();
    this.glow.position.y = 2.5;
    this.beacon.add(this.glow);

    this.footArrow = new THREE.Group();
    this.cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.23, 0.9, 3),
      new THREE.MeshBasicMaterial({
        color: 0xffd88a,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.cone.rotation.x = Math.PI / 2;
    this.cone.position.y = 0.04;
    this.footArrow.add(this.cone);
    this.footArrow.visible = false;
    this.root.add(this.footArrow);
  }

  setTarget(pos: THREE.Vector3 | null, accent?: string, visible = true): void {
    this.hasTarget = !!pos && visible;
    this.visible = visible;
    this.root.visible = this.hasTarget;
    if (!pos) return;
    this.target.copy(pos);
    this.beacon.position.set(pos.x, 0, pos.z);
    if (accent) {
      const color = new THREE.Color(accent);
      (this.beam.material as THREE.MeshBasicMaterial).color.copy(color);
      (this.ring.material as THREE.MeshBasicMaterial).color.copy(color);
      (this.outerRing.material as THREE.MeshBasicMaterial).color.copy(color);
      (this.cone.material as THREE.MeshBasicMaterial).color.copy(color);
      (this.diamond.material as THREE.MeshStandardMaterial).emissive.copy(color);
    }
  }

  hide(): void {
    this.visible = false;
    this.hasTarget = false;
    this.root.visible = false;
  }

  update(dt: number): void {
    if (!this.visible || !this.hasTarget) return;
    this.time += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.4);
    const wave = (this.time * 0.55) % 1;
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.36 + pulse * 0.48;
    this.ring.scale.setScalar(1 + pulse * 0.22);
    (this.outerRing.material as THREE.MeshBasicMaterial).opacity = (1 - wave) * 0.55;
    this.outerRing.scale.setScalar(0.85 + wave * 0.72);
    this.diamond.rotation.y += dt * 1.2;
    this.diamond.position.y = 2.5 + Math.sin(this.time * 1.8) * 0.12;
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.09 + pulse * 0.12;
    this.glow.position.y = this.diamond.position.y;

    const p = this.app.player;
    const dx = this.target.x - p.x;
    const dz = this.target.z - p.z;
    const dist = Math.hypot(dx, dz);
    // 玩家已经站到目标上时隐藏光柱，避免相机进入圆柱内部造成遮挡
    this.beacon.visible = dist > 2.7;
    const arrowVisible = dist > 2.6 && this.app.mode === 'explore';
    this.footArrow.visible = arrowVisible;
    if (arrowVisible) {
      const len = Math.min(2.4, Math.max(1.2, dist - 1));
      const ax = p.x + (dx / dist) * len;
      const az = p.z + (dz / dist) * len;
      this.footArrow.position.set(ax, 0, az);
      this.footArrow.rotation.y = Math.atan2(dx, dz);
      const bob = 0.85 + Math.sin(this.time * 4) * 0.12;
      (this.cone.material as THREE.MeshBasicMaterial).opacity = bob * 0.65;
    }
  }
}

function makeGlow(): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,240,200,0.95)');
    g.addColorStop(0.35, 'rgba(255,205,120,0.35)');
    g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.8,
    }),
  );
  sprite.scale.set(1.6, 1.6, 1);
  return sprite;
}
