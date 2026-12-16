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
  { type: 'block', label: '方块', color: '#8fbf6b' },
  { type: 'rock', label: '石头', color: '#8f8b84' }
];

export const SCENE_VERSION = 1;

export function createDefaultScene() {
  const objs = [];
  let n = 0;
  const add = (o) => { n += 1; objs.push(Object.assign({ y: 0, ry: 0, scale: 1, name: '' }, o, { id: `${o.type}-${n}` })); };
  // 鸟居：门口一座，院内一座
  add({ type: 'torii', x: 0, z: 27, scale: 1.12, color: '#c8392f' });
  add({ type: 'torii', x: 0, z: 15.5, scale: 0.88, color: '#c8392f' });
  // 主殿
  add({ type: 'hall', x: 0, z: -8.2, scale: 1, color: '#c8392f' });
  // 石灯笼：参道两侧
  for (const z of [21, 8.5]) for (const x of [-4.6, 4.6]) add({ type: 'lantern', x, z, color: '#9b958a' });
  // 石板路
  for (let z = 30; z >= 0; z -= 3) add({ type: 'path', x: 0, z, y: 0.02, color: '#b8b2a6' });
  add({ type: 'path', x: 0, z: -2.8, y: 0.02, color: '#b8b2a6' });
  // 石阶
  add({ type: 'stairs', x: 0, z: -5.5, color: '#a9a397' });
  // 樱花树
  const trees = [[-10.5, 24, 1.1], [11, 25.5, 1.0], [-12, 14, 1.05], [11.5, 12, 0.95], [-11, 2, 1.0], [12, 0, 1.1], [-8, -11.5, 0.9], [8.5, -12, 0.95]];
  trees.forEach(([x, z, scale], i) => add({ type: 'sakura', x, z, scale, ry: i * 47, color: i % 2 ? '#ffb3c6' : '#ffc4d6' }));
  // 木围栏：两侧 + 后侧
  for (let z = 26; z >= -10; z -= 4) for (const x of [-15, 15]) add({ type: 'fence', x, z, ry: 90, color: '#8a6240' });
  for (let x = -12; x <= 12; x += 4) add({ type: 'fence', x, z: -13, color: '#8a6240' });
  // 石头点缀
  add({ type: 'rock', x: 9.5, z: 19, scale: 0.9, color: '#8f8b84' });
  add({ type: 'rock', x: -13.5, z: 7, scale: 1.1, color: '#8f8b84' });
  return {
    version: SCENE_VERSION,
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
    bg: 0x8ec9f0, fog: 0xbfdff2, fogNear: 50, fogFar: 150,
    grass: 0x7fa650, yard: 0xcfc6b5, hill: 0x6f9150,
    sun: 0xfff2d8, sunInt: 2.1, hemiSky: 0xcfe8ff, hemiGround: 0x5f6f45, hemiInt: 0.95,
    sunPos: [35, 55, 25]
  },
  dusk: {
    bg: 0xeda27a, fog: 0xf0b08a, fogNear: 40, fogFar: 130,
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

  // 台基
  addBox(g, 8.8, 0.16, 5.8, stoneLight, 0, 0.08, 0);
  addBox(g, 8.4, 0.6, 5.4, stone, 0, 0.3, 0);
  // 木地板
  addBox(g, 7.6, 0.2, 4.6, wood, 0, 0.7, 0);
  const fy = 0.8;
  // 墙
  addBox(g, 6.2, 2.9, 0.22, white, 0, fy + 1.45, -1.8);
  for (const s of [-1, 1]) {
    addBox(g, 0.22, 2.9, 3.6, white, s * 3.1, fy + 1.45, 0);
    addBox(g, 1.95, 2.9, 0.16, white, s * 2.05, fy + 1.45, 1.78);
  }
  // 朱红柱
  for (const x of [-3.1, -1.08, 1.08, 3.1]) for (const z of [-1.82, 1.82]) addCyl(g, 0.17, 0.19, 2.9, c, x, fy + 1.45, z, 10);
  // 额枋
  addBox(g, 6.7, 0.24, 0.3, c, 0, fy + 3.0, 1.82);
  addBox(g, 6.7, 0.24, 0.3, c, 0, fy + 3.0, -1.82);
  // 格子门
  addBox(g, 1.9, 2.35, 0.1, dark, 0, fy + 1.18, 1.66);
  for (const x of [-0.64, -0.22, 0.22, 0.64]) addBox(g, 0.06, 2.3, 0.06, c, x, fy + 1.2, 1.72);
  for (const y of [0.5, 1.2, 1.9]) addBox(g, 1.86, 0.06, 0.06, c, 0, fy + y, 1.72);
  // 匾额
  addBox(g, 0.95, 0.5, 0.1, gold, 0, fy + 2.52, 1.9);
  // 屋顶
  const eaveY = fy + 2.95;
  const rise = 1.55, half = 2.7;
  const theta = Math.atan2(rise, half);
  const slopeLen = Math.hypot(rise, half) + 0.1;
  for (const s of [-1, 1]) {
    addBox(g, 8.1, 0.22, slopeLen, roof, 0, eaveY + rise / 2, s * half / 2, { rx: s * theta });
  }
  addBox(g, 8.5, 0.3, 0.4, roofDark, 0, eaveY + rise + 0.12, 0);
  // 山墙三角
  const tri = new THREE.Shape();
  tri.moveTo(-half, 0); tri.lineTo(half, 0); tri.lineTo(0, rise);
  const triGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.24, bevelEnabled: false });
  triGeo.translate(0, 0, -0.12);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(triGeo.clone(), mat(white));
    m.position.set(s * 3.1, eaveY, 0);
    m.rotation.y = Math.PI / 2;
    g.add(m);
  }
  triGeo.dispose();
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
    case 'rock': buildRock(g, color); break;
    default: buildBlock(g, color);
  }
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}

export function buildEnvironment(theme) {
  const g = new THREE.Group();
  // 草地
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), new THREE.MeshLambertMaterial({ color: theme.grass }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  g.add(ground);
  // 院内砂石地
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(26, 46), new THREE.MeshLambertMaterial({ color: theme.yard }));
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(0, 0.005, 9);
  yard.receiveShadow = true;
  g.add(yard);
  // 远处山丘
  const hills = [[-52, -46, 26], [48, -52, 30], [-58, 20, 22], [56, 24, 24], [0, -70, 34], [-40, 55, 18], [42, 60, 20]];
  for (const [x, z, r] of hills) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshLambertMaterial({ color: theme.hill, flatShading: true }));
    m.position.set(x, -r * 0.45, z);
    m.scale.y = 0.9;
    g.add(m);
  }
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
sun.shadow.camera.left = -42; sun.shadow.camera.right = 42;
sun.shadow.camera.top = 42; sun.shadow.camera.bottom = -42;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 180;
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
const player = { pos: new THREE.Vector3(0, 0, 33), yaw: 0, pitch: 0 };
const EYE = 1.7;
const keys = new Set();
let locked = false;

function groundHeightAt(x, z) {
  if (x > -4.4 && x < 4.4 && z > -11.0 && z < -5.5) return 0.6;
  if (x > -1.9 && x < 1.9 && z <= -4.15 && z >= -5.55) {
    return clamp((-4.15 - z) / 1.35, 0, 1) * 0.6;
  }
  return 0;
}

function blocked(x, z) {
  if (x > -3.5 && x < 3.5 && z > -10.4 && z < -6.0) return true;
  if (Math.abs(x) > 14.6 || z < -12.7 || z > 60) return true;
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
const orbit = { target: new THREE.Vector3(0, 1.5, -2), radius: 38, theta: 0.42, phi: 0.62 };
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

  // 自检模式
  const params = new URLSearchParams(location.search);
  if (params.has('shot')) {
    // 截图模式：不跑动画循环，只渲染一两帧，方便无头浏览器截图
    const view = params.get('shot');
    if (view === 'edit') setMode('edit');
    if (params.has('clean')) { overlay.classList.add('hidden'); $('#walk-hint').hidden = true; }
    if (view === 'top') {
      setMode('edit');
      overlay.classList.add('hidden');
      orbit.theta = 0.0; orbit.phi = 1.05; orbit.radius = 46; orbit.target.set(0, 0, 2);
    }
    if (view === 'hall') {
      overlay.classList.add('hidden');
      orbit.theta = 0.15; orbit.phi = 0.42; orbit.radius = 18; orbit.target.set(0, 2.2, -8);
      applyOrbitCamera();
    }
    if (view === 'front') {
      overlay.classList.add('hidden');
      $('#walk-hint').hidden = true;
      camera.position.set(0, 2.6, 32);
      camera.lookAt(0, 3.2, 0);
    }
    if (view === 'grove') {
      overlay.classList.add('hidden');
      orbit.theta = -0.9; orbit.phi = 0.55; orbit.radius = 30; orbit.target.set(0, 2, 8);
      applyOrbitCamera();
    }
    const g = renderer;
    g.render(world, camera);
    g.render(world, camera);
    window.__shotDone = true;
    return;
  }
  if (params.has('selftest')) {
    runSelfTest();
    return; // 自检不跑动画循环，方便无头浏览器 dump 完就退出
  }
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
    ok('9 种物件都能搭出来', bad === '', `共 ${totalMeshes} 个方块`);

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

    // 8. 拾取：把鸟居中心投到屏幕上再点
    applyOrbitCamera();
    camera.updateMatrixWorld();
    const box = new THREE.Box3().setFromObject(groups.get(torii.id));
    const c = box.getCenter(new THREE.Vector3());
    const p = c.clone().project(camera);
    const rect = canvas.getBoundingClientRect();
    const sx = rect.left + (p.x + 1) / 2 * rect.width;
    const sy = rect.top + (1 - p.y) / 2 * rect.height;
    const picked = pickObject(sx, sy);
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
