// 回忆里的神社 —— 场景数据、场景搭建、编辑器与云端同步
// 全部逻辑都在这个文件里，方便一次部署。

import * as THREE from './vendor/three.module.min.js';
import { CONFIG } from './config.js';
import { store } from './store.js';

// ---------------------------------------------------------------- 小工具
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round2 = (v) => Math.round(v * 100) / 100;
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 工作区里的本文件（用 / 拼接）
const _BASE = (() => {
  const src = (document.querySelector('script[data-shrine]')?.getAttribute('src') || '');
  return src.replace(/app\.js.*$/, '');
})();

// ---------------------------------------------------------------- 场景数据
export const TYPES = [
  { type: 'torii', label: '鸟居', color: '#c8392f' },
  { type: 'hall', label: '主殿', color: '#c8392f' },
  { type: 'lantern', label: '石灯笼', color: '#9b958a' },
  { type: 'sakura', label: '樱花树', color: '#ffb7c5' },
  { type: 'path', label: '石板路', color: '#b8b2a6' },
  { type: 'stairs', label: '石阶', color: '#a9a397' },
  { type: 'fence', label: '木围栏', color: '#8a6240' },
  { type: 'fountain', label: '石质喷泉', color: '#9b958a' },
  { type: 'corridor', label: '和式游廊', color: '#c88a4a' },
  { type: 'bridge', label: '木质拱桥', color: '#b07a42' },
  { type: 'block', label: '方块', color: '#8fbf6b' },
  { type: 'rock', label: '石头', color: '#8f8b84' }
];

export const SCENE_VERSION = 1;
// 布局版本：A/B/C 三山 + 三层神社。旧云端存档没有这个标记，会被忽略，不会盖住新布局
export const SCENE_LAYOUT = 2;

// ---------------------------------------------------------------- 地形（A / B / C 三座山）
// 方向约定：图上方 = 西（-Z），下方 = 东（+Z），左边 = 南（-X），右边 = 北（+X）
// 每座山：[中心x, 中心z, 高度, 平顶半径, 山脚半径, 边缘起伏]
// 只保留三座山：B 樱花庭院山、A 西山神社山（最高）、C 北侧步道山（B 正北，略低）
export const HILLS = [
  [-10, 6, 22, 20.8, 34.3, 0.04],    // B 山：樱花庭院（面积较上一版扩大约 50%）
  [-6, -60, 25.5, 12.6, 22.0, 0.04], // A 山：神社（扩大约 50%，比 B 略高）
  [29, 6, 18.8, 13, 26, 0.05]        // C 山：步道山（在 B 正北，比 B 略低）
];
export const A_CENTER = { x: -6, z: -60 };
export const B_CENTER = { x: -10, z: 6 };
export const C_CENTER = { x: 29, z: 6 };

// 三层神社：一楼台基边长（本地单位）和默认缩放；默认占地约 A 山顶 62%
export const HALL_FOOTPRINT = 12.6;
export const HALL_SCALE = 1.4;
export const A_SUMMIT_RADIUS = HILLS[1][3];

// 木质拱桥：连接 B 山和 A 山（两山不相连，桥下悬空）
const BRIDGE_X = -8;

function smoothBump(d, inner, outer) {
  if (d <= inner) return 1;
  if (d >= outer) return 0;
  const t = (d - inner) / (outer - inner);
  return 1 - t * t * (3 - 2 * t);
}
function hillHeight(hill, x, z) {
  const [cx, cz, H, inner, outer, wobble] = hill;
  const dx = x - cx, dz = z - cz;
  const d = Math.hypot(dx, dz);
  // 山顶平台是规整的圆面，起伏只放在山坡上
  if (d <= inner) return H;
  let r = d;
  if (wobble && d > 0.001) {
    const a = Math.atan2(dz, dx);
    r = d * (1 + wobble * Math.sin(a * 3 + cx * 0.7) + wobble * 0.5 * Math.sin(a * 5 + cz * 0.9));
  }
  return H * smoothBump(r, inner, outer);
}

// 只有山体的地形高度（不含桥面）：地形网格用它，桥下方才是真正悬空的
export function baseTerrainHeightAt(x, z) {
  if (Math.abs(x) > 84 || Math.abs(z) > 84) return 0;
  let h = 0;
  for (const hill of HILLS) {
    const hh = hillHeight(hill, x, z);
    if (hh > h) h = hh;
  }
  return h;
}

// 沿桥中线找山顶平台的边缘
function plateauEdgeZ(hillIndex, fromZ, dir) {
  const H = HILLS[hillIndex][2];
  let z = fromZ;
  for (let i = 0; i < 4000; i++) {
    const nz = z + dir * 0.05;
    if (baseTerrainHeightAt(BRIDGE_X, nz) < H - 0.15) break;
    z = nz;
  }
  return z;
}
const _bridgeEastEdge = plateauEdgeZ(0, B_CENTER.z, -1); // B 山西侧平台边缘
const _bridgeWestEdge = plateauEdgeZ(1, A_CENTER.z, +1); // A 山东侧平台边缘
const _bridgeZEast = _bridgeEastEdge + 1.0; // 桥东端搭在 B 山平台内
const _bridgeZWest = _bridgeWestEdge - 1.0; // 桥西端搭在 A 山平台内
const _bridgeLen = _bridgeZEast - _bridgeZWest;
export const BRIDGE = {
  x: BRIDGE_X,
  z: (_bridgeZEast + _bridgeZWest) / 2,
  len: _bridgeLen,
  wid: 4.6,
  zEast: _bridgeZEast,
  zWest: _bridgeZWest,
  yBase: HILLS[0][2],
  rise: HILLS[1][2] - HILLS[0][2],
  arch: 1.0
};

// 桥面世界高度
function bridgeDeckHeight(x, z) {
  if (Math.abs(x - BRIDGE.x) > BRIDGE.wid / 2) return null;
  const zl = z - BRIDGE.z;
  if (Math.abs(zl) > BRIDGE.len / 2) return null;
  const u = (zl + BRIDGE.len / 2) / BRIDGE.len; // 0 西(神社), 1 东(庭院)
  return BRIDGE.yBase + BRIDGE.rise * (1 - u) + BRIDGE.arch * Math.sin(Math.PI * u);
}

// 地形高度：所有物件、行走都按这个摆
export function terrainHeightAt(x, z) {
  let h = baseTerrainHeightAt(x, z);
  const b = bridgeDeckHeight(x, z);
  if (b != null && b > h) h = b;
  return h;
}

// 圆角路径：Catmull-Rom 过控制点，折角自动磨圆
function smoothRoute(pts, perSeg = 16) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg;
      const t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}

export function createDefaultScene() {
  const objs = [];
  let n = 0;
  const add = (o) => {
    n += 1;
    const base = Object.assign({ y: 0, ry: 0, scale: 1, name: '' }, o);
    if (o.y == null) base.y = terrainHeightAt(base.x, base.z);
    objs.push(Object.assign({}, base, { id: `${o.type}-${n}` }));
  };
  const STONE_PATH = '#b8b2a6';
  const RED = '#c8392f';

  // 步道走向：C 山东边地面直上 → 半径 8 圆弧拐向 B 山 → 直线到 B 山山顶中心
  // → 半径 6 圆弧拐向西 → 直线过悬空拱桥 → A 山神社
  // 用真正的直线 + 圆弧采样，拐角圆润、不会打摆
  const route = [];
  const pushPt = (x, z) => {
    const last = route[route.length - 1];
    if (!last || Math.hypot(x - last[0], z - last[1]) > 0.03) route.push([x, z]);
  };
  const addLine = (x1, z1, x2, z2) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.4));
    for (let i = 0; i <= n; i++) pushPt(x1 + (x2 - x1) * i / n, z1 + (z2 - z1) * i / n);
  };
  const addArc = (cx, cz, r, a0, a1) => {
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / 0.4));
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n;
      pushPt(cx + r * Math.cos(a), cz + r * Math.sin(a));
    }
  };
  addLine(C_CENTER.x, 42, C_CENTER.x, C_CENTER.z + 8);          // C 山东坡直上
  addArc(C_CENTER.x - 8, C_CENTER.z + 8, 8, 0, -Math.PI / 2);    // 在 C 山山顶圆弧拐向 B
  addLine(C_CENTER.x - 8, C_CENTER.z, B_CENTER.x, B_CENTER.z);   // 直线到 B 山山顶中心
  addArc(B_CENTER.x + 8, B_CENTER.z - 6, 6, Math.PI / 2, Math.PI);// 在 B 山圆弧拐向西
  addLine(BRIDGE.x, 0, BRIDGE.x, BRIDGE.zWest);                  // 直线过悬空拱桥
  addLine(BRIDGE.x, BRIDGE.zWest, A_CENTER.x, -49.4);            // 桥西端到 A 山石阶
  const cum = [0];
  for (let i = 1; i < route.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  const sampleAt = (s) => {
    s = clamp(s, 0, total);
    let i = 1;
    while (i < cum.length && cum[i] < s) i++;
    const a = route[i - 1], b = route[i];
    const segLen = (cum[i] - cum[i - 1]) || 1;
    const t = (s - cum[i - 1]) / segLen;
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / segLen, dz: (b[1] - a[1]) / segLen };
  };
  // 铺石板：每 2.3 米一块，避开桥面
  for (let s = 0; s <= total; s += 2.3) {
    const p = sampleAt(s);
    if (p.z <= BRIDGE.zEast + 0.4 && p.z >= BRIDGE.zWest - 0.4) continue;
    add({ type: 'path', x: round2(p.x), z: round2(p.z), y: terrainHeightAt(p.x, p.z) + 0.02, ry: round2(Math.atan2(p.dx, p.dz) / DEG), color: STONE_PATH });
  }
  // 鸟居：沿步道分布，避开桥面
  const toriiCount = 11;
  for (let k = 0; k < toriiCount; k++) {
    const s = (k + 0.5) / toriiCount * total;
    const p = sampleAt(s);
    if (p.z <= BRIDGE.zEast + 0.4 && p.z >= BRIDGE.zWest - 0.4) continue;
    add({ type: 'torii', x: round2(p.x), z: round2(p.z), y: terrainHeightAt(p.x, p.z), ry: round2(Math.atan2(p.dx, p.dz) / DEG), color: RED, name: '鸟居' });
  }

  // ---- 木质拱桥：跨在 B、A 两山之间，桥下悬空 ----
  add({ type: 'bridge', x: BRIDGE.x, z: BRIDGE.z, y: BRIDGE.yBase, color: '#b07a42', name: '木质拱桥' });

  // ---- 和式木质游廊：左边竖的 + 底下横的，围成 L 形 ----
  // 收短到 0.85 倍，整条 L 都落在 B 山山顶平台（半径 20.8）之内
  add({ type: 'corridor', x: -23.5, z: 12.1, ry: 90, scale: 0.85, color: '#c88a4a', name: '南侧游廊' });
  add({ type: 'corridor', x: -16.1, z: 19.5, ry: 0, scale: 0.85, color: '#c88a4a', name: '东侧游廊' });

  // ---- 樱花树 ----
  const smallTrees = [
    // 游廊内侧：南侧一列 + 东侧一列
    [-20.0, 1.5, 0.6], [-20.0, 4.5, 0.6], [-20.0, 7.5, 0.58], [-20.0, 10.5, 0.55],
    [-15.2, 16.0, 0.55], [-13.4, 16.0, 0.55], [-11.6, 16.0, 0.55], [-9.8, 16.0, 0.55], [-8.0, 16.0, 0.55]
  ];
  smallTrees.forEach(([x, z, scale], i) => add({ type: 'sakura', x, z, scale, ry: i * 47, color: i % 2 ? '#ffb3c6' : '#ffc4d6' }));
  // 大樱花树：往西北方向挪，但别贴边（离台地中心约 13.5），树冠放大填满 B 山西北侧空白
  add({ type: 'sakura', x: 0, z: -3, scale: 2.8, ry: 20, color: '#ffc4d6', name: '大樱花树' });

  // ---- 石质喷泉：庭院西南角，夹在游廊内侧 ----
  add({ type: 'fountain', x: -18.8, z: 14.8, scale: 1.1, color: '#9b958a', name: '石质喷泉' });

  // ---- 西山 A 山顶三层神社（一楼最大、往上收）----
  add({ type: 'hall', x: A_CENTER.x, z: A_CENTER.z, scale: HALL_SCALE, color: RED, name: '主神社（三层）' });
  const stairZ = A_CENTER.z + HALL_FOOTPRINT * HALL_SCALE / 2; // 台基东边缘
  add({ type: 'stairs', x: A_CENTER.x, z: stairZ, scale: HALL_SCALE, color: '#a9a397', name: '神社石阶' });
  return {
    version: SCENE_VERSION,
    layout: SCENE_LAYOUT,
    title: '回忆里的神社',
    sky: 'day',
    petals: true,
    objects: objs
  };
}

export const DEFAULT_SCENE = createDefaultScene();

export function isValidScene(s) {
  if (!s || typeof s !== 'object') return false;
  if (s.version !== 1) return false;
  if (s.layout !== SCENE_LAYOUT) return false;
  if (!Array.isArray(s.objects) || s.objects.length === 0 || s.objects.length > 500) return false;
  if (s.sky != null && !['day', 'dusk'].includes(s.sky)) return false;
  for (const o of s.objects) {
    if (!o || typeof o.id !== 'string' || typeof o.type !== 'string') return false;
    if (!TYPES.some((t) => t.type === o.type)) return false;
    if (![o.x, o.y, o.z].every((v) => typeof v === 'number' && Number.isFinite(v))) return false;
    if (o.ry != null && !Number.isFinite(o.ry)) return false;
    if (o.scale != null && !(Number.isFinite(o.scale) && o.scale > 0)) return false;
    if (o.color != null && !/^#[0-9a-fA-F]{6}$/.test(o.color)) return false;
  }
  return true;
}

export function normalizeScene(s) {
  const out = {
    version: 1,
    layout: s?.layout === SCENE_LAYOUT ? SCENE_LAYOUT : 0,
    title: typeof s?.title === 'string' ? s.title.slice(0, 40) : '回忆里的神社',
    sky: s?.sky === 'dusk' ? 'dusk' : 'day',
    petals: s?.petals !== false,
    objects: []
  };
  const seen = new Set();
  (Array.isArray(s?.objects) ? s.objects : []).forEach((o, i) => {
    if (!o || typeof o !== 'object') return;
    const t = TYPES.find((x) => x.type === o.type);
    if (!t) return;
    let id = typeof o.id === 'string' && o.id ? o.id : `${t.type}-${i + 1}`;
    while (seen.has(id)) id = `${t.type}-${i + 1}-${Math.floor(Math.random() * 1000)}`;
    seen.add(id);
    const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    out.objects.push({
      id,
      type: t.type,
      x: num(o.x, 0), y: num(o.y, 0), z: num(o.z, 0),
      ry: num(o.ry, 0),
      scale: o.scale > 0 ? o.scale : 1,
      color: /^#[0-9a-fA-F]{6}$/.test(o.color || '') ? o.color : t.color,
      name: typeof o.name === 'string' ? o.name.slice(0, 30) : ''
    });
  });
  return out;
}

// ---------------------------------------------------------------- 场景搭建
export const THEMES = {
  day: {
    bg: 0x8ec9f0, fog: 0xbfdff2, fogNear: 85, fogFar: 360,
    grass: 0x7fa650, yard: 0xcfc6b5, hill: 0x6f9150,
    sun: 0xfff2d8, sunInt: 2.1, hemiSky: 0xcfe8ff, hemiGround: 0x5f6f45, hemiInt: 0.95,
    sunPos: [35, 55, 25]
  },
  dusk: {
    bg: 0xeda27a, fog: 0xf0b08a, fogNear: 65, fogFar: 300,
    grass: 0x7f8e50, yard: 0xc4b09a, hill: 0x6d6a4c,
    sun: 0xffb066, sunInt: 1.8, hemiSky: 0xffc9a0, hemiGround: 0x4a3d33, hemiInt: 0.8,
    sunPos: [-42, 22, 12]
  }
};

function mat(color, extra = {}) {
  return new THREE.MeshLambertMaterial(Object.assign({ color }, extra));
}
function addBox(parent, w, h, d, color, x = 0, y = 0, z = 0, opts = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts.mat));
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  parent.add(m);
  return m;
}
function addCyl(parent, rt, rb, h, color, x = 0, y = 0, z = 0, seg = 12, opts = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, opts.mat));
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  parent.add(m);
  return m;
}
function addBlob(parent, r, color, x, y, z, detail = 1) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat(color, { flatShading: true }));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function buildTorii(g, c) {
  const stone = new THREE.Color('#8d887f');
  for (const x of [-1.55, 1.55]) {
    addCyl(g, 0.2, 0.24, 4.0, c, x, 2.0, 0, 12);
    addCyl(g, 0.34, 0.4, 0.3, stone, x, 0.15, 0, 12);
  }
  addBox(g, 4.5, 0.26, 0.3, c, 0, 3.05, 0);
  addBox(g, 0.42, 0.75, 0.22, c, 0, 3.55, 0);
  addBox(g, 5.0, 0.3, 0.52, c, 0, 4.25, 0);
  addBox(g, 5.4, 0.14, 0.62, c, 0, 4.47, 0);
  for (const s of [-1, 1]) {
    addBox(g, 0.8, 0.14, 0.66, c, s * 2.75, 4.56, 0, { rz: s * 0.22 });
  }
  // 注连绳 + 纸垂
  const rope = new THREE.Color('#e9e0c9');
  addCyl(g, 0.055, 0.055, 3.1, rope, 0, 2.35, 0.02, 8, { rz: Math.PI / 2 });
  for (const x of [-0.85, 0, 0.85]) {
    addBox(g, 0.12, 0.3, 0.02, '#f7f3e8', x, 2.12, 0.05);
    addBox(g, 0.08, 0.12, 0.02, '#f7f3e8', x + 0.03, 1.92, 0.05);
  }
}

function buildHall(g, c) {
  const stone = new THREE.Color('#9d978c');
  const stoneLight = new THREE.Color('#b3ada1');
  const white = new THREE.Color('#f2eee3');
  const wood = new THREE.Color('#7a5236');
  const roof = new THREE.Color('#454c55');
  const roofDark = new THREE.Color('#363c44');
  const gold = new THREE.Color('#d8b04a');
  const dark = new THREE.Color('#2a211a');
  // 台基：一楼台基最大（默认缩放 1.4 时占地约 A 山顶 62%）
  addBox(g, HALL_FOOTPRINT, 0.18, HALL_FOOTPRINT, stoneLight, 0, 0.09, 0);
  addBox(g, HALL_FOOTPRINT - 0.4, 0.42, HALL_FOOTPRINT - 0.4, stone, 0, 0.39, 0);

  // 三层楼阁：一层一层往上收，一楼最大，三楼最小；每层方身 + 四角攒尖顶
  const tiers = [
    { w: 10.4, deck: 12.0, deckH: 0.25, wallH: 3.0, roofW: 14.6, roofH: 1.70, cols: [-5.2, -1.75, 1.75, 5.2] },
    { w: 8.0, deck: 9.2, deckH: 0.22, wallH: 2.7, roofW: 11.6, roofH: 1.55, cols: [-4.0, -1.3, 1.3, 4.0] },
    { w: 5.6, deck: 6.8, deckH: 0.20, wallH: 2.5, roofW: 8.8, roofH: 2.00, cols: [-2.8, -0.9, 0.9, 2.8] }
  ];
  let baseY = 0.6;
  let apexY = 0;
  tiers.forEach((t, ti) => {
    const deckTop = baseY + t.deckH;
    const hw = t.w / 2;
    // 每层木回廊 + 朱红栏杆
    addBox(g, t.deck, t.deckH, t.deck, wood, 0, baseY + t.deckH / 2, 0);
    const railH = 0.32, railT = 0.1, railOff = t.deck / 2 - 0.15;
    for (const s of [-1, 1]) {
      addBox(g, t.deck - 0.3, railH, railT, c, 0, deckTop + railH / 2, s * railOff);
      addBox(g, railT, railH, t.deck - 0.3, c, s * railOff, deckTop + railH / 2, 0);
    }
    // 墙身
    const wb = deckTop, wt = wb + t.wallH;
    addBox(g, t.w, t.wallH, t.w, white, 0, wb + t.wallH / 2, 0);
    // 朱红柱：四角 + 前后中间
    const colSet = new Map();
    const addCol = (x, z) => colSet.set(`${x.toFixed(2)},${z.toFixed(2)}`, [x, z]);
    for (const x of t.cols) { addCol(x, -hw); addCol(x, hw); }
    for (const z of t.cols) { addCol(-hw, z); addCol(hw, z); }
    for (const [x, z] of colSet.values()) addCyl(g, 0.16, 0.19, t.wallH, c, x, wb + t.wallH / 2, z, 10);
    // 额枋
    for (const z of [-hw, hw]) addBox(g, t.w + 0.55, 0.26, 0.34, c, 0, wt - 0.2, z);
    for (const x of [-hw, hw]) addBox(g, 0.34, 0.26, t.w + 0.55, c, x, wt - 0.2, 0);
    // 正面（东，+Z）：一楼格子门，楼上格子窗
    const fz = hw + 0.06;
    if (ti === 0) {
      addBox(g, 2.9, 2.35, 0.12, dark, 0, wb + 1.2, fz);
      for (const x of [-1.05, -0.35, 0.35, 1.05]) addBox(g, 0.075, 2.28, 0.08, c, x, wb + 1.2, fz + 0.07);
      for (const y of [0.45, 1.12, 1.79]) addBox(g, 2.78, 0.065, 0.08, c, 0, wb + y, fz + 0.07);
      addBox(g, 1.05, 0.5, 0.12, gold, 0, wb + 2.62, fz + 0.05);
    } else {
      const ww = ti === 1 ? 2.0 : 1.45, wh = ti === 1 ? 1.15 : 0.95;
      const wy = wb + t.wallH * 0.55;
      addBox(g, ww, wh, 0.1, dark, 0, wy, fz);
      for (const x of [-ww / 2, ww / 2]) addBox(g, 0.08, wh, 0.1, c, x, wy, fz + 0.03);
      for (const y of [-wh / 2, wh / 2]) addBox(g, ww + 0.16, 0.08, 0.1, c, 0, wy + y, fz + 0.03);
      addBox(g, 0.07, wh, 0.08, c, 0, wy, fz + 0.07);
      addBox(g, ww, 0.07, 0.08, c, 0, wy, fz + 0.07);
      // 两侧小窗
      for (const s of [-1, 1]) addBox(g, 0.1, 0.85, 1.3, dark, s * (hw + 0.02), wy, 0);
    }
    // 每层屋顶：方形檐板 + 四角攒尖顶（一层比一层小）
    const roofBaseY = wt + 0.04;
    const slabW = t.roofW + 0.45;
    addBox(g, slabW, 0.22, slabW, roofDark, 0, roofBaseY + 0.11, 0);
    const coneBase = roofBaseY + 0.22;
    const rc = roof.clone();
    if (ti === 1) rc.offsetHSL(0, 0, 0.03);
    if (ti === 2) rc.offsetHSL(0, 0, -0.02);
    addCyl(g, 0.10, t.roofW / Math.SQRT2, t.roofH, rc, 0, coneBase + t.roofH / 2, 0, 4, { ry: Math.PI / 4, mat: { flatShading: true } });
    // 翘角
    const cw = slabW / 2 - 0.18;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, 0.5, 0.22, 0.5, roofDark, sx * cw, roofBaseY + 0.27, sz * cw);
    const topY = coneBase + t.roofH;
    if (ti < tiers.length - 1) baseY = coneBase + t.roofH * 0.2;
    else apexY = topY;
  });
  // 金宝顶
  addCyl(g, 0.34, 0.40, 0.16, gold, 0, apexY + 0.08, 0, 10);
  addCyl(g, 0.07, 0.10, 1.1, gold, 0, apexY + 0.7, 0, 8);
  addBlob(g, 0.24, gold, 0, apexY + 1.32, 0, 0);
  addCyl(g, 0.045, 0.045, 0.3, gold, 0, apexY + 1.62, 0, 6);
  g.userData.tiers = 3;
}

function buildLantern(g, c) {
  const glow = new THREE.Color('#ffdf9e');
  addBox(g, 0.62, 0.18, 0.62, c, 0, 0.09, 0);
  addBox(g, 0.44, 0.16, 0.44, c, 0, 0.26, 0);
  addCyl(g, 0.13, 0.15, 0.95, c, 0, 0.82, 0, 10);
  addBox(g, 0.58, 0.12, 0.58, c, 0, 1.36, 0);
  addBox(g, 0.38, 0.42, 0.38, glow, 0, 1.63, 0, {
    mat: { emissive: new THREE.Color('#ffb347'), emissiveIntensity: 0.9 }
  });
  addCyl(g, 0.03, 0.58, 0.4, c, 0, 2.0, 0, 4, { ry: Math.PI / 4 });
  addBox(g, 0.1, 0.14, 0.1, c, 0, 2.27, 0);
}

function buildSakura(g, c) {
  const trunk = new THREE.Color('#6d4b38');
  addCyl(g, 0.24, 0.38, 2.9, trunk, 0, 1.45, 0, 8);
  const branches = [[0.9, 2.5, 0.4, 0.6], [-1.0, 2.7, -0.3, -0.6], [0.2, 2.9, -0.9, 0.3]];
  for (const [x, y, z, rz] of branches) {
    addCyl(g, 0.1, 0.17, 1.6, trunk, x * 0.6, y, z * 0.6, 7, { rz });
  }
  const blobs = [[0, 4.0, 0, 1.5], [1.4, 3.6, 0.5, 1.15], [-1.3, 3.7, -0.4, 1.2], [0.4, 3.6, -1.2, 1.05],
    [-0.6, 3.5, 1.1, 1.1], [0.2, 4.9, 0.2, 1.05], [-0.9, 4.4, -0.9, 0.9], [1.1, 4.4, -0.6, 0.95]];
  blobs.forEach(([x, y, z, r], i) => {
    const cc = c.clone();
    cc.offsetHSL(0, 0, ((i % 3) - 1) * 0.05);
    const m = addBlob(g, r, cc, x, y, z, 1);
    m.rotation.set(i * 0.7, i * 1.3, i * 0.5);
    m.scale.y = 0.82;
  });
}

function buildPath(g, c) {
  const tiles = [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]];
  tiles.forEach(([x, z], i) => {
    const cc = c.clone();
    cc.offsetHSL(0, 0, (((i * 37) % 5) - 2) * 0.02);
    addBox(g, 1.32, 0.08, 1.32, cc, x, 0.04, z);
  });
}

function buildStairs(g, c) {
  const dark = c.clone().multiplyScalar(0.85);
  for (let i = 0; i < 3; i++) {
    const h = 0.2 * (i + 1);
    addBox(g, 3.6, h, 0.45, i === 1 ? dark : c, 0, h / 2, 1.125 - i * 0.45);
  }
  for (const s of [-1, 1]) addBox(g, 0.22, 0.5, 1.45, dark, s * 1.9, 0.25, 0.675);
}

function buildFence(g, c) {
  for (const x of [-1.9, 0, 1.9]) addBox(g, 0.14, 1.35, 0.14, c, x, 0.675, 0);
  for (const y of [0.5, 1.0]) addBox(g, 4.0, 0.09, 0.07, c, 0, y, 0);
  for (const x of [-1.9, 0, 1.9]) addBox(g, 0.2, 0.06, 0.2, c, x, 1.38, 0);
}

function buildFountain(g, c) {
  const water = new THREE.Color('#7fc8e8');
  const dark = c.clone().multiplyScalar(0.82);
  // 池底 + 池沿
  addCyl(g, 2.0, 2.15, 0.5, dark, 0, 0.25, 0, 16);
  addCyl(g, 1.75, 1.75, 0.08, water, 0, 0.52, 0, 16, {
    mat: { emissive: new THREE.Color('#3f9fbf'), emissiveIntensity: 0.35 }
  });
  // 中央柱 + 上层水盘
  addCyl(g, 0.28, 0.36, 1.15, c, 0, 1.08, 0, 12);
  addCyl(g, 0.95, 0.8, 0.22, c, 0, 1.72, 0, 14);
  addCyl(g, 0.78, 0.78, 0.06, water, 0, 1.86, 0, 14, {
    mat: { emissive: new THREE.Color('#3f9fbf'), emissiveIntensity: 0.35 }
  });
  // 顶部小水柱
  addCyl(g, 0.1, 0.14, 0.45, c, 0, 2.12, 0, 10);
  // 水里的小水花
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addBox(g, 0.12, 0.25, 0.12, water, Math.cos(a) * 1.35, 0.68, Math.sin(a) * 1.35);
  }
}

function buildCorridor(g, c) {
  const roof = new THREE.Color('#3f4650');
  const floor = c.clone().multiplyScalar(0.9);
  // 地板（沿 x 铺 16 格，深 3.2）
  addBox(g, 16, 0.3, 3.2, floor, 0, 0.45, 0);
  // 立柱：6 根 × 前后两侧
  for (const x of [-7.6, -4.5, -1.5, 1.5, 4.5, 7.6]) {
    for (const z of [-1.35, 1.35]) addBox(g, 0.24, 2.3, 0.24, c, x, 1.7, z);
  }
  // 两道横梁
  for (const z of [-1.35, 1.35]) addBox(g, 15.6, 0.22, 0.22, c, 0, 2.75, z);
  // 低矮栏杆
  for (const z of [-1.35, 1.35]) addBox(g, 15.2, 0.1, 0.1, c, 0, 1.15, z);
  // 屋顶：两坡
  for (const s of [-1, 1]) {
    addBox(g, 17.2, 0.2, 2.6, roof, 0, 3.35, s * 1.05, { rx: s * 0.5 });
  }
  addBox(g, 17.4, 0.26, 0.32, roof.clone().multiplyScalar(0.85), 0, 3.95, 0);
}

// 桥面顶世界高度：u = 0 西端（神社），u = 1 东端（庭院）
function bridgeSurfaceWorld(u) {
  return BRIDGE.yBase + BRIDGE.rise * (1 - u) + BRIDGE.arch * Math.sin(Math.PI * u);
}
// 桥面顶在桥组「局部坐标」的高度：w = z / (L/2) ∈ [-1,1]，局部原点在 y=BRIDGE.yBase
function surfaceAt(w) {
  const u = (w + 1) / 2;
  return bridgeSurfaceWorld(u) - BRIDGE.yBase;
}

function buildBridge(g, c) {
  const dark = c.clone().multiplyScalar(0.8);
  const N = 16;
  const L = BRIDGE.len, W = BRIDGE.wid;
  // 拱形桥面：一块块木板拼
  for (let i = 0; i < N; i++) {
    const zc = -L / 2 + (i + 0.5) * (L / N);
    const zt = (zc + 0.5 * L / N) / (L / 2);
    const zb = (zc - 0.5 * L / N) / (L / 2);
    const ya = surfaceAt(zt), yb = surfaceAt(zb);
    const y = (ya + yb) / 2;
    const slope = (ya - yb) / (L / N);
    addBox(g, W, 0.22, L / N + 0.06, i % 2 ? c : dark, 0, y, zc, { rx: -Math.atan(slope) });
  }
  // 桥栏：两侧立柱 + 扶手
  for (const side of [-1, 1]) {
    for (const frac of [-1, -0.66, -0.33, 0, 0.33, 0.66, 1]) {
      const z = frac * (L / 2 - 0.25);
      addBox(g, 0.18, 1.15, 0.18, c, side * (W / 2 - 0.12), surfaceAt(frac) + 0.57, z);
    }
    // 扶手：跟着拱形分段
    for (let i = 0; i < N; i++) {
      const zc = -L / 2 + (i + 0.5) * (L / N);
      const zt = (zc + 0.5 * L / N) / (L / 2);
      const zb = (zc - 0.5 * L / N) / (L / 2);
      const y = (surfaceAt(zt) + surfaceAt(zb)) / 2 + 1.15;
      const slope = (surfaceAt(zt) - surfaceAt(zb)) / (L / N);
      addBox(g, 0.12, 0.14, L / N + 0.06, dark, side * (W / 2 - 0.1), y, zc, { rx: -Math.atan(slope) });
    }
  }
  // 桥头石墩
  for (const s of [-1, 1]) addBox(g, W + 0.5, 0.35, 0.55, dark, 0, 0.17, s * (L / 2 + 0.15));
  // 桥下没有支撑柱：整座桥跨在 A、B 两山之间的空谷上
}

// 高山地形：用高度图生成一整块不规则山体，带草地/岩壁配色
function buildTerrain(theme) {
  const SIZE = 170, SEG = 136;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    // 只用山体高度：桥面不能烘进地形，桥下才是真正悬空的
    pos.setY(i, baseTerrainHeightAt(x, z));
  }
  geo.computeVertexNormals();
  const flat = geo.toNonIndexed();
  geo.dispose();
  const fp = flat.attributes.position;
  const colors = new Float32Array(fp.count * 3);
  const grass = new THREE.Color(theme.grass);
  const grassDark = grass.clone().multiplyScalar(0.82);
  const dirt = new THREE.Color('#8a6b4d');
  const rock = new THREE.Color('#8d877c');
  const c = new THREE.Color();
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < fp.count; i += 3) {
    vA.fromBufferAttribute(fp, i);
    vB.fromBufferAttribute(fp, i + 1);
    vC.fromBufferAttribute(fp, i + 2);
    n.subVectors(vB, vA).cross(vC.clone().sub(vA)).normalize();
    const slope = 1 - Math.abs(n.y);
    const h = (vA.y + vB.y + vC.y) / 3;
    if (slope > 0.55) c.copy(rock);
    else if (slope > 0.32) c.copy(dirt).lerp(rock, (slope - 0.32) / 0.23);
    else c.copy(h > 3 ? grassDark : grass).lerp(grass, (Math.sin(vA.x * 0.7 + vA.z * 0.9) + 1) / 2);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = c.r;
      colors[(i + k) * 3 + 1] = c.g;
      colors[(i + k) * 3 + 2] = c.b;
    }
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

function buildBlock(g, c) {
  addBox(g, 2, 2, 2, c, 0, 1, 0);
  addBox(g, 1.7, 0.08, 1.7, c.clone().multiplyScalar(1.12), 0, 2.03, 0);
}

function buildRock(g, c) {
  const blobs = [[0, 0.58, 0, 0.78], [0.52, 0.42, 0.3, 0.5], [-0.46, 0.36, -0.26, 0.5], [0.1, 0.98, -0.1, 0.44]];
  blobs.forEach(([x, y, z, r], i) => {
    const cc = c.clone();
    cc.offsetHSL(0, 0, ((i % 2) ? 1 : -1) * 0.04);
    const m = addBlob(g, r, cc, x, y, z, 0);
    m.rotation.set(i, i * 2, i * 0.5);
  });
}

export function buildObject(obj) {
  const g = new THREE.Group();
  const color = new THREE.Color(obj.color || '#ffffff');
  switch (obj.type) {
    case 'torii': buildTorii(g, color); break;
    case 'hall': buildHall(g, color); break;
    case 'lantern': buildLantern(g, color); break;
    case 'sakura': buildSakura(g, color); break;
    case 'path': buildPath(g, color); break;
    case 'stairs': buildStairs(g, color); break;
    case 'fence': buildFence(g, color); break;
    case 'fountain': buildFountain(g, color); break;
    case 'corridor': buildCorridor(g, color); break;
    case 'bridge': buildBridge(g, color); break;
    case 'rock': buildRock(g, color); break;
    default: buildBlock(g, color);
  }
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

export function buildEnvironment(theme) {
  const g = new THREE.Group();
  // 一整块不规则高山
  g.add(buildTerrain(theme));
  return g;
}

// ---------------------------------------------------------------- 渲染基础
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 500);
const world = new THREE.Scene();

const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -95; sun.shadow.camera.right = 95;
sun.shadow.camera.top = 95; sun.shadow.camera.bottom = -95;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 320;
sun.shadow.bias = -0.0006;
world.add(sun);
world.add(sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0);
world.add(hemi);

let envGroup = null;
function applyTheme(sky) {
  const t = THEMES[sky] || THEMES.day;
  world.background = new THREE.Color(t.bg);
  world.fog = new THREE.Fog(t.fog, t.fogNear, t.fogFar);
  if (envGroup) { world.remove(envGroup); disposeGroup(envGroup); envGroup = null; }
  envGroup = buildEnvironment(t);
  world.add(envGroup);
  sun.color.set(t.sun);
  sun.intensity = t.sunInt;
  sun.position.set(t.sunPos[0], t.sunPos[1], t.sunPos[2]);
  hemi.color.set(t.hemiSky);
  hemi.groundColor.set(t.hemiGround);
  hemi.intensity = t.hemiInt;
}

// 樱花雨
const PETAL_COUNT = 900;
let petals = null;
const petalSpeeds = new Float32Array(PETAL_COUNT);
function applyPetals(on) {
  if (on && !petals) {
    const pos = new Float32Array(PETAL_COUNT * 3);
    for (let i = 0; i < PETAL_COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 56;
      pos[i * 3 + 1] = Math.random() * 18;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 62 + 6;
      petalSpeeds[i] = 0.6 + Math.random() * 1.1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: 0xffc3d4, size: 0.17, transparent: true, opacity: 0.92, depthWrite: false });
    petals = new THREE.Points(geo, m);
    petals.frustumCulled = false;
    world.add(petals);
  } else if (!on && petals) {
    world.remove(petals);
    disposeGroup(petals);
    petals = null;
  }
}
function updatePetals(dt, time) {
  if (!petals) return;
  const attr = petals.geometry.attributes.position;
  const arr = attr.array;
  for (let i = 0; i < PETAL_COUNT; i++) {
    arr[i * 3 + 1] -= petalSpeeds[i] * dt;
    arr[i * 3] += Math.sin(time * 0.8 + i) * dt * 0.6 + dt * 0.35;
    arr[i * 3 + 2] += Math.cos(time * 0.6 + i * 1.7) * dt * 0.3;
    if (arr[i * 3 + 1] < 0.05) {
      arr[i * 3 + 1] = 15 + Math.random() * 3;
      arr[i * 3] = (Math.random() - 0.5) * 56;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 62 + 6;
    }
  }
  attr.needsUpdate = true;
}

// ---------------------------------------------------------------- 状态
let sceneData = createDefaultScene();
let mode = 'walk'; // walk | edit
let selectedId = null;
let editKey = '';
let dirty = false;

const objectLayer = new THREE.Group();
world.add(objectLayer);
const groups = new Map();
let selectionBox = null;
const undoStack = [];

const overlay = $('#overlay');
const panel = $('#panel');
const editBtns = ['#btn-save', '#btn-export', '#btn-import'].map((s) => $(s));
const topEditBtn = $('#btn-edit');

function getObj(id) { return sceneData.objects.find((o) => o.id === id) || null; }

function disposeGroup(g) {
  g.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
    }
    if (o.isPoints && o.geometry) o.geometry.dispose();
  });
}

function rebuildObject(obj) {
  const old = groups.get(obj.id);
  if (old) { objectLayer.remove(old); disposeGroup(old); groups.delete(obj.id); }
  const g = buildObject(obj);
  g.userData.objectId = obj.id;
  g.position.set(obj.x, obj.y || 0, obj.z);
  g.rotation.y = (obj.ry || 0) * DEG;
  g.scale.setScalar(obj.scale == null ? 1 : obj.scale);
  objectLayer.add(g);
  groups.set(obj.id, g);
  return g;
}

function applyTransform(obj) {
  const g = groups.get(obj.id);
  if (!g) return;
  g.position.set(obj.x, obj.y || 0, obj.z);
  g.rotation.y = (obj.ry || 0) * DEG;
  g.scale.setScalar(obj.scale == null ? 1 : obj.scale);
}

function rebuildAll() {
  for (const g of groups.values()) { objectLayer.remove(g); disposeGroup(g); }
  groups.clear();
  for (const o of sceneData.objects) rebuildObject(o);
}

// ---------------------------------------------------------------- 选中 / 属性面板
function disposeBox() {
  if (selectionBox) {
    world.remove(selectionBox);
    selectionBox.geometry.dispose();
    selectionBox.material.dispose();
    selectionBox = null;
  }
}

function selectObject(id, opts = {}) {
  selectedId = id || null;
  disposeBox();
  const g = selectedId ? groups.get(selectedId) : null;
  if (g) {
    selectionBox = new THREE.BoxHelper(g, 0xffd54a);
    selectionBox.material.depthTest = false;
    selectionBox.renderOrder = 999;
    world.add(selectionBox);
  }
  renderProps();
  highlightList();
  if (opts.focus && g) {
    const box = new THREE.Box3().setFromObject(g);
    const center = box.getCenter(new THREE.Vector3());
    orbit.target.copy(center);
    applyOrbitCamera();
  }
}

function updateSelectionBox() { if (selectionBox) selectionBox.setFromObject(groups.get(selectedId)); }

function objLabel(o) {
  if (o.name) return o.name;
  const t = TYPES.find((x) => x.type === o.type);
  return t ? t.label : o.type;
}

function renderList() {
  const list = $('#obj-list');
  list.innerHTML = '';
  for (const o of sceneData.objects) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'obj-item' + (o.id === selectedId ? ' active' : '');
    b.dataset.id = o.id;
    b.innerHTML = `<span class="dot" style="background:${o.color || '#999'}"></span>` +
      `<span class="nm">${escapeHtml(objLabel(o))}</span>` +
      `<span class="pos">${round2(o.x)}, ${round2(o.z)}</span>`;
    b.addEventListener('click', () => selectObject(o.id));
    list.appendChild(b);
  }
  $('#obj-count').textContent = `共 ${sceneData.objects.length} 个`;
}

function highlightList() {
  $$('#obj-list .obj-item').forEach((el) => el.classList.toggle('active', el.dataset.id === selectedId));
  const active = $('#obj-list .obj-item.active');
  if (active) active.scrollIntoView({ block: 'nearest' });
}

function updateActiveRow() {
  const el = $('#obj-list .obj-item.active');
  const o = getObj(selectedId);
  if (el && o) {
    el.querySelector('.nm').textContent = objLabel(o);
    el.querySelector('.pos').textContent = `${round2(o.x)}, ${round2(o.z)}`;
  }
}

function setVal(sel, v) { $(sel).value = v; }

function renderProps() {
  const o = selectedId ? getObj(selectedId) : null;
  $('#prop-empty').hidden = !!o;
  $('#prop-box').hidden = !o;
  if (!o) return;
  setVal('#p-name', o.name || '');
  setVal('#p-x', round2(o.x));
  setVal('#p-y', round2(o.y || 0));
  setVal('#p-z', round2(o.z));
  setVal('#p-ry', round2(o.ry || 0));
  setVal('#p-scale', round2(o.scale == null ? 1 : o.scale));
  const t = TYPES.find((x) => x.type === o.type);
  $('#p-color').value = o.color || (t ? t.color : '#ffffff');
}

function renderSceneMeta() {
  $('#s-sky').value = sceneData.sky || 'day';
  $('#s-petals').value = sceneData.petals !== false ? '1' : '0';
  $('#s-title').value = sceneData.title || '';
  document.title = sceneData.title || '回忆里的神社';
  $('#brand-title').textContent = sceneData.title || '回忆里的神社';
}

function renderAllUI() {
  renderSceneMeta();
  renderProps();
  renderList();
  highlightList();
}

// ---------------------------------------------------------------- 撤销 / 脏标记
function pushUndo() {
  undoStack.push(JSON.stringify(sceneData));
  if (undoStack.length > 50) undoStack.shift();
}

function undo() {
  const snap = undoStack.pop();
  if (!snap) { toast('没有可撤销的步骤了'); return; }
  applyScene(JSON.parse(snap), '已撤销上一步');
  dirty = true;
  updateSaveHint();
}

function markDirty() {
  dirty = true;
  $('#btn-save').classList.add('dirty');
  updateSaveHint();
}

function updateSaveHint() {
  const base = store.apiBase();
  const hint = $('#save-hint');
  if (hint) {
    hint.textContent = base
      ? (dirty ? '⚠ 有改动还没保存。点「保存到云端」后，别人刷新页面才能看到。' : '云端已接好：点保存后，所有人刷新页面就能看到新场景。')
      : '还没接云端：现在保存只存在你这台电脑上，别人看不到。按 README 部署 Worker，并在 js/config.js 填上 API_BASE 就能共享。';
  }
}

// ---------------------------------------------------------------- 提示条
let toastTimer = 0;
function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// ---------------------------------------------------------------- 浏览相机（第一人称）
// 从 C 山东边地面进场，面朝西（-Z）往上走
const player = { pos: new THREE.Vector3(C_CENTER.x, 0, 42), yaw: 0, pitch: 0 };
const EYE = 1.7;
const keys = new Set();
let locked = false;

function groundHeightAt(x, z) {
  // 地形高度统一由 terrainHeightAt 算（台地 + 桥面）
  return terrainHeightAt(x, z);
}

function blocked(x, z) {
  // 主殿台基占地（A 山顶，三层神社）
  const hallHalf = HALL_FOOTPRINT * HALL_SCALE / 2 + 0.05;
  if (x > A_CENTER.x - hallHalf && x < A_CENTER.x + hallHalf && z > A_CENTER.z - hallHalf && z < A_CENTER.z + hallHalf) return true;
  // 桥两侧护栏：处在桥跨范围时别走出桥面
  if (z <= BRIDGE.zEast && z >= BRIDGE.zWest && Math.abs(x - BRIDGE.x) > BRIDGE.wid / 2 - 0.35) return true;
  // 走不出场景太远
  if (Math.abs(x) > 82 || z < -82 || z > 82) return true;
  return false;
}

function tryMove(dx, dz) {
  const nx = player.pos.x + dx;
  const nz = player.pos.z + dz;
  if (!blocked(nx, player.pos.z)) player.pos.x = nx;
  if (!blocked(player.pos.x, nz)) player.pos.z = nz;
}

function updateWalk(dt) {
  let f = 0, s = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) s -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) s += 1;
  if (f || s) {
    const len = Math.hypot(f, s);
    f /= len; s /= len;
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 7.5 : 4.2;
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const dx = (-sin * f + cos * s) * speed * dt;
    const dz = (-cos * f - sin * s) * speed * dt;
    tryMove(dx, dz);
  }
  const gy = groundHeightAt(player.pos.x, player.pos.z);
  player.pos.y += (gy - player.pos.y) * Math.min(1, dt * 12);
  camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(player.pitch, player.yaw, 0);
}

// ---------------------------------------------------------------- 编辑相机（环绕）
const orbit = { target: new THREE.Vector3(-2, 10, -18), radius: 125, theta: 0.5, phi: 0.72 };
function applyOrbitCamera() {
  const cp = Math.cos(orbit.phi), sp = Math.sin(orbit.phi);
  camera.position.set(
    orbit.target.x + orbit.radius * cp * Math.sin(orbit.theta),
    orbit.target.y + orbit.radius * sp,
    orbit.target.z + orbit.radius * cp * Math.cos(orbit.theta)
  );
  camera.lookAt(orbit.target);
}

// ---------------------------------------------------------------- 拾取
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const groundHit = new THREE.Vector3();

function setRay(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
}
function pickObject(clientX, clientY) {
  setRay(clientX, clientY);
  const hits = raycaster.intersectObjects(objectLayer.children, true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.objectId) o = o.parent;
    if (o) {
      const obj = getObj(o.userData.objectId);
      if (obj) return obj;
    }
  }
  return null;
}
function rayToGround(clientX, clientY) {
  setRay(clientX, clientY);
  return raycaster.ray.intersectPlane(groundPlane, groundHit) ? groundHit.clone() : null;
}

let drag = null;
function onPointerDown(e) {
  if (mode !== 'edit') return;
  canvas.setPointerCapture?.(e.pointerId);
  if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
    drag = { type: 'pan', x: e.clientX, y: e.clientY, target: orbit.target.clone() };
    return;
  }
  if (e.button !== 0) return;
  const hit = pickObject(e.clientX, e.clientY);
  if (hit) {
    pushUndo();
    selectObject(hit.id);
    const g = rayToGround(e.clientX, e.clientY);
    drag = g
      ? { type: 'move', id: hit.id, sx: e.clientX, sy: e.clientY, start: g, orig: { x: hit.x, z: hit.z }, moved: false }
      : { type: 'orbit', x: e.clientX, y: e.clientY, theta: orbit.theta, phi: orbit.phi };
  } else {
    selectObject(null);
    drag = { type: 'orbit', x: e.clientX, y: e.clientY, theta: orbit.theta, phi: orbit.phi };
  }
}
function onPointerMove(e) {
  if (mode !== 'edit' || !drag) return;
  if (drag.type === 'orbit') {
    orbit.theta = drag.theta - (e.clientX - drag.x) * 0.006;
    orbit.phi = clamp(drag.phi + (e.clientY - drag.y) * 0.005, 0.08, 1.45);
  } else if (drag.type === 'pan') {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const k = orbit.radius * 0.0015;
    orbit.target.copy(drag.target)
      .addScaledVector(right, -(e.clientX - drag.x) * k)
      .addScaledVector(up, (e.clientY - drag.y) * k);
  } else if (drag.type === 'move') {
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
    drag.moved = true;
    const o = getObj(drag.id);
    const p = rayToGround(e.clientX, e.clientY);
    if (!o || !p) return;
    o.x = round2(drag.orig.x + (p.x - drag.start.x));
    o.z = round2(drag.orig.z + (p.z - drag.start.z));
    applyTransform(o);
    updateSelectionBox();
    renderProps();
    updateActiveRow();
    markDirty();
  }
}
function onPointerUp() { drag = null; }

function onWheel(e) {
  if (mode !== 'edit') return;
  e.preventDefault();
  orbit.radius = clamp(orbit.radius * (1 + Math.sign(e.deltaY) * 0.09), 5, 95);
}

// ---------------------------------------------------------------- 模式切换
function enterWalk() {
  if (mode !== 'walk' || document.pointerLockElement === canvas) return;
  overlay.classList.add('hidden');
  try { canvas.requestPointerLock(); } catch (_) { /* 忽略 */ }
  // 浏览器要求用户手势；不用 await（部分浏览器返回 Promise）
}

function setMode(next) {
  mode = next;
  if (next === 'edit') {
    if (document.pointerLockElement) document.exitPointerLock();
    overlay.classList.add('hidden');
    panel.hidden = false;
    editBtns.forEach((b) => { b.hidden = false; });
    topEditBtn.textContent = '退出编辑';
    document.body.classList.add('editing');
    $('#walk-hint').hidden = true;
    applyOrbitCamera();
    renderAllUI();
    if (selectionBox) selectionBox.visible = true;
    updateSaveHint();
  } else {
    panel.hidden = true;
    editBtns.forEach((b) => { b.hidden = true; });
    topEditBtn.textContent = '编辑场景';
    document.body.classList.remove('editing');
    disposeBox();
    overlay.classList.remove('hidden');
    camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(player.pitch, player.yaw, 0);
  }
}

async function requestEnterEdit() {
  if (store.apiBase()) {
    if (!editKey) {
      const k = prompt('请输入编辑口令：');
      if (k === null) return;
      const trimmed = k.trim();
      if (!trimmed) { toast('口令不能是空的'); return; }
      const res = await store.checkKey(trimmed);
      if (!res.ok) { toast('进不去：' + (res.error || '口令不对')); return; }
      editKey = trimmed;
      store.setKey(trimmed);
    }
    setMode('edit');
    toast('已进入编辑模式。调好后别忘了点「保存到云端」');
  } else {
    setMode('edit');
    toast('已进入编辑模式（还没接云端，改动只存在本机）', 3200);
  }
  dirty = false;
  $('#btn-save').classList.remove('dirty');
  updateSaveHint();
}

// ---------------------------------------------------------------- 增删改
function newId(prefix) {
  let id = `${prefix}-${Date.now().toString(36)}`;
  let k = 1;
  while (getObj(id)) id = `${prefix}-${Date.now().toString(36)}-${k++}`;
  return id;
}

function addObject(type) {
  const t = TYPES.find((x) => x.type === type);
  if (!t) return;
  pushUndo();
  const x = round2(clamp(orbit.target.x, -13, 13));
  const z = round2(clamp(orbit.target.z, -12, 30));
  const o = { id: newId(type), type, x, y: 0, z, ry: 0, scale: 1, color: t.color, name: '' };
  sceneData.objects.push(o);
  rebuildObject(o);
  renderList();
  selectObject(o.id);
  markDirty();
  toast(`加了一个${t.label}，拖它挪位置`);
}

function deleteSelected() {
  const o = getObj(selectedId);
  if (!o) return;
  pushUndo();
  sceneData.objects = sceneData.objects.filter((x) => x.id !== o.id);
  const g = groups.get(o.id);
  if (g) { objectLayer.remove(g); disposeGroup(g); groups.delete(o.id); }
  selectObject(null);
  renderList();
  markDirty();
}

function duplicateSelected() {
  const o = getObj(selectedId);
  if (!o) return;
  pushUndo();
  const copy = Object.assign({}, o, { id: newId(o.type), x: round2(o.x + 1.5), z: round2(o.z + 1.5) });
  sceneData.objects.push(copy);
  rebuildObject(copy);
  renderList();
  selectObject(copy.id);
  markDirty();
}

// ---------------------------------------------------------------- 场景装载
function applyScene(newData, toastMsg) {
  sceneData = normalizeScene(newData);
  applyTheme(sceneData.sky);
  applyPetals(sceneData.petals !== false);
  rebuildAll();
  selectedId = null;
  disposeBox();
  renderAllUI();
  if (toastMsg) toast(toastMsg);
  updateSaveHint();
}

// ---------------------------------------------------------------- 保存 / 导入导出
async function saveScene() {
  if (mode !== 'edit') return;
  if (!isValidScene(sceneData)) { toast('场景数据不对劲，先别保存'); return; }
  const base = store.apiBase();
  if (base) {
    if (!editKey) { toast('需要编辑口令'); return; }
    try {
      const r = await store.saveRemote(sceneData, editKey);
      if (r.ok) {
        store.saveLocal(sceneData);
        dirty = false;
        $('#btn-save').classList.remove('dirty');
        updateSaveHint();
        toast('已保存到云端，别人刷新就能看到啦');
      } else if (r.status === 401) toast('口令不对，云端没让存');
      else toast('云端出错了：' + (r.error || `HTTP ${r.status}`));
    } catch (e) {
      toast('连不上云端：' + (e.message || '网络错误'));
    }
  } else {
    store.saveLocal(sceneData);
    dirty = false;
    $('#btn-save').classList.remove('dirty');
    updateSaveHint();
    toast('已保存到本机。还没接云端，别人看不到', 3200);
  }
}

function exportScene() {
  const blob = new Blob([JSON.stringify(sceneData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  a.href = URL.createObjectURL(blob);
  a.download = `神社场景-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('已导出场景文件');
}

function importFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!isValidScene(data)) { toast('这个文件不是神社场景（或格式不对）'); return; }
      pushUndo();
      applyScene(data, '已导入场景');
      dirty = true;
      updateSaveHint();
    } catch (_) {
      toast('文件读不了，不是合法的 JSON');
    }
  };
  reader.onerror = () => toast('文件读取失败');
  reader.readAsText(file);
}

// ---------------------------------------------------------------- 提示条
function setupUI() {
  // 覆盖层
  $('#btn-start').addEventListener('click', enterWalk);
  overlay.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    enterWalk();
  });
  $('#btn-edit-overlay').addEventListener('click', (e) => { e.stopPropagation(); requestEnterEdit(); });

  // 顶栏
  topEditBtn.addEventListener('click', () => {
    if (mode === 'edit') {
      if (dirty && !confirm('有改动还没保存到云端，确定退出编辑？')) return;
      setMode('walk');
    } else {
      requestEnterEdit();
    }
  });
  $('#btn-save').addEventListener('click', saveScene);
  $('#btn-export').addEventListener('click', exportScene);
  $('#btn-import').addEventListener('click', () => $('#file-import').click());
  $('#file-import').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importFile(f);
    e.target.value = '';
  });
  $('#btn-help').addEventListener('click', () => { $('#help-modal').hidden = false; });
  $('#help-modal').addEventListener('click', (e) => {
    if (e.target.id === 'help-modal' || e.target.closest('.close-help')) $('#help-modal').hidden = true;
  });

  // 面板
  $('#btn-exit-edit').addEventListener('click', () => topEditBtn.click());
  $('#btn-undo').addEventListener('click', undo);

  // 场景设置
  $('#s-sky').addEventListener('change', (e) => {
    pushUndo();
    sceneData.sky = e.target.value === 'dusk' ? 'dusk' : 'day';
    applyTheme(sceneData.sky);
    markDirty();
  });
  $('#s-petals').addEventListener('change', (e) => {
    pushUndo();
    sceneData.petals = e.target.value === '1';
    applyPetals(sceneData.petals);
    markDirty();
  });
  $('#s-title').addEventListener('focus', pushUndo);
  $('#s-title').addEventListener('input', (e) => {
    sceneData.title = e.target.value.slice(0, 40);
    document.title = sceneData.title || '回忆里的神社';
    $('#brand-title').textContent = sceneData.title || '回忆里的神社';
    markDirty();
  });

  // 添加面板
  const palette = $('#palette');
  palette.innerHTML = '';
  for (const t of TYPES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'palette-item';
    b.dataset.type = t.type;
    b.innerHTML = `<span class="dot" style="background:${t.color}"></span>${t.label}`;
    b.addEventListener('click', () => addObject(t.type));
    palette.appendChild(b);
  }

  // 属性输入
  const bindNum = (sel, apply) => {
    const el = $(sel);
    el.addEventListener('focus', pushUndo);
    el.addEventListener('input', () => {
      const o = getObj(selectedId);
      if (!o) return;
      const v = parseFloat(el.value);
      if (!Number.isFinite(v)) return;
      apply(o, v);
      applyTransform(o);
      updateSelectionBox();
      updateActiveRow();
      markDirty();
    });
    el.addEventListener('blur', () => { renderProps(); });
  };
  bindNum('#p-x', (o, v) => { o.x = round2(clamp(v, -60, 60)); });
  bindNum('#p-y', (o, v) => { o.y = round2(clamp(v, -10, 30)); });
  bindNum('#p-z', (o, v) => { o.z = round2(clamp(v, -60, 70)); });
  bindNum('#p-ry', (o, v) => { o.ry = round2(v); });
  bindNum('#p-scale', (o, v) => { o.scale = round2(clamp(v, 0.1, 30)); });

  const nameEl = $('#p-name');
  nameEl.addEventListener('focus', pushUndo);
  nameEl.addEventListener('input', () => {
    const o = getObj(selectedId);
    if (!o) return;
    o.name = nameEl.value.slice(0, 30);
    updateActiveRow();
    markDirty();
  });

  const colorEl = $('#p-color');
  colorEl.addEventListener('focus', pushUndo);
  colorEl.addEventListener('input', () => {
    const o = getObj(selectedId);
    if (!o) return;
    o.color = colorEl.value;
    rebuildObject(o);
    selectObject(selectedId);
    renderList();
    highlightList();
    renderProps();
    markDirty();
  });

  $('#btn-dup').addEventListener('click', duplicateSelected);
  $('#btn-del').addEventListener('click', deleteSelected);
  $('#btn-focus').addEventListener('click', () => selectObject(selectedId, { focus: true }));

  // 面板保存 / 导入导出
  $('#btn-save2').addEventListener('click', saveScene);
  $('#btn-export2').addEventListener('click', exportScene);
  $('#btn-import2').addEventListener('click', () => $('#file-import').click());
  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('恢复成最初的神社？当前没保存的改动会丢掉。')) return;
    pushUndo();
    applyScene(createDefaultScene(), '已恢复成默认神社');
    dirty = true;
    updateSaveHint();
  });

  // 画布指针
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => { if (mode === 'edit') e.preventDefault(); });

  // 指针锁定
  canvas.addEventListener('click', () => {
    if (mode === 'walk' && !document.pointerLockElement) enterWalk();
  });
  document.addEventListener('pointerlockchange', () => {
    locked = !!document.pointerLockElement;
    if (mode === 'walk') {
      if (locked) overlay.classList.add('hidden');
      else overlay.classList.remove('hidden');
    }
  });
  document.addEventListener('mousemove', (e) => {
    if (!locked || mode !== 'walk') return;
    player.yaw -= e.movementX * 0.0022;
    player.pitch = clamp(player.pitch - e.movementY * 0.0022, -1.45, 1.45);
  });

  // 键盘
  const isTyping = (e) => {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  };
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    keys.add(e.code);
    if (mode === 'edit') {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); }
      if ((e.code === 'Delete' || e.code === 'Backspace') && selectedId) { e.preventDefault(); deleteSelected(); }
      if (e.code === 'Escape') { /* 交给浏览器 */ }
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // 窗口尺寸
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

// ---------------------------------------------------------------- 加载与启动
async function init() {
  applyTheme(sceneData.sky);
  applyPetals(sceneData.petals !== false);
  rebuildAll();
  camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
  setupUI();
  renderAllUI();
  updateSaveHint();

  const params = new URLSearchParams(location.search);
  // 自检/截图模式不依赖云端数据，先跑它们，别被网络卡住
  if (params.has('selftest')) {
    runSelfTest();
    return;
  }
  if (params.has('shot')) {
    const view = params.get('shot');
    // 用本地默认场景截图，避免云端数据影响截图效果
    applyScene(createDefaultScene());
    if (view === 'edit') setMode('edit');
    if (params.has('clean')) { overlay.classList.add('hidden'); $('#walk-hint').hidden = true; }
    if (view === 'top') {
      setMode('edit');
      overlay.classList.add('hidden');
      if (panel) panel.hidden = true;
      orbit.theta = 0.0; orbit.phi = 1.35; orbit.radius = 160; orbit.target.set(-2, 6, -18);
      applyOrbitCamera();
    }
    if (view === 'hall') {
      overlay.classList.add('hidden');
      orbit.theta = 0.22; orbit.phi = 0.38; orbit.radius = 48; orbit.target.set(A_CENTER.x, 35, A_CENTER.z);
      applyOrbitCamera();
    }
    if (view === 'front') {
      overlay.classList.add('hidden');
      $('#walk-hint').hidden = true;
      const fy = terrainHeightAt(C_CENTER.x, 48) + 2.6;
      camera.position.set(C_CENTER.x, fy, 48);
      camera.lookAt(C_CENTER.x, 15, C_CENTER.z);
    }
    if (view === 'grove') {
      overlay.classList.add('hidden');
      if (panel) panel.hidden = true;
      orbit.theta = 0.28; orbit.phi = 0.72; orbit.radius = 55; orbit.target.set(B_CENTER.x, 25, B_CENTER.z);
      applyOrbitCamera();
    }
    if (view === 'bridge') {
      overlay.classList.add('hidden');
      if (panel) panel.hidden = true;
      orbit.theta = 1.38; orbit.phi = 0.22; orbit.radius = 78; orbit.target.set(BRIDGE.x, BRIDGE.yBase + 4, BRIDGE.z);
      applyOrbitCamera();
    }
    if (view === 'overview') {
      overlay.classList.add('hidden');
      $('#walk-hint').hidden = true;
      if (panel) panel.hidden = true;
      orbit.theta = 0.52; orbit.phi = 0.78; orbit.radius = 148; orbit.target.set(-2, 12, -18);
      applyOrbitCamera();
    }
    const g = renderer;
    g.render(world, camera);
    g.render(world, camera);
    window.__shotDone = true;
    return;
  }

  let loadedRemote = false;
  try {
    const remote = await store.loadRemoteScene();
    if (remote && isValidScene(remote.scene)) {
      applyScene(remote.scene);
      loadedRemote = true;
      toast('已载入云端的最新场景');
    }
  } catch (e) {
    console.warn('云端读取失败', e);
  }
  if (!loadedRemote) {
    try {
      const local = store.loadLocal();
      if (local && isValidScene(local)) {
        applyScene(local);
        toast('已载入上次保存在本机的场景');
      }
    } catch (_) { /* ignore */ }
  }
  editKey = store.getKey() || '';

  animate();
}

// ---------------------------------------------------------------- 自检
function runSelfTest() {
  const results = [];
  const ok = (name, cond, extra = '') => results.push({ name, pass: !!cond, extra });
  try {
    // 1. 默认数据
    ok('默认场景有效', isValidScene(DEFAULT_SCENE), `${DEFAULT_SCENE.objects.length} 个物件`);
    const ids = new Set(DEFAULT_SCENE.objects.map((o) => o.id));
    ok('物件 id 唯一', ids.size === DEFAULT_SCENE.objects.length);

    // 1.5 布局规则：只要 A/B/C 三座山；A 比 B 略高、C 比 B 略低；A、B 不相连桥下悬空
    ok('只保留 A / B / C 三座山', HILLS.length === 3);
    ok('A 比 B 略高、C 比 B 略低', HILLS[1][2] > HILLS[0][2] && HILLS[2][2] < HILLS[0][2], `A${HILLS[1][2]} / B${HILLS[0][2]} / C${HILLS[2][2]}`);
    const underBridge = baseTerrainHeightAt(BRIDGE.x, BRIDGE.z);
    ok('A、B 两山不相连（桥下悬空）', underBridge < 0.5, `桥中点下方地形高 ${underBridge.toFixed(2)}，桥面高 ${bridgeSurfaceWorld(0.5).toFixed(2)}`);
    const areaRatio = (HALL_FOOTPRINT * HALL_SCALE) ** 2 / (Math.PI * A_SUMMIT_RADIUS * A_SUMMIT_RADIUS);
    ok('神社一楼占地 ≥ A 山顶 60%', areaRatio >= 0.6, `约 ${(areaRatio * 100).toFixed(1)}%`);
    const hallProbe = buildObject({ id: 'probe', type: 'hall', x: 0, y: 0, z: 0, ry: 0, scale: 1, color: '#c8392f' });
    ok('神社是三层楼阁', hallProbe.userData.tiers === 3, `层数 ${hallProbe.userData.tiers}`);

    // 2. 每种类型都能搭出来
    let totalMeshes = 0;
    let bad = '';
    for (const t of TYPES) {
      const g = buildObject({ id: 't', type: t.type, x: 0, y: 0, z: 0, ry: 0, scale: 1, color: t.color });
      let meshes = 0;
      g.traverse((m) => { if (m.isMesh) meshes++; });
      totalMeshes += meshes;
      if (meshes === 0) bad += t.type + ' ';
    }
    ok(`${TYPES.length} 种物件都能搭出来`, bad === '', `共 ${totalMeshes} 个方块`);

    // 3. 全部默认物件都在场景里
    let sceneMeshes = 0;
    for (const o of sceneData.objects) {
      const g = groups.get(o.id);
      if (g) g.traverse((m) => { if (m.isMesh) sceneMeshes++; });
    }
    ok('默认物件已全部挂到场景', sceneMeshes > 200, `${sceneMeshes} 个网格`);

    // 4. 变换生效
    const torii = getObj('torii-1') || sceneData.objects[0];
    const g0 = groups.get(torii.id);
    const oldX = torii.x;
    torii.x = 123;
    applyTransform(torii);
    ok('位置修改生效', g0.position.x === 123);
    torii.x = oldX;
    applyTransform(torii);

    // 5. 选中 + 属性面板
    selectObject(torii.id);
    ok('选中后有高亮框', !!selectionBox);
    ok('属性面板显示正确', !$('#prop-box').hidden && Number($('#p-x').value) === round2(oldX));
    selectObject(null);
    ok('取消选中后高亮框消失', !selectionBox);

    // 6. 编辑器输入联动
    selectObject(torii.id);
    const xEl = $('#p-x');
    xEl.value = '7.5';
    xEl.dispatchEvent(new Event('input', { bubbles: true }));
    ok('改 X 输入框能移动物件', torii.x === 7.5 && groups.get(torii.id).position.x === 7.5);
    torii.x = oldX;
    applyTransform(torii);
    xEl.value = String(round2(oldX));
    selectObject(null);

    // 7. 场景元数据
    const skyEl = $('#s-sky');
    skyEl.value = 'dusk';
    skyEl.dispatchEvent(new Event('change', { bubbles: true }));
    ok('切换黄昏天空', sceneData.sky === 'dusk' && world.background.getHexString() === new THREE.Color(THEMES.dusk.bg).getHexString());
    skyEl.value = 'day';
    skyEl.dispatchEvent(new Event('change', { bubbles: true }));

    // 8. 拾取：把主殿中心投到屏幕上再点（相机对准它，避免被别的东西挡住）
    const pickTarget = sceneData.objects.find((o) => o.type === 'hall') || torii;
    const tbox = new THREE.Box3().setFromObject(groups.get(pickTarget.id));
    const tcenter = tbox.getCenter(new THREE.Vector3());
    orbit.target.copy(tcenter);
    orbit.radius = 42;
    orbit.theta = 0.3;
    orbit.phi = 0.35;
    applyOrbitCamera();
    camera.updateMatrixWorld();
    world.updateMatrixWorld(true);
    const tp = tcenter.clone().project(camera);
    const trect = canvas.getBoundingClientRect();
    const tsx = trect.left + (tp.x + 1) / 2 * trect.width;
    const tsy = trect.top + (1 - tp.y) / 2 * trect.height;
    const picked = pickObject(tsx, tsy);
    ok('鼠标拾取能点中物件', !!picked, picked ? `点中 ${picked.id}` : '没点中');

    // 9. 樱花雨
    ok('樱花雨粒子存在', !!petals && petals.geometry.attributes.position.count === PETAL_COUNT);

    // 10. 导出 / 导入往返
    const json = JSON.stringify(normalizeScene(sceneData));
    const back = normalizeScene(JSON.parse(json));
    ok('导出再导入数据一致', JSON.stringify(back) === json);

    // 11. 本机保存往返（测完清掉）
    const keyBefore = localStorage.getItem('shrine3d.scene.local');
    store.saveLocal(sceneData);
    const got = store.loadLocal();
    ok('本机保存能读回来', !!got && JSON.stringify(normalizeScene(got)) === json);
    if (keyBefore == null) localStorage.removeItem('shrine3d.scene.local');
    else localStorage.setItem('shrine3d.scene.local', keyBefore);

    // 12. 校验器
    ok('校验器会拒绝垃圾数据', !isValidScene({ version: 1, objects: [{ id: 1 }] }));

    // 13. 撤销
    const before = sceneData.objects.length;
    addObject('block');
    const afterAdd = sceneData.objects.length;
    undo();
    ok('撤销能退回添加前', sceneData.objects.length === before && afterAdd === before + 1);
  } catch (e) {
    ok('自检过程异常', false, String(e && e.stack || e));
  }
  const pass = results.every((r) => r.pass);
  const pre = document.createElement('pre');
  pre.id = 'selftest';
  pre.textContent = JSON.stringify({ pass, total: results.length, failed: results.filter((r) => !r.pass).length, results }, null, 2);
  document.body.appendChild(pre);
  document.title = pass ? 'SELFTEST OK' : 'SELFTEST FAIL';
  // 调试钩子
  window.__shrine = { sceneData, world, groups, camera, buildObject, TYPES, pickObject, getSelftest: () => results };
}

// ---------------------------------------------------------------- 动画循环
const clock = new THREE.Clock();
let elapsed = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  if (mode === 'edit') applyOrbitCamera();
  else updateWalk(dt);
  updatePetals(dt, elapsed);
  renderer.render(world, camera);
}

init();
