import { MUSEUM, ZONES, angleDelta } from '../world/layout';

interface BoxCollider {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  cos: number;
  sin: number;
}

interface CircleCollider {
  cx: number;
  cz: number;
  r: number;
}

const TAN30 = Math.tan(Math.PI / 6);

/**
 * 场馆碰撞与可行走区域。
 *
 * 世界结构用"可行走区域"来约束玩家而不是给每堵墙做碰撞盒：
 *  1. 中央大厅：半径 <= 17.64 的圆盘；
 *  2. 门洞：大厅半径到展厅之间的短通道（只有门洞角度内可行走）；
 *  3. 六个扇形展厅：门洞角度内，按展区局部坐标检查径向侧墙与外墙。
 * 另外维护展台/雕塑/长凳的解析碰撞体。
 */
export class CollisionWorld {
  private boxes: BoxCollider[] = [];
  private circles: CircleCollider[] = [];
  readonly playerRadius: number;

  constructor(playerRadius = MUSEUM.playerRadius) {
    this.playerRadius = playerRadius;
  }

  addBox(cx: number, cz: number, halfX: number, halfZ: number, rotationY = 0): void {
    this.boxes.push({
      cx,
      cz,
      hx: halfX,
      hz: halfZ,
      cos: Math.cos(-rotationY),
      sin: Math.sin(-rotationY),
    });
  }

  addCircle(cx: number, cz: number, radius: number): void {
    this.circles.push({ cx, cz, r: radius });
  }

  clear(): void {
    this.boxes = [];
    this.circles = [];
  }

  /** 判断一个点（园厅/展厅区域）是否在可行走空间内 */
  isWalkable(x: number, z: number): boolean {
    const r = Math.hypot(x, z);
    if (r < MUSEUM.rotundaRadius - this.playerRadius - 0.02) return true;
    if (r > MUSEUM.hallOuterRadius - 0.55) return false;

    // 门洞通道：从大厅内墙到展厅入口之间
    if (r < MUSEUM.rotundaRadius + MUSEUM.rotundaWall + 0.9) {
      const angle = Math.atan2(x, z);
      const portalHalf = Math.atan2(
        MUSEUM.portalWidth / 2 - this.playerRadius,
        MUSEUM.rotundaRadius + 0.6,
      );
      for (const zone of ZONES) {
        if (Math.abs(angleDelta(angle, zone.angle)) < portalHalf) return true;
      }
      return false;
    }

    // 展厅：用局部坐标检查扇形边界
    const angle = Math.atan2(x, z);
    for (const zone of ZONES) {
      if (Math.abs(angleDelta(angle, zone.angle)) > Math.PI / 6 + 0.03) continue;
      const lx = x * Math.cos(zone.angle) - z * Math.sin(zone.angle);
      const lz = x * Math.sin(zone.angle) + z * Math.cos(zone.angle);
      if (lz < MUSEUM.rotundaRadius + 0.9) continue;
      if (lz > MUSEUM.hallOuterRadius - 0.55) continue;
      const side = lz * TAN30 - (this.playerRadius + 0.5);
      if (Math.abs(lx) < side) return true;
    }
    return false;
  }

  /**
   * 尝试移动：先按可行走区域做轴分离滑动，再解析展台碰撞。
   * @returns 新的位置
   */
  move(fromX: number, fromZ: number, dx: number, dz: number): { x: number; z: number } {
    let x = fromX;
    let z = fromZ;
    if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) return { x, z };

    let nx = x + dx;
    let nz = z + dz;
    if (!this.isWalkable(nx, nz)) {
      if (this.isWalkable(nx, z)) {
        nz = z;
      } else if (this.isWalkable(x, nz)) {
        nx = x;
      } else {
        nx = x;
        nz = z;
      }
    }
    x = nx;
    z = nz;

    // 解析碰撞：把玩家推离展台、雕塑
    for (let iter = 0; iter < 2; iter++) {
      let pushed = false;
      for (const b of this.boxes) {
        const relX = x - b.cx;
        const relZ = z - b.cz;
        // b.cos / b.sin 保存的是展区局部 X 轴在世界中的方向 (cos, -sin)。
        // 这里把“世界相对位置”投影到箱体局部坐标，必须用逆变换；
        // 之前用了同向变换，导致旋转展区的展台碰撞方向反了，玩家会来回抖。
        const lx = relX * b.cos + relZ * b.sin;
        const lz = -relX * b.sin + relZ * b.cos;
        const px = lx;
        const pz = lz;
        const closestX = Math.max(-b.hx, Math.min(b.hx, px));
        const closestZ = Math.max(-b.hz, Math.min(b.hz, pz));
        let ox = px - closestX;
        let oz = pz - closestZ;
        let dist = Math.hypot(ox, oz);
        if (dist >= this.playerRadius) continue;
        if (dist < 1e-5) {
          // 圆心在盒内：沿最浅方向推出
          const pushLeft = px + b.hx + this.playerRadius;
          const pushRight = b.hx - px + this.playerRadius;
          const pushBack = pz + b.hz + this.playerRadius;
          const pushFront = b.hz - pz + this.playerRadius;
          const min = Math.min(pushLeft, pushRight, pushBack, pushFront);
          if (min === pushLeft) {
            ox = -1;
            oz = 0;
            dist = 0;
          } else if (min === pushRight) {
            ox = 1;
            oz = 0;
            dist = 0;
          } else if (min === pushBack) {
            ox = 0;
            oz = -1;
            dist = 0;
          } else {
            ox = 0;
            oz = 1;
            dist = 0;
          }
          const worldOx = ox * b.cos - oz * b.sin;
          const worldOz = ox * b.sin + oz * b.cos;
          const needed = min;
          const tx = x + worldOx * needed;
          const tz = z + worldOz * needed;
          if (this.isWalkable(tx, tz)) {
            x = tx;
            z = tz;
            pushed = true;
          }
          continue;
        }
        const inv = 1 / dist;
        const nlx = ox * inv;
        const nlz = oz * inv;
        const worldOx = nlx * b.cos - nlz * b.sin;
        const worldOz = nlx * b.sin + nlz * b.cos;
        const tx = x + worldOx * (this.playerRadius - dist + 0.002);
        const tz = z + worldOz * (this.playerRadius - dist + 0.002);
        if (this.isWalkable(tx, tz)) {
          x = tx;
          z = tz;
          pushed = true;
        }
      }
      for (const c of this.circles) {
        const dx2 = x - c.cx;
        const dz2 = z - c.cz;
        const d = Math.hypot(dx2, dz2);
        const minDist = c.r + this.playerRadius;
        if (d < minDist && d > 1e-5) {
          const tx = c.cx + (dx2 / d) * minDist;
          const tz = c.cz + (dz2 / d) * minDist;
          if (this.isWalkable(tx, tz)) {
            x = tx;
            z = tz;
            pushed = true;
          }
        }
      }
      if (!pushed) break;
    }

    return { x, z };
  }

  /** 最近一次移动是否发生了阻挡（调试用） */
  get colliderCount(): number {
    return this.boxes.length + this.circles.length;
  }
}
