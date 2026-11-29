import type { ZoneId } from '../content/types';

/**
 * 场馆几何与展区布局的唯一事实来源。
 *
 * 空间结构：
 *  - 中央圆形大厅（中央入口大厅 + 中央时间轴），半径 ROTUNDA_RADIUS。
 *  - 六个 60° 扇形展厅围绕大厅，从内环墙一直延伸到半径 HALL_OUTER_RADIUS。
 *  - 每个展厅有自己的局部坐标系：+Z 指向远离大厅的径向，+X 为切向。
 *  - 展区局部坐标 (x, z) 通过绕 Y 轴旋转 zone.angle 映射到世界坐标。
 */

export const MUSEUM = {
  /** 中央大厅内半径（玩家可行走） */
  rotundaRadius: 18,
  /** 中央大厅墙体厚度 */
  rotundaWall: 1.1,
  /** 大厅净高，顶部穹顶再往上 */
  rotundaHeight: 13.2,
  /** 展厅外半径 */
  hallOuterRadius: 34,
  /** 展厅净高 */
  hallHeight: 8.6,
  /** 展厅入口（门洞）宽度与高度 */
  portalWidth: 6.6,
  portalHeight: 5.9,
  /** 墙面高度 */
  wallHeight: 8.6,
  /** 玩家眼睛高度 */
  eyeHeight: 1.68,
  /** 玩家碰撞半径 */
  playerRadius: 0.36,
} as const;

export type BadgeIcon = 'abacus' | 'tube' | 'chip' | 'pc' | 'network' | 'brain';

export interface ZoneInfo {
  id: ZoneId;
  /** 1-based 展区编号 */
  index: number;
  name: string;
  enName: string;
  subtitle: string;
  /** 时间范围，如 "公元前 3000 年 — 19 世纪" */
  era: string;
  years: string;
  /** 展区中心方向（弧度），局部 +Z 指向该方向 */
  angle: number;
  /** 三原色与主题色 */
  accent: number;
  accentCss: string;
  softCss: string;
  darkCss: string;
  /** 地面基色 */
  floor: number;
  /** 展厅主光源颜色 */
  light: number;
  /** 展厅环境色调（用于雾、氛围） */
  ambient: number;
  badgeId: string;
  badgeName: string;
  badgeIcon: BadgeIcon;
  badgeDesc: string;
  /** 首次进入展区时的引导语，50~80 字 */
  intro: string;
}

const DEG = Math.PI / 180;

export const ZONES: ZoneInfo[] = [
  {
    id: 'origins',
    index: 1,
    name: '计算的起源',
    enName: 'ORIGINS OF COMPUTING',
    subtitle: '当手指不够用时，人类开始制造计算工具',
    era: '约公元前 3000 年 — 19 世纪',
    years: '机械计算时代',
    angle: 0 * DEG,
    accent: 0xc9a24a,
    accentCss: '#c9a24a',
    softCss: '#f4e6c4',
    darkCss: '#6b5320',
    floor: 0xb9ab92,
    light: 0xffdca8,
    ambient: 0x2a2116,
    badgeId: 'badge-origins',
    badgeName: '算珠先驱',
    badgeIcon: 'abacus',
    badgeDesc: '在算盘与齿轮之间，读懂人类最早的算法。',
    intro: '欢迎来到「计算的起源」。在这里，算珠、齿轮与曲柄就是最早的计算机。靠近展品，亲手拨动它们，看看数字如何被「算」出来。',
  },
  {
    id: 'electronic',
    index: 2,
    name: '电子计算机的诞生',
    enName: 'BIRTH OF ELECTRONIC COMPUTING',
    subtitle: '当真空管亮起，计算第一次快到以毫秒计',
    era: '1904 年 — 1950 年代',
    years: '第一代电子计算机',
    angle: 60 * DEG,
    accent: 0x4fa3a5,
    accentCss: '#4fa3a5',
    softCss: '#d6efee',
    darkCss: '#1f4c4d',
    floor: 0x7c8c8a,
    light: 0xffb86b,
    ambient: 0x111c1c,
    badgeId: 'badge-electronic',
    badgeName: '电子黎明',
    badgeIcon: 'tube',
    badgeDesc: '点亮一支真空管，见证电子计算的黎明。',
    intro: '这里是 1946 年的机房。成排的真空管、嗡嗡作响的磁带机和插满电缆的插线板，构成了人类第一代电子计算机。走进去，听听那个时代的计算声。',
  },
  {
    id: 'transistor',
    index: 3,
    name: '晶体管与集成电路',
    enName: 'TRANSISTOR & INTEGRATED CIRCUIT',
    subtitle: '把一整间机房的算力，装进一枚指甲盖大小的芯片',
    era: '1947 年 — 1970 年代',
    years: '从晶体管到微处理器',
    angle: 120 * DEG,
    accent: 0x3d9bd1,
    accentCss: '#3d9bd1',
    softCss: '#d8eefb',
    darkCss: '#124b6b',
    floor: 0xa9bcc6,
    light: 0xd8f1ff,
    ambient: 0x0f1c24,
    badgeId: 'badge-transistor',
    badgeName: '硅基革命',
    badgeIcon: 'chip',
    badgeDesc: '用一次次 0 与 1 的开关，推动计算的微缩革命。',
    intro: '欢迎来到「晶体管与集成电路」展区。这里的一切都在回答同一个问题：计算机为什么能越来越小？把巨大的电子管和最小的芯片放在一起对比，你会得到答案。',
  },
  {
    id: 'personal',
    index: 4,
    name: '个人计算机时代',
    enName: 'THE PERSONAL COMPUTER',
    subtitle: '计算机走出机房，坐上每一个人的书桌',
    era: '1977 年 — 1990 年代',
    years: '个人计算革命',
    angle: 180 * DEG,
    accent: 0xc4693f,
    accentCss: '#c4693f',
    softCss: '#f7e2d2',
    darkCss: '#6d3418',
    floor: 0xb9a68f,
    light: 0xffd2a1,
    ambient: 0x231810,
    badgeId: 'badge-personal',
    badgeName: '桌面时代',
    badgeIcon: 'pc',
    badgeDesc: '从命令行到图形界面，计算机学会了与人做朋友。',
    intro: '1980 年代的办公室就在眼前：米白色的机箱、绿色的字符屏、咔哒作响的机械键盘。开机试试，体会命令行和图形界面两种完全不同的操作方式。',
  },
  {
    id: 'internet',
    index: 5,
    name: '互联网与移动计算',
    enName: 'THE INTERNET & MOBILE',
    subtitle: '当计算机彼此相连，世界变成一张巨大的网',
    era: '1969 年 — 21 世纪',
    years: '网络与移动时代',
    angle: 240 * DEG,
    accent: 0x3f6fb8,
    accentCss: '#3f6fb8',
    softCss: '#dbe6f7',
    darkCss: '#142b52',
    floor: 0x74839c,
    light: 0x9fc4ff,
    ambient: 0x0c1220,
    badgeId: 'badge-internet',
    badgeName: '互联世界',
    badgeIcon: 'network',
    badgeDesc: '让数据包找到正确的路，把世界连接起来。',
    intro: '你发出的每条消息，都会被打包成小小的数据包，在路由器与光纤之间穿梭。这个展区悬着一整张 3D 网络，点击节点，亲手把数据送到远方。',
  },
  {
    id: 'ai',
    index: 6,
    name: '人工智能时代',
    enName: 'THE AGE OF AI',
    subtitle: '当机器开始从数据中学习，计算走向智能',
    era: '1956 年 — 今天',
    years: '机器学习与人工智能',
    angle: 300 * DEG,
    accent: 0x5566c9,
    accentCss: '#5566c9',
    softCss: '#e0e3f8',
    darkCss: '#202a63',
    floor: 0x7b82a0,
    light: 0xc9d5ff,
    ambient: 0x0e1122,
    badgeId: 'badge-ai',
    badgeName: '智能纪元',
    badgeIcon: 'brain',
    badgeDesc: '调整权重与阈值，看机器如何学会做判断。',
    intro: '最后一座展厅属于正在发生的未来。这里没有齿轮与电子管，只有一层层的「神经元」和海量数据。动动权重，训练一个属于自己的小小神经网络。',
  },
];

export const ZONE_BY_ID: Record<ZoneId, ZoneInfo> = Object.fromEntries(
  ZONES.map((z) => [z.id, z]),
) as Record<ZoneId, ZoneInfo>;

/** 展品只关心展区名称与强调色，中央大厅的互动装置用这个轻量主题。 */
export interface ExhibitZone {
  id: string;
  index: number;
  name: string;
  enName?: string;
  era?: string;
  accent: number;
  accentCss: string;
}

export const CENTRAL_ZONE: ExhibitZone = {
  id: 'central',
  index: 0,
  name: '中央大厅',
  enName: 'GRAND HALL',
  era: '中央入口大厅 · 中央时间轴',
  accent: 0xc9a24a,
  accentCss: '#c9a24a',
};

export function wrapAngle(a: number): number {
  const t = Math.PI * 2;
  return ((a % t) + t) % t;
}

/** 返回 a-b 的带符号最小夹角，范围 [-PI, PI] */
export function angleDelta(a: number, b: number): number {
  let d = wrapAngle(a) - wrapAngle(b);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** 展区中心方向单位向量（世界 XZ） */
export function zoneDir(zone: ZoneInfo): { x: number; z: number } {
  return { x: Math.sin(zone.angle), z: Math.cos(zone.angle) };
}

/** 展区局部 (x, z) -> 世界 (x, z) */
export function zoneLocalToWorld(zone: ZoneInfo, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(zone.angle);
  const s = Math.sin(zone.angle);
  return { x: x * c + z * s, z: -x * s + z * c };
}

/** 世界 (x, z) -> 展区局部 (x, z) 以及半径/角度 */
export function worldToZoneLocal(
  zone: ZoneInfo,
  wx: number,
  wz: number,
): { x: number; z: number; r: number; localAngle: number } {
  const c = Math.cos(zone.angle);
  const s = Math.sin(zone.angle);
  const x = wx * c - wz * s;
  const z = wx * s + wz * c;
  const r = Math.hypot(wx, wz);
  return { x, z, r, localAngle: Math.atan2(x, z) };
}

/** 玩家所处的扇形展厅（若无则返回 null） */
export function zoneAtPosition(wx: number, wz: number): ZoneInfo | null {
  const r = Math.hypot(wx, wz);
  if (r < MUSEUM.rotundaRadius + 0.4) return null;
  const a = Math.atan2(wx, wz);
  for (const zone of ZONES) {
    if (Math.abs(angleDelta(a, zone.angle)) < Math.PI / 6 + 0.02) return zone;
  }
  return null;
}

export const ERA_TIMELINE: { year: string; label: string; zoneId: ZoneId }[] = [
  { year: '约公元前 3000 年', label: '算盘', zoneId: 'origins' },
  { year: '1642', label: '帕斯卡加法器', zoneId: 'origins' },
  { year: '1822', label: '差分机', zoneId: 'origins' },
  { year: '1904', label: '真空电子管', zoneId: 'electronic' },
  { year: '1946', label: 'ENIAC', zoneId: 'electronic' },
  { year: '1947', label: '晶体管', zoneId: 'transistor' },
  { year: '1958', label: '集成电路', zoneId: 'transistor' },
  { year: '1971', label: '微处理器', zoneId: 'transistor' },
  { year: '1981', label: 'IBM PC', zoneId: 'personal' },
  { year: '1984', label: 'Macintosh', zoneId: 'personal' },
  { year: '1990s', label: '万维网', zoneId: 'internet' },
  { year: '2007', label: '智能手机', zoneId: 'internet' },
  { year: '2012', label: '深度学习', zoneId: 'ai' },
  { year: '2022', label: '生成式 AI', zoneId: 'ai' },
];
