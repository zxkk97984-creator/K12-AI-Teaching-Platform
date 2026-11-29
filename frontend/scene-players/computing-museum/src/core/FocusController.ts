import * as THREE from 'three';
import type { Exhibit, FocusPose } from './Exhibit';
import { Easings, TweenManager, clamp } from './tween';

/**
 * 聚焦控制器：把相机平滑推到展品的"观察位姿"，允许环绕/缩放，
 * 退出时精确回到玩家原来的位置与朝向。
 */
export class FocusController {
  private camera: THREE.PerspectiveCamera;
  private tweens = new TweenManager();
  private savedPos = new THREE.Vector3();
  private savedQuat = new THREE.Quaternion();
  private savedFov = 62;

  private pose: FocusPose | null = null;
  private phase: 'idle' | 'in' | 'active' | 'out' = 'idle';
  private orbitYaw = 0;
  private orbitPitch = 0;
  private orbitDistance = 2;
  private baseYaw = 0;
  private basePitch = 0;
  private baseDistance = 2;
  private lookTarget = new THREE.Vector3();
  private targetQuat = new THREE.Quaternion();
  private startPos = new THREE.Vector3();
  private startQuat = new THREE.Quaternion();
  private endPos = new THREE.Vector3();
  private endQuat = new THREE.Quaternion();
  private startFov = 62;
  private endFov = 55;
  private drag = false;

  active: Exhibit | null = null;
  onEntered: (() => void) | null = null;
  onExited: (() => void) | null = null;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  get isBusy(): boolean {
    return this.phase === 'in' || this.phase === 'out';
  }

  get isActive(): boolean {
    return this.phase === 'active' || this.phase === 'in';
  }

  focus(exhibit: Exhibit): void {
    if (!exhibit.focusPose) {
      console.warn('[focus] 展品缺少 focusPose', exhibit.id);
      return;
    }
    this.tweens.clear();
    this.active = exhibit;
    this.pose = exhibit.focusPose;
    this.savedPos.copy(this.camera.position);
    this.savedQuat.copy(this.camera.quaternion);
    this.savedFov = this.camera.fov;

    const offset = new THREE.Vector3().subVectors(this.pose.pos, this.pose.target);
    this.baseDistance = Math.max(0.4, offset.length());
    this.orbitDistance = this.baseDistance;
    this.lookTarget.copy(this.pose.target);
    this.baseYaw = Math.atan2(offset.x, offset.z);
    this.basePitch = Math.asin(clamp(offset.y / this.baseDistance, -1, 1));
    this.orbitYaw = 0;
    this.orbitPitch = 0;

    this.startPos.copy(this.camera.position);
    this.startQuat.copy(this.camera.quaternion);
    this.startFov = this.camera.fov;
    this.endFov = this.pose.fov ?? 55;

    this.lookTarget.copy(this.pose.target);
    const m = new THREE.Matrix4().lookAt(this.pose.pos, this.pose.target, new THREE.Vector3(0, 1, 0));
    this.endQuat.setFromRotationMatrix(m);
    this.endPos.copy(this.pose.pos);

    this.phase = 'in';
    this.tweens.to(
      1.05,
      Easings.inOutCubic,
      (t) => {
        this.camera.position.lerpVectors(this.startPos, this.endPos, t);
        this.camera.quaternion.slerpQuaternions(this.startQuat, this.endQuat, t);
        this.camera.fov = this.startFov + (this.endFov - this.startFov) * t;
        this.camera.updateProjectionMatrix();
      },
      () => {
        this.phase = 'active';
        this.applyOrbit();
        this.onEntered?.();
      },
    );
  }

  /** 退出聚焦，回到玩家原来的视角 */
  blur(): void {
    if (this.phase === 'idle' || this.phase === 'out') return;
    this.tweens.clear();
    this.phase = 'out';
    this.startPos.copy(this.camera.position);
    this.startQuat.copy(this.camera.quaternion);
    this.startFov = this.camera.fov;
    this.drag = false;
    this.tweens.to(
      0.72,
      Easings.inOutCubic,
      (t) => {
        this.camera.position.lerpVectors(this.startPos, this.savedPos, t);
        this.camera.quaternion.slerpQuaternions(this.startQuat, this.savedQuat, t);
        this.camera.fov = this.startFov + (this.savedFov - this.startFov) * t;
        this.camera.updateProjectionMatrix();
      },
      () => {
        this.phase = 'idle';
        this.active = null;
        this.pose = null;
        this.camera.position.copy(this.savedPos);
        this.camera.quaternion.copy(this.savedQuat);
        this.camera.fov = this.savedFov;
        this.camera.updateProjectionMatrix();
        this.onExited?.();
      },
    );
  }

  /** 立即恢复（用于异常状态复位，例如自测或页面重载） */
  resetImmediately(): void {
    this.tweens.clear();
    this.phase = 'idle';
    this.active = null;
    this.pose = null;
    this.drag = false;
    this.camera.position.copy(this.savedPos.lengthSq() > 0 ? this.savedPos : this.camera.position);
    this.camera.fov = this.savedFov;
    this.camera.updateProjectionMatrix();
  }

  /** 聚焦状态下用鼠标拖动环绕观察（仅当展品允许 orbit） */
  beginDrag(): boolean {
    if (this.phase !== 'active' || !this.pose?.orbit) return false;
    this.drag = true;
    return true;
  }

  endDrag(): void {
    this.drag = false;
  }

  dragLook(dx: number, dy: number): void {
    if (!this.drag || this.phase !== 'active' || !this.pose) return;
    const limit = this.pose.orbitYawLimit ?? 0.9;
    this.orbitYaw = clamp(this.orbitYaw - dx * 0.0055, -limit, limit);
    const minPitch = this.pose.orbitPitchMin ?? -0.35;
    const maxPitch = this.pose.orbitPitchMax ?? 0.6;
    this.orbitPitch = clamp(this.orbitPitch - dy * 0.0045, minPitch, maxPitch);
    this.applyOrbit();
  }

  zoom(delta: number): void {
    if (this.phase !== 'active' || !this.pose) return;
    const min = this.pose.minDistance ?? this.baseDistance * 0.55;
    const max = this.pose.maxDistance ?? this.baseDistance * 1.9;
    this.orbitDistance = clamp(this.orbitDistance * (delta > 0 ? 1.1 : 0.9), min, max);
    this.applyOrbit();
  }

  private applyOrbit(): void {
    if (!this.pose) return;
    const yaw = this.baseYaw + this.orbitYaw;
    const pitch = clamp(this.basePitch + this.orbitPitch, -1.35, 1.35);
    const d = this.orbitDistance;
    const pos = new THREE.Vector3(
      this.lookTarget.x + d * Math.cos(pitch) * Math.sin(yaw),
      this.lookTarget.y + d * Math.sin(pitch),
      this.lookTarget.z + d * Math.cos(pitch) * Math.cos(yaw),
    );
    this.camera.position.copy(pos);
    this.camera.lookAt(this.lookTarget);
  }

  update(dt: number): void {
    this.tweens.update(dt);
    if (this.phase === 'active') this.applyOrbit();
  }
}
