// =============================================================================
// 探测器"逐光号"与第三人称跟随相机
//  - WASD 控制移动（相对相机朝向），Shift 脉冲加速
//  - 鼠标拖拽环绕视角，滚轮缩放
//  - 扫描时相机自动聚焦到目标行星，扫描结束平滑回到飞船
// =============================================================================
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function dampAngle(current, target, lambda, dt) {
  let delta = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}

function buildShipModel() {
  const model = new THREE.Group();

  const hullMaterial = new THREE.MeshStandardMaterial({
    color: 0xcdd7e4,
    metalness: 0.72,
    roughness: 0.32,
  });
  const darkMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b4757,
    metalness: 0.6,
    roughness: 0.48,
  });
  const accentMaterial = new THREE.MeshStandardMaterial({
    color: 0x1a2530,
    metalness: 0.4,
    roughness: 0.6,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0x62f2ff });
  const cockpitMaterial = new THREE.MeshStandardMaterial({
    color: 0x3fd8ff,
    emissive: 0x1f7fa8,
    emissiveIntensity: 1.4,
    metalness: 0.2,
    roughness: 0.1,
    transparent: true,
    opacity: 0.86,
  });

  // 机身
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.92, 3.1, 8), hullMaterial);
  body.rotation.x = Math.PI / 2;
  body.position.z = 0.25;
  model.add(body);

  // 机头（朝 -z）
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.7, 8), hullMaterial);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -2.1;
  model.add(nose);

  // 机翼
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.12, 1.0), darkMaterial);
    wing.position.set(side * 1.45, -0.05, 0.55);
    wing.rotation.y = side * 0.32;
    wing.rotation.z = side * 0.06;
    model.add(wing);

    const wingTip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 1.1), accentMaterial);
    wingTip.position.set(side * 2.6, 0.06, 0.3);
    wingTip.rotation.y = side * 0.32;
    model.add(wingTip);

    const wingLight = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.42), glowMaterial);
    wingLight.position.set(side * 2.62, 0.05, 0.62);
    model.add(wingLight);
  }

  // 驾驶舱
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.44, 20, 14), cockpitMaterial);
  cockpit.scale.set(1, 0.72, 1.7);
  cockpit.position.set(0, 0.38, -0.65);
  model.add(cockpit);

  // 引擎
  const engineMaterial = new THREE.MeshStandardMaterial({
    color: 0x2c3440,
    metalness: 0.8,
    roughness: 0.3,
    emissive: 0x0b2b38,
    emissiveIntensity: 0.6,
  });
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: 0x7df3ff,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flames = [];
  for (const side of [-1, 1]) {
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.85, 12), engineMaterial);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(side * 0.56, 0, 1.62);
    model.add(engine);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 20), glowMaterial);
    ring.position.set(side * 0.56, 0, 2.02);
    model.add(ring);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.9, 10, 1, true), flameMaterial.clone());
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side * 0.56, 0, 3.0);
    model.add(flame);
    flames.push(flame);
  }

  // 航行灯
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), glowMaterial);
  beacon.position.set(0, 0.62, 0.9);
  model.add(beacon);

  const engineLight = new THREE.PointLight(0x5fe9ff, 1.6, 26, 2);
  engineLight.position.set(0, 0, 2.4);
  model.add(engineLight);

  return { model, flames, engineLight };
}

export class Ship {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.position.set(0, 0.8, 0);
    const { model, flames, engineLight } = buildShipModel();
    this.model = model;
    this.flames = flames;
    this.engineLight = engineLight;
    this.group.add(model);
    scene.add(this.group);

    this.velocity = new THREE.Vector3();
    this.boostAllowed = true;
    this.isBoosting = false;
    this.elapsed = 0;
    this.baseY = 0.8;
    this.maxRadius = 640;
    this.turnInput = 0;
  }

  reset(position) {
    this.group.position.copy(position);
    this.group.position.y = this.baseY;
    this.velocity.set(0, 0, 0);
    this.group.rotation.y = 0;
    this.model.rotation.set(0, 0, 0);
  }

  get position() {
    return this.group.position;
  }

  /**
   * @param {number} dt 帧间隔
   * @param {{forward:boolean,back:boolean,left:boolean,right:boolean,boost:boolean}} input 输入状态
   * @param {{yaw:number}} cameraYaw 相机水平朝向
   */
  update(dt, input, cameraYaw) {
    this.elapsed += dt;

    const forward = new THREE.Vector3(-Math.sin(cameraYaw.yaw), 0, -Math.cos(cameraYaw.yaw));
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
    const move = new THREE.Vector3();
    if (input.forward) move.add(forward);
    if (input.back) move.sub(forward);
    if (input.left) move.sub(right);
    if (input.right) move.add(right);
    const hasInput = move.lengthSq() > 0.001;
    if (hasInput) move.normalize();

    this.isBoosting = Boolean(input.boost && this.boostAllowed && hasInput);
    const speed = this.isBoosting ? 132 : 48;
    const targetVelocity = move.multiplyScalar(speed);
    const acceleration = hasInput ? 4.6 : 3.2;
    this.velocity.lerp(targetVelocity, 1 - Math.exp(-acceleration * dt));
    if (this.velocity.lengthSq() < 0.0001) this.velocity.set(0, 0, 0);

    this.group.position.addScaledVector(this.velocity, dt);
    this.group.position.y = this.baseY;

    // 超出太阳系边界时柔和地拉回
    const distanceFromSun = Math.hypot(this.group.position.x, this.group.position.z);
    if (distanceFromSun > this.maxRadius) {
      const scale = this.maxRadius / distanceFromSun;
      this.group.position.x *= scale;
      this.group.position.z *= scale;
      this.velocity.multiplyScalar(0.4);
    }

    // 朝向速度方向
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizontalSpeed > 1.2) {
      const targetYaw = Math.atan2(-this.velocity.x, -this.velocity.z);
      this.group.rotation.y = dampAngle(this.group.rotation.y, targetYaw, 6.5, dt);
    }

    // 横移时侧倾，增强飞行手感
    this.turnInput = input.left ? -1 : input.right ? 1 : 0;
    this.model.rotation.z = damp(this.model.rotation.z, this.turnInput * 0.3, 5, dt);
    this.model.rotation.x = damp(this.model.rotation.x, this.isBoosting ? -0.07 : 0, 4, dt);
    const hover = Math.sin(this.elapsed * 2.1) * 0.16;
    this.model.position.y = hover;

    // 尾焰强度随速度变化
    const speedRatio = Math.min(1, this.velocity.length() / 132);
    for (const flame of this.flames) {
      flame.scale.set(1 + speedRatio * 0.35, 0.55 + speedRatio * 1.75, 1 + speedRatio * 0.35);
      flame.material.opacity = 0.28 + speedRatio * 0.62;
    }
    this.engineLight.intensity = 0.8 + speedRatio * 2.2;
  }
}

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.36;
    this.distance = 66;
    this.targetDistance = 66;
    this.focus = null;
    this.lookAtPosition = new THREE.Vector3();
    this.initialized = false;
  }

  rotate(dx, dy) {
    if (this.focus) return;
    this.yaw -= dx * 0.0042;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0034, -0.18, 1.18);
  }

  zoom(deltaY) {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance * (1 + deltaY * 0.0011), 20, 230);
  }

  focusOn(position, radius) {
    const direction = position.clone().normalize();
    this.focus = {
      position: position.clone(),
      cameraPosition: position
        .clone()
        .addScaledVector(direction, radius * 2.6 + 16)
        .add(new THREE.Vector3(0, radius * 1.3 + 6, 0)),
    };
  }

  clearFocus() {
    this.focus = null;
  }

  update(dt, shipPosition, immediate = false) {
    this.distance = damp(this.distance, this.targetDistance, 6, dt);
    let desiredPosition;
    let desiredLookAt;

    if (this.focus) {
      desiredPosition = this.focus.cameraPosition;
      desiredLookAt = this.focus.position;
      this.lookAtPosition.lerp(desiredLookAt, 1 - Math.exp(-3.2 * dt));
    } else {
      const offset = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        Math.cos(this.yaw) * Math.cos(this.pitch),
      ).multiplyScalar(this.distance);
      desiredPosition = shipPosition.clone().add(offset).add(new THREE.Vector3(0, 1.6, 0));
      desiredLookAt = shipPosition.clone().add(new THREE.Vector3(0, 2.2, 0));
      this.lookAtPosition.lerp(desiredLookAt, 1 - Math.exp(-8 * dt));
    }

    if (immediate || !this.initialized) {
      this.camera.position.copy(desiredPosition);
      this.lookAtPosition.copy(desiredLookAt);
      this.initialized = true;
    } else {
      this.camera.position.lerp(desiredPosition, 1 - Math.exp(-4.2 * dt));
    }
    this.camera.lookAt(this.lookAtPosition);
  }

  /** 开场时让相机缓慢环绕太阳系（不跟随飞船） */
  cinematic(dt, elapsed) {
    const radius = 400;
    const angle = elapsed * 0.06;
    this.camera.position.set(
      Math.cos(angle) * radius,
      150 + Math.sin(elapsed * 0.12) * 36,
      Math.sin(angle) * radius,
    );
    this.camera.lookAt(0, 0, 0);
  }
}
