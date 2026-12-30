/**
 * models3d.js — процедурные low-poly модели героев, монстров Хаоса, боссов и призывов.
 * Чистые фабрики: THREE передаётся аргументом (можно проверять в Node без WebGL).
 * Материалы создаются свои для каждого экземпляра (безопасная красная вспышка урона),
 * геометрии кэшируются общие (помечены userData.sharedGeo, освобождаются один раз в World3D.dispose).
 */

const GEO_CACHE = new Map();
const K = (n) => Math.round(n * 1000) / 1000;

export function sharedGeometries() {
  return GEO_CACHE;
}

function geo(key, make) {
  let g = GEO_CACHE.get(key);
  if (!g) {
    g = make();
    g.userData.sharedGeo = true;
    GEO_CACHE.set(key, g);
  }
  return g;
}

const G = {
  box: (T, w, h, d) => geo(`b:${K(w)},${K(h)},${K(d)}`, () => new T.BoxGeometry(w, h, d)),
  cyl: (T, rt, rb, h, s = 8, open = false) =>
    geo(`c:${K(rt)},${K(rb)},${K(h)},${s},${open}`, () => new T.CylinderGeometry(rt, rb, h, s, 1, open)),
  cone: (T, r, h, s = 7) => geo(`k:${K(r)},${K(h)},${s}`, () => new T.ConeGeometry(r, h, s)),
  sph: (T, r, w = 8, h = 6) => geo(`s:${K(r)},${w},${h}`, () => new T.SphereGeometry(r, w, h)),
  dome: (T, r, w = 8, h = 5, t = 0.62) =>
    geo(`dm:${K(r)},${w},${h},${t}`, () => new T.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, Math.PI * t)),
  ico: (T, r, d = 0) => geo(`i:${K(r)},${d}`, () => new T.IcosahedronGeometry(r, d)),
  dodec: (T, r) => geo(`d:${K(r)}`, () => new T.DodecahedronGeometry(r)),
  oct: (T, r) => geo(`o:${K(r)}`, () => new T.OctahedronGeometry(r)),
  torus: (T, r, tube, s = 6, ts = 16, arc = Math.PI * 2) =>
    geo(`t:${K(r)},${K(tube)},${s},${ts},${K(arc)}`, () => new T.TorusGeometry(r, tube, s, ts, arc)),
  ring: (T, a, b, s = 32) => geo(`r:${K(a)},${K(b)},${s}`, () => new T.RingGeometry(a, b, s)),
  plane: (T, w, h) => geo(`p:${K(w)},${K(h)}`, () => new T.PlaneGeometry(w, h)),
  extrude: (T, key, draw, depth = 0.04, curveSegments = 6) =>
    geo(`e:${key}:${K(depth)}`, () => {
      const sh = new T.Shape();
      draw(sh);
      const g = new T.ExtrudeGeometry(sh, {
        depth, bevelEnabled: true, bevelThickness: depth * 0.18, bevelSize: depth * 0.18,
        bevelSegments: 1, curveSegments,
      });
      g.translate(0, 0, -depth / 2);
      return g;
    }),
  tube: (T, key, pts, radius, seg = 10, rad = 6) =>
    geo(`tb:${key}:${K(radius)}:${seg}:${rad}`, () => {
      const v = pts.map((p) => new T.Vector3(p[0], p[1], p[2]));
      return new T.TubeGeometry(new T.CatmullRomCurve3(v), seg, radius, rad, false);
    }),
};

export const SCHOOL_COLORS = {
  fire: 0xff6a1a,
  dark: 0x9b30ff,
  life: 0x3dff88,
  beast: 0x6fd14a,
  light: 0xffd84a,
  greenskin: 0x8aff2a,
  chaos: 0xd833ff,
  ice: 0x66d9ff,
};

const DEFAULT_SUB = {
  human: 'empire', dwarf: 'redbeard', vampire: 'thirst', elf: 'wood', greenskin: 'green_ork',
};

function makeMat(T, list, opts) {
  const m = new T.MeshStandardMaterial({
    color: opts.color ?? 0xffffff,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.05,
    flatShading: true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? (opts.emissive ? 1 : 1),
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? T.FrontSide,
  });
  m.userData.baseEmissive = m.emissive.getHex();
  m.userData.baseEmissiveIntensity = m.emissiveIntensity;
  list.push(m);
  return m;
}

function mesh(T, parent, g, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new T.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

function group(T, parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

function segBetween(T, parent, mat, a, b, rA, rB = rA, sides = 6) {
  const va = new T.Vector3(a[0], a[1], a[2]);
  const vb = new T.Vector3(b[0], b[1], b[2]);
  const dir = vb.clone().sub(va);
  const len = Math.max(0.001, dir.length());
  const m = new T.Mesh(G.cyl(T, rB, rA, len, sides), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function starShape(sh, points, outer, inner) {
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  sh.closePath();
}

/* ------------------------------------------------------------------ */
/* Оружие и экипировка                                                 */
/* ------------------------------------------------------------------ */

function makeSword(T, mats, opts = {}) {
  const len = opts.length ?? 1.05;
  const bw = opts.bladeW ?? 0.1;
  const bladeMat = opts.bladeMat || mats.steel;
  const gripMat = opts.gripMat || mats.leather;
  const guardMat = opts.guardMat || mats.gold;
  const w = group(T, null);
  // Рукоять вокруг точки хвата (0,0,0)
  mesh(T, w, G.cyl(T, 0.026, 0.03, 0.28, 6), gripMat, 0, -0.06, 0);
  mesh(T, w, G.oct(T, 0.045), guardMat, 0, -0.22, 0);
  mesh(T, w, G.box(T, bw * 3.3, 0.05, 0.075), guardMat, 0, 0.09, 0);
  if (opts.horns) {
    const hL = mesh(T, w, G.cone(T, 0.03, 0.14, 5), guardMat, -bw * 1.9, 0.13, 0);
    hL.rotation.z = -0.6;
    const hR = mesh(T, w, G.cone(T, 0.03, 0.14, 5), guardMat, bw * 1.9, 0.13, 0);
    hR.rotation.z = 0.6;
  }
  // Клинок со сужением к острию
  mesh(T, w, G.extrude(T, `sw:${K(bw)}:${K(len)}`, (s) => {
    s.moveTo(-bw * 0.5, 0.11);
    s.lineTo(bw * 0.5, 0.11);
    s.lineTo(bw * 0.46, 0.11 + len * 0.82);
    s.lineTo(0, 0.11 + len);
    s.lineTo(-bw * 0.46, 0.11 + len * 0.82);
    s.closePath();
  }, 0.028), bladeMat, 0, 0, 0);
  // Дол (светящаяся рунная полоса или стальной блик)
  mesh(T, w, G.box(T, bw * 0.2, len * 0.72, 0.034), opts.glowMat || mats.steelBright, 0, 0.14 + len * 0.38, 0, false);
  return w;
}

function makeAxe(T, mats, opts = {}) {
  const scale = opts.size ?? 1;
  const w = group(T, null);
  mesh(T, w, G.cyl(T, 0.03 * scale, 0.035 * scale, 1.35 * scale, 7), mats.darkWood, 0, 0.22 * scale, 0);
  mesh(T, w, G.cone(T, 0.04 * scale, 0.12 * scale, 5), mats.steelDark, 0, 0.93 * scale, 0);
  mesh(T, w, G.cyl(T, 0.065 * scale, 0.065 * scale, 0.22 * scale, 7), mats.goldDark, 0, 0.66 * scale, 0).rotation.x = Math.PI / 2;
  const sides = opts.double ? [-1, 1] : [1];
  for (const dir of sides) {
    mesh(T, w, G.extrude(T, `ax:${scale}:${opts.double ? 1 : 0}`, (s) => {
      s.moveTo(0, -0.17);
      s.quadraticCurveTo(0.24, -0.26, 0.44, -0.21);
      s.lineTo(0.48, 0.24);
      s.quadraticCurveTo(0.25, 0.25, 0, 0.15);
      s.closePath();
    }, 0.05), opts.bladeMat || mats.steel, 0, 0.66 * scale, 0).scale.set(dir * scale, scale, scale);
    mesh(T, w, G.box(T, 0.05 * scale, 0.34 * scale, 0.065 * scale), opts.runeMat || mats.goldDark,
      dir * 0.39 * scale, 0.68 * scale, 0).rotation.z = dir * -0.12;
  }
  return w;
}

function makeCleaver(T, mats, opts = {}) {
  const s = opts.scale ?? 1;
  const w = group(T, null);
  mesh(T, w, G.cyl(T, 0.032 * s, 0.035 * s, 0.34 * s, 6), mats.darkWood, 0, -0.02 * s, 0);
  mesh(T, w, G.extrude(T, `cl:${s}`, (sh) => {
    sh.moveTo(-0.07, 0.12);
    sh.lineTo(0.09, 0.12);
    sh.lineTo(0.25, 0.25);
    sh.lineTo(0.27, 0.92);
    sh.lineTo(-0.14, 0.86);
    sh.lineTo(-0.1, 0.4);
    sh.closePath();
  }, 0.035), mats.rust, 0, 0, 0).scale.setScalar(s);
  mesh(T, w, G.box(T, 0.04 * s, 0.58 * s, 0.045 * s), mats.steelBright, 0.23 * s, 0.56 * s, 0).rotation.z = -0.05;
  return w;
}

function makeStaff(T, mats, opts = {}) {
  const kind = opts.kind || 'mage';
  const color = opts.color ?? 0xff6a1a;
  const glow = makeMat(T, mats._list, { color, emissive: color, emissiveIntensity: 1.8, roughness: 0.3 });
  const w = group(T, null);
  w.name = kind === 'shaman' ? 'totemStaff' : (kind === 'chaos' || kind === 'tzinch' ? 'chaosStaff' : 'mageStaff');
  w.userData.kind = kind === 'shaman' ? 'totem_staff' : 'mage_staff';
  const woodMat = kind === 'chaos' || kind === 'tzinch' ? mats.blackIron : mats.darkWood;
  mesh(T, w, G.cyl(T, 0.026, 0.036, 1.72, 7), woodMat, 0, 0.23, 0);
  mesh(T, w, G.cyl(T, 0.04, 0.04, 0.12, 7), mats.goldDark, 0, 0.72, 0);

  if (kind === 'shaman') {
    // Тотем: череп, рога, перья и светящийся дух
    const skull = mesh(T, w, G.sph(T, 0.12, 8, 6), mats.bone, 0, 1.06, 0);
    skull.scale.set(1, 1.1, 1.05);
    mesh(T, w, G.box(T, 0.14, 0.09, 0.12), mats.bone, 0, 0.96, 0.035);
    mesh(T, w, G.sph(T, 0.03, 5, 4), mats.blackIron, -0.048, 1.08, 0.105, false);
    mesh(T, w, G.sph(T, 0.03, 5, 4), mats.blackIron, 0.048, 1.08, 0.105, false);
    segBetween(T, w, mats.bone, [-0.09, 1.12, 0], [-0.27, 1.34, 0.02], 0.035, 0.008);
    segBetween(T, w, mats.bone, [0.09, 1.12, 0], [0.27, 1.34, 0.02], 0.035, 0.008);
    const featherColors = [0xe8452c, 0x35c4b5, 0xf2c84b];
    for (let i = -1; i <= 1; i++) {
      const fm = makeMat(T, mats._list, { color: featherColors[i + 1], roughness: 0.8 });
      const f = mesh(T, w, G.cone(T, 0.045, 0.32, 4), fm, i * 0.11, 0.78, -0.06);
      f.rotation.z = Math.PI + i * 0.28;
      f.scale.z = 0.35;
    }
    const spiritGem = mesh(T, w, G.oct(T, 0.058), glow, 0, 1.13, 0.115, false);
    spiritGem.name = 'totemGem';
    spiritGem.scale.set(0.85, 1.2, 0.65);
    segBetween(T, w, mats.bone, [-0.05, 1.02, 0.11], [-0.035, 1.17, 0.12], 0.014, 0.009);
    segBetween(T, w, mats.bone, [0.05, 1.02, 0.11], [0.035, 1.17, 0.12], 0.014, 0.009);
  } else if (kind === 'chaos' || kind === 'tzinch') {
    const gold = kind === 'tzinch' ? mats.gold : mats.goldDark;
    mesh(T, w, G.torus(T, 0.16, 0.025, 6, 16), gold, 0, 1.1, 0);
    mesh(T, w, G.torus(T, 0.11, 0.018, 6, 14), gold, 0, 1.1, 0).rotation.y = Math.PI / 2;
    mesh(T, w, G.oct(T, 0.1), glow, 0, 1.1, 0, false);
    segBetween(T, w, gold, [-0.14, 1.0, 0], [-0.22, 1.32, 0], 0.028, 0.006);
    segBetween(T, w, gold, [0.14, 1.0, 0], [0.22, 1.32, 0], 0.028, 0.006);
  } else {
    // Магический посох: изогнутые зубцы вокруг сферы школы
    mesh(T, w, G.torus(T, 0.15, 0.02, 6, 16), mats.gold, 0, 1.12, 0).rotation.x = Math.PI / 2;
    mesh(T, w, G.ico(T, 0.115, 1), glow, 0, 1.14, 0, false);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      segBetween(T, w, woodMat, [c * 0.06, 0.95, s * 0.06], [c * 0.17, 1.16, s * 0.17], 0.026, 0.012);
      segBetween(T, w, goldTipMat(mats), [c * 0.17, 1.16, s * 0.17], [c * 0.1, 1.31, s * 0.1], 0.014, 0.005);
    }
  }
  // Мягкий ореол свечения (без дополнительных источников света)
  const haloMat = new T.MeshBasicMaterial({
    color, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false,
  });
  mats._list.push(haloMat);
  mesh(T, w, G.sph(T, kind === 'shaman' ? 0.15 : 0.21, 8, 6), haloMat, 0, 1.12, kind === 'shaman' ? 0.09 : 0, false);
  w.userData.orbMat = glow;
  return w;
}

function goldTipMat(mats) { return mats.gold; }

// Тяжёлый кованый рунический молот гномов (квадратная голова, золотые вставки, руны)
function makeRuneHammer(T, mats, opts = {}) {
  const s = opts.scale ?? 1;
  const w = group(T, null);
  w.name = 'runeHammer';
  w.userData.kind = 'rune_hammer';
  mesh(T, w, G.cyl(T, 0.032 * s, 0.038 * s, 1.18 * s, 7), mats.darkWood, 0, 0.17 * s, 0);
  mesh(T, w, G.oct(T, 0.062 * s), mats.goldDark, 0, -0.44 * s, 0);
  mesh(T, w, G.cyl(T, 0.044 * s, 0.044 * s, 0.07 * s, 7), mats.gold, 0, 0.02 * s, 0);
  mesh(T, w, G.cyl(T, 0.046 * s, 0.046 * s, 0.08 * s, 7), mats.gold, 0, 0.58 * s, 0);
  // Кованая квадратная голова с бронзовыми обручами
  mesh(T, w, G.box(T, 0.48 * s, 0.25 * s, 0.25 * s), mats.steelDark, 0, 0.74 * s, 0);
  mesh(T, w, G.box(T, 0.055 * s, 0.28 * s, 0.28 * s), mats.gold, -0.16 * s, 0.74 * s, 0);
  mesh(T, w, G.box(T, 0.055 * s, 0.28 * s, 0.28 * s), mats.gold, 0.16 * s, 0.74 * s, 0);
  for (const dir of [-1, 1]) {
    mesh(T, w, G.box(T, 0.03 * s, 0.29 * s, 0.29 * s), mats.steel, dir * 0.245 * s, 0.74 * s, 0);
    mesh(T, w, G.box(T, 0.02 * s, 0.12 * s, 0.06 * s), mats.rune, dir * 0.263 * s, 0.74 * s, 0, false);
  }
  // Рунные знаки на фронтальной грани головы
  mesh(T, w, G.box(T, 0.05 * s, 0.15 * s, 0.02 * s), mats.rune, 0, 0.74 * s, 0.13 * s, false);
  mesh(T, w, G.box(T, 0.14 * s, 0.04 * s, 0.02 * s), mats.rune, 0, 0.79 * s, 0.13 * s, false);
  mesh(T, w, G.cone(T, 0.055 * s, 0.18 * s, 4), mats.steelBright, 0, 0.95 * s, 0);
  return w;
}

// Посох живой ветви для лесного эльфа-шамана:
// изогнутый ствол из 6 сегментов, боковые ветви и побеги, 12 листьев,
// плетёная лоза на рукояти и светящийся изумрудно-янтарный кристалл в развилке (без клетки).
// Хват в (0,0,0); кристалл ровно в (0, 1.12, 0), чтобы muzzle в world3d совпадал с камнем.
export function buildBranchStaff(T, mats, opts = {}) {
  const pal = {
    bark: 0x5e3f26, barkDark: 0x3f2a19, vine: 0x7a5a32,
    leafA: 0x58b83f, leafB: 0x358f32, leafC: 0x86d457,
    gem: 0x46f292, gemGlow: 0x2cf07d, ...opts,
  };
  const w = group(T, null);
  w.name = 'branchStaff';
  w.userData.kind = 'branch_staff';

  const barkMat = makeMat(T, mats._list, { color: pal.bark, roughness: 0.92 });
  const barkDarkMat = makeMat(T, mats._list, { color: pal.barkDark, roughness: 0.94 });
  const vineMat = makeMat(T, mats._list, { color: pal.vine, roughness: 0.88 });
  const leafMats = [
    makeMat(T, mats._list, { color: pal.leafA, roughness: 0.7, side: T.DoubleSide, emissive: 0x143b0c, emissiveIntensity: 0.35 }),
    makeMat(T, mats._list, { color: pal.leafB, roughness: 0.72, side: T.DoubleSide, emissive: 0x0d2f09, emissiveIntensity: 0.35 }),
    makeMat(T, mats._list, { color: pal.leafC, roughness: 0.68, side: T.DoubleSide, emissive: 0x1c4c10, emissiveIntensity: 0.35 }),
  ];

  const branch = (a, b, rA, rB, mat, name) => {
    const m = segBetween(T, w, mat, a, b, rA, rB, 6);
    m.name = name;
    m.userData.isBranch = true;
    return m;
  };

  // 6 сегментов изогнутого ствола — проходит точно через точку хвата (0,0,0)
  const trunkPts = [
    [0.02, -0.64, -0.01], [-0.025, -0.34, 0.018], [0, 0, 0],
    [-0.022, 0.34, -0.012], [0.024, 0.66, 0.012], [-0.008, 0.92, -0.006], [0, 1.04, 0],
  ];
  for (let i = 0; i < trunkPts.length - 1; i++) {
    const r0 = 0.043 - i * 0.0032, r1 = 0.043 - (i + 1) * 0.0032;
    branch(trunkPts[i], trunkPts[i + 1], r0, r1, barkMat, `trunkSeg${i}`);
  }

  // Плетёные прутья у рукояти (обручи-витки лозы вокруг ствола)
  for (let i = 0; i < 4; i++) {
    const y = -0.18 + i * 0.055;
    const ring = mesh(T, w, G.torus(T, 0.045, 0.011, 5, 12), vineMat, (i % 2 ? -0.008 : 0.008), y, 0);
    ring.name = `vineWrap${i}`;
    ring.rotation.x = Math.PI / 2 + (i % 2 ? 0.16 : -0.14);
    ring.rotation.y = i * 0.5;
  }
  branch([-0.03, -0.2, 0.03], [0.03, -0.02, -0.03], 0.012, 0.011, vineMat, 'vineBraidA');
  branch([0.03, -0.19, 0.03], [-0.03, -0.03, -0.03], 0.012, 0.011, vineMat, 'vineBraidB');

  // 7 боковых ветвей с разветвлёнными побегами второго порядка
  const branchSpecs = [
    { from: [-0.02, 0.58, 0], mid: [-0.19, 0.76, 0.09], tip: [-0.31, 0.98, 0.16] },
    { from: [0.02, 0.63, 0.01], mid: [0.2, 0.8, -0.06], tip: [0.33, 1.02, -0.1] },
    { from: [0, 0.7, 0.01], mid: [-0.1, 0.9, 0.2], tip: [-0.16, 1.12, 0.31] },
    { from: [0.01, 0.74, -0.01], mid: [0.12, 0.94, -0.19], tip: [0.2, 1.15, -0.3] },
    { from: [-0.01, 0.8, 0], mid: [-0.23, 0.96, -0.1], tip: [-0.34, 1.15, -0.17] },
    { from: [0.01, 0.85, 0], mid: [0.24, 1.0, 0.12], tip: [0.35, 1.2, 0.2] },
    { from: [-0.005, 0.9, 0], mid: [-0.07, 1.07, 0.06], tip: [-0.12, 1.24, 0.1] },
  ];
  branchSpecs.forEach((b, i) => {
    branch(b.from, b.mid, 0.021, 0.015, barkMat, `branch${i}`);
    branch(b.mid, b.tip, 0.015, 0.008, barkDarkMat, `branchTwig${i}`);
  });

  // Две живые дуги-развилки, обнимающие кристалл (без металла)
  branch([0, 0.98, 0], [-0.125, 1.1, 0.008], 0.018, 0.013, barkMat, 'forkLeftLow');
  branch([-0.125, 1.1, 0.008], [-0.088, 1.26, 0.002], 0.013, 0.006, barkMat, 'forkLeftTop');
  branch([0, 0.98, 0], [0.125, 1.1, -0.008], 0.018, 0.013, barkMat, 'forkRightLow');
  branch([0.125, 1.1, -0.008], [0.088, 1.26, -0.002], 0.013, 0.006, barkMat, 'forkRightTop');

  // Листва: 14 листьев разных оттенков на кончиках ветвей (не закрывают кристалл)
  const leafGeo = G.sph(T, 1, 7, 5);
  let leafIdx = 0;
  const addLeaf = (pos, rot, s = 1, matI = 0) => {
    const lf = mesh(T, w, leafGeo, leafMats[matI % leafMats.length], pos[0], pos[1], pos[2], false);
    lf.name = `leaf${leafIdx++}`;
    lf.scale.set(0.082 * s, 0.017 * s, 0.038 * s);
    lf.rotation.set(rot[0], rot[1], rot[2]);
    lf.userData.isLeaf = true;
    return lf;
  };
  branchSpecs.forEach((b, i) => {
    addLeaf([b.tip[0], b.tip[1] + 0.015, b.tip[2]], [0.35 * (i % 3 - 1), i * 0.9, 0.5], 1.05, i);
    addLeaf([b.mid[0] * 1.08, b.mid[1] + 0.05, b.mid[2] * 1.08], [-0.4, i * 1.3 + 0.5, -0.45], 0.9, i + 1);
  });
  addLeaf([-0.09, 0.47, 0.04], [0.2, 0.4, 0.6], 0.85, 2);
  addLeaf([0.11, 0.5, -0.03], [-0.2, 2.4, -0.5], 0.85, 0);

  // Светящийся природный самоцвет в развилке
  const gemMat = makeMat(T, mats._list, {
    color: pal.gem, emissive: pal.gemGlow, emissiveIntensity: 1.35, roughness: 0.22, metalness: 0.1,
  });
  const gem = mesh(T, w, G.ico(T, 0.086, 0), gemMat, 0, 1.12, 0, false);
  gem.name = 'branchGem';
  gem.scale.set(1, 1.32, 1);
  gem.rotation.set(0.15, 0.4, 0.1);
  gem.userData.isGem = true;

  // Небольшие янтарные искры-самоцветы у основания развилки
  const amberMat = makeMat(T, mats._list, {
    color: 0xffc85a, emissive: 0xffa726, emissiveIntensity: 0.9, roughness: 0.3,
  });
  mesh(T, w, G.oct(T, 0.032), amberMat, -0.068, 1.04, 0.02, false).scale.y = 1.3;
  mesh(T, w, G.oct(T, 0.032), amberMat, 0.068, 1.04, -0.02, false).scale.y = 1.3;

  const haloMat = new T.MeshBasicMaterial({
    color: pal.gemGlow, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false,
  });
  mats._list.push(haloMat);
  mesh(T, w, G.sph(T, 0.15, 8, 6), haloMat, 0, 1.12, 0, false);

  w.userData.orbMat = gemMat;
  w.userData.gemMesh = gem;
  w.userData.height = 2.2;
  return w;
}

function makeBow(T, mats) {
  const b = group(T, null);
  mesh(T, b, G.tube(T, 'bowUpper', [[0, 0, 0], [0, 0.28, -0.08], [0, 0.58, -0.02], [0, 0.74, 0.14]], 0.024, 12), mats.darkWood);
  mesh(T, b, G.tube(T, 'bowLower', [[0, 0, 0], [0, -0.28, -0.08], [0, -0.58, -0.02], [0, -0.74, 0.14]], 0.024, 12), mats.darkWood);
  mesh(T, b, G.cyl(T, 0.032, 0.032, 0.2, 6), mats.leather, 0, 0, 0);
  mesh(T, b, G.cone(T, 0.045, 0.12, 5), mats.gold, 0, 0.71, 0.1).rotation.x = 0.4;
  mesh(T, b, G.cone(T, 0.045, 0.12, 5), mats.gold, 0, -0.71, 0.1).rotation.x = Math.PI - 0.4;
  // Тетива
  segBetween(T, b, mats.bone, [0, 0.73, 0.15], [0, -0.73, 0.15], 0.006, 0.006, 4);
  return b;
}

function makeShield(T, mats, opts = {}) {
  const s = opts.scale ?? 1;
  const g = group(T, null);
  const shapeDraw = (sh) => {
    sh.moveTo(-0.28, 0.34);
    sh.lineTo(0.28, 0.34);
    sh.lineTo(0.26, -0.05);
    sh.quadraticCurveTo(0.16, -0.32, 0, -0.44);
    sh.quadraticCurveTo(-0.16, -0.32, -0.26, -0.05);
    sh.closePath();
  };
  mesh(T, g, G.extrude(T, 'shRim', shapeDraw, 0.05), mats.steelDark, 0, 0, 0);
  const face = mesh(T, g, G.extrude(T, 'shFace', shapeDraw, 0.04), opts.faceMat || mats.heroPrimary, 0, 0, 0.03);
  face.scale.set(0.86, 0.86, 1);
  mesh(T, g, G.oct(T, 0.085), opts.bossMat || mats.gold, 0, 0.04, 0.075);
  const emb = mesh(T, g, G.extrude(T, 'shStar', (sh) => starShape(sh, 4, 0.14, 0.05), 0.02), opts.bossMat || mats.gold, 0, 0.12, 0.06, false);
  emb.rotation.z = 0;
  g.scale.setScalar(s);
  return g;
}

function makeDagger(T, mats, opts = {}) {
  return makeSword(T, mats, { length: 0.46, bladeW: 0.065, glowMat: opts.glowMat || mats.steelBright });
}

/* ------------------------------------------------------------------ */
/* Общие части тела                                                    */
/* ------------------------------------------------------------------ */

function makeBaseMaterials(T, list, palette) {
  const m = {
    skin: makeMat(T, list, { color: palette.skin, roughness: 0.78 }),
    hair: makeMat(T, list, { color: palette.hair ?? 0x4a2f1d, roughness: 0.88 }),
    cloth: makeMat(T, list, { color: palette.cloth ?? 0x2c3e66, roughness: 0.88, side: T.DoubleSide }),
    primary: makeMat(T, list, { color: palette.primary ?? 0x34518c, roughness: 0.58, metalness: 0.22, side: T.DoubleSide }),
    accent: makeMat(T, list, { color: palette.accent ?? 0xd4af37, roughness: 0.4, metalness: 0.55, emissive: palette.accentGlow ?? 0x000000, emissiveIntensity: 0.35 }),
    steel: makeMat(T, list, { color: palette.steel ?? 0xb8c2cc, roughness: 0.32, metalness: 0.78 }),
    steelBright: makeMat(T, list, { color: 0xe8eef5, roughness: 0.25, metalness: 0.7, emissive: 0x556677, emissiveIntensity: 0.2 }),
    steelDark: makeMat(T, list, { color: palette.steelDark ?? 0x343944, roughness: 0.4, metalness: 0.72 }),
    blackIron: makeMat(T, list, { color: 0x1c1f28, roughness: 0.45, metalness: 0.65 }),
    gold: makeMat(T, list, { color: 0xe6b84c, roughness: 0.3, metalness: 0.8 }),
    goldDark: makeMat(T, list, { color: 0xa8802f, roughness: 0.42, metalness: 0.7 }),
    leather: makeMat(T, list, { color: palette.leather ?? 0x4c3322, roughness: 0.86 }),
    darkWood: makeMat(T, list, { color: 0x4b3120, roughness: 0.85 }),
    fur: makeMat(T, list, { color: palette.fur ?? 0x5c4332, roughness: 0.98 }),
    bone: makeMat(T, list, { color: 0xe4dcc4, roughness: 0.7 }),
    rust: makeMat(T, list, { color: 0x7a4a28, roughness: 0.85, metalness: 0.45 }),
    eye: makeMat(T, list, { color: palette.eye ?? 0xffffff, emissive: palette.eye ?? 0xffffff, emissiveIntensity: palette.eyeGlow ?? 1.5, roughness: 0.3 }),
    rune: makeMat(T, list, { color: palette.rune ?? 0x66ccff, emissive: palette.rune ?? 0x66ccff, emissiveIntensity: 1.5, roughness: 0.4 }),
    darkFace: makeMat(T, list, { color: 0x0c0914, roughness: 1 }),
  };
  m._list = list;
  m.heroPrimary = m.primary;
  m.heroCloth = m.cloth;
  return m;
}

/* ------------------------------------------------------------------ */
/* Лицо: глаза с белками/радужками/зрачками/бликом, брови, нос, рот.    */
/* Все координаты явные в локальной системе rig.head (лицо смотрит +Z). */
/* Поверхность — эллипсоид skull (центр y = headY) и челюсть jaw.       */
/* ------------------------------------------------------------------ */
function addFaceFeatures(T, head, mats, cfg, sx, sy, sz) {
  const R = headROf(cfg);
  const headY = R * 0.92;
  const jawSx = cfg.jawWide ? 1.02 : 0.88;
  const jay = 0.62 * R, jaz = 0.92 * R, jcy = headY - 0.48 * R, jcz = 0.08 * R;
  const ax = sx * R, ay = sy * R, az = sz * R;

  // Точная передняя поверхность максимума из черепа и челюсти в точке (x, y)
  const faceZ = (x, y) => {
    const q1 = 1 - (x / ax) * (x / ax) - ((y - headY) / ay) * ((y - headY) / ay);
    const zSk = q1 > 0 ? az * Math.sqrt(q1) : -1;
    const q2 = 1 - (x / (jawSx * R)) * (x / (jawSx * R)) - ((y - jcy) / jay) * ((y - jcy) / jay);
    const zJw = q2 > 0 ? jcz + jaz * Math.sqrt(q2) : -1;
    return Math.max(zSk, zJw, 0.35 * R);
  };

  const list = [];
  const unitSph = G.sph(T, 1, 12, 8);
  const tag = (m, name) => {
    m.name = name;
    m.userData.facePart = true;
    list.push(m);
    return m;
  };

  const skinMat = cfg.faceMat || mats.skin;
  const skinHex = cfg.skinTint ?? (skinMat.color ? skinMat.color.getHex() : 0xe0b292);
  const noseHex = new T.Color(skinHex).multiplyScalar(0.93).getHex();
  const eyeWhiteMat = makeMat(T, mats._list, { color: 0xf7f4ec, roughness: 0.36, emissive: 0xffffff, emissiveIntensity: 0.1 });
  const irisColor = cfg.irisColor ?? 0x3b7dd8;
  const irisMat = makeMat(T, mats._list, {
    color: irisColor, roughness: 0.28, emissive: irisColor, emissiveIntensity: cfg.irisGlow ?? 0.25,
  });
  const pupilMat = makeMat(T, mats._list, { color: 0x0e0e16, roughness: 0.28 });
  const glintMat = makeMat(T, mats._list, { color: 0xffffff, roughness: 0.2, emissive: 0xffffff, emissiveIntensity: 1.4 });
  const browMat = cfg.browMat || makeMat(T, mats._list, { color: cfg.browColor ?? 0x4a2f1d, roughness: 0.88 });
  const mouthMat = makeMat(T, mats._list, {
    color: cfg.mouthColor ?? (cfg.tusks ? 0x451010 : cfg.fangs ? 0x5e1028 : 0x581b23), roughness: 0.62,
  });

  const eyeX = (cfg.eyeXFactor ?? 0.38) * R;
  const eyeY = headY + (cfg.eyeYFactor ?? 0.14) * R;
  const wrx = 0.205 * R, wry = 0.155 * R, wrz = 0.115 * R;
  const irx = 0.114 * R, iry = 0.122 * R, irz = 0.044 * R;
  const prx = 0.054 * R, pry = 0.058 * R, prz = 0.026 * R;

  for (const side of [-1, 1]) {
    const sfx = side < 0 ? 'L' : 'R';
    const wx = side * eyeX;
    const wy = eyeY;
    const zWhite = faceZ(wx, wy) - 0.025 * R;

    // Белок
    const white = tag(mesh(T, head, unitSph, eyeWhiteMat, wx, wy, zWhite, false), `eyeWhite${sfx}`);
    white.scale.set(wrx, wry, wrz);

    // Радужка на внешней (+Z) поверхности белка
    const zIris = zWhite + wrz * 0.82;
    const iris = tag(mesh(T, head, unitSph, irisMat, wx, wy, zIris, false), `iris${sfx}`);
    iris.scale.set(irx, iry, irz);

    // Зрачок поверх радужки
    const zPupil = zIris + irz * 0.78;
    const pupil = tag(mesh(T, head, unitSph, pupilMat, wx, wy, zPupil, false), `pupil${sfx}`);
    pupil.scale.set(prx, pry, prz);

    // Светлый блик (смещён от центра зрачка, чтобы не закрывать зрачок)
    const glint = tag(mesh(T, head, G.sph(T, 1, 8, 6), glintMat,
      wx - side * 0.042 * R, wy + 0.044 * R, zPupil + prz * 0.95, false), `glint${sfx}`);
    glint.scale.setScalar(0.02 * R);

    // Бровь: позиция и Z от поверхности у внутреннего края (чтобы не тонула у переносицы),
    // наклон задаётся через rotation.z ПОСЛЕ позиционирования, без lookAt.
    const bx = side * 0.38 * R;
    const browY = headY + (cfg.browYFactor ?? 0.35) * R;
    const innerX = side * 0.15 * R;
    const zBrow = faceZ(innerX, browY) + 0.014 * R;
    const brow = tag(mesh(T, head, G.box(T, 1, 1, 1), browMat, bx, browY, zBrow), `brow${sfx}`);
    const bThick = (cfg.browThick ?? 0.085) * R;
    brow.scale.set((cfg.browWidth ?? 0.5) * R, bThick, 0.11 * R);
    brow.rotation.set(0, 0, side * (cfg.browTilt ?? 0.16));
  }

  // Нос — клиновидная пирамида от переносицы (между глаз) вниз-вперёд к кончику носа.
  // Так он читается с фронта как объёмный нос, а не точка в торец конуса.
  const noseY = headY + (cfg.noseYFactor ?? -0.01) * R;
  const noseW = (cfg.noseWidth ?? 0.148) * R;
  const noseL = (cfg.noseLen ?? 0.48) * R;
  const nose = tag(mesh(T, head, G.cone(T, 1, 1, 4), skinMat,
    0, noseY, faceZ(0, noseY) + noseL * 0.17), 'nose');
  nose.rotation.x = Math.PI / 2 + 0.42;
  nose.scale.set(noseW, noseL, noseW * 1.15);

  // Рот — отдельный явный меш между усами/клыками, выше бороды
  const mouthY = headY + (cfg.mouthYFactor ?? -0.45) * R;
  const mouthW = (cfg.mouthWidth ?? (cfg.tusks ? 0.38 : 0.34)) * R;
  const mouthH = (cfg.mouthHeight ?? (cfg.tusks ? 0.11 : 0.082)) * R;
  const zMouth = faceZ(0, mouthY) + 0.012 * R;
  const mouth = tag(mesh(T, head, G.box(T, 1, 1, 1), mouthMat, 0, mouthY, zMouth), 'mouth');
  mouth.scale.set(mouthW, mouthH, 0.07 * R);

  // Зубы в приоткрытом оскале у орков/гоблинов/чумных — сбоку от центра губ
  if (cfg.teeth) {
    for (const side of [-1, 1]) {
      const th = mesh(T, head, G.box(T, 1, 1, 1), mats.bone,
        side * mouthW * 0.3, mouthY + mouthH * 0.16, zMouth + 0.012 * R, false);
      th.scale.set(mouthW * 0.16, mouthH * 0.75, 0.06 * R);
      th.name = side < 0 ? 'teethL' : 'teethR';
      th.userData.facePart = true;
      list.push(th);
    }
  }

  // Нижние клыки-бивни орков/гоблинов — по бокам рта, остриём вверх
  if (cfg.tusks) {
    for (const side of [-1, 1]) {
      const tx = side * 0.50 * R;
      const ty = mouthY + 0.09 * R;
      const tusk = tag(mesh(T, head, G.cone(T, 1, 1, 6), mats.bone,
        tx, ty, faceZ(tx, mouthY) + 0.055 * R), side < 0 ? 'tuskL' : 'tuskR');
      tusk.scale.set(0.115 * R, 0.48 * R, 0.115 * R);
      tusk.rotation.z = -side * 0.24;
    }
  }

  // Вампирские клыки ПЕРЕД тёмной полостью рта (белые клыки на тёмном фоне губ) — центр рта открыт
  if (cfg.fangs) {
    for (const side of [-1, 1]) {
      const fx = side * 0.105 * R;
      const fang = tag(mesh(T, head, G.cone(T, 1, 1, 4), mats.bone,
        fx, mouthY - mouthH * 0.15, zMouth + 0.034 * R), side < 0 ? 'fangL' : 'fangR');
      fang.scale.set(0.046 * R, 0.3 * R, 0.046 * R);
      fang.rotation.z = Math.PI - side * 0.06;
    }
  }

  head.userData.faceParts = list;
  return list;
}

function headROf(cfg) { return cfg.headR; }

function buildHumanoid(T, cfg) {
  const mats = cfg.mats;
  const root = new T.Group();
  const inner = group(T, root, 0, 0, 0);
  const sizeScale = cfg.sizeScale ?? 1;
  inner.scale.setScalar(sizeScale);

  const H = cfg.height;
  const legFrac = cfg.legFrac ?? 0.47;
  const hipY = H * legFrac;
  const legLen = hipY;
  const headR = cfg.headR ?? H * 0.105;
  const torsoLen = Math.max(0.26, H - hipY - headR * 2.05);
  const torsoW = cfg.torsoW ?? H * 0.3;
  const torsoD = cfg.torsoD ?? torsoW * 0.62;
  const shX = torsoW * 0.5 + (cfg.armR ?? 0.055) * 0.55;
  const shoulderY = torsoLen * 0.8;
  const neckY = torsoLen - 0.015;
  const armR = cfg.armR ?? Math.max(0.04, H * 0.032);
  const armLen = cfg.armLen ?? (shoulderY + legLen * 0.14);
  const hipX = cfg.hipX ?? torsoW * 0.24;

  const body = group(T, inner, 0, hipY, 0);
  const rig = { body, head: null, armL: null, armR: null, legL: null, legR: null, weapon: null, cape: null };

  // Таз и пояс
  mesh(T, body, G.cyl(T, torsoW * 0.45, torsoW * 0.43, torsoLen * 0.22, 7), mats.cloth, 0, torsoLen * 0.06, 0)
    .scale.z = torsoD / torsoW * 1.4;

  // Корпус — скульптурный усечённый цилиндр (шире в плечах)
  const chest = mesh(T, body, G.cyl(T, torsoW * 0.56, torsoW * 0.43, torsoLen * 0.9, 7), cfg.torsoMat || mats.primary, 0, torsoLen * 0.48, 0);
  chest.scale.z = torsoD / (torsoW * 1.05);

  // Нагрудная броня / детали
  if (cfg.armorPlate !== false) {
    const plate = mesh(T, body, G.cyl(T, torsoW * 0.58, torsoW * 0.46, torsoLen * 0.62, 7), cfg.plateMat || mats.steelDark, 0, torsoLen * 0.6, 0.005);
    plate.scale.z = (torsoD * 1.08) / (torsoW * 1.05);
    // Центральный камень/эмблема
    mesh(T, body, G.oct(T, Math.max(0.03, torsoW * 0.085)), cfg.gemMat || mats.rune, 0, torsoLen * 0.68, torsoD * 0.56).scale.z = 0.55;
    mesh(T, body, G.cyl(T, torsoW * 0.48, torsoW * 0.48, 0.055, 8), mats.leather, 0, torsoLen * 0.2, 0).scale.z = torsoD / torsoW;
    mesh(T, body, G.box(T, 0.075, 0.06, 0.04), mats.gold, 0, torsoLen * 0.2, torsoD * 0.53);
  }

  // Юбка / балахон
  if (cfg.robe) {
    const skirtH = hipY * 0.88;
    const skirt = mesh(T, body, G.cyl(T, torsoW * 0.45, torsoW * 0.78, skirtH, 8, true), cfg.robeMat || mats.cloth, 0, -skirtH * 0.48, 0);
    skirt.scale.z = 0.82;
    const hem = mesh(T, body, G.torus(T, torsoW * 0.77, 0.018, 5, 16), mats.accent, 0, -skirtH * 0.92, 0);
    hem.rotation.x = Math.PI / 2;
    hem.scale.z = 0.82;
  } else if (cfg.kilt) {
    const kilt = mesh(T, body, G.cyl(T, torsoW * 0.46, torsoW * 0.6, hipY * 0.38, 8, true), cfg.kiltMat || mats.leather, 0, -hipY * 0.18, 0);
    kilt.scale.z = 0.85;
  }

  // Плечи
  if (cfg.pauldrons !== false) {
    const pr = cfg.pauldronSize ?? armR * 2.15;
    for (const side of [-1, 1]) {
      const p = mesh(T, body, G.dodec(T, pr), cfg.pauldronMat || mats.steelDark, side * (shX + pr * 0.15), shoulderY + pr * 0.28, 0);
      p.scale.set(1.12, 0.78, 1.02);
      p.rotation.z = side * -0.25;
      if (cfg.pauldronTrim) {
        const tr = mesh(T, body, G.box(T, 1, 1, 1), cfg.pauldronTrim,
          side * (shX + pr * 0.15), shoulderY + pr * 0.12, pr * 0.86);
        tr.scale.set(pr * 1.55, pr * 0.22, pr * 0.16);
        tr.rotation.z = side * -0.25;
      }
      if (cfg.pauldronRuneMat) {
        const rn = mesh(T, body, G.box(T, 1, 1, 1), cfg.pauldronRuneMat,
          side * (shX + pr * 0.15), shoulderY + pr * 0.32, pr * 0.93, false);
        rn.scale.set(pr * 0.72, pr * 0.13, pr * 0.08);
        rn.rotation.z = side * -0.25;
      }
      if (cfg.extraSpikes) {
        const sp2 = mesh(T, body, G.cone(T, pr * 0.2, pr * 0.95, 5), cfg.spikeMat || mats.steel,
          side * (shX + pr * 0.85), shoulderY + pr * 0.55, pr * 0.62);
        sp2.rotation.z = -side * 0.85;
        sp2.rotation.x = 0.3;
      }
      if (cfg.spikes) {
        const sp = mesh(T, body, G.cone(T, pr * 0.26, pr * 1.25, 5), cfg.spikeMat || mats.bone,
          side * (shX + pr * 0.7), shoulderY + pr * 0.95, 0);
        sp.rotation.z = -side * 0.55;
      }
      if (cfg.skulls) {
        mesh(T, body, G.sph(T, pr * 0.34, 6, 5), mats.bone, side * (shX + pr * 0.55), shoulderY + pr * 0.65, pr * 0.5);
      }
    }
  }

  // Голова (группа шеи — вращается в клипах)
  const head = group(T, body, 0, neckY, 0);
  rig.head = head;
  const headY = headR * 0.92;
  const skull = mesh(T, head, G.sph(T, headR, 9, 7), cfg.faceMat || mats.skin, 0, headY, 0);
  const skSx = cfg.jawWide ? 1.12 : 0.94, skSy = cfg.headScaleY ?? 1.06, skSz = 0.96;
  skull.scale.set(skSx, skSy, skSz);
  // Челюсть — мягкий эллипсоид внутри контура головы (без углов коробки на щеках)
  const jaw = mesh(T, head, G.sph(T, headR, 8, 6), cfg.faceMat || mats.skin, 0, headY - headR * 0.48, headR * 0.08);
  jaw.scale.set(cfg.jawWide ? 1.02 : 0.88, 0.62, 0.92);
  // Шея под нижней челюстью (низ ниже рта — не перекрывает лицо)
  mesh(T, head, G.cyl(T, headR * 0.38, headR * 0.42, headR * 0.72, 7), cfg.faceMat || mats.skin, 0, headY - headR * 0.96, -headR * 0.06);
  // Полное лицо: белки, радужки, зрачки, блики, брови, нос, рот (все в rig.head)
  const browCol = cfg.browColor ?? (cfg.beard ? cfg.beard.color : (mats.hair.color ? mats.hair.color.getHex() : 0x4a2f1d));
  const faceParts = addFaceFeatures(T, head, mats, { ...cfg, headR, browColor: browCol }, skSx, skSy, skSz);
  rig.faceParts = faceParts;

  // Уши (+Z — перед головы, впереди заднего массива волос)
  if (cfg.ears) {
    for (const side of [-1, 1]) {
      const e = mesh(T, head, G.cone(T, cfg.ears.r, cfg.ears.len, 4), cfg.faceMat || mats.skin,
        side * (headR * 0.92 + cfg.ears.len * 0.33), headY + headR * 0.14, headR * 0.08);
      e.rotation.z = -side * (Math.PI * 0.5 - (cfg.ears.up ?? 0.25));
      e.scale.z = 0.45;
    }
  }
  // Борода с открытым ртом: объём ниже линии губ, усы расходятся в стороны-вниз от носа
  if (cfg.beard) {
    const bc = cfg.beard.color ?? 0x2b2b2b;
    const bm = makeMat(T, mats._list, { color: bc, roughness: 0.92 });
    for (const side of [-1, 1]) {
      const cheek = mesh(T, head, G.sph(T, 1, 7, 5), bm, side * headR * 0.63, headY - headR * 0.66, headR * 0.72);
      cheek.name = 'beardCheek';
      cheek.userData.isBeard = true;
      cheek.scale.set(headR * 0.22, headR * 0.32, headR * 0.26);
    }
    // Округлая верхняя масса бороды прямо под нижней губой (проём для рта сохранён)
    const apron = mesh(T, head, G.sph(T, 1, 9, 6), bm, 0, headY - headR * 0.96, headR * 0.72);
    apron.name = 'beardMain';
    apron.userData.isBeard = true;
    apron.scale.set(headR * 0.74, headR * 0.43, headR * 0.42);

    const mainBeard = mesh(T, head, G.cone(T, headR * 0.78, headR * 2.6, 5), bm, 0, headY - headR * 2.14, headR * 0.64);
    mainBeard.name = 'beardMainCone';
    mainBeard.userData.isBeard = true;
    mainBeard.rotation.z = Math.PI;
    mainBeard.rotation.x = 0.1;
    for (const side of [-1, 1]) {
      const braid = mesh(T, head, G.cone(T, headR * 0.26, headR * 2.3, 5), bm, side * headR * 0.54, headY - headR * 1.95, headR * 0.78);
      braid.name = side < 0 ? 'beardBraidL' : 'beardBraidR';
      braid.userData.isBeard = true;
      braid.rotation.z = Math.PI + side * 0.08;
      mesh(T, head, G.torus(T, headR * 0.18, headR * 0.065, 4, 8), mats.gold, side * headR * 0.58, headY - headR * 2.58, headR * 0.79).rotation.x = Math.PI / 2;
    }
    // Центральная коса пониже — красота гномьей бороды, далеко под ртом
    const cb = mesh(T, head, G.cone(T, headR * 0.24, headR * 1.9, 5), bm, 0, headY - headR * 2.0, headR * 0.95);
    cb.name = 'beardBraidC';
    cb.rotation.z = Math.PI;
    mesh(T, head, G.torus(T, headR * 0.16, headR * 0.06, 4, 8), mats.goldDark, 0, headY - headR * 2.55, headR * 0.97).rotation.x = Math.PI / 2;

    // Пышные усы: начинаются у крыльев носа (выше рта) и уходят вбок-вниз — центр губ открыт
    for (const side of [-1, 1]) {
      const mst = mesh(T, head, G.cone(T, 1, 1, 6), bm,
        side * headR * 0.35, headY - headR * 0.28, headR * 0.95);
      mst.name = side < 0 ? 'mustacheL' : 'mustacheR';
      mst.userData.isBeard = true;
      mst.scale.set(headR * 0.16, headR * 0.62, headR * 0.13);
      mst.rotation.z = -side * 2.45;
    }
  }
  if (cfg.hair !== false) {
    // Линия волос на лбу выше бровей — брови полностью открыты
    const hairCap = mesh(T, head, G.dome(T, headR * 1.08, 10, 5, 0.44), mats.hair, 0, headY + headR * 0.42, -headR * 0.16);
    hairCap.scale.z = 1.02;
    if (cfg.longHair) {
      mesh(T, head, G.box(T, headR * 1.7, headR * 2.4, headR * 0.5), mats.hair, 0, headY - headR * 0.8, -headR * 0.82);
    }
    // Мягкие перекрывающиеся пряди чёлки на лбу (без просветов кожи, выше линии бровей)
    for (let k = -2; k <= 2; k++) {
      const bang = mesh(T, head, G.cone(T, 1, 1, 5), mats.hair,
        k * headR * 0.22, headY + headR * (0.69 - Math.abs(k) * 0.025), headR * (0.9 - Math.abs(k) * 0.035));
      bang.scale.set(headR * 0.28, headR * 0.32, headR * 0.14);
      bang.rotation.set(0.2, 0, Math.PI);
      bang.name = 'hairFringe';
    }
  }
  if (cfg.headband) {
    // Кожаный/металлический обруч на лбу ВЫШЕ бровей
    const hb = mesh(T, head, G.torus(T, headR * 1.03, headR * 0.07, 5, 16), cfg.headbandMat || mats.leather, 0, headY + headR * 0.66, -headR * 0.04);
    hb.rotation.x = Math.PI / 2;
    if (cfg.headbandGem) {
      mesh(T, head, G.oct(T, headR * 0.11), cfg.headbandGem, 0, headY + headR * 0.66, headR * 1.04, false).scale.z = 0.5;
    }
  }
  if (cfg.hood) {
    // ОТКРЫТЫЙ капюшон: ткань сзади, сверху и сбоку; лицо кожи полностью открыто.
    // Никакой сферы darkFace и никакой маски перед лицом.
    const hoodMat = cfg.hoodMat || mats.cloth;
    const back = mesh(T, head, G.sph(T, 1, 12, 9), hoodMat, 0, headY + headR * 0.04, -headR * 0.42);
    back.name = 'hoodBack';
    back.scale.set(headR * 1.18, headR * 1.26, headR * 1.12);
    // Ободок-воротник капюшона по дуге над лбом и по вискам (снаружи контура лица)
    const rim = mesh(T, head, G.torus(T, 1, 0.115, 6, 16, Math.PI), hoodMat, 0, headY + headR * 0.04, headR * 0.36);
    rim.name = 'hoodRim';
    rim.scale.set(headR * 1.07, headR * 1.12, headR * 1.15);
    for (const side of [-1, 1]) {
      const lap = mesh(T, head, G.box(T, 1, 1, 1), hoodMat, side * headR * 1.14, headY - headR * 0.42, -headR * 0.08);
      lap.name = 'hoodSide';
      lap.scale.set(headR * 0.22, headR * 1.42, headR * 1.08);
      lap.rotation.z = -side * 0.08;
    }
    // Характерный заострённый пик капюшона сзади сверху (откинут назад)
    const peak = mesh(T, head, G.cone(T, headR * 0.56, headR * 1.08, 5), hoodMat, 0, headY + headR * 1.3, -headR * 0.58);
    peak.name = 'hoodPeak';
    peak.rotation.x = -0.95;
    // Широкий шарф-воротник на шее (на body, ниже подбородка)
    const scarf = mesh(T, body, G.torus(T, headR * 1.18, headR * 0.26, 6, 14), hoodMat, 0, neckY - 0.06, -headR * 0.05);
    scarf.name = 'hoodScarf';
    scarf.rotation.x = Math.PI / 2;
    scarf.scale.z = 0.88;
  } else if (cfg.helmet) {
    const hm = cfg.helmetMat || mats.steelDark;
    // Купол шлема выше линии бровей — лицо, глаза, брови и нос открыты впереди
    const dome = mesh(T, head, G.dome(T, headR * 1.2, 8, 5, 0.44), hm, 0, headY + headR * 0.32, -headR * 0.06);
    dome.scale.z = 1.04;
    // Короткий поднятый наносник на лбу — НЕ опускается ниже browY
    const guard = mesh(T, head, G.box(T, 1, 1, 1), hm, 0, headY + headR * 0.62, headR * 1.02);
    guard.name = 'noseGuard';
    guard.scale.set(headR * 0.16, headR * 0.34, headR * 0.14);
    if (cfg.helmetTrim) {
      const tr = mesh(T, head, G.torus(T, headR * 1.12, headR * 0.045, 5, 16), cfg.helmetTrim, 0, headY + headR * 0.52, -headR * 0.04);
      tr.rotation.x = Math.PI / 2;
    }
    // Защита щёк по бокам (уже и отодвинута назад — не «наушники» и не закрывает лицо)
    for (const side of [-1, 1]) {
      const cg = mesh(T, head, G.box(T, 1, 1, 1), hm, side * headR * 1.05, headY - headR * 0.2, -headR * 0.14);
      cg.scale.set(headR * 0.15, headR * 0.88, headR * 0.82);
    }
    if (cfg.horns) {
      for (const side of [-1, 1]) {
        segBetween(T, head, mats.bone, [side * headR * 1.05, headY + headR * 0.55, 0], [side * headR * 2.2, headY + headR * 0.95, headR * 0.1], headR * 0.26, headR * 0.16);
        segBetween(T, head, mats.bone, [side * headR * 2.2, headY + headR * 0.95, headR * 0.1], [side * headR * 2.55, headY + headR * 2.1, headR * 0.2], headR * 0.16, 0.012);
      }
    }
    if (cfg.plume) {
      // Стилизованный гребень пера из 3 тонких лопастей, откинутых назад
      const pm = makeMat(T, mats._list, { color: cfg.plume, roughness: 0.85 });
      for (let k = -1; k <= 1; k++) {
        const pl = mesh(T, head, G.box(T, 1, 1, 1), pm, k * headR * 0.2, headY + headR * 1.55, -headR * (0.42 + Math.abs(k) * 0.08));
        pl.scale.set(headR * 0.16, headR * 1.45, headR * 0.12);
        pl.rotation.x = -0.72 + Math.abs(k) * 0.12;
        pl.rotation.z = -k * 0.12;
      }
    }
    if (cfg.crownSpikes) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI - Math.PI * 0.5;
        const x = Math.sin(a) * headR * 1.25, z = Math.cos(a) * headR * 1.15;
        const sp = mesh(T, head, G.cone(T, headR * 0.2, headR * 1.35, 4), mats.gold, x, headY + headR * 1.3, z);
        sp.rotation.z = -Math.sin(a) * 0.45;
      }
    }
  }
  if (cfg.wizardHat) {
    const brim = mesh(T, head, G.cyl(T, headR * 1.95, headR * 2.05, 0.035, 10), cfg.hatMat || mats.cloth, 0, headY + headR * 0.92, 0);
    brim.rotation.z = -0.06;
    const cone = mesh(T, head, G.cone(T, headR * 1.15, headR * 2.9, 7), cfg.hatMat || mats.cloth, 0, headY + headR * 2.2, -headR * 0.1);
    cone.rotation.x = -0.22;
    cone.rotation.z = -0.1;
    mesh(T, head, G.cyl(T, headR * 1.12, headR * 1.15, 0.09, 8), mats.goldDark, 0, headY + headR * 1.12, 0);
  }
  if (cfg.collar) {
    // Высокий вампирский воротник
    for (const side of [-1, 1]) {
      const c = mesh(T, body, G.box(T, 0.06, headR * 2.6, headR * 1.2), mats.blackIron, side * headR * 1.05, neckY + headR * 0.55, -headR * 0.65);
      c.rotation.z = -side * 0.28;
      c.rotation.x = -0.18;
    }
  }

  // Руки — плечи как группы вращения
  const makeArm = (side) => {
    const g = group(T, body, side * shX, shoulderY, 0);
    const upper = armLen * 0.48, fore = armLen * 0.46;
    mesh(T, g, G.cyl(T, armR * 1.05, armR * 0.88, upper, 6), cfg.sleeveMat || cfg.armorMat || mats.primary, 0, -upper * 0.5, 0);
    mesh(T, g, G.sph(T, armR * 1.02, 6, 5), mats.steelDark, 0, -upper, 0);
    mesh(T, g, G.cyl(T, armR * 0.86, armR * 0.72, fore, 6), cfg.gauntletMat || cfg.sleeveMat || mats.leather, 0, -upper - fore * 0.5, 0.01);
    mesh(T, g, G.sph(T, armR * 0.86, 6, 5), cfg.handMat || mats.skin, 0, -armLen, 0.015);
    g.rotation.z = side * 0.14;
    g.rotation.x = -0.12;
    return g;
  };
  rig.armL = makeArm(-1);
  rig.armR = makeArm(1);

  // Ноги (ступни стоят ровно на y=0)
  const makeLeg = (side) => {
    const g = group(T, body, side * hipX, 0, 0);
    const legR = cfg.legR ?? Math.max(0.055, armR * 1.55);
    mesh(T, g, G.cyl(T, legR, legR * 0.84, legLen * 0.52, 6), cfg.legMat || mats.cloth, 0, -legLen * 0.25, 0);
    mesh(T, g, G.cyl(T, legR * 0.86, legR * 0.74, legLen * 0.44, 6), cfg.bootMat || mats.leather, 0, -legLen * 0.73, 0);
    mesh(T, g, G.box(T, legR * 2.1, legLen * 0.12, legR * 3.1), cfg.bootMat || mats.leather, 0, -legLen + legLen * 0.06, legR * 0.5);
    return g;
  };
  rig.legL = makeLeg(-1);
  rig.legR = makeLeg(1);

  // Плащ — пивот у плеч, сзади (-Z)
  if (cfg.cape) {
    const cape = group(T, body, 0, shoulderY + 0.06, -torsoD * 0.58);
    const cl = cfg.capeLength ?? (hipY + shoulderY * 0.65);
    const cw = cfg.capeWidth ?? torsoW * 1.25;
    const capeMat = cfg.capeMat || mats.cloth;
    const mainP = mesh(T, cape, G.extrude(T, `cp:${K(cw)}:${K(cl)}`, (s) => {
      s.moveTo(-cw * 0.42, 0);
      s.lineTo(cw * 0.42, 0);
      s.lineTo(cw * 0.62, -cl);
      s.lineTo(0, -cl * 0.92);
      s.lineTo(-cw * 0.62, -cl);
      s.closePath();
    }, 0.025), capeMat, 0, 0, 0);
    mainP.rotation.x = 0.0;
    // Подкладка/золотая кайма
    mesh(T, cape, G.box(T, cw * 1.18, 0.045, 0.035), mats.accent, 0, -cl * 0.96, 0.0);
    cape.rotation.x = 0.16;
    cape.userData.baseRotX = 0.16;
    rig.cape = cape;
  }

  const headTopLocalY = hipY + neckY + headR * 2.2;
  const chestLocalY = hipY + torsoLen * 0.62;
  return {
    root, inner, rig, headR, headY, faceParts, hipY, torsoLen, shoulderY, armLen,
    chestLocal: new T.Vector3(0, chestLocalY, 0),
    headTopLocal: new T.Vector3(0, headTopLocalY, 0),
    innerScale: sizeScale,
    bodyHalfWidth: (torsoW * 0.56 + armR * 1.4) * sizeScale,
  };
}

function attachWeapon(T, armGroup, armLen, weaponObj, opts = {}) {
  const pivot = group(T, armGroup, opts.x ?? 0, -armLen + 0.02, opts.z ?? 0.035);
  const basePivotX = opts.pivotX ?? 1.05;
  pivot.rotation.x = basePivotX;
  pivot.rotation.z = opts.rotZ ?? 0;
  pivot.add(weaponObj);
  return { pivot, weapon: weaponObj, basePivotX };
}

/* ------------------------------------------------------------------ */
/* Герои                                                               */
/* ------------------------------------------------------------------ */

function addChaosAmulet(T, body, mats, x, y, z, scale = 1) {
  const star = mesh(T, body, G.extrude(T, 'chaosStar', (s) => starShape(s, 8, 0.1, 0.04), 0.025), mats.rune, x, y, z);
  star.scale.setScalar(scale);
  mesh(T, body, G.torus(T, 0.13 * scale, 0.012, 5, 16), mats.goldDark, x, y, z - 0.005);
}

function addQuiver(T, body, mats, torsoD, torsoLen) {
  const q = group(T, body, 0.14, torsoLen * 0.56, -torsoD * 0.62);
  q.rotation.z = -0.32;
  mesh(T, q, G.cyl(T, 0.075, 0.06, 0.56, 7), mats.leather, 0, 0, 0);
  mesh(T, q, G.torus(T, 0.076, 0.012, 5, 10), mats.goldDark, 0, 0.26, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const ox = (i - 1.5) * 0.028, oz = (i % 2) * 0.03 - 0.015;
    mesh(T, q, G.cyl(T, 0.007, 0.007, 0.32, 4), mats.darkWood, ox, 0.38, oz, false);
    mesh(T, q, G.cone(T, 0.024, 0.08, 4), i % 2 ? mats.bone : mats.cloth, ox, 0.5, oz, false).scale.z = 0.3;
  }
}

function addBoneNecklace(T, body, mats, y, z, width = 0.16) {
  for (let i = -2; i <= 2; i++) {
    const t = i / 2;
    const b = mesh(T, body, G.cone(T, 0.018, 0.08, 4), mats.bone, t * width, y - (1 - Math.abs(t)) * 0.05, z);
    b.rotation.z = Math.PI + t * 0.3;
  }
}

export function buildHeroModel(T, charLike = {}) {
  const raceId = charLike.race_id || 'human';
  const subId = charLike.subrace_id || DEFAULT_SUB[raceId] || 'empire';
  const classId = charLike.class_id || 'warrior';
  const school = charLike.mage_school || 'fire';
  const schoolColor = SCHOOL_COLORS[school] || SCHOOL_COLORS.fire;
  const eq = (charLike.equipment && typeof charLike.equipment === 'object') ? charLike.equipment : {};

  let palette = { skin: 0xe0b292, hair: 0x5b3a20, cloth: 0x273d70, primary: 0x315393, accent: 0xd9b44c, eye: 0xf3f7ff };
  let faceSpec = { iris: 0x3a7bd5, irisGlow: 0.14 };
  let dims = { height: 1.82, torsoW: 0.52, torsoD: 0.33, legFrac: 0.47, headR: 0.12, armR: 0.052 };
  const cfg = {
    ears: null, tusks: false, fangs: false, beard: null, hood: false, mask: false,
    helmet: false, horns: false, wizardHat: false, collar: false, robe: false, kilt: false,
    cape: false, pauldrons: false, armorPlate: true, spikes: false, longHair: false,
  };

  if (raceId === 'human') {
    palette.eye = 0x3a2a20; palette.eyeGlow = 0.1;
    if (subId === 'kislev') {
      palette = { ...palette, skin: 0xdab08e, hair: 0xb9955b, cloth: 0x5c2328, primary: 0x6e2b2e, accent: 0xd9c28f, fur: 0x7d5d3f, eye: 0x2d3540, eyeGlow: 0.1 };
      faceSpec.iris = 0x5cb8e8; faceSpec.irisGlow = 0.15;
      cfg.furCollar = true;
    } else if (subId === 'bretonnia') {
      palette = { ...palette, hair: 0x8a5a2b, cloth: 0x8f1d2c, primary: 0x24478f, accent: 0xe8c353, eye: 0x3a2a20, eyeGlow: 0.1 };
      faceSpec.iris = 0x3f9955; faceSpec.irisGlow = 0.15;
      cfg.plume = 0xd62f3b;
    }
  } else if (raceId === 'dwarf') {
    const beardColor = subId === 'blackbeard' ? 0x202026 : subId === 'whitebeard' ? 0xe9e9ee : 0xb84a1d;
    palette = {
      skin: subId === 'whitebeard' ? 0xd6ab8e : 0xd49d78, hair: beardColor, cloth: subId === 'whitebeard' ? 0x5b5140 : 0x4a3b2c,
      primary: subId === 'blackbeard' ? 0x4b4f58 : 0x5c636e, accent: subId === 'redbeard' ? 0xd96b2b : subId === 'blackbeard' ? 0xd4a03a : 0xe5c878,
      eye: 0x352820, eyeGlow: 0.1, steelDark: 0x454b56, leather: 0x3d2a1c, rune: subId === 'blackbeard' ? 0xff6a2b : subId === 'whitebeard' ? 0x9be8ff : 0xff9a2e,
    };
    faceSpec.iris = subId === 'blackbeard' ? 0xe09a35 : subId === 'whitebeard' ? 0x6ec8e8 : 0x3d8fd9;
    dims = { height: 1.42, torsoW: 0.64, torsoD: 0.43, legFrac: 0.4, headR: 0.158, armR: 0.064, hipX: 0.15 };
    cfg.beard = { color: beardColor };
    cfg.helmet = classId !== 'rogue';
    cfg.horns = subId === 'blackbeard' && classId === 'warrior';
    cfg.jawWide = true;
    cfg.kilt = classId === 'rogue';
  } else if (raceId === 'vampire') {
    const subAccent = subId === 'poison' ? 0x62e86b : subId === 'necronomicon' ? 0xb34dff : 0xe02440;
    palette = {
      skin: 0xe8e2f0, hair: 0x16121c, cloth: 0x1b1424, primary: subId === 'poison' ? 0x244d2c : 0x4b152a,
      accent: subAccent, accentGlow: subAccent, eye: subId === 'poison' ? 0x7dff4a : 0xff2244, rune: subAccent,
      steel: 0xc5cdd9, steelDark: 0x2a2433, cape: 0x3b0d1d,
    };
    faceSpec = { iris: subId === 'poison' ? 0x62e820 : subId === 'necronomicon' ? 0xa82eff : 0xd81430, irisGlow: 0.35 };
    dims = { height: 1.88, torsoW: 0.47, torsoD: 0.29, legFrac: 0.49, headR: 0.114, armR: 0.045 };
    cfg.fangs = true;
    cfg.collar = true;
    cfg.longHair = true;
  } else if (raceId === 'elf') {
    if (subId === 'high') {
      palette = { skin: 0xf1d2b3, hair: 0xf0cf6b, cloth: 0xefe4c2, primary: 0x2b4f9c, accent: 0xf0c84e, eye: 0x3d4a38, eyeGlow: 0.1, rune: 0xffd84a };
      faceSpec = { iris: 0x2e92f2, irisGlow: 0.18 };
    } else if (subId === 'dark') {
      palette = { skin: 0x7d749c, hair: 0xe6ecf7, cloth: 0x2b1b42, primary: 0x3d235c, accent: 0xb55cff, eye: 0xff3f81, rune: 0xc86bff, steelDark: 0x251b33 };
      faceSpec = { iris: 0xc82ee8, irisGlow: 0.38 };
    } else {
      palette = { skin: 0xd9b08c, hair: 0x8c5c28, cloth: 0x2d5a33, primary: 0x476b35, accent: 0xd2b158, eye: 0x3a3220, eyeGlow: 0.1, rune: 0x6fe37d, leather: 0x5a4228 };
      faceSpec = { iris: 0x3cb34c, irisGlow: 0.16 };
    }
    dims = { height: 1.86, torsoW: 0.45, torsoD: 0.28, legFrac: 0.49, headR: 0.113, armR: 0.044 };
    cfg.ears = { r: 0.028, len: 0.205, up: 0.56 };
    cfg.longHair = true;
    cfg.cape = true;
  } else if (raceId === 'greenskin') {
    if (subId === 'goblin') {
      palette = { skin: 0x7bb042, hair: 0x2c2418, cloth: 0x5c3f24, primary: 0x76502b, accent: 0xc99a3b, eye: 0xffd23f, rune: 0x8aff2a };
      faceSpec = { iris: 0xe8b81e, irisGlow: 0.25 };
      dims = { height: 1.32, torsoW: 0.39, torsoD: 0.28, legFrac: 0.42, headR: 0.148, armR: 0.04 };
      cfg.ears = { r: 0.048, len: 0.32, up: 0.08 };
      cfg.tusks = true;
      cfg.browAngle = -0.3;
      cfg.jawWide = true;
      cfg.kilt = true;
    } else {
      const wild = subId === 'wild_ork';
      palette = {
        skin: wild ? 0x5e9338 : 0x4f8c36, hair: 0x1d2217, cloth: wild ? 0x5b2d1e : 0x4b3522,
        primary: wild ? 0x6b3824 : 0x55606c, accent: wild ? 0xe8e0c8 : 0xb8923d, eye: wild ? 0xff542e : 0xffc247,
        rune: wild ? 0x9dff2a : 0x8aff2a, fur: 0x5b4030, steelDark: wild ? 0x4a3b30 : 0x3f464f,
      };
      faceSpec = { iris: wild ? 0xff5a12 : 0xe85414, irisGlow: 0.32 };
      dims = { height: wild ? 2.02 : 1.98, torsoW: 0.68, torsoD: 0.44, legFrac: 0.46, headR: 0.15, armR: 0.078, hipX: 0.16 };
      cfg.ears = { r: 0.05, len: 0.19, up: 0.2 };
      cfg.tusks = true;
      cfg.jawWide = true;
      cfg.browAngle = -0.34;
      cfg.kilt = true;
      if (wild) cfg.pauldronSpikesBone = true;
    }
  }

  // Классовый силуэт поверх расовых черт
  let weaponKind = 'sword';
  let offhandKind = null;
  let bowKind = false;
  let staffKind = null;

  if (classId === 'warrior') {
    cfg.pauldrons = true;
    cfg.cape = true;
    cfg.capeMatKey = 'primary';
    if (raceId === 'human' || raceId === 'dwarf') cfg.helmet = true;
    if (raceId === 'human' && subId === 'empire') cfg.plume = 0xc8332b;
    if (raceId === 'vampire' || raceId === 'greenskin') { cfg.helmet = true; cfg.horns = true; }
    if (raceId === 'elf') { cfg.helmet = false; cfg.plume = palette.accent; }
    if (raceId === 'elf' && subId === 'dark') { cfg.spikes = true; }
    if (raceId === 'greenskin' && !cfg.beard) cfg.helmet = true;
  } else if (classId === 'mage') {
    cfg.robe = true;
    cfg.armorPlate = false;
    cfg.pauldrons = false;
    cfg.helmet = false;
    cfg.cape = true;
    staffKind = 'mage';
    weaponKind = 'staff';
    if (raceId === 'human' || raceId === 'elf') cfg.wizardHat = true;
    else if (raceId === 'vampire' || raceId === 'greenskin') cfg.hood = true;
    else { cfg.helmet = true; cfg.hood = false; }
  } else if (classId === 'rogue') {
    cfg.hood = true;
    cfg.mask = false; // у героев масок нет!
    cfg.helmet = false;
    cfg.wizardHat = false;
    cfg.armorPlate = false;
    cfg.pauldrons = raceId === 'elf' && subId === 'dark';
    if (raceId === 'elf' && subId === 'dark') cfg.spikes = true;
    cfg.cape = true;
    cfg.capeLengthFactor = 0.72;
    if (raceId === 'dwarf') {
      // Гном-разбойник без шлема и капюшона: видны причёска, борода и кожаный обруч
      cfg.hood = false;
      cfg.headband = true;
    }
    weaponKind = 'dagger';
    offhandKind = 'dagger';
  } else if (classId === 'hunter') {
    cfg.hood = raceId !== 'greenskin' && raceId !== 'dwarf';
    cfg.headband = raceId === 'dwarf' || raceId === 'greenskin';
    cfg.helmet = false;
    cfg.wizardHat = false;
    cfg.pauldrons = raceId === 'dwarf';
    cfg.cape = false;
    bowKind = true;
    weaponKind = 'bow';
  } else if (classId === 'shaman') {
    cfg.helmet = false;
    cfg.wizardHat = false;
    // Лесной эльф-шаман — открытое лицо, обруч с камнем и лиственный воротник
    cfg.hood = raceId === 'elf' && subId !== 'wood';
    cfg.headband = (raceId === 'dwarf' || (raceId === 'elf' && subId === 'wood'));
    cfg.robe = raceId === 'elf';
    cfg.kilt = raceId !== 'elf';
    cfg.armorPlate = false;
    cfg.pauldrons = true;
    cfg.spikes = true;
    cfg.spikeMatBone = true;
    cfg.cape = raceId === 'elf' && subId === 'wood';
    staffKind = 'shaman';
    weaponKind = 'shamanStaff';
  }

  if (eq.cloak && !cfg.cape) cfg.cape = true;
  if (eq.helmet && classId === 'hunter') cfg.helmet = true;

  // Цветовые материалы расового/подрасного палитра
  const mats = makeBaseMaterials(T, [], palette);
  mats.heroPrimary = mats.primary;
  mats.hair.color.setHex(palette.hair);

  const runeGlow = makeMat(T, mats._list, { color: schoolColor, emissive: schoolColor, emissiveIntensity: 1.4, roughness: 0.4 });
  const rogueHoodHex = raceId === 'human'
    ? (subId === 'kislev' ? 0x3b2626 : subId === 'bretonnia' ? 0x381b26 : 0x262c38)
    : raceId === 'elf' ? (subId === 'dark' ? 0x241633 : subId === 'high' ? 0x2b3f6b : 0x28452c)
    : raceId === 'greenskin' ? 0x4b3a26 : 0x2a2236;

  const cfgFinal = {
    ...dims, ...cfg,
    mats,
    torsoMat: classId === 'rogue' || classId === 'hunter' ? mats.leather : undefined,
    armorMat: mats.primary,
    plateMat: cfg.armorPlate
      ? (raceId === 'dwarf' ? mats.steel : raceId === 'human' && subId === 'empire' ? mats.steel : mats.steelDark)
      : mats.primary,
    pauldronMat: raceId === 'greenskin' && subId === 'wild_ork'
      ? mats.bone
      : (raceId === 'elf' && subId === 'dark' ? mats.blackIron : (raceId === 'human' || raceId === 'dwarf') ? mats.steel : mats.steelDark),
    pauldronTrim: cfg.pauldrons && (raceId === 'dwarf' || raceId === 'human' || (raceId === 'elf' && subId === 'high') || raceId === 'vampire') ? mats.gold : null,
    pauldronRuneMat: raceId === 'dwarf' && cfg.pauldrons ? mats.rune : (classId === 'shaman' && raceId === 'greenskin' ? mats.rune : null),
    sleeveMat: cfg.robe || classId === 'mage' ? mats.cloth : (classId === 'rogue' || classId === 'hunter' ? mats.leather : mats.primary),
    gauntletMat: classId === 'rogue' || classId === 'hunter' || classId === 'shaman' ? mats.leather : mats.steelDark,
    bootMat: mats.leather,
    legMat: cfg.robe ? mats.cloth : (classId === 'rogue' ? mats.leather : mats.steelDark),
    capeMat: raceId === 'vampire'
      ? makeMat(T, mats._list, { color: 0x3d0e20, roughness: 0.85, side: T.DoubleSide })
      : mats.primary,
    hoodMat: classId === 'rogue'
      ? makeMat(T, mats._list, { color: rogueHoodHex, roughness: 0.86, side: T.DoubleSide })
      : classId === 'mage' ? mats.primary : mats.cloth,
    hatMat: mats.primary,
    eyeMat: mats.eye,
    irisColor: faceSpec.iris,
    irisGlow: faceSpec.irisGlow,
    browTilt: raceId === 'greenskin' ? (subId === 'goblin' ? 0.28 : 0.32) : raceId === 'dwarf' ? 0.24 : raceId === 'vampire' ? 0.2 : raceId === 'elf' ? 0.12 : 0.14,
    browThick: raceId === 'dwarf' || raceId === 'greenskin' ? 0.11 : 0.082,
    browWidth: raceId === 'dwarf' ? 0.54 : 0.5,
    noseWidth: subId === 'goblin' ? 0.12 : raceId === 'dwarf' ? 0.165 : raceId === 'greenskin' ? 0.16 : 0.148,
    noseLen: subId === 'goblin' ? 0.6 : raceId === 'dwarf' ? 0.52 : 0.48,
    mouthWidth: subId === 'goblin' ? 0.4 : raceId === 'dwarf' || raceId === 'greenskin' ? 0.37 : raceId === 'vampire' ? 0.3 : 0.34,
    mouthYFactor: raceId === 'dwarf' ? -0.44 : -0.45,
    teeth: raceId === 'greenskin',
    helmetTrim: mats.gold,
    headbandMat: classId === 'shaman' && raceId === 'elf' ? mats.gold : mats.leather,
    headbandGem: classId === 'shaman' ? runeGlow : null,
    gemMat: classId === 'mage' || classId === 'shaman' ? runeGlow : mats.accent,
    spikeMat: raceId === 'greenskin' || classId === 'shaman' ? mats.bone : (raceId === 'elf' && subId === 'dark' ? mats.steelDark : mats.steel),
    armorPlate: cfg.armorPlate,
  };
  // Для магов балахон цвета школы с рунным кантом, для тёмных эльфов — тёмный
  if (classId === 'mage') {
    mats.primary.color.setHex(school === 'fire' ? 0x7e2c1a : school === 'dark' ? 0x3b1d5e : school === 'life' ? 0x275c39 : school === 'beast' ? 0x3e4a24 : school === 'light' ? 0x8a702c : 0x3c5e22);
  }

  const h = buildHumanoid(T, cfgFinal);
  const { body, armL, armR } = h.rig;
  const extras = [];
  const extraArms = [];
  const halfD = dims.torsoD * 0.55;
  const chestZ = (cfgFinal.armorPlate !== false ? 0.615 : 0.55) * dims.torsoD;

  // ---------- Расовые и подрасные акценты брони и убора ----------
  if (raceId === 'human' && subId === 'kislev') {
    // Пышный меховой воротник из меховых кусков вокруг шеи
    mesh(T, body, G.torus(T, dims.torsoW * 0.43, 0.055, 6, 12), mats.fur, 0, h.torsoLen * 0.92, 0).rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tuft = mesh(T, body, G.dodec(T, 0.058), mats.fur,
        Math.cos(a) * dims.torsoW * 0.44, h.torsoLen * 0.89, Math.sin(a) * dims.torsoW * 0.44);
      tuft.scale.set(1.1, 0.85, 1.0);
    }
    // Меховые обшлага высоких сапог (выше нижнего края ступни — пол не затрагивается)
    for (const lg of [h.rig.legL, h.rig.legR]) {
      if (lg) mesh(T, lg, G.torus(T, 0.095, 0.032, 5, 10), mats.fur, 0, -h.hipY * 0.47, 0).rotation.x = Math.PI / 2;
    }
    if (!cfgFinal.helmet && !cfgFinal.hood && !cfgFinal.wizardHat) {
      mesh(T, h.rig.head, G.cyl(T, h.headR * 1.22, h.headR * 1.3, 0.16, 8), mats.fur, 0, h.headY + h.headR * 1.25, -0.01);
      mesh(T, h.rig.head, G.cyl(T, h.headR * 1.31, h.headR * 1.32, 0.04, 8), mats.goldDark, 0, h.headY + h.headR * 1.0, -0.01);
    }
  }
  if (raceId === 'human' && subId === 'empire' && (classId === 'warrior' || classId === 'hunter')) {
    // Золотой крест Империи на нагруднике
    mesh(T, body, G.box(T, 1, 1, 1), mats.gold, 0, h.torsoLen * 0.66, chestZ + 0.01).scale.set(0.028, 0.17, 0.02);
    mesh(T, body, G.box(T, 1, 1, 1), mats.gold, 0, h.torsoLen * 0.69, chestZ + 0.012).scale.set(0.12, 0.028, 0.02);
  }
  if (raceId === 'human' && subId === 'bretonnia' && cfgFinal.armorPlate) {
    // Гербовый шеврон Бретоннии на сюрко/латах
    const chL = mesh(T, body, G.box(T, 1, 1, 1), mats.gold, -0.055, h.torsoLen * 0.65, chestZ + 0.012);
    chL.scale.set(0.028, 0.15, 0.02); chL.rotation.z = -0.55;
    const chR = mesh(T, body, G.box(T, 1, 1, 1), mats.gold, 0.055, h.torsoLen * 0.65, chestZ + 0.012);
    chR.scale.set(0.028, 0.15, 0.02); chR.rotation.z = 0.55;
  }
  if (raceId === 'dwarf') {
    // Квадратная золотая/бронзовая кованая окантовка кирасы
    if (cfgFinal.armorPlate) {
      for (const side of [-1, 1]) {
        mesh(T, body, G.box(T, 1, 1, 1), mats.goldDark, side * dims.torsoW * 0.27, h.torsoLen * 0.6, chestZ + 0.004)
          .scale.set(0.026, h.torsoLen * 0.38, 0.02);
      }
      mesh(T, body, G.box(T, 1, 1, 1), mats.gold, 0, h.torsoLen * 0.78, chestZ + 0.006).scale.set(dims.torsoW * 0.56, 0.028, 0.02);
      // Рунная полоса на центре кирасы
      mesh(T, body, G.box(T, 1, 1, 1), mats.rune, 0, h.torsoLen * 0.55, chestZ + 0.012, false).scale.set(0.035, 0.11, 0.016);
    }
    if (subId === 'blackbeard') {
      // Тёмные железные цепи на поясе и груди у чернобородых
      for (let i = -1; i <= 1; i++) {
        const link = mesh(T, body, G.torus(T, 0.03, 0.01, 4, 8), mats.blackIron, i * 0.06, h.torsoLen * 0.21 - Math.abs(i) * 0.012, chestZ + 0.01);
        link.rotation.y = i % 2 ? Math.PI / 2 : 0;
      }
    }
  }
  if (raceId === 'vampire') {
    // Серебряная роза с пряжкой на груди
    mesh(T, body, G.torus(T, 0.045, 0.01, 5, 10), mats.gold, 0, h.torsoLen * 0.78, chestZ + 0.01);
    mesh(T, body, G.dodec(T, 0.036), mats.steelBright, 0, h.torsoLen * 0.78, chestZ + 0.014).scale.z = 0.6;
    if (subId === 'poison') {
      // Ядовито-зелёные и фиолетовые ампулы на поясе
      const vialMat = makeMat(T, mats._list, { color: 0x62ff7a, emissive: 0x35e84f, emissiveIntensity: 0.9, roughness: 0.3 });
      for (let i = 0; i < 3; i++) {
        mesh(T, body, G.cyl(T, 0.018, 0.018, 0.085, 6), vialMat, dims.torsoW * (0.28 + i * 0.075), h.torsoLen * 0.17, chestZ * 0.85).rotation.z = -0.15;
        mesh(T, body, G.box(T, 0.024, 0.018, 0.024), mats.bone, dims.torsoW * (0.28 + i * 0.075), h.torsoLen * 0.21, chestZ * 0.85, false);
      }
    } else if (subId === 'necronomicon') {
      // Гримуар на поясе с оком-эмблемой
      const bk = group(T, body, -dims.torsoW * 0.44, h.torsoLen * 0.16, chestZ * 0.85);
      bk.rotation.z = 0.15;
      mesh(T, bk, G.box(T, 0.13, 0.17, 0.05), mats.blackIron, 0, 0, 0);
      mesh(T, bk, G.box(T, 0.115, 0.15, 0.052), mats.bone, 0.006, 0, 0);
      mesh(T, bk, G.oct(T, 0.026), mats.rune, -0.01, 0, 0.03, false).scale.z = 0.4;
    } else {
      // Кубок жажды крови у пояса
      mesh(T, body, G.cyl(T, 0.036, 0.022, 0.06, 6), mats.gold, -dims.torsoW * 0.44, h.torsoLen * 0.17, chestZ * 0.85);
      mesh(T, body, G.sph(T, 0.024, 5, 4), mats.rune, -dims.torsoW * 0.44, h.torsoLen * 0.2, chestZ * 0.85, false);
    }
  }
  if (raceId === 'elf') {
    if (subId === 'high' && !cfgFinal.wizardHat && !cfgFinal.hood) {
      const circ = mesh(T, h.rig.head, G.torus(T, h.headR * 1.1, 0.012, 5, 16), mats.gold, 0, h.headR * 1.45, 0);
      circ.rotation.x = Math.PI / 2 - 0.12;
      mesh(T, h.rig.head, G.oct(T, h.headR * 0.11), mats.rune, 0, h.headY + h.headR * 0.82, h.headR * 1.06, false).scale.z = 0.5;
    }
    if (subId === 'dark') {
      for (const side of [-1, 1]) {
        const earRing = mesh(T, h.rig.head, G.torus(T, 0.018, 0.005, 4, 8), mats.gold, side * h.headR * 1.06, h.headY - h.headR * 0.02, h.headR * 0.08);
        earRing.rotation.y = Math.PI / 2;
      }
    }
    if (subId === 'wood') {
      // Лиственный воротник из зелёных листьев вокруг плеч и лиственный узор на плаще
      const leafMatW = makeMat(T, mats._list, { color: 0x55a83e, roughness: 0.74, side: T.DoubleSide, emissive: 0x12380c, emissiveIntensity: 0.25 });
      const leafMatGold = makeMat(T, mats._list, { color: 0x9ec44b, roughness: 0.72, side: T.DoubleSide });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const lf = mesh(T, body, G.sph(T, 1, 6, 4), i % 2 ? leafMatW : leafMatGold,
          Math.cos(a) * dims.torsoW * 0.48, h.torsoLen * 0.87 + (i % 2) * 0.02, Math.sin(a) * dims.torsoD * 0.55, false);
        lf.scale.set(0.075, 0.018, 0.036);
        lf.rotation.set(0.2, -a, Math.sin(a) * 0.4);
      }
      if (h.rig.cape) {
        for (let i = 0; i < 5; i++) {
          const cl = mesh(T, h.rig.cape, G.oct(T, 0.045), i % 2 ? mats.accent : leafMatW,
            ((i % 2) ? 0.12 : -0.12) * (1 - i * 0.1), -0.22 - i * 0.2, -0.026, false);
          cl.scale.set(0.75, 1.5, 0.22);
          cl.rotation.z = (i % 2 ? -1 : 1) * 0.45;
        }
      }
    }
  }
  if (raceId === 'greenskin' && subId === 'wild_ork') {
    // Маска-череп НА ЛБУ (высоко над бровями, лицо и клыки открыты), раскрасы и перья
    addSkull(T, h.rig.head, mats, 0, h.headY + h.headR * 0.94, h.headR * 0.78, 0.66);
    const paintMat = makeMat(T, mats._list, { color: 0xc93022, roughness: 0.8 });
    for (const side of [-1, 1]) {
      const bar = mesh(T, h.rig.head, G.box(T, 1, 1, 1), paintMat, side * h.headR * 0.67, h.headY - h.headR * 0.06, h.headR * 0.76, false);
      bar.scale.set(0.032 * h.headR / 0.15 * 1.0, 0.2 * h.headR, 0.05 * h.headR);
      bar.rotation.z = side * 0.35;
    }
    mesh(T, body, G.box(T, dims.torsoW * 0.75, 0.035, 0.02), mats.bone, 0, h.torsoLen * 0.62, halfD + 0.03).rotation.z = 0.4;
    mesh(T, body, G.box(T, dims.torsoW * 0.75, 0.035, 0.02), mats.bone, 0, h.torsoLen * 0.52, halfD + 0.03).rotation.z = 0.4;
    addBoneNecklace(T, body, mats, h.torsoLen * 0.78, halfD + 0.035, 0.18);
    for (let i = 0; i < 3; i++) {
      const fe = mesh(T, h.rig.head, G.cone(T, 0.024, 0.26, 4), i === 1 ? mats.rune : mats.accent, -h.headR * 1.1 - i * 0.02, h.headY + h.headR * 0.85, -h.headR * 0.2, false);
      fe.rotation.z = 0.35 + i * 0.18;
      fe.scale.z = 0.35;
    }
  }

  // ---------- Классовые детали костюма ----------
  if (classId === 'mage') {
    // Длинные рукава с золотыми манжетами, пояс с сумкой и книгой заклинаний
    for (const ag of [armL, armR]) {
      const cuff = mesh(T, ag, G.torus(T, dims.armR * 0.82, 0.012, 5, 10), mats.gold, 0, -h.armLen * 0.91, 0.01);
      cuff.rotation.x = Math.PI / 2;
    }
    mesh(T, body, G.dodec(T, 0.065), mats.leather, dims.torsoW * 0.46, h.torsoLen * 0.13, chestZ * 0.78).scale.set(1, 1.15, 0.85);
    const bk = group(T, body, -dims.torsoW * 0.45, h.torsoLen * 0.15, chestZ * 0.82);
    bk.rotation.z = 0.12;
    mesh(T, bk, G.box(T, 0.11, 0.15, 0.045), mats.leather, 0, 0, 0);
    mesh(T, bk, G.box(T, 0.095, 0.13, 0.048), mats.bone, 0.006, 0, 0);
    mesh(T, bk, G.box(T, 0.028, 0.018, 0.055), mats.gold, -0.02, 0, 0);
    // Светящиеся руны школы на подоле мантии
    for (let i = -1; i <= 1; i++) {
      const rm = mesh(T, body, G.oct(T, 0.028), runeGlow, i * dims.torsoW * 0.24, -h.hipY * 0.3, dims.torsoW * 0.55, false);
      rm.scale.set(0.8, 1.4, 0.3);
    }
  } else if (classId === 'rogue') {
    // Перекрестные кожаные ремешки с золотой пряжкой поверх тёмной кожаной куртки
    const strapMat = makeMat(T, mats._list, { color: 0x241811, roughness: 0.88 });
    for (const dir of [-1, 1]) {
      const st = mesh(T, body, G.box(T, 1, 1, 1), strapMat, 0, h.torsoLen * 0.56, chestZ + 0.012);
      st.scale.set(0.042, h.torsoLen * 0.86, 0.026);
      st.rotation.z = dir * 0.58;
    }
    mesh(T, body, G.box(T, 1, 1, 1), mats.gold, 0, h.torsoLen * 0.56, chestZ + 0.03).scale.set(0.065, 0.06, 0.025);
  }

  let weaponPivot = null, offhandPivot = null, bowPivot = null;
  let basePivotX = 1.05;

  if (classId === 'warrior') {
    const isDwarf = raceId === 'dwarf';
    const sw = isDwarf
      ? makeRuneHammer(T, mats, { scale: 1.06 })
      : makeSword(T, mats, {
          length: 1.12, bladeW: 0.105,
          bladeMat: raceId === 'elf' && subId === 'high' ? mats.steelBright : mats.steel,
          guardMat: mats.gold, gripMat: mats.leather,
        });
    const w = attachWeapon(T, armR, h.armLen, sw, { pivotX: 1.05 });
    weaponPivot = w.pivot;
    basePivotX = w.basePivotX;
    if (isDwarf) weaponKind = 'hammer';
    // Щит на левой руке — отдельная группа, повёрнутая плоскостью наружу
    const shieldHolder = group(T, armL, -0.11, -h.armLen * 0.6, 0.09);
    shieldHolder.rotation.y = -Math.PI / 2;
    const sh = makeShield(T, mats, { scale: isDwarf ? 0.94 : 0.86, faceMat: mats.primary, bossMat: mats.gold });
    if (raceId === 'human' && subId === 'empire') {
      mesh(T, sh, G.box(T, 0.035, 0.42, 0.02), mats.gold, 0, 0.02, 0.072, false);
      mesh(T, sh, G.box(T, 0.28, 0.035, 0.02), mats.gold, 0, 0.1, 0.072, false);
    } else if (raceId === 'dwarf') {
      // Рунные вертикальные планки на гномьем щите
      for (const sx of [-0.13, 0.13]) mesh(T, sh, G.box(T, 0.025, 0.36, 0.02), mats.goldDark, sx, 0.04, 0.07, false);
    }
    shieldHolder.add(sh);
    h.rig.shield = shieldHolder;
  } else if (classId === 'mage' || classId === 'shaman') {
    const isWoodElfShaman = raceId === 'elf' && subId === 'wood' && classId === 'shaman';
    const st = isWoodElfShaman
      ? buildBranchStaff(T, mats)
      : makeStaff(T, mats, {
          kind: staffKind === 'shaman' ? 'shaman' : 'mage',
          color: classId === 'shaman' && raceId === 'greenskin' ? SCHOOL_COLORS.greenskin : schoolColor,
        });
    st.scale.setScalar(Math.min(1.25, Math.max(0.55, (handWorldY(h) - 0.03) / 0.63)));
    const w = attachWeapon(T, armR, h.armLen, st, { pivotX: 0.16, x: 0.045, z: 0.03, rotZ: -0.14 });
    weaponPivot = w.pivot;
    basePivotX = w.basePivotX;
    weaponPivot.userData.isStaff = true;
    weaponPivot.userData.orbMat = st.userData.orbMat;
    if (isWoodElfShaman) weaponPivot.userData.branchStaff = st;
    if (classId === 'shaman' && !isWoodElfShaman) {
      addBoneNecklace(T, body, mats, h.torsoLen * 0.75, halfD + 0.04, 0.17);
    } else if (isWoodElfShaman) {
      // Лесной амулет из золотого семени и листьев вместо черепов
      mesh(T, body, G.ico(T, 0.032, 0), mats.gold, 0, h.torsoLen * 0.68, chestZ + 0.02, false).scale.y = 1.4;
    }
  } else if (classId === 'rogue') {
    const d1 = makeDagger(T, mats, { glowMat: mats.steelBright });
    const w1 = attachWeapon(T, armR, h.armLen, d1, { pivotX: 1.1 });
    weaponPivot = w1.pivot;
    basePivotX = w1.basePivotX;
    const d2 = makeDagger(T, mats, { glowMat: mats.steelBright });
    const w2 = attachWeapon(T, armL, h.armLen, d2, { pivotX: 1.1 });
    offhandPivot = w2.pivot;
  } else if (classId === 'hunter') {
    const bow = makeBow(T, mats);
    bow.scale.setScalar(Math.min(1.08, Math.max(0.5, (handWorldY(h) - 0.03) / 0.76)));
    bowPivot = group(T, armL, 0, -h.armLen * 0.96, 0.1);
    bowPivot.add(bow);
    addQuiver(T, body, mats, dims.torsoD, h.torsoLen);
    // Нож на поясе
    const knife = makeDagger(T, mats);
    knife.scale.setScalar(0.65);
    knife.position.set(dims.torsoW * 0.48, h.torsoLen * 0.12, 0.04);
    knife.rotation.z = -0.4;
    body.add(knife);
  }

  // Экипировочные блестящие дополнения
  if (eq.armor) {
    mesh(T, body, G.box(T, dims.torsoW * 0.72, 0.035, 0.03), mats.gold, 0, h.torsoLen * 0.78, chestZ + 0.03, false);
  }
  if (eq.helmet) {
    mesh(T, h.rig.head, G.box(T, h.headR * 2.1, 0.03, 0.03), mats.gold, 0, h.headY + h.headR * 0.72, h.headR * 1.02, false);
  }
  if (eq.trinket || eq.ring) {
    mesh(T, body, G.ico(T, 0.035, 0), runeGlow, 0, h.torsoLen * 0.52, chestZ + 0.04, false);
  }

  return finalizeModel(T, h, mats, {
    raceId, subId, classId, schoolColor, weaponKind, weaponPivot, offhandPivot, bowPivot,
    basePivotX, staffMode: !!staffKind, extras, extraArms,
    caster: classId === 'mage' || classId === 'shaman',
  });
}

function handWorldY(h) {
  return (h.hipY + h.shoulderY - h.armLen) * h.innerScale;
}

function fitStaffLocal(st, h) {
  const localHandY = h.hipY + h.shoulderY - h.armLen;
  st.scale.setScalar(Math.min(1.3, Math.max(0.55, (localHandY - 0.03) / 0.63)));
}

function finalizeModel(T, h, mats, extra) {
  h.root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(h.root);
  const height = Number.isFinite(box.max.y) ? (box.max.y - Math.min(0, box.min.y)) : 2;
  const halfWidth = Number.isFinite(box.max.x) ? Math.max(0.25, (box.max.x - box.min.x) / 2) : 0.4;
  // Сохраняем базовые углы плеч для пользовательских анимаций
  for (const k of ['armL', 'armR', 'legL', 'legR', 'head', 'body']) {
    if (h.rig[k]) h.rig[k].userData.baseRx = h.rig[k].rotation.x;
  }
  const headTopY = h.headTopLocal.y * h.innerScale;
  const armR = h.rig.armR;
  if (armR && extra.weaponPivot) {
    // Расчётная досягаемость клинка вперёд от центра фигуры при вытянутой руке
    extra.weaponReach = (h.armLen + (extra.weaponKind === 'dagger' ? 0.55 : extra.staffMode ? 0.8 : 1.15)) * h.innerScale;
  } else {
    extra.weaponReach = 1.1;
  }
  return {
    root: h.root,
    inner: h.inner,
    rig: h.rig,
    mats: mats._list || mats,
    materials: mats._list || mats,
    faceParts: h.faceParts || extra.faceParts || [],
    height,
    totalHeight: height,
    headTopY,
    halfWidth,
    bodyHalfWidth: h.bodyHalfWidth || Math.min(halfWidth, 0.7),
    chestLocal: h.chestLocal,
    headTopLocal: h.headTopLocal,
    innerScale: h.innerScale,
    armLen: h.armLen,
    extraArms: extra.extraArms || [],
    extras: extra.extras || [],
    ...extra,
  };
}

/* ------------------------------------------------------------------ */
/* Враги Хаоса и боссы                                                 */
/* ------------------------------------------------------------------ */

function addSkull(T, parent, mats, x, y, z, s = 1) {
  const g = group(T, parent, x, y, z);
  const cr = mesh(T, g, G.sph(T, 0.09 * s, 7, 5), mats.bone, 0, 0.02 * s, 0);
  cr.scale.set(1, 1.05, 0.95);
  mesh(T, g, G.box(T, 0.1 * s, 0.06 * s, 0.1 * s), mats.bone, 0, -0.062 * s, 0.025 * s);
  for (const side of [-1, 1]) {
    mesh(T, g, G.sph(T, 0.024 * s, 5, 4), mats.blackIron, side * 0.034 * s, 0.025 * s, 0.08 * s, false);
  }
  g.scale.setScalar(1);
  return g;
}

function makeBell(T, mats, scale = 1) {
  const pivot = group(T, null);
  // Пивот у верхнего кольца — колокол раскачивается вниз
  mesh(T, pivot, G.torus(T, 0.045 * scale, 0.012 * scale, 5, 10), mats.rust, 0, -0.02 * scale, 0);
  mesh(T, pivot, G.cone(T, 0.19 * scale, 0.34 * scale, 8), mats.goldDark, 0, -0.21 * scale, 0).scale.z = 1;
  mesh(T, pivot, G.torus(T, 0.18 * scale, 0.018 * scale, 5, 12), mats.rust, 0, -0.37 * scale, 0).rotation.x = Math.PI / 2;
  mesh(T, pivot, G.sph(T, 0.04 * scale, 5, 4), mats.blackIron, 0, -0.39 * scale, 0);
  return pivot;
}

function makeClaw(T, mats, side = -1, scale = 1) {
  const g = group(T, null);
  const clawMat = mats.clawMat || mats.primary;
  const palm = mesh(T, g, G.dodec(T, 0.11 * scale), clawMat, 0, -0.06 * scale, 0);
  palm.scale.set(1.1, 1, 1.2);
  // Верхний и нижний зубцы клешни
  const p1 = segBetween(T, g, clawMat, [0, -0.1 * scale, 0.05 * scale], [side * 0.05 * scale, -0.38 * scale, 0.22 * scale], 0.065 * scale, 0.012 * scale);
  const p2 = segBetween(T, g, clawMat, [0, -0.06 * scale, 0.08 * scale], [-side * 0.06 * scale, -0.28 * scale, 0.28 * scale], 0.045 * scale, 0.01 * scale);
  p1.castShadow = true; p2.castShadow = true;
  return g;
}

function makeWing(T, mats, side = 1, scale = 1, membraneMat) {
  const w = group(T, null);
  const mat = membraneMat || mats.wingMat || mats.primary;
  mesh(T, w, G.extrude(T, `wing:${side}:${K(scale)}`, (s) => {
    s.moveTo(0, 0);
    s.lineTo(side * 0.55 * scale, 0.52 * scale);
    s.lineTo(side * 1.35 * scale, 0.88 * scale);
    s.lineTo(side * 1.22 * scale, 0.22 * scale);
    s.lineTo(side * 1.05 * scale, -0.12 * scale);
    s.lineTo(side * 0.78 * scale, 0.04 * scale);
    s.lineTo(side * 0.52 * scale, -0.28 * scale);
    s.lineTo(side * 0.22 * scale, -0.12 * scale);
    s.closePath();
  }, 0.03), mat, 0, 0, 0);
  segBetween(T, w, mats.blackIron, [0, 0, 0], [side * 1.35 * scale, 0.88 * scale, 0], 0.035 * scale, 0.015 * scale);
  segBetween(T, w, mats.blackIron, [0, 0, 0], [side * 1.05 * scale, -0.12 * scale, 0], 0.03 * scale, 0.012 * scale);
  mesh(T, w, G.cone(T, 0.045 * scale, 0.2 * scale, 5), mats.bone, side * 1.38 * scale, 0.97 * scale, 0).rotation.z = -side * 0.4;
  return w;
}

function addBossAura(T, root, mats, radius, colorHex) {
  const am = new T.MeshBasicMaterial({
    color: colorHex, transparent: true, opacity: 0.42, blending: T.AdditiveBlending,
    depthWrite: false, side: T.DoubleSide,
  });
  mats._list.push(am);
  const ring = mesh(T, root, G.ring(T, radius * 0.78, radius, 32), am, 0, 0.02, 0, false);
  ring.rotation.x = -Math.PI / 2;
  const inner = mesh(T, root, G.ring(T, radius * 0.45, radius * 0.49, 24), am, 0, 0.018, 0, false);
  inner.rotation.x = -Math.PI / 2;
  return { ring, inner, mat: am };
}

function buildExtraArm(T, body, mats, side, shX, shoulderY, armLen, armR, sleeveMat, withWeapon, weaponType, matsRef) {
  const g = group(T, body, side * (shX + 0.03), shoulderY, 0.04);
  const upper = armLen * 0.46, fore = armLen * 0.44;
  mesh(T, g, G.cyl(T, armR * 0.95, armR * 0.8, upper, 6), sleeveMat, 0, -upper * 0.5, 0);
  mesh(T, g, G.cyl(T, armR * 0.78, armR * 0.65, fore, 6), sleeveMat, 0, -upper - fore * 0.5, 0.01);
  mesh(T, g, G.sph(T, armR * 0.8, 6, 4), mats.skin, 0, -armLen, 0.01);
  // Золотой браслет
  mesh(T, g, G.torus(T, armR * 0.9, 0.016, 5, 10), mats.gold, 0, -upper, 0).rotation.x = Math.PI / 2;
  g.rotation.z = side * 0.32;
  g.rotation.x = -0.2;
  if (weaponType === 'claw') {
    const cl = makeClaw(T, matsRef, side, 1.1);
    cl.position.set(0, -armLen, 0.02);
    g.add(cl);
  } else if (weaponType === 'blade') {
    const b = makeDagger(T, matsRef, { glowMat: mats.rune });
    b.scale.setScalar(1.5);
    const w = attachWeapon(T, g, armLen, b, { pivotX: 1.1 });
    return { group: g, pivot: w.pivot };
  }
  return { group: g, pivot: null };
}

export function buildEnemyModel(T, enemyData = {}, kind = 'mob') {
  const rawId = enemyData.id || 'cultist';
  // PvP-соперник рисуется как герой по visualChar
  if (kind === 'pvp' || enemyData.visualChar) {
    const vc = enemyData.visualChar || { race_id: 'human', class_id: 'warrior' };
    const model = buildHeroModel(T, { ...vc, name: enemyData.name });
    model.isPvP = true;
    return model;
  }
  const id = rawId.toLowerCase();
  const isBossId = ['tzinch', 'khorne', 'nurgle', 'slaanesh', 'archaon'].includes(id) || kind === 'boss' && ['tzinch', 'khorne', 'nurgle', 'slaanesh', 'archaon'].includes(id);
  const effId = isBossId ? id : id;

  const list = [];
  let mats;
  let h;
  const extras = [];
  const extraArms = [];
  let weaponPivot = null, offhandPivot = null, basePivotX = 1.05, staffMode = false;
  let auraColor = 0x9b30ff;
  let bossScale = 1;

  const finish = (opts = {}) => {
    let aura = null;
    if (opts.auraRadius) aura = addBossAura(T, h.root, mats, opts.auraRadius, opts.auraColor || auraColor);
    if (aura) extras.push({ kind: 'aura', obj: aura.ring, inner: aura.inner, mat: aura.mat });
    const model = finalizeModel(T, h, mats, {
      raceId: 'chaos', subId: effId, classId: opts.classTag || 'warrior',
      schoolColor: opts.schoolColor || auraColor, weaponKind: opts.weaponKind || 'sword',
      weaponPivot, offhandPivot, basePivotX, staffMode, extras, extraArms,
      caster: !!opts.caster, weaponReach: opts.weaponReach || 1.35,
    });
    model.isBoss = opts.isBoss ?? isBossId;
    model.enemyId = effId;
    model.auraColor = auraColor;
    return model;
  };

  if (effId === 'cultist') {
    mats = makeBaseMaterials(T, list, {
      skin: 0xc8b39b, hair: 0x2a1f30, cloth: 0x2d1540, primary: 0x4b2368, accent: 0xb8933f,
      eye: 0xe066ff, rune: 0xc43dff, steelDark: 0x2d2736,
    });
    h = buildHumanoid(T, {
      mats, height: 1.9, torsoW: 0.48, torsoD: 0.31, legFrac: 0.46, headR: 0.115, armR: 0.047,
      robe: true, hood: true, mask: false, armorPlate: false, pauldrons: false, cape: false,
      sleeveMat: mats.cloth, legMat: mats.cloth, hoodMat: mats.primary, gemMat: mats.rune,
      irisColor: 0xb84dff, irisGlow: 0.45, browTilt: 0.22,
    });
    // Рваные лохмотья, амулет Хаоса, верёвочный пояс и алые ритуальные пятна
    addChaosAmulet(T, h.rig.body, mats, 0, h.torsoLen * 0.62, 0.185, 0.9);
    const ropeMat = makeMat(T, list, { color: 0xb49a68, roughness: 0.95 });
    mesh(T, h.rig.body, G.torus(T, 0.225, 0.018, 5, 14), ropeMat, 0, h.torsoLen * 0.21, 0).rotation.x = Math.PI / 2;
    mesh(T, h.rig.body, G.cyl(T, 0.016, 0.014, 0.2, 5), ropeMat, 0.06, h.torsoLen * 0.13, 0.17).rotation.z = 0.15;
    const stainMat = makeMat(T, list, { color: 0x7d1424, roughness: 0.9 });
    for (let i = 0; i < 3; i++) {
      const st = mesh(T, h.rig.body, G.oct(T, 0.035), stainMat, (i - 1) * 0.09, -h.hipY * (0.2 + i * 0.08), 0.22, false);
      st.scale.set(1.2, 1.6, 0.25);
    }
    // Фолиант на поясе слева
    mesh(T, h.rig.body, G.box(T, 0.09, 0.12, 0.045), mats.blackIron, -0.21, h.torsoLen * 0.18, 0.1).rotation.y = 0.5;
    for (let i = -2; i <= 2; i++) {
      const strip = mesh(T, h.rig.body, G.box(T, 0.09, 0.55, 0.025), mats.cloth, i * 0.1, h.hipY * 0.42, -0.17);
      strip.rotation.z = i * 0.05;
      strip.rotation.x = 0.12;
    }
    // Ритуальный кинжал с пурпурным камнем
    const dag = makeDagger(T, mats, { glowMat: mats.rune });
    const w = attachWeapon(T, h.rig.armR, h.armLen, dag, { pivotX: 1.1 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    // Заклинательная левая ладонь со свечением
    mesh(T, h.rig.armL, G.ico(T, 0.045, 0), mats.rune, 0, -h.armLen - 0.03, 0.04, false);
    return finish({ caster: false, weaponKind: 'dagger', weaponReach: 1.05, schoolColor: 0xc43dff });
  }

  if (effId === 'warrior') {
    mats = makeBaseMaterials(T, list, {
      skin: 0xb59a8a, hair: 0x1a1a1e, cloth: 0x3a1622, primary: 0x272d38, accent: 0xb8863b,
      eye: 0xff3b24, rune: 0xff3b24, steel: 0x9aa3b0, steelDark: 0x272d38, leather: 0x3b2b20,
    });
    h = buildHumanoid(T, {
      mats, height: 2.04, torsoW: 0.64, torsoD: 0.42, legFrac: 0.47, headR: 0.128, armR: 0.07,
      armorPlate: true, pauldrons: true, pauldronSize: 0.19, spikes: true, extraSpikes: true, helmet: true, horns: true,
      hair: false, cape: true, capeMat: mats.cloth, plateMat: mats.steelDark, pauldronMat: mats.blackIron,
      pauldronTrim: mats.goldDark, helmetTrim: mats.goldDark, browColor: 0x171216, irisColor: 0xe82c1c, irisGlow: 0.4,
      browTilt: 0.28, browThick: 0.095, mouthWidth: 0.37, teeth: true,
      sleeveMat: mats.blackIron, gauntletMat: mats.blackIron, legMat: mats.blackIron, gemMat: mats.rune,
    });
    // Набедренники и рунный знак Хаоса на груди
    for (const side of [-1, 1]) {
      mesh(T, h.rig.body, G.box(T, 0.17, 0.34, 0.32), mats.blackIron, side * 0.23, -0.14, 0).rotation.z = side * 0.1;
    }
    addChaosAmulet(T, h.rig.body, mats, 0, h.torsoLen * 0.62, 0.268, 1.15);
    const gs = makeSword(T, mats, { length: 1.48, bladeW: 0.15, bladeMat: mats.steelDark, glowMat: mats.rune, horns: true, guardMat: mats.blackIron });
    const w = attachWeapon(T, h.rig.armR, h.armLen, gs, { pivotX: 1.0 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    return finish({ weaponReach: 1.65, schoolColor: 0xff3b24 });
  }

  if (effId === 'daemonette') {
    mats = makeBaseMaterials(T, list, {
      skin: 0xd9b4d8, hair: 0x3b154d, cloth: 0x4c1659, primary: 0x8e3fa8, accent: 0xe6b84c,
      eye: 0xff3fa4, rune: 0xff4fc3, steelDark: 0x4d2b5e,
    });
    mats.clawMat = makeMat(T, list, { color: 0xb968d6, roughness: 0.4, metalness: 0.2 });
    h = buildHumanoid(T, {
      mats, height: 2.02, torsoW: 0.44, torsoD: 0.28, legFrac: 0.5, headR: 0.116, armR: 0.045,
      armorPlate: false, pauldrons: false, hair: true, longHair: true, cape: false,
      irisColor: 0xee38b0, irisGlow: 0.45, browTilt: 0.2,
      sleeveMat: mats.skin, gauntletMat: mats.goldDark, legMat: mats.skin, bootMat: mats.blackIron,
    });
    // Изогнутые рога и золотой ошейник с шипами
    for (const side of [-1, 1]) {
      segBetween(T, h.rig.head, mats.goldDark, [side * 0.08, 0.2, -0.02], [side * 0.26, 0.33, -0.08], 0.038, 0.024);
      segBetween(T, h.rig.head, mats.gold, [side * 0.26, 0.33, -0.08], [side * 0.33, 0.52, 0.04], 0.024, 0.006);
    }
    // Асимметричный хитиновый панцирь-плечо справа с золотыми шипами
    const shell = mesh(T, h.rig.body, G.dodec(T, 0.15), mats.clawMat, 0.27, h.shoulderY + 0.06, 0);
    shell.scale.set(1.2, 0.82, 1.1);
    shell.rotation.z = -0.25;
    for (let i = 0; i < 3; i++) {
      const sp = mesh(T, h.rig.body, G.cone(T, 0.03, 0.2, 5), mats.gold, 0.22 + i * 0.06, h.shoulderY + 0.19, -0.04 + i * 0.04);
      sp.rotation.z = -0.4 - i * 0.2;
    }
    const collar = mesh(T, h.rig.body, G.torus(T, 0.17, 0.025, 6, 14), mats.gold, 0, h.torsoLen - 0.03, 0);
    collar.rotation.x = Math.PI / 2;
    mesh(T, h.rig.body, G.cyl(T, 0.25, 0.19, 0.36, 7), mats.primary, 0, h.torsoLen * 0.42, 0).scale.z = 0.65;
    // Клешня слева, три клинка-когтя справа
    const clawL = makeClaw(T, mats, -1, 1.35);
    clawL.position.set(0, -h.armLen, 0.02);
    h.rig.armL.add(clawL);
    for (let i = -1; i <= 1; i++) {
      const tal = segBetween(T, h.rig.armR, mats.clawMat, [i * 0.035, -h.armLen, 0.03], [i * 0.05, -h.armLen - 0.32, 0.2], 0.022, 0.004);
      tal.castShadow = true;
    }
    return finish({ weaponKind: 'claw', weaponReach: 1.15, schoolColor: 0xff4fc3 });
  }

  if (effId === 'plaguebearer') {
    mats = makeBaseMaterials(T, list, {
      skin: 0x6f8f3e, hair: 0x394a1e, cloth: 0x4b5230, primary: 0x5d7a35, accent: 0x9c7c3c,
      eye: 0xd9ff66, rune: 0x9dff2e, steel: 0x9aa08e,
    });
    const bellyMat = makeMat(T, list, { color: 0x8aa852, roughness: 0.88 });
    const soreMat = makeMat(T, list, { color: 0xb8ff3b, emissive: 0x7dff18, emissiveIntensity: 0.9, roughness: 0.5 });
    h = buildHumanoid(T, {
      mats, height: 2.05, torsoW: 0.86, torsoD: 0.72, legFrac: 0.4, headR: 0.14, armR: 0.085,
      armorPlate: false, pauldrons: false, hair: false, kilt: true, kiltMat: mats.leather,
      sleeveMat: mats.skin, gauntletMat: mats.skin, handMat: mats.skin, legMat: mats.skin,
      torsoMat: mats.skin, gemMat: mats.skin, skinMat: mats.skin,
      irisColor: 0xc8f02e, irisGlow: 0.38, browTilt: 0.3, browThick: 0.1,
      mouthWidth: 0.58, mouthHeight: 0.14, mouthColor: 0x26120e, teeth: true,
    });
    // Непропорционально вздутое ОДНОБОКОЕ брюхо и горб
    const belly = mesh(T, h.rig.body, G.sph(T, 0.44, 10, 8), bellyMat, 0.1, h.torsoLen * 0.34, 0.16);
    belly.scale.set(1.18, 0.98, 0.98);
    const hump = mesh(T, h.rig.body, G.sph(T, 0.3, 8, 6), mats.skin, 0.12, h.torsoLen * 0.72, -0.24);
    hump.scale.set(1.1, 1, 0.9);
    // Гнойные нарывы и пустулы на плече и брюхе
    const sores = [[-0.24, 0.3, 0.47], [0.2, 0.16, 0.5], [0.3, 0.52, 0.38], [-0.15, -0.05, 0.48],
      [0.36, 0.78, 0.14], [-0.34, 0.74, 0.12], [0.08, 0.06, 0.55], [0.28, -0.06, 0.5]];
    for (const [sx, sy, sz] of sores) {
      mesh(T, h.rig.body, G.sph(T, 0.05, 6, 5), soreMat, sx, h.torsoLen * 0.4 + sy * 0.5, sz, false);
    }
    // Пустула на щеке сбоку от глаза (вне лучей глаз/брови/носа/рта)
    mesh(T, h.rig.head, G.sph(T, 0.028, 6, 5), soreMat, -0.118, h.headY - h.headR * 0.32, 0.095, false);
    for (let i = 0; i < 3; i++) {
      const rib = mesh(T, h.rig.body, G.torus(T, 0.13, 0.016, 4, 10, Math.PI * 0.9), mats.bone, -0.32, h.torsoLen * (0.3 + i * 0.16), 0.22);
      rib.rotation.y = Math.PI / 2 - 0.35;
      rib.rotation.z = -0.4;
    }
    // Один большой рог и обломанный второй (голова/пасть формируются общим лицом с зубами)
    segBetween(T, h.rig.head, mats.bone, [-0.11, h.headY + 0.06, 0], [-0.3, h.headY + 0.22, 0.05], 0.055, 0.032);
    segBetween(T, h.rig.head, mats.bone, [-0.3, h.headY + 0.22, 0.05], [-0.34, h.headY + 0.42, 0.12], 0.032, 0.008);
    mesh(T, h.rig.head, G.cone(T, 0.035, 0.09, 5), mats.bone, 0.11, h.headY + 0.11, -0.01).rotation.z = -0.4;
    const cleaver = makeCleaver(T, mats, { scale: 1.35 });
    const w = attachWeapon(T, h.rig.armR, h.armLen, cleaver, { pivotX: 1.05 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    // Колокол в левой руке
    const bell = makeBell(T, mats, 1.2);
    bell.position.set(0, -h.armLen - 0.01, 0.04);
    h.rig.armL.add(bell);
    extras.push({ kind: 'pendulum', obj: bell, phase: 1.7 });
    return finish({ weaponKind: 'cleaver', weaponReach: 1.3, schoolColor: 0x8dff2e });
  }

  if (effId === 'berserker') {
    mats = makeBaseMaterials(T, list, {
      skin: 0xc28f70, hair: 0x3b1f14, cloth: 0x8f1c1c, primary: 0x8f1c1c, accent: 0xc48c32,
      eye: 0xff2e1f, rune: 0xff2e1f, steel: 0xc9ccd2, steelDark: 0x3c2222, fur: 0x6b4a33,
    });
    h = buildHumanoid(T, {
      mats, height: 2.12, torsoW: 0.74, torsoD: 0.48, legFrac: 0.47, headR: 0.135, armR: 0.082,
      armorPlate: true, pauldrons: true, pauldronSize: 0.21, spikes: true, extraSpikes: true, helmet: true, horns: true,
      plume: 0xd6221c, pauldronTrim: mats.goldDark, browColor: 0x2a1410, irisColor: 0xf22016, irisGlow: 0.5,
      browTilt: 0.34, browThick: 0.11, teeth: true, mouthWidth: 0.4,
      hair: false, kilt: true, kiltMat: mats.fur, plateMat: mats.primary, pauldronMat: mats.blackIron,
      sleeveMat: mats.primary, gauntletMat: mats.blackIron, legMat: mats.blackIron, cape: true, capeMat: mats.fur, capeLength: 1.1,
      gemMat: mats.rune,
    });
    // Меховой воротник-шкуры, черепа на поясе и чёрные цепи
    mesh(T, h.rig.body, G.torus(T, 0.33, 0.1, 6, 10), mats.fur, 0, h.torsoLen * 0.86, -0.02).rotation.x = Math.PI / 2;
    for (const sx of [-0.18, 0, 0.18]) addSkull(T, h.rig.body, mats, sx, h.torsoLen * 0.16, 0.28, 0.75);
    for (let i = -3; i <= 3; i++) {
      const ch = mesh(T, h.rig.body, G.torus(T, 0.032, 0.011, 4, 8), mats.blackIron, i * 0.065, h.torsoLen * 0.27 - (3 - Math.abs(i)) * 0.012, 0.3);
      ch.rotation.y = i % 2 ? Math.PI / 2 : 0;
    }
    const ax = makeAxe(T, mats, { size: 1.38, double: true, bladeMat: mats.steel, runeMat: mats.rune });
    const w = attachWeapon(T, h.rig.armR, h.armLen, ax, { pivotX: 1.05 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    return finish({ weaponKind: 'axe', weaponReach: 1.55, schoolColor: 0xff2e1f });
  }

  if (effId === 'sorcerer') {
    mats = makeBaseMaterials(T, list, {
      skin: 0xc9bed8, hair: 0xd8d2e8, cloth: 0x18367c, primary: 0x1f47a5, accent: 0xe6b84c,
      eye: 0x66d9ff, rune: 0x55c8ff, steelDark: 0x223060,
    });
    h = buildHumanoid(T, {
      mats, height: 2.12, torsoW: 0.5, torsoD: 0.32, legFrac: 0.48, headR: 0.118, armR: 0.05,
      robe: true, armorPlate: false, pauldrons: true, pauldronSize: 0.14, pauldronMat: mats.gold,
      helmet: true, helmetMat: mats.gold, crownSpikes: true, hair: false, cape: true, capeMat: mats.cloth,
      sleeveMat: mats.primary, gauntletMat: mats.goldDark, legMat: mats.cloth, gemMat: mats.rune,
      irisColor: 0x18c8ff, irisGlow: 0.5, browTilt: 0.2, helmetTrim: mats.gold,
    });
    // Шахматно-ромбический узор синего и золота на накидке (ромбы на спине плаща)
    for (let row = 0; row < 4; row++) {
      for (let col = -2; col <= 2; col++) {
        const dm = mesh(T, h.rig.cape, G.box(T, 1, 1, 1), (row + col) % 2 === 0 ? mats.gold : mats.rune,
          col * 0.12 + (row % 2) * 0.06, -0.18 - row * 0.24, -0.022, false);
        dm.scale.set(0.075, 0.075, 0.015);
        dm.rotation.z = Math.PI / 4;
      }
    }
    mesh(T, h.rig.body, G.cyl(T, 0.26, 0.22, 0.05, 8), mats.gold, 0, h.torsoLen * 0.22, 0).scale.z = 0.72;
    mesh(T, h.rig.body, G.oct(T, 0.09), mats.gold, 0, h.torsoLen * 0.76, 0.178, false).scale.set(1, 1.3, 0.35);
    mesh(T, h.rig.body, G.oct(T, 0.05), mats.rune, 0, h.torsoLen * 0.76, 0.195, false).scale.set(1, 1.3, 0.35);
    for (const side of [-1, 1]) {
      mesh(T, h.rig.body, G.box(T, 0.024, 0.42, 0.02), mats.gold, side * 0.11, h.torsoLen * 0.6, 0.17).rotation.z = side * 0.08;
    }
    const st = makeStaff(T, mats, { kind: 'chaos', color: 0x55c8ff });
    fitStaffLocal(st, h);
    const w = attachWeapon(T, h.rig.armR, h.armLen, st, { pivotX: 0.16, x: 0.045, z: 0.03, rotZ: -0.14 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    weaponPivot.userData.isStaff = true;
    staffMode = true;
    // Светящиеся магические кольца на запястьях
    for (const ag of [h.rig.armL, h.rig.armR]) {
      mesh(T, ag, G.torus(T, 0.068, 0.012, 5, 12), mats.rune, 0, -h.armLen * 0.86, 0.01, false).rotation.x = Math.PI / 2;
    }
    // Парящие руны и парящий гримуар Тзинча над плечами
    const orbit = group(T, h.rig.body, 0, h.torsoLen + 0.32, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const rg = group(T, orbit, Math.cos(a) * 0.62, (i % 2) * 0.1, Math.sin(a) * 0.62);
      if (i === 0) {
        mesh(T, rg, G.box(T, 0.18, 0.24, 0.05), mats.primary, 0, 0, 0);
        mesh(T, rg, G.box(T, 0.16, 0.21, 0.052), mats.bone, 0, 0, 0);
        mesh(T, rg, G.oct(T, 0.04), mats.rune, 0, 0, 0.032, false).scale.z = 0.4;
      } else {
        mesh(T, rg, G.torus(T, 0.1, 0.014, 4, 10), mats.gold, 0, 0, 0);
        mesh(T, rg, G.oct(T, 0.065), mats.rune, 0, 0, 0, false);
      }
    }
    extras.push({ kind: 'spin', obj: orbit, speed: 1.25, axis: 'y' });
    return finish({ caster: true, staffMode: true, weaponKind: 'staff', schoolColor: 0x55c8ff });
  }

  /* ------------------------- БОССЫ ------------------------- */
  if (effId === 'tzinch') {
    bossScale = 1.85;
    auraColor = 0xc44dff;
    mats = makeBaseMaterials(T, list, {
      skin: 0x3b6fd4, hair: 0x173277, cloth: 0x1c3896, primary: 0x2858c8, accent: 0xf0c04e,
      eye: 0x6efff2, rune: 0x44e8ff, steelDark: 0x1d3273,
    });
    h = buildHumanoid(T, {
      mats, height: 1.98, sizeScale: bossScale, torsoW: 0.56, torsoD: 0.36, legFrac: 0.49, headR: 0.125, armR: 0.055,
      robe: true, armorPlate: true, pauldrons: true, pauldronSize: 0.19, spikes: true, spikeMat: mats.gold,
      helmet: true, helmetMat: mats.gold, crownSpikes: true, hair: false, cape: true, capeMat: mats.primary, capeLength: 1.55,
      sleeveMat: mats.primary, plateMat: mats.primary, legMat: mats.cloth, gemMat: mats.rune,
      irisColor: 0x2ce8d8, irisGlow: 0.5, browTilt: 0.2, helmetTrim: mats.rune,
    });
    // Небольшой птичий клюв-украшение шлема ВЫШЕ линии бровей (глаза и брови открыты)
    const beak = mesh(T, h.rig.head, G.cone(T, 0.05, 0.24, 5), mats.gold, 0, h.headY + h.headR * 0.8, h.headR * 1.14);
    beak.rotation.x = Math.PI * 0.54;
    // Многослойные изогнутые рога-перья короны Тзинча на макушке шлема
    for (let k = 0; k < 4; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      const tier = Math.floor(k / 2);
      const y0 = h.headY + h.headR * (1.12 + tier * 0.14);
      segBetween(T, h.rig.head, mats.gold, [side * (0.08 + tier * 0.06), y0, -0.02], [side * (0.24 + tier * 0.08), y0 + 0.18, 0.02], 0.028, 0.014);
      segBetween(T, h.rig.head, mats.accent, [side * (0.24 + tier * 0.08), y0 + 0.18, 0.02], [side * (0.18 + tier * 0.08), y0 + 0.34, 0.08], 0.014, 0.004);
    }
    // Светящиеся магические кольца на запястьях
    for (const ag of [h.rig.armL, h.rig.armR]) {
      mesh(T, ag, G.torus(T, 0.078, 0.014, 5, 14), mats.rune, 0, -h.armLen * 0.84, 0.01, false).rotation.x = Math.PI / 2;
    }
    for (const side of [-1, 1]) {
      mesh(T, h.rig.body, G.sph(T, 0.055, 6, 5), mats.rune, side * 0.42, h.torsoLen * 0.86, 0.15, false);
    }
    const st = makeStaff(T, mats, { kind: 'tzinch', color: 0x44e8ff });
    fitStaffLocal(st, h);
    const w = attachWeapon(T, h.rig.armR, h.armLen, st, { pivotX: 0.16, x: 0.045, z: 0.03, rotZ: -0.14 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    weaponPivot.userData.isStaff = true;
    staffMode = true;
    // Парящие кристаллы Перемен вокруг спины
    const orbit = group(T, h.rig.body, 0, h.torsoLen * 1.12, -0.15);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const cg = group(T, orbit, Math.cos(a) * 0.82, Math.sin(i * 2) * 0.16, Math.sin(a) * 0.82);
      const c = mesh(T, cg, G.oct(T, 0.13), i % 2 ? mats.rune : mats.accent, 0, 0, 0, false);
      c.scale.y = 1.9;
    }
    extras.push({ kind: 'spin', obj: orbit, speed: -0.85, axis: 'y' });
    return finish({ isBoss: true, caster: true, staffMode: true, auraRadius: 1.25, auraColor: 0xc44dff, schoolColor: 0x44e8ff });
  }

  if (effId === 'khorne') {
    bossScale = 1.95;
    auraColor = 0xff2418;
    mats = makeBaseMaterials(T, list, {
      skin: 0x8e1b14, hair: 0x1d0c0a, cloth: 0x3a0c0c, primary: 0x5c1212, accent: 0xd18d2e,
      eye: 0xffd24a, rune: 0xff3319, steelDark: 0x241418, steel: 0xb8b4ae,
    });
    mats.wingMat = makeMat(T, list, { color: 0x6e1414, roughness: 0.7, side: T.DoubleSide });
    h = buildHumanoid(T, {
      mats, height: 2.0, sizeScale: bossScale, torsoW: 0.86, torsoD: 0.56, legFrac: 0.47, headR: 0.14, armR: 0.095,
      armorPlate: true, pauldrons: true, pauldronSize: 0.25, spikes: true, extraSpikes: true, spikeMat: mats.gold, helmet: true, horns: true,
      hair: false, kilt: true, kiltMat: mats.blackIron, plateMat: mats.blackIron, pauldronMat: mats.goldDark,
      pauldronTrim: mats.gold, helmetTrim: mats.gold, browColor: 0x1a0808, irisColor: 0xff8c1a, irisGlow: 0.55,
      browTilt: 0.32, browThick: 0.11, teeth: true, mouthWidth: 0.4, mouthColor: 0x4a0808,
      sleeveMat: mats.blackIron, gauntletMat: mats.goldDark, legMat: mats.blackIron, gemMat: mats.rune,
    });
    // Мощные латунные роговые дуги поверх шлема
    for (const side of [-1, 1]) {
      segBetween(T, h.rig.head, mats.goldDark, [side * 0.14, 0.2, 0], [side * 0.46, 0.3, 0.08], 0.085, 0.06);
      segBetween(T, h.rig.head, mats.goldDark, [side * 0.46, 0.3, 0.08], [side * 0.64, 0.56, 0.14], 0.06, 0.032);
      segBetween(T, h.rig.head, mats.bone, [side * 0.64, 0.56, 0.14], [side * 0.6, 0.86, 0.2], 0.032, 0.006);
      // Черепа на наплечниках
      addSkull(T, h.rig.body, mats, side * 0.52, h.torsoLen * 0.95, 0.14, 1.15);
      addSkull(T, h.rig.body, mats, side * 0.4, h.torsoLen * 1.02, -0.06, 0.9);
    }
    // Латунный ошейник Кхорна и трофейные черепа на поясе
    mesh(T, h.rig.body, G.torus(T, 0.32, 0.055, 6, 14), mats.gold, 0, h.torsoLen * 0.98, 0).rotation.x = Math.PI / 2;
    for (const sx of [-0.2, 0, 0.2]) addSkull(T, h.rig.body, mats, sx, h.torsoLen * 0.2, 0.31, 0.95);
    // Золотая окантовка чёрной стали нагрудника
    for (const side of [-1, 1]) {
      mesh(T, h.rig.body, G.box(T, 0.035, 0.36, 0.025), mats.gold, side * 0.2, h.torsoLen * 0.62, 0.29).rotation.z = side * 0.08;
    }
    // Крылья Кровожада (раскинуты в стороны и назад, не задраны вертикально)
    const wingL = makeWing(T, mats, -1, 0.85);
    wingL.position.set(-0.24, h.torsoLen * 0.86, -0.3);
    wingL.rotation.y = 0.38;
    wingL.rotation.z = 0.5;
    h.rig.body.add(wingL);
    const wingR = makeWing(T, mats, 1, 0.85);
    wingR.position.set(0.24, h.torsoLen * 0.86, -0.3);
    wingR.rotation.y = -0.38;
    wingR.rotation.z = -0.5;
    h.rig.body.add(wingR);
    extras.push({ kind: 'wing', obj: wingL, side: -1, phase: 0 });
    extras.push({ kind: 'wing', obj: wingR, side: 1, phase: 0.4 });
    // Исполинский топор с кровавыми рунами
    const ax = makeAxe(T, mats, { size: 1.5, double: true, bladeMat: mats.steelDark, runeMat: mats.rune });
    const w = attachWeapon(T, h.rig.armR, h.armLen, ax, { pivotX: 1.02 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    return finish({ isBoss: true, auraRadius: 1.45, auraColor: 0xff2418, weaponKind: 'axe', weaponReach: 1.95, schoolColor: 0xff2e1f });
  }

  if (effId === 'nurgle') {
    bossScale = 2.0;
    auraColor = 0x7dff29;
    mats = makeBaseMaterials(T, list, {
      skin: 0x6d8f3c, hair: 0x394a1e, cloth: 0x4b5230, primary: 0x6d8f3c, accent: 0x9c7c3c,
      eye: 0xd9ff66, rune: 0x9dff2e, fur: 0x4c3d29,
    });
    h = buildHumanoid(T, {
      mats, height: 2.0, sizeScale: bossScale, torsoW: 1.0, torsoD: 0.85, legFrac: 0.38, headR: 0.15, armR: 0.105,
      armorPlate: false, pauldrons: false, hair: false, kilt: true, kiltMat: mats.leather,
      sleeveMat: mats.skin, gauntletMat: mats.skin, handMat: mats.skin, legMat: mats.skin, torsoMat: mats.skin, gemMat: mats.skin,
      irisColor: 0xc8ff2e, irisGlow: 0.45, browTilt: 0.28, browThick: 0.1,
      mouthWidth: 0.48, mouthHeight: 0.13, mouthColor: 0x2c1610, teeth: true,
    });
    const bellyMat = makeMat(T, list, { color: 0x8ba84b, roughness: 0.9 });
    const soreMat = makeMat(T, list, { color: 0xc4ff45, emissive: 0x86ff1a, emissiveIntensity: 1.1, roughness: 0.5 });
    const fleshMat = makeMat(T, list, { color: 0xb8b374, roughness: 0.8 });
    const belly = mesh(T, h.rig.body, G.sph(T, 0.58, 12, 9), bellyMat, 0, h.torsoLen * 0.34, 0.22);
    belly.scale.set(1.12, 1.02, 1.0);
    mesh(T, h.rig.body, G.sph(T, 0.32, 8, 6), mats.skin, -0.32, h.torsoLen * 0.78, -0.2);
    mesh(T, h.rig.body, G.sph(T, 0.36, 8, 6), mats.skin, 0.28, h.torsoLen * 0.75, -0.22);
    // Рёбра, пасть во чреве и сочащиеся раны
    for (let i = 0; i < 4; i++) {
      const rib = mesh(T, h.rig.body, G.torus(T, 0.16, 0.02, 4, 10, Math.PI * 0.85), mats.bone, -0.42, h.torsoLen * (0.26 + i * 0.13), 0.26);
      rib.rotation.y = Math.PI / 2 - 0.3;
      rib.rotation.z = -0.4;
    }
    mesh(T, h.rig.body, G.torus(T, 0.15, 0.045, 6, 12), fleshMat, 0.06, h.torsoLen * 0.32, 0.72);
    mesh(T, h.rig.body, G.sph(T, 0.12, 8, 6), mats.darkFace, 0.06, h.torsoLen * 0.32, 0.7, false).scale.z = 0.4;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      mesh(T, h.rig.body, G.sph(T, 0.055, 6, 5), soreMat,
        Math.cos(a) * 0.48, h.torsoLen * 0.35 + Math.sin(a) * 0.34, 0.45 + (i % 2) * 0.12, false);
    }
    // Рогатая голова Великого Нечистого: центральный рог уходит вверх с макушки, боковые рога — наискосок
    const crownHorn = mesh(T, h.rig.head, G.cone(T, 0.065, 0.3, 6), mats.bone, 0.02, h.headY + h.headR * 1.22, -0.02);
    crownHorn.rotation.x = -0.3;
    mesh(T, h.rig.head, G.sph(T, 0.034, 6, 5), soreMat, 0.126, h.headY - h.headR * 0.34, 0.105, false);
    segBetween(T, h.rig.head, mats.bone, [-0.12, h.headY + 0.12, 0], [-0.38, h.headY + 0.36, -0.05], 0.07, 0.04);
    segBetween(T, h.rig.head, mats.bone, [-0.38, h.headY + 0.36, -0.05], [-0.3, h.headY + 0.68, 0.08], 0.04, 0.008);
    segBetween(T, h.rig.head, mats.bone, [0.13, h.headY + 0.09, 0], [0.3, h.headY + 0.23, 0.02], 0.05, 0.01);
    // Рой мух вокруг плеч (вращение через стандартный extras kind='spin' в world3d)
    const flyMat = makeMat(T, list, { color: 0x2a3b12, emissive: 0x8dff2e, emissiveIntensity: 0.5, roughness: 0.6 });
    const flies = group(T, h.rig.body, 0, h.torsoLen * 0.88, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      mesh(T, flies, G.oct(T, 0.024), flyMat, Math.cos(a) * (0.62 + (i % 2) * 0.14), Math.sin(i * 2.1) * 0.24, Math.sin(a) * (0.62 + (i % 2) * 0.14), false);
    }
    extras.push({ kind: 'spin', obj: flies, speed: 2.8, axis: 'y' });
    // Огромный тесак и колокол Нурлгла
    const cleaver = makeCleaver(T, mats, { scale: 1.95 });
    const w = attachWeapon(T, h.rig.armR, h.armLen, cleaver, { pivotX: 1.05 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    const bell = makeBell(T, mats, 1.7);
    bell.position.set(0, -h.armLen + 0.5, 0.06);
    h.rig.armL.add(bell);
    extras.push({ kind: 'pendulum', obj: bell, phase: 0.6 });
    return finish({ isBoss: true, auraRadius: 1.55, auraColor: 0x7dff29, weaponKind: 'cleaver', weaponReach: 1.85, schoolColor: 0x8dff2e });
  }

  if (effId === 'slaanesh') {
    bossScale = 1.95;
    auraColor = 0xff4fc3;
    mats = makeBaseMaterials(T, list, {
      skin: 0xe2b8e8, hair: 0x4d1769, cloth: 0x4d1d6e, primary: 0x7d2fa8, accent: 0xf0c452,
      eye: 0xffd1f4, rune: 0xff4fc3, steelDark: 0x3d1954,
    });
    mats.clawMat = makeMat(T, list, { color: 0xd27be8, roughness: 0.32, metalness: 0.35 });
    h = buildHumanoid(T, {
      mats, height: 2.0, sizeScale: bossScale, torsoW: 0.5, torsoD: 0.32, legFrac: 0.5, headR: 0.12, armR: 0.052,
      armorPlate: false, pauldrons: true, pauldronSize: 0.13, pauldronMat: mats.gold,
      helmet: false, hair: true, longHair: true, cape: false,
      sleeveMat: mats.skin, gauntletMat: mats.gold, legMat: mats.skin, bootMat: mats.gold,
      irisColor: 0xff38b8, irisGlow: 0.55, browTilt: 0.2,
    });
    // Золотая корона-краб с зубцами, рога и корсет
    for (const side of [-1, 1]) {
      segBetween(T, h.rig.head, mats.gold, [side * 0.08, 0.2, -0.02], [side * 0.28, 0.36, -0.06], 0.035, 0.02);
      segBetween(T, h.rig.head, mats.gold, [side * 0.28, 0.36, -0.06], [side * 0.2, 0.56, 0.05], 0.02, 0.005);
    }
    const crown = mesh(T, h.rig.head, G.torus(T, 0.13, 0.018, 5, 14), mats.gold, 0, 0.25, 0);
    crown.rotation.x = Math.PI / 2 - 0.2;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
      mesh(T, h.rig.head, G.cone(T, 0.022, 0.11, 4), mats.gold, Math.cos(a) * 0.13, 0.3, Math.sin(a) * 0.13).scale.z = 0.7;
    }
    mesh(T, h.rig.body, G.cyl(T, 0.26, 0.19, 0.38, 7), mats.primary, 0, h.torsoLen * 0.4, 0).scale.z = 0.64;
    for (const side of [-1, 1]) {
      mesh(T, h.rig.body, G.box(T, 0.022, 0.32, 0.02), mats.gold, side * 0.12, h.torsoLen * 0.4, 0.18).rotation.z = side * 0.12;
    }
    mesh(T, h.rig.body, G.oct(T, 0.07), mats.rune, 0, h.torsoLen * 0.48, 0.18, false);
    // Основная пара рук: клешня слева, тонкий клинок справа
    const clawMain = makeClaw(T, mats, -1, 1.45);
    clawMain.position.set(0, -h.armLen, 0.03);
    h.rig.armL.add(clawMain);
    const mainBlade = makeSword(T, mats, { length: 1.1, bladeW: 0.075, bladeMat: mats.steel, glowMat: mats.rune, guardMat: mats.gold });
    const wMain = attachWeapon(T, h.rig.armR, h.armLen, mainBlade, { pivotX: 1.1 });
    weaponPivot = wMain.pivot; basePivotX = wMain.basePivotX;

    // Вторая (нижняя) пара рук — синхронизируется в update() с основной
    const shX = 0.5 * 0.5 + 0.052 * 0.55;
    const eaL = buildExtraArm(T, h.rig.body, mats, -1, shX, h.shoulderY - 0.34, h.armLen * 0.92, 0.048, mats.skin, true, 'blade', mats);
    const eaR = buildExtraArm(T, h.rig.body, mats, 1, shX, h.shoulderY - 0.34, h.armLen * 0.92, 0.048, mats.skin, true, 'blade', mats);
    extraArms.push({ group: eaL.group, source: h.rig.armL, phase: 0.9, offsetZ: -0.18 });
    extraArms.push({ group: eaR.group, source: h.rig.armR, phase: 2.1, offsetZ: 0.14 });

    // Золотой парящий диск за спиной
    const halo = mesh(T, h.rig.body, G.torus(T, 0.48, 0.02, 6, 24), mats.gold, 0, h.torsoLen * 1.15, -0.32);
    extras.push({ kind: 'spin', obj: halo, speed: 0.7, axis: 'z' });
    return finish({ isBoss: true, auraRadius: 1.15, auraColor: 0xff4fc3, weaponKind: 'blade', weaponReach: 1.55, schoolColor: 0xff4fc3 });
  }

  // Архаон и фолбэк для неизвестных боссов
  bossScale = 2.05;
  auraColor = 0xb43dff;
  mats = makeBaseMaterials(T, list, {
    skin: 0x8f8a96, hair: 0x16161c, cloth: 0x1b1d26, primary: 0x22242e, accent: 0xd8a844,
    eye: 0xc06bff, rune: 0xb43dff, steelDark: 0x1b1d24, steel: 0x8c93a3, fur: 0x3b3438,
  });
  const archaonCrimson = makeMat(T, list, { color: 0x7d121c, roughness: 0.82, side: T.DoubleSide });
  h = buildHumanoid(T, {
    mats, height: 2.02, sizeScale: bossScale, torsoW: 0.68, torsoD: 0.44, legFrac: 0.48, headR: 0.132, armR: 0.078,
    armorPlate: true, pauldrons: true, pauldronSize: 0.23, spikes: true, extraSpikes: true, spikeMat: mats.gold, helmet: true, horns: true,
    hair: false, cape: true, capeMat: archaonCrimson, capeLength: 1.65, capeWidth: 1.05,
    plateMat: mats.blackIron, pauldronMat: mats.steelDark, pauldronTrim: mats.gold, helmetTrim: mats.gold,
    browColor: 0x121218, irisColor: 0xa83dff, irisGlow: 0.6, browTilt: 0.26, browThick: 0.095,
    sleeveMat: mats.blackIron, gauntletMat: mats.steelDark,
    legMat: mats.blackIron, gemMat: mats.rune,
  });
  // Корона Восьми Лучей над шлемом (высоко над лбом, лицо полностью открыто)
  const crownRing = mesh(T, h.rig.head, G.torus(T, 0.17, 0.022, 5, 18), mats.gold, 0, h.headY + h.headR * 1.12, 0);
  crownRing.rotation.x = Math.PI / 2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a), z = Math.sin(a);
    segBetween(T, h.rig.head, i % 2 ? mats.gold : mats.steel,
      [x * 0.16, h.headY + h.headR * 1.12, z * 0.16],
      [x * 0.26, h.headY + h.headR * (i % 2 ? 1.85 : 2.15), z * 0.26], 0.024, 0.005);
  }
  // Крылатый шлем Архаона (металлические перья крылами назад и вверх, над бровями)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const f = mesh(T, h.rig.head, G.extrude(T, 'archWing', (s) => {
        s.moveTo(0, 0); s.lineTo(0.34, 0.14); s.lineTo(0.42, 0.34); s.lineTo(0.05, 0.16); s.closePath();
      }, 0.025), i % 2 ? mats.gold : mats.steelDark, side * 0.12, h.headY + h.headR * (1.0 - i * 0.1), -0.06 - i * 0.05);
      f.scale.x = side;
      f.rotation.z = side * (0.35 + i * 0.22);
      f.rotation.y = -side * 0.4;
    }
  }
  // Меховая мантия, золотой кант лат и багровый знак на груди
  mesh(T, h.rig.body, G.torus(T, 0.31, 0.09, 6, 12), mats.fur, 0, h.torsoLen * 0.9, -0.04).rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    mesh(T, h.rig.body, G.box(T, 0.03, 0.32, 0.025), mats.gold, side * 0.16, h.torsoLen * 0.62, 0.27);
  }
  addChaosAmulet(T, h.rig.body, mats, 0, h.torsoLen * 0.62, 0.285, 1.4);
  // Двуручный меч с фиолетовым пламенем
  const gs = makeSword(T, mats, {
    length: 1.78, bladeW: 0.19, bladeMat: mats.steelDark, glowMat: mats.rune, guardMat: mats.gold, horns: true,
  });
  // Пламя вокруг клинка (аддитивные конусы, мерцают в update)
  const flameMat = new T.MeshBasicMaterial({
    color: 0xc44dff, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false,
  });
  mats._list.push(flameMat);
  const flames = group(T, gs, 0, 0.75, 0);
  for (let i = 0; i < 6; i++) {
    const fc = mesh(T, flames, G.cone(T, 0.11, 0.42, 5), flameMat, (i % 2 ? 0.06 : -0.06), (i - 2.5) * 0.22, 0, false);
    fc.rotation.z = (i % 2 ? -0.35 : 0.35);
  }
  extras.push({ kind: 'flicker', obj: flames, mat: flameMat });
  const w = attachWeapon(T, h.rig.armR, h.armLen, gs, { pivotX: 1.02 });
  weaponPivot = w.pivot; basePivotX = w.basePivotX;
  // Знамя Хаоса за спиной
  const halo = mesh(T, h.rig.body, G.torus(T, 0.58, 0.025, 6, 24), mats.rune, 0, h.torsoLen * 1.22, -0.36, false);
  extras.push({ kind: 'spin', obj: halo, speed: 0.5, axis: 'z' });
  return finish({ isBoss: true, auraRadius: 1.4, auraColor: 0xb43dff, weaponKind: 'greatsword', weaponReach: 1.85, schoolColor: 0xb43dff });
}

/* ------------------------------------------------------------------ */
/* Призывы: волк и скелет                                              */
/* ------------------------------------------------------------------ */

export function buildSummonModel(T, summonType = 'wolf') {
  const type = summonType === 'skeleton' ? 'skeleton' : 'wolf';
  if (type === 'skeleton') {
    const list = [];
    const mats = makeBaseMaterials(T, list, {
      skin: 0xe4dcc4, hair: 0xe4dcc4, cloth: 0x3b2d4d, primary: 0x564568, accent: 0xb8a05a,
      eye: 0xb44dff, rune: 0xb44dff, steel: 0x9ea3ad, steelDark: 0x4d4f58,
    });
    const h = buildHumanoid(T, {
      mats, height: 1.25, torsoW: 0.34, torsoD: 0.22, legFrac: 0.47, headR: 0.1, armR: 0.032,
      armorPlate: false, pauldrons: false, hair: false, cape: true, capeMat: mats.cloth, capeLength: 0.62,
      sleeveMat: mats.bone, gauntletMat: mats.bone, handMat: mats.bone, legMat: mats.bone, bootMat: mats.bone,
      torsoMat: mats.bone, eyeMat: mats.rune,
    });
    // Ребра скелета вместо нагрудника
    for (let i = 0; i < 3; i++) {
      const rib = mesh(T, h.rig.body, G.torus(T, 0.13 - i * 0.012, 0.012, 4, 10), mats.bone, 0, h.torsoLen * (0.38 + i * 0.15), 0);
      rib.rotation.x = Math.PI / 2;
      rib.scale.z = 0.68;
    }
    mesh(T, h.rig.body, G.box(T, 0.03, 0.32, 0.03), mats.bone, 0, h.torsoLen * 0.5, 0.09);
    const sw = makeSword(T, mats, { length: 0.68, bladeW: 0.07 });
    const w = attachWeapon(T, h.rig.armR, h.armLen, sw, { pivotX: 1.05 });
    return finalizeModel(T, h, mats, {
      raceId: 'summon', subId: 'skeleton', classId: 'summon', schoolColor: 0xb44dff,
      weaponKind: 'sword', weaponPivot: w.pivot, basePivotX: w.basePivotX, staffMode: false, extras: [], extraArms: [],
      summonType: 'skeleton', weaponReach: 1.1,
    });
  }

  // Волк — четвероногий силуэт, морда вдоль +Z
  const list = [];
  const mats = makeBaseMaterials(T, list, {
    skin: 0x8a909c, hair: 0x5b606b, cloth: 0x6c727d, primary: 0x8a909c, accent: 0xd9e2ef,
    eye: 0x63d8ff, rune: 0x63d8ff, fur: 0x7a818d,
  });
  const root = new T.Group();
  const inner = group(T, root, 0, 0, 0);
  const body = group(T, inner, 0, 0.56, 0);
  const torso = mesh(T, body, G.dodec(T, 0.26), mats.fur, 0, 0.02, 0);
  torso.scale.set(0.95, 0.92, 1.85);
  const mane = mesh(T, body, G.dodec(T, 0.23), mats.hair, 0, 0.06, 0.24);
  mane.scale.set(1.05, 1.05, 1.1);
  const head = group(T, body, 0, 0.16, 0.48);
  const skull = mesh(T, head, G.dodec(T, 0.15), mats.fur, 0, 0.02, 0);
  skull.scale.set(0.95, 0.9, 1.1);
  const snout = mesh(T, head, G.box(T, 0.13, 0.1, 0.2), mats.fur, 0, -0.015, 0.17);
  mesh(T, head, G.box(T, 0.06, 0.045, 0.04), mats.blackIron, 0, 0.01, 0.28, false);
  for (const side of [-1, 1]) {
    mesh(T, head, G.cone(T, 0.055, 0.16, 4), mats.hair, side * 0.09, 0.17, -0.02).rotation.z = -side * 0.22;
    mesh(T, head, G.sph(T, 0.022, 5, 4), mats.eye, side * 0.065, 0.055, 0.125, false);
    mesh(T, head, G.cone(T, 0.012, 0.045, 4), mats.bone, side * 0.04, -0.075, 0.2).rotation.z = Math.PI;
  }
  const legL = group(T, body, -0.13, -0.08, 0.3);
  const legR = group(T, body, 0.13, -0.08, 0.3);
  const armL = group(T, body, -0.13, -0.06, -0.3);
  const armR = group(T, body, 0.13, -0.06, -0.3);
  for (const lg of [legL, legR, armL, armR]) {
    mesh(T, lg, G.cyl(T, 0.045, 0.032, 0.44, 5), mats.fur, 0, -0.21, 0);
    mesh(T, lg, G.box(T, 0.075, 0.05, 0.1), mats.hair, 0, -0.43, 0.02);
  }
  const tail = mesh(T, body, G.cone(T, 0.065, 0.36, 5), mats.hair, 0, 0.02, -0.5);
  tail.rotation.x = -Math.PI * 0.65;
  const rig = { body, head, legL, legR, armL, armR, tail };
  const h = {
    root, inner, rig, headR: 0.13, innerScale: 1,
    chestLocal: new T.Vector3(0, 0.58, 0.2), headTopLocal: new T.Vector3(0, 0.96, 0.48),
  };
  const model = finalizeModel(T, h, mats, {
    raceId: 'summon', subId: 'wolf', classId: 'summon', schoolColor: 0x63d8ff,
    weaponKind: 'claw', basePivotX: 0, staffMode: false, extras: [{ kind: 'tail', obj: tail }], extraArms: [],
    summonType: 'wolf', weaponReach: 1.2,
  });
  model.isQuadruped = true;
  return model;
}
