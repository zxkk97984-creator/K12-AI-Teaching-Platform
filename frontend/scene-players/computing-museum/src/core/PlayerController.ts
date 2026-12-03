import * as THREE from 'three';
import { MUSEUM } from '../world/layout';
import type { CollisionWorld } from './Collision';
import { PointerLookFilter } from './pointerLookFilter';
import { TouchNavigation } from './TouchNavigation';
import { clamp } from './tween';

const MAX_PITCH = Math.PI / 2 - 0.12;

/**
 * 第一人称角色控制器。
 * - WASD 移动，鼠标控制俯仰/偏航，Shift 快走；
 * - 与 CollisionWorld 协同完成墙体与展台碰撞；
 * - 相机不产生任何随机抖动，移动平滑加减速。
 */
export class PlayerController {
  readonly camera: THREE.PerspectiveCamera;
  readonly touch: TouchNavigation;
  private readonly canvas: HTMLCanvasElement;
  private readonly collision: CollisionWorld;

  x: number;
  z: number;
  yaw = -Math.PI / 2;
  pitch = 0;
  velocity = new THREE.Vector2();
  enabled = false;
  locked = false;
  sprint = false;
  walkSpeed = 3.55;
  sprintSpeed = 5.6;
  sensitivity = 0.00215;

  private keys = new Set<string>();
  private lockListeners = new Set<(locked: boolean) => void>();
  private moveListeners = new Set<(moving: boolean) => void>();
  private moving = false;
  private disposed = false;
  private supportsUnadjustedMovement = true;
  private lookFilter = new PointerLookFilter();
  private lastGroundPos = new THREE.Vector2();

  constructor(camera: THREE.PerspectiveCamera, canvas: HTMLCanvasElement, collision: CollisionWorld) {
    this.camera = camera;
    this.canvas = canvas;
    this.collision = collision;
    this.x = -15.2;
    this.z = 0;
    this.camera.position.set(this.x, MUSEUM.eyeHeight, this.z);
    this.applyCameraRotation();
    this.touch = new TouchNavigation(canvas, (dx, dy) => this.turn(dx * 0.005, dy * 0.005));
    this.bindEvents();
  }

  onLockChange(fn: (locked: boolean) => void): () => void {
    this.lockListeners.add(fn);
    return () => this.lockListeners.delete(fn);
  }

  onMovingChange(fn: (moving: boolean) => void): () => void {
    this.moveListeners.add(fn);
    return () => this.moveListeners.delete(fn);
  }

  private emitLock(): void {
    for (const l of this.lockListeners) l(this.locked);
  }

  private bindEvents(): void {
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.canvas.addEventListener('mousedown', this.handleCanvasMouseDown);
  }

  private handleCanvasMouseDown = (): void => {
    // 指针锁定后点击画布由 App 处理；未锁定时点击请求锁定（探索模式）
    if (this.enabled && !this.locked) {
      this.requestLock();
    }
  };

  private handlePointerLockChange = (): void => {
    const wasLocked = this.locked;
    this.locked = document.pointerLockElement === this.canvas;
    if (wasLocked !== this.locked) {
      this.keys.clear();
      this.velocity.set(0, 0);
      this.lookFilter.reset(performance.now());
      this.emitLock();
    }
  };

  private handlePointerLockError = (): void => {
    this.locked = false;
    this.lookFilter.reset(performance.now());
    this.emitLock();
    console.warn('[player] 指针锁定失败，请再次点击画面');
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.touch.reset();
      this.keys.clear();
      this.velocity.set(0, 0);
      this.lookFilter.reset(performance.now());
    }
  };

  private handleBlur = (): void => {
    this.touch.reset();
    this.keys.clear();
    this.velocity.set(0, 0);
    this.lookFilter.reset(performance.now());
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.enabled || !this.locked) return;
    const filtered = this.lookFilter.filter(e.movementX, e.movementY, performance.now());
    if (!filtered) return;
    this.turn(filtered.dx * this.sensitivity, filtered.dy * this.sensitivity);
  };

  private turn(dx: number, dy: number): void {
    this.yaw -= dx;
    while (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    while (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
    this.pitch = clamp(this.pitch - dy, -MAX_PITCH, MAX_PITCH);
    this.applyCameraRotation();
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isEditableTarget(e.target)) return;
    const key = e.code;
    if (
      key === 'KeyW' ||
      key === 'KeyA' ||
      key === 'KeyS' ||
      key === 'KeyD' ||
      key === 'ArrowUp' ||
      key === 'ArrowDown' ||
      key === 'ArrowLeft' ||
      key === 'ArrowRight' ||
      key === 'ShiftLeft' ||
      key === 'ShiftRight'
    ) {
      this.keys.add(key);
      if (this.enabled) {
        if (key.startsWith('Arrow')) e.preventDefault();
      }
      if (key === 'ShiftLeft' || key === 'ShiftRight') this.sprint = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprint = false;
  };

  private isEditableTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      el.isContentEditable === true
    );
  }

  requestLock(): void {
    if (this.locked || this.touch.active) return;
    const requestStandardLock = () => {
      this.supportsUnadjustedMovement = false;
      try {
        const retry = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (retry && typeof retry.catch === 'function') {
          void retry.catch(this.handlePointerLockError);
        }
      } catch {
        this.handlePointerLockError();
      }
    };

    try {
      const result = this.supportsUnadjustedMovement
        ? (this.canvas.requestPointerLock({ unadjustedMovement: true }) as unknown as Promise<void> | undefined)
        : (this.canvas.requestPointerLock() as unknown as Promise<void> | undefined);
      if (result && typeof result.catch === 'function') {
        void result.catch((err: unknown) => {
          const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
          if (this.supportsUnadjustedMovement && (name === 'NotSupportedError' || name === 'TypeError')) {
            requestStandardLock();
            return;
          }
          this.handlePointerLockError();
        });
      }
    } catch {
      if (this.supportsUnadjustedMovement) requestStandardLock();
      else this.handlePointerLockError();
    }
  }

  releaseLock(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    this.locked = false;
    this.lookFilter.reset(performance.now());
  }

  setEnabled(enabled: boolean): void {
    const wasEnabled = this.enabled;
    this.enabled = enabled;
    this.touch.setEnabled(enabled);
    if (!enabled) {
      this.velocity.set(0, 0);
      this.keys.clear();
      this.moving = false;
      this.lookFilter.reset(performance.now());
    } else if (!wasEnabled) {
      this.lookFilter.reset(performance.now());
    }
  }

  get position(): THREE.Vector3 {
    return this.camera.position;
  }

  get isMoving(): boolean {
    return this.moving;
  }

  get forward(): THREE.Vector3 {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  private applyCameraRotation(): void {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** 把相机恢复到玩家当前的位置与朝向（退出展品视角后调用） */
  syncCamera(): void {
    this.velocity.set(0, 0);
    this.camera.position.set(this.x, MUSEUM.eyeHeight, this.z);
    this.applyCameraRotation();
  }

  teleport(x: number, z: number, yaw?: number, pitch?: number): void {
    this.x = x;
    this.z = z;
    if (typeof yaw === 'number') this.yaw = yaw;
    if (typeof pitch === 'number') this.pitch = clamp(pitch, -MAX_PITCH, MAX_PITCH);
    this.camera.position.set(x, MUSEUM.eyeHeight, z);
    this.applyCameraRotation();
    this.lastGroundPos.set(x, z);
  }

  update(dt: number): void {
    if (!this.enabled) return;
    if (!this.locked && !this.touch.active) {
      this.moving = false;
      return;
    }
    const forwardInput =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) + this.touch.forward;
    const strafeInput =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) + this.touch.strafe;

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    let wishX = fx * forwardInput + rx * strafeInput;
    let wishZ = fz * forwardInput + rz * strafeInput;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }
    const speed = this.sprint ? this.sprintSpeed : this.walkSpeed;
    const targetX = wishX * speed * (wishLen > 0 ? 1 : 0);
    const targetZ = wishZ * speed * (wishLen > 0 ? 1 : 0);

    const accel = wishLen > 0 ? 14 : 18;
    const blend = 1 - Math.exp(-accel * dt);
    this.velocity.x += (targetX - this.velocity.x) * blend;
    this.velocity.y += (targetZ - this.velocity.y) * blend;
    if (Math.abs(this.velocity.x) < 0.002) this.velocity.x = 0;
    if (Math.abs(this.velocity.y) < 0.002) this.velocity.y = 0;

    const next = this.collision.move(
      this.x,
      this.z,
      this.velocity.x * dt,
      this.velocity.y * dt,
    );
    this.x = next.x;
    this.z = next.z;
    this.camera.position.set(this.x, MUSEUM.eyeHeight, this.z);
    this.applyCameraRotation();

    const nowMoving = wishLen > 0 && Math.hypot(this.velocity.x, this.velocity.y) > 0.35;
    if (nowMoving !== this.moving) {
      this.moving = nowMoving;
      for (const l of this.moveListeners) l(nowMoving);
    }
    this.lastGroundPos.set(this.x, this.z);
  }

  getState(): { x: number; z: number; yaw: number; pitch: number; locked: boolean; enabled: boolean } {
    return {
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      pitch: this.pitch,
      locked: this.locked,
      enabled: this.enabled,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.touch.dispose();
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.canvas.removeEventListener('mousedown', this.handleCanvasMouseDown);
    this.releaseLock();
  }
}
