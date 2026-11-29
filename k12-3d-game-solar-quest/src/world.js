// =============================================================================
// 太阳系场景搭建与逐帧更新
// 包含：星空、星云、太阳与光晕、八大行星、轨道线、土星环、小行星带、选取环。
// 所有尺寸都经过压缩，便于在一个屏幕内观察整个太阳系。
// =============================================================================
import * as THREE from 'three';
import { SUN, PLANETS, ASTEROID_BELT } from './data.js';
import {
  createPlanetTexture,
  createSunTexture,
  createCloudTexture,
  createRingTexture,
  createGlowTexture,
  createStarTexture,
  createAtmosphereMaterial,
  mulberry32,
} from './textures.js';

const ORBIT_LINE_COLOR = 0x3f5f8f;
const ORBIT_LINE_ACTIVE = 0x4fe3c1;

function createStarfield(scene) {
  const random = mulberry32(20260101);
  const count = 9000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    [1.0, 1.0, 1.0],
    [0.78, 0.86, 1.0],
    [1.0, 0.94, 0.82],
    [0.86, 0.9, 1.0],
    [1.0, 0.86, 0.9],
  ];
  for (let i = 0; i < count; i += 1) {
    const radius = 1500 + random() * 1400;
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi) * 0.7;
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    const color = palette[Math.floor(random() * palette.length)];
    const brightness = 0.55 + random() * 0.45;
    colors[i * 3] = color[0] * brightness;
    colors[i * 3 + 1] = color[1] * brightness;
    colors[i * 3 + 2] = color[2] * brightness;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 2.4,
    sizeAttenuation: false,
    map: createStarTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.95,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

function createNebula(scene) {
  const glow = createGlowTexture(256);
  const random = mulberry32(424242);
  const colors = [0x5a3fa8, 0x2e6fa8, 0x9a4f7a, 0x3f8a8a];
  const group = new THREE.Group();
  for (let i = 0; i < 6; i += 1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.055 + random() * 0.05,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const angle = random() * Math.PI * 2;
    const radius = 900 + random() * 900;
    sprite.position.set(
      Math.cos(angle) * radius,
      (random() - 0.5) * 700,
      Math.sin(angle) * radius,
    );
    const scale = 700 + random() * 900;
    sprite.scale.set(scale, scale, 1);
    group.add(sprite);
  }
  scene.add(group);
  return group;
}

function createSun(scene) {
  const group = new THREE.Group();
  const geometry = new THREE.SphereGeometry(SUN.radius, 64, 48);
  const material = new THREE.MeshBasicMaterial({ map: createSunTexture(), toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sun';
  group.add(mesh);

  // 多层加色光晕，模拟太阳耀光（关闭 tone mapping 以保持明亮）
  const glowTexture = createGlowTexture(256);
  const layers = [
    { scale: SUN.radius * 3.4, color: 0xfff3cc, opacity: 0.9 },
    { scale: SUN.radius * 6.2, color: 0xffb45c, opacity: 0.45 },
    { scale: SUN.radius * 10.5, color: 0xff7a33, opacity: 0.22 },
  ];
  const sprites = [];
  for (const layer of layers) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: layer.color,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    sprite.scale.set(layer.scale, layer.scale, 1);
    group.add(sprite);
    sprites.push(sprite);
  }

  const light = new THREE.PointLight(0xfff1d6, 5.2, 0, 0);
  light.position.set(0, 0, 0);
  group.add(light);

  const ambient = new THREE.AmbientLight(0x4f6494, 2.4);
  scene.add(ambient);

  scene.add(group);
  return { group, mesh, light, sprites };
}

function createOrbitLine(radius) {
  const points = [];
  const segments = 180;
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: ORBIT_LINE_COLOR,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  return new THREE.Line(geometry, material);
}

function createRingGeometry(innerRadius, outerRadius, segments = 160) {
  const geometry = new THREE.RingGeometry(innerRadius, outerRadius, segments, 4);
  const position = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    vertex.fromBufferAttribute(position, i);
    const radius = vertex.length();
    const u = (radius - innerRadius) / (outerRadius - innerRadius);
    uv.setXY(i, THREE.MathUtils.clamp(u, 0, 1), 0.5);
  }
  return geometry;
}

function createPlanet(scene, data, ringTexture, glowTexture) {
  const group = new THREE.Group();
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = data.axialTilt;

  const texture = createPlanetTexture(data);
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.92,
    metalness: 0.03,
    // 星球背光面靠微弱的自发光保留纹理细节，避免玩家只看到纯黑圆盘
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 0.16,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(data.radius, 64, 48), material);
  mesh.userData.planetId = data.id;
  mesh.userData.pickable = true;
  mesh.name = `planet-${data.id}`;
  tiltGroup.add(mesh);

  // 地球云层
  let clouds = null;
  if (data.texture.clouds) {
    const cloudTexture = createCloudTexture();
    const cloudMaterial = new THREE.MeshStandardMaterial({
      map: cloudTexture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      roughness: 1,
      metalness: 0,
    });
    clouds = new THREE.Mesh(new THREE.SphereGeometry(data.radius * 1.015, 48, 32), cloudMaterial);
    clouds.rotation.y = 0.6;
    tiltGroup.add(clouds);
  }

  // 大气边缘辉光
  if (data.atmosphere) {
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(data.radius * 1.09, 48, 32),
      createAtmosphereMaterial(data.atmosphere),
    );
    tiltGroup.add(atmosphere);
  }

  // 土星环
  let ring = null;
  if (data.ring) {
    const inner = data.radius * data.ring.inner;
    const outer = data.radius * data.ring.outer;
    const ringMaterial = new THREE.MeshBasicMaterial({
      map: ringTexture,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 0.92,
    });
    ring = new THREE.Mesh(createRingGeometry(inner, outer), ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    tiltGroup.add(ring);
  }

  // 远距离可见的淡光晕（帮助在广阔场景里发现行星）
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: new THREE.Color(data.atmosphere || data.baseColor).multiplyScalar(0.75),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.scale.set(data.radius * 3.1, data.radius * 3.1, 1);
  group.add(halo);

  // 任务完成后的"已点亮"光晕
  const sealedGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0x5ff0d0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sealedGlow.scale.set(data.radius * 3.4, data.radius * 3.4, 1);
  group.add(sealedGlow);

  // 选取环（玩家悬停/点击行星时出现）
  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(data.radius * 1.35, data.radius * 1.44, 96),
    new THREE.MeshBasicMaterial({
      color: 0x6ff7e0,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  selectRing.rotation.x = -Math.PI / 2;
  group.add(selectRing);

  group.add(tiltGroup);
  scene.add(group);

  const orbitLine = createOrbitLine(data.orbitRadius);
  scene.add(orbitLine);

  const random = mulberry32(7000 + data.order * 131);
  const startAngle = random() * Math.PI * 2;

  return {
    data,
    group,
    tiltGroup,
    mesh,
    clouds,
    ring,
    sealedGlow,
    selectRing,
    orbitLine,
    angle: startAngle,
    sealed: false,
    selected: false,
    worldPosition: new THREE.Vector3(),
  };
}

function createAsteroidBelt(scene) {
  const count = 340;
  const geometry = new THREE.DodecahedronGeometry(0.62, 0);
  const material = new THREE.MeshStandardMaterial({
    color: 0x9c8f7f,
    roughness: 1,
    metalness: 0.06,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const random = mulberry32(90210);
  const dummy = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i += 1) {
    const angle = random() * Math.PI * 2;
    const radius =
      ASTEROID_BELT.innerRadius + random() * (ASTEROID_BELT.outerRadius - ASTEROID_BELT.innerRadius);
    const scale = 0.35 + Math.pow(random(), 2) * 1.5;
    dummy.position.set(
      Math.cos(angle) * radius,
      (random() - 0.5) * 5.5,
      Math.sin(angle) * radius,
    );
    dummy.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
    dummy.scale.set(scale, scale * (0.7 + random() * 0.6), scale);
    dummy.updateMatrix();
    matrix.copy(dummy.matrix);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.name = 'asteroid-belt';
  scene.add(mesh);
  return mesh;
}

/**
 * 创建整个世界。
 * @returns {{scene: THREE.Scene, sun: object, planets: Array, asteroidBelt: THREE.InstancedMesh}}
 */
export function createWorld(scene) {
  if (!scene) scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030a);

  const starfield = createStarfield(scene);
  const nebula = createNebula(scene);
  const sun = createSun(scene);
  sun.mesh.userData.pickable = true;
  sun.mesh.userData.isSun = true;

  const ringTexture = createRingTexture();
  const glowTexture = createGlowTexture(256);
  const planets = PLANETS.map((data) => createPlanet(scene, data, ringTexture, glowTexture));
  const asteroidBelt = createAsteroidBelt(scene);

  const pickTargets = [sun.mesh, ...planets.map((planet) => planet.mesh)];
  const byId = new Map(planets.map((planet) => [planet.data.id, planet]));

  const world = {
    scene,
    sun,
    planets,
    asteroidBelt,
    starfield,
    nebula,
    pickTargets,
    elapsed: 0,

    getPlanet(id) {
      return byId.get(id) || null;
    },

    /** 行星在世界坐标中的位置（考虑公转） */
    getPlanetPosition(id, target = new THREE.Vector3()) {
      const planet = byId.get(id);
      if (!planet) return target.set(0, 0, 0);
      return target.copy(planet.worldPosition);
    },

    setPlanetSelected(id) {
      for (const planet of planets) {
        planet.selected = planet.data.id === id;
      }
    },

    setPlanetSealed(id) {
      const planet = byId.get(id);
      if (!planet) return;
      planet.sealed = true;
      planet.sealedGlow.material.opacity = 0.5;
      planet.orbitLine.material.color.setHex(ORBIT_LINE_ACTIVE);
      planet.orbitLine.material.opacity = 0.55;
    },

    update(dt, elapsed) {
      this.elapsed = elapsed;
      sun.mesh.rotation.y += dt * 0.014;
      const pulse = 1 + Math.sin(elapsed * 1.3) * 0.008;
      sun.sprites[0].scale.setScalar(SUN.radius * 3.4 * pulse);
      starfield.rotation.y += dt * 0.0015;
      nebula.rotation.y -= dt * 0.0008;
      asteroidBelt.rotation.y += dt * 0.012;

      for (const planet of planets) {
        planet.angle += planet.data.orbitSpeed * dt;
        const x = Math.cos(planet.angle) * planet.data.orbitRadius;
        const z = Math.sin(planet.angle) * planet.data.orbitRadius;
        planet.group.position.set(x, 0, z);
        planet.worldPosition.set(x, 0, z);

        planet.mesh.rotation.y += planet.data.rotationSpeed * dt;
        if (planet.clouds) planet.clouds.rotation.y += planet.data.rotationSpeed * dt * 0.32;

        // 选取环：淡入淡出 + 轻微呼吸
        const targetOpacity = planet.selected ? 0.85 : 0;
        const material = planet.selectRing.material;
        material.opacity += (targetOpacity - material.opacity) * Math.min(1, dt * 8);
        const ringScale = 1 + Math.sin(elapsed * 2.4) * 0.03;
        planet.selectRing.scale.setScalar(ringScale);

        if (planet.sealed) {
          const glowPulse = 0.42 + Math.sin(elapsed * 2 + planet.data.order) * 0.12;
          planet.sealedGlow.material.opacity = glowPulse;
        }
      }
    },
  };

  // 立即计算一次初始公转位置，避免第一帧前行星都堆在太阳中心
  world.update(0, 0);
  return world;
}
