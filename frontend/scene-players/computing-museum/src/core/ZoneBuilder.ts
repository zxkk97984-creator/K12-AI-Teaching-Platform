import * as THREE from 'three';
import type { MuseumApp } from '../app';
import type { Exhibit, FocusPose } from './Exhibit';
import type { ZoneInfo } from '../world/layout';
import { zoneLocalToWorld } from '../world/layout';

export interface ExhibitPlacement {
  /** 展区局部坐标 (x, z) */
  pos: [number, number];
  /** 展区局部旋转（绕 Y） */
  ry?: number;
  /** 展区局部聚焦相机位置 */
  focusPos: [number, number, number];
  /** 展区局部聚焦观察目标 */
  focusTarget: [number, number, number];
  fov?: number;
  orbit?: boolean;
  interactRadius?: number;
  markerHeight?: number;
}

/**
 * 每个展区使用一个 ZoneBuilder 构建：
 *  - group 以世界原点为圆心、按 zone.angle 旋转，因此展区内部全部可以用局部坐标搭建；
 *  - 负责把展品放置、注册到 App，并换算聚焦相机位姿与碰撞盒。
 */
export class ZoneBuilder {
  readonly group = new THREE.Group();
  readonly exhibits: Exhibit[] = [];

  constructor(
    readonly app: MuseumApp,
    readonly zone: ZoneInfo,
  ) {
    this.group.name = `zone:${zone.id}`;
    this.group.rotation.y = zone.angle;
    app.scene.add(this.group);
  }

  /** 局部点 -> 世界点 */
  worldOf(x: number, z: number): { x: number; z: number } {
    return zoneLocalToWorld(this.zone, x, z);
  }

  /** 在局部坐标里添加一个碰撞盒 */
  addCollider(cx: number, cz: number, halfX: number, halfZ: number, ry = 0): void {
    const w = this.worldOf(cx, cz);
    this.app.collision.addBox(w.x, w.z, halfX, halfZ, this.zone.angle + ry);
  }

  addCircleCollider(cx: number, cz: number, radius: number): void {
    const w = this.worldOf(cx, cz);
    this.app.collision.addCircle(w.x, w.z, radius);
  }

  /** 放置一件展品 */
  addExhibit(exhibit: Exhibit, placement: ExhibitPlacement): Exhibit {
    exhibit.group.position.set(placement.pos[0], 0, placement.pos[1]);
    exhibit.group.rotation.y = placement.ry ?? 0;
    this.group.add(exhibit.group);
    exhibit.group.updateMatrixWorld(true);

    keepFocusPose(exhibit, this.zone, placement);
    if (placement.interactRadius) exhibit.interactRadius = placement.interactRadius;
    if (placement.markerHeight) exhibit.markerHeight = placement.markerHeight;

    this.exhibits.push(exhibit);
    this.app.registerExhibit(exhibit);
    return exhibit;
  }

  /** 每帧更新本展区所有展品（由 App 统一调度亦可） */
  update(dt: number, elapsed: number): void {
    for (const ex of this.exhibits) ex.update(dt, elapsed);
  }
}

function rotatePoint(zone: ZoneInfo, x: number, z: number): THREE.Vector3 {
  const w = zoneLocalToWorld(zone, x, z);
  return new THREE.Vector3(w.x, 0, w.z);
}

function keepFocusPose(exhibit: Exhibit, zone: ZoneInfo, placement: ExhibitPlacement): void {
  const pos = rotatePoint(zone, placement.focusPos[0], placement.focusPos[2]);
  pos.y = placement.focusPos[1];
  const target = rotatePoint(zone, placement.focusTarget[0], placement.focusTarget[2]);
  target.y = placement.focusTarget[1];
  const pose: FocusPose = {
    pos,
    target,
    fov: placement.fov ?? 55,
    orbit: placement.orbit ?? false,
    orbitYawLimit: 0.85,
    orbitPitchMin: -0.35,
    orbitPitchMax: 0.6,
    minDistance: Math.max(0.6, pos.distanceTo(target) * 0.55),
    maxDistance: pos.distanceTo(target) * 1.9,
  };
  exhibit.focusPose = pose;
}
