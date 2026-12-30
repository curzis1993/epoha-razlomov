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
    mesh(T, w, G.ico(T, 0.065, 0), glow, 0, 1.36, 0, false);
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
  mesh(T, w, G.sph(T, 0.21, 8, 6), haloMat, 0, 1.12, 0, false);
  w.userData.orbMat = glow;
  return w;
}

function goldTipMat(mats) { return mats.gold; }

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
  skull.scale.set(cfg.jawWide ? 1.12 : 0.94, cfg.headScaleY ?? 1.06, 0.96);
  // Челюсть — мягкий эллипсоид внутри контура головы (без углов коробки на щеках)
  const jaw = mesh(T, head, G.sph(T, headR, 8, 6), cfg.faceMat || mats.skin, 0, headY - headR * 0.48, headR * 0.08);
  jaw.scale.set(cfg.jawWide ? 1.02 : 0.88, 0.62, 0.92);
  // Нос и глаза (+Z — вперёд)
  const nose = mesh(T, head, G.cone(T, headR * 0.2, headR * 0.46, 4), cfg.faceMat || mats.skin, 0, headY - headR * 0.04, headR * 0.98);
  nose.rotation.x = Math.PI * 0.5;
  for (const side of [-1, 1]) {
    mesh(T, head, G.sph(T, headR * 0.16, 6, 5), cfg.eyeMat || mats.eye, side * headR * 0.38, headY + headR * 0.14, headR * 0.86, false);
    const brow = mesh(T, head, G.box(T, headR * 0.4, headR * 0.12, headR * 0.16), mats.hair, side * headR * 0.38, headY + headR * 0.36, headR * 0.88);
    brow.rotation.z = side * (cfg.browAngle ?? -0.15);
  }

  // Уши / клыки / борода / волосы / шлемы по расовым признакам
  if (cfg.ears) {
    for (const side of [-1, 1]) {
      const e = mesh(T, head, G.cone(T, cfg.ears.r, cfg.ears.len, 4), cfg.faceMat || mats.skin,
        side * (headR * 0.95 + cfg.ears.len * 0.32), headY + headR * 0.12, 0);
      e.rotation.z = -side * (Math.PI * 0.5 - (cfg.ears.up ?? 0.25));
      e.scale.z = 0.45;
    }
  }
  if (cfg.tusks) {
    for (const side of [-1, 1]) {
      const t = mesh(T, head, G.cone(T, headR * 0.13, headR * 0.5, 5), mats.bone,
        side * headR * 0.52, headY - headR * 0.62, headR * 0.78);
      t.rotation.z = -side * 0.18;
    }
  }
  if (cfg.fangs) {
    for (const side of [-1, 1]) {
      const f = mesh(T, head, G.cone(T, headR * 0.065, headR * 0.24, 4), mats.bone,
        side * headR * 0.26, headY - headR * 0.78, headR * 0.83);
      f.rotation.z = Math.PI;
    }
  }
  if (cfg.beard) {
    const bc = cfg.beard.color ?? 0x2b2b2b;
    const bm = makeMat(T, mats._list, { color: bc, roughness: 0.92 });
    mesh(T, head, G.box(T, headR * 1.42, headR * 0.7, headR * 0.45), bm, 0, headY - headR * 0.95, headR * 0.72);
    const mainBeard = mesh(T, head, G.cone(T, headR * 0.78, headR * 2.6, 5), bm, 0, headY - headR * 2.0, headR * 0.65);
    mainBeard.rotation.z = Math.PI;
    mainBeard.rotation.x = 0.14;
    for (const side of [-1, 1]) {
      const braid = mesh(T, head, G.cone(T, headR * 0.28, headR * 2.4, 5), bm, side * headR * 0.56, headY - headR * 1.85, headR * 0.74);
      braid.rotation.z = Math.PI + side * 0.08;
      mesh(T, head, G.torus(T, headR * 0.19, headR * 0.07, 4, 8), mats.gold, side * headR * 0.62, headY - headR * 2.55, headR * 0.75).rotation.x = Math.PI / 2;
    }
    // Усы
    for (const side of [-1, 1]) {
      const mst = mesh(T, head, G.cone(T, headR * 0.18, headR * 0.85, 5), bm, side * headR * 0.38, headY - headR * 0.48, headR * 0.95);
      mst.rotation.z = side * 1.9;
    }
  }
  if (cfg.hair !== false) {
    const hairCap = mesh(T, head, G.dome(T, headR * 1.07, 8, 5, 0.47), mats.hair, 0, headY + headR * 0.32, -headR * 0.1);
    hairCap.scale.z = 1.02;
    if (cfg.longHair) {
      mesh(T, head, G.box(T, headR * 1.7, headR * 2.4, headR * 0.5), mats.hair, 0, headY - headR * 0.8, -headR * 0.82);
    }
  }
  if (cfg.hood) {
    // Капюшон с тёмным проёмом
    const hoodMat = cfg.hoodMat || mats.cloth;
    const hd = mesh(T, head, G.dome(T, headR * 1.34, 8, 6, 0.78), hoodMat, 0, headY + headR * 0.05, -headR * 0.12);
    hd.scale.set(1, 1.15, 1.15);
    const peak = mesh(T, head, G.cone(T, headR * 0.85, headR * 1.5, 5), hoodMat, 0, headY + headR * 1.15, -headR * 0.45);
    peak.rotation.x = -0.55;
    // Тёмная маска/лицо внутри капюшона
    mesh(T, head, G.sph(T, headR * 0.94, 8, 6), mats.darkFace, 0, headY - headR * 0.02, headR * 0.2).scale.z = 0.85;
    for (const side of [-1, 1]) {
      mesh(T, head, G.sph(T, headR * 0.14, 5, 4), cfg.eyeMat || mats.rune, side * headR * 0.34, headY + headR * 0.08, headR * 1.06, false);
    }
    if (cfg.mask) {
      mesh(T, head, G.box(T, headR * 1.35, headR * 0.52, headR * 0.3), hoodMat, 0, headY - headR * 0.52, headR * 0.86);
    }
  } else if (cfg.helmet) {
    const hm = cfg.helmetMat || mats.steelDark;
    // Купол шлема выше линии бровей — лицо, глаза и нос открыты впереди
    const dome = mesh(T, head, G.dome(T, headR * 1.2, 8, 5, 0.44), hm, 0, headY + headR * 0.3, -headR * 0.06);
    dome.scale.z = 1.04;
    // Наносник и защита щёк
    mesh(T, head, G.box(T, headR * 0.2, headR * 0.8, headR * 0.18), hm, 0, headY + headR * 0.05, headR * 1.08);
    for (const side of [-1, 1]) {
      mesh(T, head, G.box(T, headR * 0.2, headR * 0.95, headR * 0.95), hm, side * headR * 1.08, headY - headR * 0.25, 0);
    }
    if (cfg.horns) {
      for (const side of [-1, 1]) {
        segBetween(T, head, mats.bone, [side * headR * 1.05, headY + headR * 0.55, 0], [side * headR * 2.2, headY + headR * 0.95, headR * 0.1], headR * 0.26, headR * 0.16);
        segBetween(T, head, mats.bone, [side * headR * 2.2, headY + headR * 0.95, headR * 0.1], [side * headR * 2.55, headY + headR * 2.1, headR * 0.2], headR * 0.16, 0.012);
      }
    }
    if (cfg.plume) {
      const pm = makeMat(T, mats._list, { color: cfg.plume, roughness: 0.85 });
      const pl = mesh(T, head, G.cone(T, headR * 0.5, headR * 1.6, 5), pm, 0, headY + headR * 1.65, -headR * 0.3);
      pl.rotation.x = -0.55;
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
    root, inner, rig, headR, hipY, torsoLen, shoulderY, armLen,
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
  let dims = { height: 1.82, torsoW: 0.52, torsoD: 0.33, legFrac: 0.47, headR: 0.12, armR: 0.052 };
  const cfg = {
    ears: null, tusks: false, fangs: false, beard: null, hood: false, mask: false,
    helmet: false, horns: false, wizardHat: false, collar: false, robe: false, kilt: false,
    cape: false, pauldrons: false, armorPlate: true, spikes: false, longHair: false,
  };

  if (raceId === 'human') {
    palette.eye = 0x3a2a20; palette.eyeGlow = 0.1;
    if (subId === 'kislev') {
      palette = { ...palette, skin: 0xdab08e, hair: 0xb9955b, cloth: 0x3c6e8f, primary: 0x2e607d, accent: 0xd8e6ee, fur: 0x8c7458, eye: 0x2d3540, eyeGlow: 0.1 };
    } else if (subId === 'bretonnia') {
      palette = { ...palette, hair: 0x8a5a2b, cloth: 0x8f1d2c, primary: 0x24478f, accent: 0xe8c353, eye: 0x3a2a20, eyeGlow: 0.1 };
      cfg.plume = 0xd62f3b;
    }
  } else if (raceId === 'dwarf') {
    const beardColor = subId === 'blackbeard' ? 0x202026 : subId === 'whitebeard' ? 0xe9e9ee : 0xb84a1d;
    palette = {
      skin: subId === 'whitebeard' ? 0xd6ab8e : 0xd49d78, hair: beardColor, cloth: 0x4a3b2c,
      primary: 0x5c636e, accent: subId === 'redbeard' ? 0xd96b2b : 0xd9a844, eye: 0x352820, eyeGlow: 0.1,
      steelDark: 0x454b56, leather: 0x3d2a1c,
    };
    dims = { height: 1.42, torsoW: 0.62, torsoD: 0.43, legFrac: 0.4, headR: 0.158, armR: 0.062, hipX: 0.15 };
    cfg.beard = { color: beardColor };
    cfg.helmet = classId !== 'rogue';
    cfg.horns = subId === 'blackbeard' && classId === 'warrior';
    cfg.jawWide = true;
    cfg.kilt = classId === 'rogue';
  } else if (raceId === 'vampire') {
    const subAccent = subId === 'poison' ? 0x62e86b : subId === 'necronomicon' ? 0xb34dff : 0xe02440;
    palette = {
      skin: 0xe6dff0, hair: 0x16121c, cloth: 0x1b1424, primary: subId === 'poison' ? 0x244d2c : 0x3b1526,
      accent: subAccent, accentGlow: subAccent, eye: subId === 'poison' ? 0x7dff4a : 0xff2244, rune: subAccent,
      steel: 0xaeb6c9, steelDark: 0x2a2433, cape: 0x141018,
    };
    dims = { height: 1.88, torsoW: 0.47, torsoD: 0.29, legFrac: 0.49, headR: 0.114, armR: 0.045 };
    cfg.fangs = true;
    cfg.collar = true;
    cfg.longHair = true;
  } else if (raceId === 'elf') {
    if (subId === 'high') {
      palette = { skin: 0xf1d2b3, hair: 0xf0cf6b, cloth: 0xefe4c2, primary: 0x2b4f9c, accent: 0xf0c84e, eye: 0x3d4a38, eyeGlow: 0.1, rune: 0xffd84a };
    } else if (subId === 'dark') {
      palette = { skin: 0x6b6488, hair: 0xe6ecf7, cloth: 0x2b1b42, primary: 0x3d235c, accent: 0xb55cff, eye: 0xff3f81, rune: 0xc86bff, steelDark: 0x2b2238 };
    } else {
      palette = { skin: 0xd9b08c, hair: 0x9c6b2f, cloth: 0x2f5d34, primary: 0x3f6e3b, accent: 0xc9a94e, eye: 0x3a3220, eyeGlow: 0.1, rune: 0x6fe37d };
    }
    dims = { height: 1.86, torsoW: 0.45, torsoD: 0.28, legFrac: 0.49, headR: 0.113, armR: 0.044 };
    cfg.ears = { r: 0.029, len: 0.26, up: 0.35 };
    cfg.longHair = true;
    cfg.cape = classId !== 'rogue' ? true : true;
  } else if (raceId === 'greenskin') {
    if (subId === 'goblin') {
      palette = { skin: 0x7bb042, hair: 0x2c2418, cloth: 0x5c3f24, primary: 0x76502b, accent: 0xc99a3b, eye: 0xffd23f, rune: 0x8aff2a };
      dims = { height: 1.32, torsoW: 0.39, torsoD: 0.28, legFrac: 0.42, headR: 0.148, armR: 0.04 };
      cfg.ears = { r: 0.048, len: 0.31, up: 0.05 };
      cfg.tusks = true;
      cfg.browAngle = -0.35;
      cfg.jawWide = true;
      cfg.kilt = true;
    } else {
      const wild = subId === 'wild_ork';
      palette = {
        skin: wild ? 0x5e9338 : 0x4f8c36, hair: 0x1d2217, cloth: wild ? 0x5b2d1e : 0x4b3522,
        primary: wild ? 0x6b3824 : 0x55606c, accent: wild ? 0xe8e0c8 : 0xb8923d, eye: wild ? 0xff542e : 0xffc247,
        rune: 0x8aff2a, fur: 0x5b4030,
      };
      dims = { height: wild ? 2.02 : 1.98, torsoW: 0.68, torsoD: 0.44, legFrac: 0.46, headR: 0.15, armR: 0.078, hipX: 0.16 };
      cfg.ears = { r: 0.05, len: 0.19, up: 0.2 };
      cfg.tusks = true;
      cfg.jawWide = true;
      cfg.browAngle = -0.38;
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
    cfg.cape = raceId !== 'dwarf' ? true : true;
    cfg.capeMatKey = 'primary';
    if (raceId === 'human' || raceId === 'dwarf') cfg.helmet = true;
    if (raceId === 'vampire' || raceId === 'greenskin') { cfg.helmet = true; cfg.horns = true; }
    if (raceId === 'elf') { cfg.helmet = false; cfg.plume = palette.accent; }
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
    else cfg.helmet = true;
  } else if (classId === 'rogue') {
    cfg.hood = true;
    cfg.mask = true;
    cfg.helmet = false;
    cfg.wizardHat = false;
    cfg.armorPlate = false;
    cfg.pauldrons = false;
    cfg.cape = true;
    cfg.capeLengthFactor = 0.72;
    weaponKind = 'dagger';
    offhandKind = 'dagger';
  } else if (classId === 'hunter') {
    cfg.hood = raceId !== 'greenskin';
    cfg.helmet = false;
    cfg.wizardHat = false;
    cfg.pauldrons = raceId === 'dwarf';
    cfg.cape = false;
    bowKind = true;
    weaponKind = 'bow';
  } else if (classId === 'shaman') {
    cfg.helmet = false;
    cfg.wizardHat = false;
    cfg.hood = raceId === 'elf';
    cfg.robe = raceId === 'elf';
    cfg.kilt = raceId !== 'elf';
    cfg.armorPlate = false;
    cfg.pauldrons = true;
    cfg.spikes = true;
    cfg.spikeMatBone = true;
    cfg.cape = false;
    staffKind = 'shaman';
    weaponKind = 'shamanStaff';
  }

  if (eq.cloak && !cfg.cape) cfg.cape = true;
  if (eq.helmet && classId === 'hunter') cfg.helmet = true;

  // Цветовые материалы расового/подрасного палитра
  const mats = makeBaseMaterials(T, [], palette);
  mats.heroPrimary = mats.primary;
  mats.hair.color.setHex(palette.hair);

  // Подгонка капюшона под школу/подрасу
  const runeGlow = makeMat(T, mats._list, { color: schoolColor, emissive: schoolColor, emissiveIntensity: 1.4, roughness: 0.4 });
  const cfgFinal = {
    ...dims, ...cfg,
    mats,
    armorMat: mats.primary,
    plateMat: cfg.armorPlate ? mats.steelDark : mats.primary,
    pauldronMat: raceId === 'greenskin' && subId === 'wild_ork' ? mats.bone : (classId === 'mage' ? mats.accent : mats.steelDark),
    sleeveMat: cfg.robe || classId === 'mage' ? mats.cloth : (classId === 'rogue' || classId === 'hunter' ? mats.leather : mats.primary),
    gauntletMat: classId === 'rogue' || classId === 'hunter' ? mats.leather : mats.steelDark,
    bootMat: mats.leather,
    legMat: cfg.robe ? mats.cloth : (classId === 'rogue' ? mats.leather : mats.steelDark),
    capeMat: raceId === 'vampire' ? mats.blackIron : mats.primary,
    hoodMat: classId === 'mage' ? mats.primary : mats.cloth,
    hatMat: mats.primary,
    eyeMat: mats.eye,
    gemMat: classId === 'mage' || classId === 'shaman' ? runeGlow : mats.accent,
    spikeMat: raceId === 'greenskin' || classId === 'shaman' ? mats.bone : mats.steel,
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

  // Уточнения по расам, которые требуют доступа к построенной голове/телу
  if (raceId === 'human' && subId === 'kislev' && !cfgFinal.helmet && !cfgFinal.hood && !cfgFinal.wizardHat) {
    mesh(T, h.rig.head, G.cyl(T, h.headR * 1.25, h.headR * 1.32, 0.16, 8), mats.fur, 0, h.headR * 1.85, -0.01);
  }
  if (raceId === 'elf' && subId === 'high' && !cfgFinal.wizardHat) {
    const circ = mesh(T, h.rig.head, G.torus(T, h.headR * 1.12, 0.012, 5, 16), mats.gold, 0, h.headR * 1.45, 0);
    circ.rotation.x = Math.PI / 2 - 0.12;
  }
  if (raceId === 'greenskin' && subId === 'wild_ork') {
    // Боевые раскрасы и амулет из зубов
    mesh(T, body, G.box(T, dims.torsoW * 0.75, 0.035, 0.02), mats.bone, 0, h.torsoLen * 0.62, halfD + 0.03).rotation.z = 0.4;
    mesh(T, body, G.box(T, dims.torsoW * 0.75, 0.035, 0.02), mats.bone, 0, h.torsoLen * 0.52, halfD + 0.03).rotation.z = 0.4;
    addBoneNecklace(T, body, mats, h.torsoLen * 0.78, halfD + 0.035, 0.18);
  }
  if (raceId === 'greenskin' && subId === 'goblin') {
    // Хитрый удлинённый нос и кривые зубы
    const gn = mesh(T, h.rig.head, G.cone(T, 0.03, 0.14, 4), mats.skin, 0, h.headR * 0.8, h.headR * 1.22);
    gn.rotation.x = Math.PI * 0.56;
  }

  let weaponPivot = null, offhandPivot = null, bowPivot = null;
  let basePivotX = 1.05;

  if (classId === 'warrior') {
    const sw = makeSword(T, mats, {
      length: raceId === 'dwarf' ? 0.88 : 1.12, bladeW: 0.105,
      guardMat: mats.gold, gripMat: mats.leather,
    });
    const w = attachWeapon(T, armR, h.armLen, sw, { pivotX: 1.05 });
    weaponPivot = w.pivot;
    basePivotX = w.basePivotX;
    // Щит на левой руке — отдельная группа, повёрнутая плоскостью наружу
    const shieldHolder = group(T, armL, -0.11, -h.armLen * 0.6, 0.09);
    shieldHolder.rotation.y = -Math.PI / 2;
    const sh = makeShield(T, mats, { scale: raceId === 'dwarf' ? 0.92 : 0.86, faceMat: mats.primary, bossMat: mats.gold });
    shieldHolder.add(sh);
    h.rig.shield = shieldHolder;
  } else if (classId === 'mage' || classId === 'shaman') {
    const st = makeStaff(T, mats, {
      kind: staffKind === 'shaman' ? 'shaman' : 'mage',
      color: classId === 'shaman' && raceId === 'greenskin' ? (SCHOOL_COLORS.greenskin) : schoolColor,
    });
    st.scale.setScalar(Math.min(1.25, Math.max(0.55, (handWorldY(h) - 0.03) / 0.63)));
    const w = attachWeapon(T, armR, h.armLen, st, { pivotX: 0.34 });
    weaponPivot = w.pivot;
    basePivotX = w.basePivotX;
    weaponPivot.userData.isStaff = true;
    weaponPivot.userData.orbMat = st.userData.orbMat;
    if (classId === 'shaman') addBoneNecklace(T, body, mats, h.torsoLen * 0.75, halfD + 0.04, 0.17);
  } else if (classId === 'rogue') {
    const d1 = makeDagger(T, mats, { glowMat: mats.steelBright });
    const w1 = attachWeapon(T, armR, h.armLen, d1, { pivotX: 1.1 });
    weaponPivot = w1.pivot;
    basePivotX = w1.basePivotX;
    const d2 = makeDagger(T, mats, { glowMat: mats.steelBright });
    const w2 = attachWeapon(T, armL, h.armLen, d2, { pivotX: 1.1 });
    offhandPivot = w2.pivot;
    // Поясная маска/пряжка и воротник-зашита
    mesh(T, body, G.box(T, 0.05, 0.18, 0.03), mats.leather, 0, h.torsoLen * 0.4, halfD + 0.02).rotation.z = 0.5;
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
    mesh(T, body, G.box(T, dims.torsoW * 0.72, 0.035, 0.03), mats.gold, 0, h.torsoLen * 0.78, halfD + 0.03, false);
  }
  if (eq.helmet) {
    mesh(T, h.rig.head, G.box(T, h.headR * 2.1, 0.03, 0.03), mats.gold, 0, h.headR * 1.5, h.headR * 1.05, false);
  }
  if (eq.trinket || eq.ring) {
    mesh(T, body, G.ico(T, 0.035, 0), runeGlow, 0, h.torsoLen * 0.52, halfD + 0.05, false);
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
  mesh(T, g, G.box(T, 0.12 * s, 0.07 * s, 0.1 * s), mats.bone, 0, -0.065 * s, 0.015 * s);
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
    });
    // Рваные лохмотья и амулет Хаоса
    addChaosAmulet(T, h.rig.body, mats, 0, h.torsoLen * 0.62, 0.19, 0.9);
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
      armorPlate: true, pauldrons: true, pauldronSize: 0.19, spikes: true, helmet: true, horns: true,
      hair: false, cape: true, capeMat: mats.cloth, plateMat: mats.steelDark, pauldronMat: mats.blackIron,
      sleeveMat: mats.blackIron, gauntletMat: mats.blackIron, legMat: mats.blackIron, gemMat: mats.rune,
    });
    // Набедренники и рунный знак Хаоса
    for (const side of [-1, 1]) {
      mesh(T, h.rig.body, G.box(T, 0.17, 0.34, 0.32), mats.blackIron, side * 0.23, -0.14, 0).rotation.z = side * 0.1;
    }
    addChaosAmulet(T, h.rig.body, mats, 0, h.torsoLen * 0.62, 0.24, 1.1);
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
      sleeveMat: mats.skin, gauntletMat: mats.goldDark, legMat: mats.skin, bootMat: mats.blackIron,
    });
    // Изогнутые рога и золотой ошейник с шипами
    for (const side of [-1, 1]) {
      segBetween(T, h.rig.head, mats.goldDark, [side * 0.08, 0.2, -0.02], [side * 0.26, 0.33, -0.08], 0.038, 0.024);
      segBetween(T, h.rig.head, mats.gold, [side * 0.26, 0.33, -0.08], [side * 0.33, 0.52, 0.04], 0.024, 0.006);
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
    });
    // Огромное вздутое брюхо и горб
    const belly = mesh(T, h.rig.body, G.sph(T, 0.44, 10, 8), bellyMat, 0, h.torsoLen * 0.36, 0.16);
    belly.scale.set(1.12, 0.95, 0.95);
    const hump = mesh(T, h.rig.body, G.sph(T, 0.3, 8, 6), mats.skin, 0.08, h.torsoLen * 0.72, -0.24);
    hump.scale.set(1.1, 1, 0.9);
    // Гнойные нарывы и обнажённые рёбра
    const sores = [[-0.24, 0.3, 0.47], [0.2, 0.16, 0.5], [0.3, 0.52, 0.38], [-0.15, -0.05, 0.48]];
    for (const [sx, sy, sz] of sores) {
      mesh(T, h.rig.body, G.sph(T, 0.05, 6, 5), soreMat, sx, h.torsoLen * 0.4 + sy * 0.5, sz, false);
    }
    for (let i = 0; i < 3; i++) {
      const rib = mesh(T, h.rig.body, G.torus(T, 0.13, 0.016, 4, 10, Math.PI * 0.9), mats.bone, -0.32, h.torsoLen * (0.3 + i * 0.16), 0.22);
      rib.rotation.y = Math.PI / 2 - 0.35;
      rib.rotation.z = -0.4;
    }
    // Один большой рог и обломанный второй, кривая пасть
    segBetween(T, h.rig.head, mats.bone, [-0.11, 0.2, 0], [-0.3, 0.36, 0.05], 0.055, 0.032);
    segBetween(T, h.rig.head, mats.bone, [-0.3, 0.36, 0.05], [-0.34, 0.55, 0.12], 0.032, 0.008);
    mesh(T, h.rig.head, G.cone(T, 0.035, 0.09, 5), mats.bone, 0.11, 0.21, 0).rotation.z = -0.4;
    mesh(T, h.rig.head, G.box(T, 0.2, 0.075, 0.06), mats.darkFace, 0, 0.09, 0.135);
    for (let i = -2; i <= 2; i++) {
      mesh(T, h.rig.head, G.cone(T, 0.013, 0.04, 4), mats.bone, i * 0.036, 0.115, 0.165, false);
    }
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
      armorPlate: true, pauldrons: true, pauldronSize: 0.21, spikes: true, helmet: true, horns: true,
      hair: false, kilt: true, kiltMat: mats.fur, plateMat: mats.primary, pauldronMat: mats.blackIron,
      sleeveMat: mats.primary, gauntletMat: mats.blackIron, legMat: mats.blackIron, cape: true, capeMat: mats.fur, capeLength: 1.1,
      gemMat: mats.rune,
    });
    // Меховой воротник-шкуры и черепа на поясе
    mesh(T, h.rig.body, G.torus(T, 0.33, 0.1, 6, 10), mats.fur, 0, h.torsoLen * 0.86, -0.02).rotation.x = Math.PI / 2;
    for (const sx of [-0.18, 0, 0.18]) addSkull(T, h.rig.body, mats, sx, h.torsoLen * 0.16, 0.28, 0.75);
    const ax = makeAxe(T, mats, { size: 1.38, double: false, bladeMat: mats.steel, runeMat: mats.rune });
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
    });
    mesh(T, h.rig.body, G.cyl(T, 0.26, 0.22, 0.05, 8), mats.gold, 0, h.torsoLen * 0.22, 0).scale.z = 0.72;
    const st = makeStaff(T, mats, { kind: 'chaos', color: 0x55c8ff });
    fitStaffLocal(st, h);
    const w = attachWeapon(T, h.rig.armR, h.armLen, st, { pivotX: 0.34 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    weaponPivot.userData.isStaff = true;
    staffMode = true;
    // Парящие руны над плечами
    const orbit = group(T, h.rig.body, 0, h.torsoLen + 0.32, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const rg = group(T, orbit, Math.cos(a) * 0.62, (i % 2) * 0.1, Math.sin(a) * 0.62);
      mesh(T, rg, G.torus(T, 0.1, 0.014, 4, 10), mats.gold, 0, 0, 0);
      mesh(T, rg, G.oct(T, 0.065), mats.rune, 0, 0, 0, false);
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
    });
    // Звериный клюв Тзинча и глаза на наплечниках
    const beak = mesh(T, h.rig.head, G.cone(T, 0.075, 0.34, 5), mats.gold, 0, h.headR * 0.72, h.headR * 1.25);
    beak.rotation.x = Math.PI * 0.62;
    for (const side of [-1, 1]) {
      mesh(T, h.rig.body, G.sph(T, 0.055, 6, 5), mats.rune, side * 0.42, h.torsoLen * 0.86, 0.15, false);
    }
    const st = makeStaff(T, mats, { kind: 'tzinch', color: 0x44e8ff });
    fitStaffLocal(st, h);
    const w = attachWeapon(T, h.rig.armR, h.armLen, st, { pivotX: 0.34 });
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
      armorPlate: true, pauldrons: true, pauldronSize: 0.25, spikes: true, helmet: true, horns: true,
      hair: false, kilt: true, kiltMat: mats.blackIron, plateMat: mats.blackIron, pauldronMat: mats.goldDark,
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
    // Латунный ошейник Кхорна
    mesh(T, h.rig.body, G.torus(T, 0.32, 0.055, 6, 14), mats.gold, 0, h.torsoLen * 0.98, 0).rotation.x = Math.PI / 2;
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
    // Вытянутая рогатая голова Великого Нечистого
    const skullP = mesh(T, h.rig.head, G.cone(T, 0.14, 0.36, 6), mats.skin, 0, 0.2, 0.12);
    skullP.rotation.x = Math.PI * 0.5 + 0.35;
    segBetween(T, h.rig.head, mats.bone, [-0.12, 0.22, 0], [-0.38, 0.48, -0.05], 0.07, 0.04);
    segBetween(T, h.rig.head, mats.bone, [-0.38, 0.48, -0.05], [-0.3, 0.8, 0.08], 0.04, 0.008);
    segBetween(T, h.rig.head, mats.bone, [0.13, 0.18, 0], [0.3, 0.32, 0.02], 0.05, 0.01);
    // Огромный тесак и колокол Нурлгла
    const cleaver = makeCleaver(T, mats, { scale: 1.95 });
    const w = attachWeapon(T, h.rig.armR, h.armLen, cleaver, { pivotX: 1.05 });
    weaponPivot = w.pivot; basePivotX = w.basePivotX;
    const bell = makeBell(T, mats, 2.2);
    bell.position.set(0, -h.armLen - 0.02, 0.05);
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
    });
    // Золотая корона рогов и корсет
    for (const side of [-1, 1]) {
      segBetween(T, h.rig.head, mats.gold, [side * 0.08, 0.2, -0.02], [side * 0.28, 0.36, -0.06], 0.035, 0.02);
      segBetween(T, h.rig.head, mats.gold, [side * 0.28, 0.36, -0.06], [side * 0.2, 0.56, 0.05], 0.02, 0.005);
    }
    const crown = mesh(T, h.rig.head, G.torus(T, 0.13, 0.018, 5, 14), mats.gold, 0, 0.25, 0);
    crown.rotation.x = Math.PI / 2 - 0.2;
    mesh(T, h.rig.body, G.cyl(T, 0.26, 0.19, 0.38, 7), mats.primary, 0, h.torsoLen * 0.4, 0).scale.z = 0.64;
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
  h = buildHumanoid(T, {
    mats, height: 2.02, sizeScale: bossScale, torsoW: 0.68, torsoD: 0.44, legFrac: 0.48, headR: 0.132, armR: 0.078,
    armorPlate: true, pauldrons: true, pauldronSize: 0.23, spikes: true, helmet: true, horns: true,
    hair: false, cape: true, capeMat: mats.blackIron, capeLength: 1.65, capeWidth: 1.05,
    plateMat: mats.blackIron, pauldronMat: mats.steelDark, sleeveMat: mats.blackIron, gauntletMat: mats.steelDark,
    legMat: mats.blackIron, gemMat: mats.rune,
  });
  // Крылатый шлем-корона Архаона (металлические перья крылами назад)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const f = mesh(T, h.rig.head, G.extrude(T, 'archWing', (s) => {
        s.moveTo(0, 0); s.lineTo(0.34, 0.14); s.lineTo(0.42, 0.34); s.lineTo(0.05, 0.16); s.closePath();
      }, 0.025), i % 2 ? mats.gold : mats.steelDark, side * 0.1, 0.24 - i * 0.06, -0.05 - i * 0.05);
      f.scale.x = side;
      f.rotation.z = side * (0.35 + i * 0.22);
      f.rotation.y = -side * 0.4;
    }
  }
  // Меховая мантия и плащ с багровым знаменем
  mesh(T, h.rig.body, G.torus(T, 0.31, 0.09, 6, 12), mats.fur, 0, h.torsoLen * 0.9, -0.04).rotation.x = Math.PI / 2;
  addChaosAmulet(T, h.rig.body, mats, 0, h.torsoLen * 0.62, 0.27, 1.4);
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
      weaponKind: 'sword', weaponPivot: w.pivot, basePivotX: w.basePivotX, extras: [], extraArms: [],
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
    weaponKind: 'claw', basePivotX: 0, extras: [{ kind: 'tail', obj: tail }], extraArms: [],
    summonType: 'wolf', weaponReach: 1.2,
  });
  model.isQuadruped = true;
  return model;
}
