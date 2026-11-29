// =============================================================================
// 《逻辑工坊》3D 场景
// 圆形芯片工作台、输入开关、逻辑门、输出灯、数据线、数值显示屏与环绕相机。
// =============================================================================
import * as THREE from 'three';
import { GATE_TYPES } from './data.js';
import {
  createCircuitBoardTexture,
  createGateTexture,
  createLabelTexture,
  createMonitorTexture,
  createGlowTexture,
  createStarTexture,
  createStarfield,
} from './textures.js';

const PORT_COLORS = {
  output: 0x62f2ff,
  input: 0xffc46b,
};

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) material.dispose();
    }
  });
}

// -----------------------------------------------------------------------------
// 环绕相机
// -----------------------------------------------------------------------------
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0.32;
    this.pitch = 0.62;
    this.distance = 46;
    this.targetDistance = 46;
    this.target = new THREE.Vector3(0, 1.6, 0);
    this.initialized = false;
  }

  rotate(dx, dy) {
    this.yaw -= dx * 0.0045;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0035, 0.08, 1.32);
  }

  zoom(deltaY) {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance * (1 + deltaY * 0.0012), 20, 110);
  }

  update(dt, immediate = false) {
    this.distance += (this.targetDistance - this.distance) * Math.min(1, dt * 6);
    const offset = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    ).multiplyScalar(this.distance);
    const desired = this.target.clone().add(offset);
    if (immediate || !this.initialized) {
      this.camera.position.copy(desired);
      this.initialized = true;
    } else {
      this.camera.position.lerp(desired, 1 - Math.exp(-6 * dt));
    }
    this.camera.lookAt(this.target);
  }
}

// -----------------------------------------------------------------------------
// 主场景类
// -----------------------------------------------------------------------------
export class WorkshopWorld {
  constructor(scene) {
    this.scene = scene;
    this.envGroup = new THREE.Group();
    this.levelGroup = new THREE.Group();
    scene.add(this.envGroup);
    scene.add(this.levelGroup);

    this.ports = new Map();
    this.wires = new Map();
    this.switchMeshes = new Map(); // 开关 id → { group, lever, bulbLight }
    this.gateMeshes = new Map(); // 门 id → { group, box, frame, glow }
    this.bulbMeshes = new Map(); // 灯泡 id → { group, dome, halo, light }
    this.monitor = null;
    this.monitorTexture = null;
    this.pickables = [];
    this.currentPulses = [];
    this.elapsed = 0;
    this.glowTexture = createGlowTexture(256);
    this.starTexture = createStarTexture();
    this.gateTextures = new Map();
    this.cameraRig = null;

    this.buildEnvironment();
  }

  buildEnvironment() {
    // 星空
    this.starfield = createStarfield(this.scene);

    // 灯光
    this.scene.add(new THREE.AmbientLight(0x4a5f88, 2.4));
    const keyLight = new THREE.DirectionalLight(0xdff2ff, 2.6);
    keyLight.position.set(8, 26, 14);
    this.scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x4f8fff, 90, 90, 2);
    rimLight.position.set(-16, 12, -18);
    this.scene.add(rimLight);
    const warmLight = new THREE.PointLight(0xffc46b, 60, 70, 2);
    warmLight.position.set(14, 6, 10);
    this.scene.add(warmLight);

    this.ambient = this.scene.children.find((child) => child.isAmbientLight);

    // 工作台
    const platformMaterial = new THREE.MeshStandardMaterial({
      color: 0x0a1a2c,
      metalness: 0.75,
      roughness: 0.38,
    });
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(20, 19.2, 1.2, 80, 1), platformMaterial);
    platform.position.y = -0.6;
    this.levelGroup.add(platform);

    const boardTexture = createCircuitBoardTexture();
    const board = new THREE.Mesh(
      new THREE.CircleGeometry(19.6, 80),
      new THREE.MeshStandardMaterial({
        map: boardTexture,
        emissive: 0x0a2334,
        emissiveIntensity: 0.65,
        metalness: 0.35,
        roughness: 0.55,
      }),
    );
    board.rotation.x = -Math.PI / 2;
    board.position.y = 0.02;
    this.levelGroup.add(board);

    // 边缘发光环
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(20.05, 0.14, 10, 120),
      new THREE.MeshBasicMaterial({ color: 0x4fe3d0, transparent: true, opacity: 0.9 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.2;
    this.levelGroup.add(ring);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(15.2, 0.05, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x5f8fff, transparent: true, opacity: 0.35 }),
    );
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.3;
    this.levelGroup.add(ring2);

    // 平台下方的悬浮光柱
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(6, 3, 16, 32, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x1d5f7a,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    pillar.position.y = -9;
    this.levelGroup.add(pillar);
  }

  setCamera(camera) {
    this.camera = camera;
    if (!this.cameraRig) this.cameraRig = new CameraRig(camera);
  }

  // ---------------------------------------------------------------------------
  // 关卡构建
  // ---------------------------------------------------------------------------
  clearLevel() {
    for (const child of [...this.levelGroup.children]) {
      this.levelGroup.remove(child);
      disposeObject(child);
    }
    this.ports.clear();
    this.wires.clear();
    this.switchMeshes.clear();
    this.gateMeshes.clear();
    this.bulbMeshes.clear();
    this.pickables = [];
    this.monitor = null;
    this.monitorTexture = null;
    this.currentPulses = [];
    this.hoveredPortId = null;
  }

  buildLevel(level) {
    this.clearLevel();
    this.level = level;

    for (const sw of level.switches || []) this.buildSwitch(sw);
    for (const gate of level.gates || []) this.buildGate(gate);
    for (const bulb of level.bulbs || []) this.buildBulb(bulb);
    if (level.display) this.buildMonitor(level.display);

    // 让相机根据关卡布局自动调整
    if (this.cameraRig) {
      this.cameraRig.target.set(0, 1.6, 0);
      this.cameraRig.update(0, true);
    }
  }

  registerPort(id, kind, position, label) {
    const color = PORT_COLORS[kind];
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color),
      emissiveIntensity: 1.15,
      metalness: 0.25,
      roughness: 0.3,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 14), material);
    mesh.position.copy(position);
    mesh.userData = { kind: 'port', portId: id, portKind: kind };
    this.levelGroup.add(mesh);
    this.pickables.push(mesh);
    this.ports.set(id, {
      id,
      kind,
      label,
      mesh,
      position: position.clone(),
      halo: null,
    });
    return mesh;
  }

  buildSwitch(sw) {
    const group = new THREE.Group();
    group.position.set(sw.x, 0, sw.z);

    const baseMaterial = new THREE.MeshStandardMaterial({
      color: 0x152b40,
      metalness: 0.8,
      roughness: 0.35,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.44, 24), baseMaterial);
    base.position.y = 0.22;
    base.userData = { kind: 'switch', switchId: sw.id };
    group.add(base);
    this.pickables.push(base);

    // 拨杆
    const leverPivot = new THREE.Group();
    leverPivot.position.y = 0.5;
    const leverMaterial = new THREE.MeshStandardMaterial({
      color: 0x9fb4c8,
      metalness: 0.85,
      roughness: 0.25,
    });
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.7, 0.3), leverMaterial);
    lever.position.y = 0.85;
    lever.userData = { kind: 'switch', switchId: sw.id };
    leverPivot.add(lever);
    this.pickables.push(lever);

    const knobMaterial = new THREE.MeshStandardMaterial({
      color: 0x223243,
      emissive: 0x000000,
      emissiveIntensity: 0,
      metalness: 0.4,
      roughness: 0.4,
    });
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), knobMaterial);
    knob.position.y = 1.75;
    knob.userData = { kind: 'switch', switchId: sw.id };
    leverPivot.add(knob);
    this.pickables.push(knob);

    group.add(leverPivot);

    // 标签
    const label = this.createLabelSprite(
      sw.bit ? `${sw.label} 位` : sw.label,
      { fontSize: 72, accent: '#ffc46b' },
    );
    label.position.set(0, 3.2, 0);
    group.add(label);

    // 端口（开关的输出端）
    const portPosition = new THREE.Vector3(sw.x + 2.1, 1.3, sw.z);
    this.registerPort(sw.id, 'output', portPosition, `${sw.label} 开关`);

    this.levelGroup.add(group);
    this.switchMeshes.set(sw.id, {
      group,
      leverPivot,
      knob,
      knobMaterial,
      value: 0,
      labelSprite: label,
    });
  }

  buildGate(gate) {
    const type = GATE_TYPES[gate.type];
    const group = new THREE.Group();
    group.position.set(gate.x, 0, gate.z);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.2, 0.36, 6),
      new THREE.MeshStandardMaterial({ color: 0x102436, metalness: 0.8, roughness: 0.35 }),
    );
    base.position.y = 0.18;
    group.add(base);

    if (!this.gateTextures.has(gate.type)) {
      this.gateTextures.set(gate.type, createGateTexture(gate.type));
    }
    const gateTexture = this.gateTextures.get(gate.type);
    const boxMaterial = new THREE.MeshStandardMaterial({
      map: gateTexture,
      emissive: 0x0e2a3a,
      emissiveIntensity: 0.55,
      metalness: 0.45,
      roughness: 0.4,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 3.4), boxMaterial);
    box.position.y = 3.05;
    box.rotation.y = -Math.PI / 2;
    box.userData = { kind: 'gate', gateId: gate.id };
    group.add(box);
    this.pickables.push(box);

    // 发光边框
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(3.46, 3.46, 3.46)),
      new THREE.LineBasicMaterial({ color: type.color, transparent: true, opacity: 0.85 }),
    );
    edges.position.copy(box.position);
    edges.rotation.copy(box.rotation);
    group.add(edges);

    // 底部光环
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.4, 48),
      new THREE.MeshBasicMaterial({
        color: type.color,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.38;
    group.add(halo);

    const label = this.createLabelSprite(`${type.name} ${type.key}`, {
      fontSize: 58,
      accent: `#${type.color.toString(16).padStart(6, '0')}`,
    });
    label.position.set(0, 6.1, 0);
    group.add(label);

    this.levelGroup.add(group);

    // 端口
    const portY = 3.05;
    if (type.inputs === 1) {
      this.registerPort(`${gate.id}:in`, 'input', new THREE.Vector3(gate.x - 2.35, portY, gate.z), `${type.key} 输入`);
    } else {
      this.registerPort(
        `${gate.id}:in1`,
        'input',
        new THREE.Vector3(gate.x - 2.35, portY, gate.z - 0.95),
        `${type.key} 输入 1`,
      );
      this.registerPort(
        `${gate.id}:in2`,
        'input',
        new THREE.Vector3(gate.x - 2.35, portY, gate.z + 0.95),
        `${type.key} 输入 2`,
      );
    }
    this.registerPort(`${gate.id}:out`, 'output', new THREE.Vector3(gate.x + 2.4, portY, gate.z), `${type.key} 输出`);

    this.gateMeshes.set(gate.id, {
      group,
      box,
      edges,
      halo,
      label,
      type,
      output: 0,
    });
  }

  buildBulb(bulb) {
    const group = new THREE.Group();
    group.position.set(bulb.x, 0, bulb.z);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.45, 0.5, 28),
      new THREE.MeshStandardMaterial({ color: 0x152b40, metalness: 0.8, roughness: 0.35 }),
    );
    base.position.y = 0.25;
    group.add(base);

    const domeMaterial = new THREE.MeshStandardMaterial({
      color: 0x2b3a4a,
      emissive: 0xffc46b,
      emissiveIntensity: 0.06,
      metalness: 0.15,
      roughness: 0.25,
      transparent: true,
      opacity: 0.95,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.2, 28, 20), domeMaterial);
    dome.position.y = 1.75;
    dome.userData = { kind: 'bulb', bulbId: bulb.id };
    group.add(dome);
    this.pickables.push(dome);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xffc46b,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.position.y = 1.75;
    halo.scale.set(6, 6, 1);
    group.add(halo);

    const light = new THREE.PointLight(0xffc46b, 0, 22, 2);
    light.position.y = 1.75;
    group.add(light);

    const label = this.createLabelSprite(bulb.label, { fontSize: 60, accent: '#ffc46b' });
    label.position.set(0, 3.6, 0);
    group.add(label);

    this.levelGroup.add(group);

    // 灯泡的输入端口
    this.registerPort(`${bulb.id}:in`, 'input', new THREE.Vector3(bulb.x - 2.15, 1.75, bulb.z), bulb.label);

    this.bulbMeshes.set(bulb.id, { group, dome, domeMaterial, halo, light, on: false });
  }

  buildMonitor(display) {
    const { texture, draw } = createMonitorTexture();
    this.monitorTexture = { texture, draw };
    const group = new THREE.Group();
    group.position.set(display.x, 3.6, display.z);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 5.0, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x0b1a2a, metalness: 0.7, roughness: 0.4 }),
    );
    group.add(frame);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(9.0, 4.5),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
    );
    screen.position.z = 0.17;
    group.add(screen);

    const label = this.createLabelSprite(display.label, { fontSize: 54, accent: '#5df2d6' });
    label.position.set(0, 3.6, 0);
    group.add(label);

    const legs = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 3.6, 12),
      new THREE.MeshStandardMaterial({ color: 0x1a3048, metalness: 0.8, roughness: 0.4 }),
    );
    legs.position.y = -4.4;
    group.add(legs);

    this.levelGroup.add(group);
    this.monitor = group;
  }

  createLabelSprite(text, options = {}) {
    const { fontSize = 60, accent = '#5df2d6' } = options;
    const texture = createLabelTexture(text, { fontSize, accent });
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      }),
    );
    const aspect = 512 / 144;
    const height = 1.15;
    sprite.scale.set(height * aspect, height, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  updateMonitor(binary, decimal) {
    if (this.monitorTexture) this.monitorTexture.draw(binary, decimal);
  }

  // ---------------------------------------------------------------------------
  // 状态更新
  // ---------------------------------------------------------------------------
  setSwitchState(id, value) {
    const entry = this.switchMeshes.get(id);
    if (!entry) return;
    entry.value = value ? 1 : 0;
    const targetAngle = value ? -0.55 : 0.55;
    entry.targetAngle = targetAngle;
    entry.knobMaterial.emissive.setHex(value ? 0x5df2d6 : 0x14202c);
    entry.knobMaterial.emissiveIntensity = value ? 1.6 : 0.1;
  }

  setBulbState(bulbId, on) {
    const entry = this.bulbMeshes.get(bulbId);
    if (!entry) return;
    entry.on = Boolean(on);
    entry.domeMaterial.color.setHex(on ? 0xfff0c4 : 0x2b3a4a);
    entry.domeMaterial.emissiveIntensity = on ? 2.4 : 0.06;
    entry.halo.material.opacity = on ? 0.85 : 0;
    entry.light.intensity = on ? 32 : 0;
  }

  setGateOutput(gateId, value) {
    const entry = this.gateMeshes.get(gateId);
    if (!entry) return;
    entry.output = value ? 1 : 0;
    entry.box.material.emissiveIntensity = value ? 1.1 : 0.35;
    entry.edges.material.opacity = value ? 1 : 0.55;
    entry.halo.material.opacity = value ? 0.7 : 0.28;
  }

  setSelection(portId) {
    for (const [id, port] of this.ports) {
      const selected = id === portId;
      const hovered = id === this.hoveredPortId;
      const scale = selected ? 1.55 : hovered ? 1.3 : 1;
      port.mesh.scale.setScalar(scale);
      port.mesh.material.emissiveIntensity = selected ? 2.4 : hovered ? 1.9 : 1.15;
    }
  }

  setHoveredPort(portId) {
    this.hoveredPortId = portId;
  }

  // ---------------------------------------------------------------------------
  // 导线
  // ---------------------------------------------------------------------------
  portPosition(portId) {
    const port = this.ports.get(portId);
    return port ? port.position : null;
  }

  addWire(source, target) {
    const from = this.portPosition(source);
    const to = this.portPosition(target);
    if (!from || !to) return null;

    const mid = from.clone().lerp(to, 0.5);
    mid.y += 4.2;
    const curve = new THREE.QuadraticBezierCurve3(from.clone(), mid, to.clone());
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 40, 0.075, 8, false),
      new THREE.MeshBasicMaterial({
        color: 0x58e8ff,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    tube.userData = { kind: 'wire', targetPort: target };
    this.levelGroup.add(tube);
    this.pickables.push(tube);

    const pulse = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xa8f7ff,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    pulse.scale.set(0.9, 0.9, 1);
    pulse.visible = false;
    this.levelGroup.add(pulse);

    const wire = { source, target, curve, tube, pulse, active: false };
    this.wires.set(target, wire);
    return wire;
  }

  removeWire(target) {
    const wire = this.wires.get(target);
    if (!wire) return;
    this.levelGroup.remove(wire.tube);
    this.levelGroup.remove(wire.pulse);
    disposeObject(wire.tube);
    if (wire.pulse.material) wire.pulse.material.dispose();
    this.pickables = this.pickables.filter((item) => item !== wire.tube);
    this.wires.delete(target);
  }

  clearWires() {
    for (const target of [...this.wires.keys()]) this.removeWire(target);
  }

  syncWires(circuit) {
    for (const target of [...this.wires.keys()]) {
      if (!circuit.hasWire(target)) this.removeWire(target);
    }
    for (const [target, source] of circuit.wires.entries()) {
      if (!this.wires.has(target)) this.addWire(source, target);
    }
  }

  /** 通电时的电流游动动画：所有导线的脉冲显示一段时间 */
  startCurrentPulse(duration = 1.2) {
    this.pulseTimer = duration;
    this.pulseTotal = duration;
  }

  // ---------------------------------------------------------------------------
  // 逐帧更新
  // ---------------------------------------------------------------------------
  update(dt) {
    this.elapsed += dt;
    const elapsed = this.elapsed;

    // 星空缓慢旋转
    if (this.starfield) this.starfield.rotation.y += dt * 0.004;

    // 开关拨杆动画
    for (const entry of this.switchMeshes.values()) {
      if (entry.targetAngle !== undefined) {
        entry.leverPivot.rotation.x += (entry.targetAngle - entry.leverPivot.rotation.x) * Math.min(1, dt * 10);
      }
    }

    // 端口微微脉动
    for (const port of this.ports.values()) {
      if (port.mesh.userData.baseScale === undefined) port.mesh.userData.baseScale = 1;
    }

    // 灯泡 / 门输出呼吸
    for (const entry of this.gateMeshes.values()) {
      const glow = entry.output ? 0.75 + Math.sin(elapsed * 4) * 0.15 : 0.25;
      entry.halo.material.opacity = glow * 0.55;
    }
    for (const entry of this.bulbMeshes.values()) {
      if (entry.on) {
        entry.halo.material.opacity = 0.7 + Math.sin(elapsed * 5) * 0.15;
      }
    }

    // 电流脉冲
    if (this.pulseTimer > 0) {
      this.pulseTimer -= dt;
      const progress = 1 - Math.max(0, this.pulseTimer) / this.pulseTotal;
      let index = 0;
      for (const wire of this.wires.values()) {
        wire.pulse.visible = true;
        const t = (progress * 1.6 + index * 0.17) % 1;
        wire.pulse.position.copy(wire.curve.getPoint(t));
        wire.pulse.material.opacity = 0.95;
        wire.tube.material.opacity = 0.75 + Math.sin(t * Math.PI) * 0.35;
        index += 1;
      }
      if (this.pulseTimer <= 0) {
        for (const wire of this.wires.values()) {
          wire.pulse.visible = false;
          wire.tube.material.opacity = 0.82;
        }
      }
    }

    // 相机
    if (this.cameraRig) this.cameraRig.update(dt);
  }

  /** 悬停端口时返回端口信息（供 UI 显示提示） */
  getPort(portId) {
    return this.ports.get(portId) || null;
  }

  getBulbState(bulbId) {
    const entry = this.bulbMeshes.get(bulbId);
    return entry ? entry.on : false;
  }
}
