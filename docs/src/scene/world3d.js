/**
 * world3d.js — 3D-сцена, модели, эффекты и боевые события «Эпоха Разломов».
 * Контракт: _work/CONTRACT.md раздел 2.
 */

import * as THREE from 'three';
import { AnimController } from '../anim/anim_controller.js';
import {
  buildHeroModel, buildEnemyModel, buildSummonModel,
  sharedGeometries, SCHOOL_COLORS,
} from './models3d.js';
import { SoundFX } from './sound3d.js';

const PODIUM_Y = 0.26;
const PLAYER_X = -2.4;
const ENEMY_X = 2.4;
const easeOutCubic = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const easeInOutQuad = (t) => {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
};
const clamp01 = (t) => Math.max(0, Math.min(1, t));

let WORLD_INSTANCES = 0;

const REGION_THEMES = {
  town: {
    sky: 0x8fb4d9, fog: 0x9fbad2, fogNear: 15, fogFar: 46, ground: 0x6f6a61, arena: 0x8d877c,
    rune: 0xffc96b, hemiSky: 0xdceeff, hemiGround: 0x5a4d40, sun: 2.3, rim: 0x7aa2ff,
  },
  plains: {
    sky: 0x7eb0e6, fog: 0xa9c8dc, fogNear: 17, fogFar: 52, ground: 0x557d38, arena: 0x858b79,
    rune: 0xd8f27a, hemiSky: 0xe3f2ff, hemiGround: 0x425c2b, sun: 2.4, rim: 0x7db4ff,
  },
  forest: {
    sky: 0x2f473b, fog: 0x3d5849, fogNear: 11, fogFar: 36, ground: 0x2f4a2c, arena: 0x5d6856,
    rune: 0x7dffb0, hemiSky: 0x9fd4c2, hemiGround: 0x1d331c, sun: 1.8, rim: 0x5ee0b0,
  },
  mountains: {
    sky: 0x93b2d1, fog: 0xb6cadf, fogNear: 15, fogFar: 48, ground: 0x7b828d, arena: 0x737a86,
    rune: 0xaee6ff, hemiSky: 0xeaf6ff, hemiGround: 0x4c5666, sun: 2.5, rim: 0x8fd4ff,
  },
  swamp: {
    sky: 0x26332c, fog: 0x3b4d40, fogNear: 8, fogFar: 30, ground: 0x223028, arena: 0x3d4538,
    rune: 0x9dff5e, hemiSky: 0x8da88e, hemiGround: 0x1b261b, sun: 1.5, rim: 0x8dff70,
  },
  rift: {
    sky: 0x140b26, fog: 0x291444, fogNear: 10, fogFar: 38, ground: 0x241a38, arena: 0x2e2244,
    rune: 0xc44dff, hemiSky: 0xa878ff, hemiGround: 0x180b2c, sun: 1.5, rim: 0xd24dff,
  },
  citadel: {
    sky: 0x180b10, fog: 0x2b1118, fogNear: 9, fogFar: 34, ground: 0x1f161c, arena: 0x2d2329,
    rune: 0xff3b2f, hemiSky: 0xc96a6a, hemiGround: 0x17080d, sun: 1.6, rim: 0xff4a2f,
  },
};

/**
 * Чистый расчёт боевой камеры: подбирает дистанцию бисекцией так, чтобы обе фигуры
 * целиком попадали в кадр с учётом aspect (и портретного телефона, и широкого ПК).
 */
export function computeBattleCamera(aspect = 1.6, maxHeight = 2.2) {
  const asp = Math.max(0.3, Math.min(4, Number(aspect) || 1.6));
  const mh = Math.max(1.8, Math.min(6, Number(maxHeight) || 2.2));
  const fov = asp < 1 ? 50 : 42;
  const camera = new THREE.PerspectiveCamera(fov, asp, 0.1, 140);
  const target = new THREE.Vector3(0, Math.min(2.35, Math.max(1.1, mh * 0.46)), 0);
  const dir = asp >= 1.25
    ? new THREE.Vector3(0.02, 0.25, 1).normalize()
    : asp >= 0.85
      ? new THREE.Vector3(-0.22, 0.38, 1).normalize()
      : new THREE.Vector3(-0.48, 0.48, 1).normalize();

  const yBand = asp < 1 ? [-0.5, 0.56] : [-0.52, 0.56];
  const xLim = 0.86;
  const dxSide = mh > 3 ? 1.05 : 0.68;
  const points = [];
  for (const cx of [PLAYER_X, ENEMY_X]) {
    for (const dx of [-dxSide, dxSide]) {
      for (const y of [0, mh]) {
        for (const z of [-0.55, 0.55]) points.push(new THREE.Vector3(cx + dx, y, z));
      }
    }
  }
  const fits = (d) => {
    camera.position.copy(target).addScaledVector(dir, d);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    for (const p of points) {
      const q = p.clone().project(camera);
      if (q.z > 1 || Math.abs(q.x) > xLim || q.y < yBand[0] || q.y > yBand[1]) return false;
    }
    return true;
  };
  let lo = 4, hi = 70;
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) * 0.5;
    if (fits(mid)) hi = mid; else lo = mid;
  }
  camera.position.copy(target).addScaledVector(dir, hi);
  camera.lookAt(target);
  return { position: camera.position.clone(), target: target.clone(), fov };
}

/* Вспомогательный кэш геометрий окружения (общий с моделями). */
function eg(key, make) {
  const cache = sharedGeometries();
  if (!cache.has(key)) {
    const g = make();
    g.userData.sharedGeo = true;
    cache.set(key, g);
  }
  return cache.get(key);
}

function stdMat(color, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0.05,
    flatShading: true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
  return m;
}

function glowMat(color, opacity = 0.85) {
  return new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export class World3D {
  constructor(containerEl, opts = {}) {
    WORLD_INSTANCES++;
    this.containerEl = containerEl || null;
    this.opts = opts || {};
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.overlay = null;
    this.canvas = null;
    this.mode = 'preview';
    this.regionId = opts.regionId || 'plains';
    this.quality = opts.quality === 'low' ? 'low' : 'high';
    this.shakeEnabled = opts.shakeEnabled !== undefined ? !!opts.shakeEnabled : true;
    this.shakeTrauma = 0;
    this.muted = !!opts.muted;
    this.generation = 1;
    this.disposed = false;
    this.contextLost = false;
    this._inited = false;
    this._coreReady = false;
    this._raf = 0;
    this._lastFrameMs = 0;
    this._timers = new Set();
    this._bannerTimer = null;

    this.playerFig = null;
    this.enemyFig = null;
    this.summonMesh = null;
    this.summonActor = null;
    this.figures = [];
    this.previewAngle = 0.4;
    this.barsVisible = false;
    this.barState = {
      playerHp: 100, playerMaxHp: 100, enemyHp: 100, enemyMaxHp: 100,
      playerShield: 0, enemyShield: 0, playerStun: 0, enemyStun: 0,
    };

    this.sound = new SoundFX({ muted: this.muted });
    this._tmpV1 = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpV3 = new THREE.Vector3();
    this._camBase = new THREE.Vector3(0, 2.4, 8);
    this._camTarget = new THREE.Vector3(0, 1, 0);
    this._timeSec = 0;
    this._ambientAcc = 0;

    this._onPointerDown = () => { this.sound.unlock(); };
    this._onContextLost = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      this.contextLost = true;
      if (this._ctxBanner) this._ctxBanner.style.display = 'block';
    };
    this._onContextRestored = () => {
      this.contextLost = false;
      if (this._ctxBanner) this._ctxBanner.style.display = 'none';
      this._resize();
      this.scene?.traverse((o) => {
        if (o.material) {
          const list = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of list) m.needsUpdate = true;
        }
      });
    };
  }

  /* ---------------------------------------------------------------- */
  /* Инициализация WebGL, DOM и основного цикла                         */
  /* ---------------------------------------------------------------- */

  async init() {
    if (this.disposed) return this;
    if (this._inited) return this;
    this._ensureCore();

    if (this.containerEl && typeof document !== 'undefined') {
      try {
        if (typeof getComputedStyle === 'function' && getComputedStyle(this.containerEl).position === 'static') {
          this.containerEl.style.position = 'relative';
        }
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
        this.renderer.setPixelRatio(this.quality === 'low' ? 1 : Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2));
        this.renderer.shadowMap.enabled = this.quality !== 'low';
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.setClearColor(this._theme.sky, 1);
        this.canvas = this.renderer.domElement;
        this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;z-index:0;';
        this.containerEl.appendChild(this.canvas);
        this.canvas.addEventListener('webglcontextlost', this._onContextLost, false);
        this.canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);
      } catch (err) {
        console.warn('World3D: WebGL недоступен, сцена работает в ограниченном режиме', err);
        this.renderer = null;
      }

      this._buildOverlay();

      try {
        this.containerEl.addEventListener('pointerdown', this._onPointerDown, { passive: true });
      } catch (_) {
        this.containerEl.addEventListener('pointerdown', this._onPointerDown);
      }

      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObserver = new ResizeObserver(() => this._resize());
        this._resizeObserver.observe(this.containerEl);
      } else if (typeof window !== 'undefined') {
        this._winResize = () => this._resize();
        window.addEventListener('resize', this._winResize);
      }
    }

    this._applyQuality();
    this.setRegionTheme(this.regionId);
    if (this.mode === 'preview' && this.playerFig) {
      this.renderer?.setClearColor(0x0d1020, 1);
      if (this.scene) this.scene.fog = new THREE.Fog(0x0d1020, 9, 26);
    }
    this._resize();
    this._inited = true;
    this._lastFrameMs = this._now();
    this._renderImmediate();
    if (typeof setInterval !== 'undefined') {
      this._bgRenderTimer = setInterval(() => {
        if (!this.disposed && !this.contextLost && typeof document !== 'undefined' && document.hidden) {
          this._renderImmediate();
        }
      }, 700);
    }

    if (typeof requestAnimationFrame !== 'undefined') {
      const loop = (t) => {
        if (this.disposed) return;
        this._raf = requestAnimationFrame(loop);
        const nowMs = t || this._now();
        const rawDt = Math.max(0, (nowMs - this._lastFrameMs) / 1000);
        const dt = Math.min(0.05, rawDt);
        this._lastFrameMs = nowMs;
        if (typeof document !== 'undefined' && document.hidden) {
          // В фоновой вкладке rAF вызывается редко: рисуем кадр не реже чем раз в ~350 мс,
          // чтобы 3D-мир не оставался чёрным при переключении на вкладку или при снимке экрана.
          if (this._lastHiddenFrameMs && nowMs - this._lastHiddenFrameMs < 350) return;
          this._lastHiddenFrameMs = nowMs;
          this._renderImmediate();
          return;
        }
        this.update(dt);
        this._renderImmediate();
      };
      this._raf = requestAnimationFrame(loop);
    }
    return this;
  }

  _now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  _renderImmediate() {
    if (this.renderer && this.scene && this.camera && !this.contextLost) {
      try { this.renderer.render(this.scene, this.camera); } catch (_) {}
    }
  }

  _ensureCore() {
    if (this._coreReady) return;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 140);
    this.scene.fog = new THREE.Fog(0xa9c8dc, 16, 48);

    // Свет
    this.hemiLight = new THREE.HemisphereLight(0xe3f2ff, 0x425c2b, 1.1);
    this.scene.add(this.hemiLight);
    this.dirLight = new THREE.DirectionalLight(0xfff1d6, 2.3);
    this.dirLight.position.set(5, 10, 6);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.left = -9;
    this.dirLight.shadow.camera.right = 9;
    this.dirLight.shadow.camera.top = 10;
    this.dirLight.shadow.camera.bottom = -6;
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 32;
    this.dirLight.shadow.bias = -0.0008;
    this.scene.add(this.dirLight);
    this.rimLight = new THREE.DirectionalLight(0x5f8dff, 1.45);
    this.rimLight.position.set(-7, 5.5, -6);
    this.scene.add(this.rimLight);
    this.previewLight = new THREE.PointLight(0xffc985, 0, 12, 1.4);
    this.previewLight.position.set(1.6, 4.3, 2.6);
    this.scene.add(this.previewLight);

    // Предсозданные световые вспышки (постоянно в сцене, чтобы не перекомпилировать шейдеры)
    this.fxLights = [];
    for (let i = 0; i < 2; i++) {
      const pl = new THREE.PointLight(0xffaa44, 0, 11, 2);
      pl.position.set(0, 1.5, 0);
      this.scene.add(pl);
      this.fxLights.push(pl);
    }
    this._fxLightCursor = 0;

    // Контейнеры окружения и арены
    this.envGroup = new THREE.Group();
    this.scene.add(this.envGroup);
    this.arenaGroup = new THREE.Group();
    this.scene.add(this.arenaGroup);
    this.previewPodium = new THREE.Group();
    this.scene.add(this.previewPodium);

    this._buildArena();
    this._buildPreviewPodium();
    this._buildPools();

    this._theme = REGION_THEMES[this.regionId] || REGION_THEMES.plains;
    this._coreReady = true;
  }

  _buildArena() {
    this.groundMat = stdMat(0x557d38, { roughness: 0.95 });
    this.arenaMat = stdMat(0x858b79, { roughness: 0.85, metalness: 0.05 });
    const ground = new THREE.Mesh(eg('arenaGround', () => new THREE.CircleGeometry(48, 40)), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.17;
    ground.receiveShadow = true;
    this.arenaGroup.add(ground);

    const stone = new THREE.Mesh(eg('arenaStone', () => new THREE.CylinderGeometry(5.3, 5.6, 0.17, 32)), this.arenaMat);
    stone.position.y = -0.085;
    stone.receiveShadow = true;
    this.arenaGroup.add(stone);

    // Бордюр и рунические круги арены
    this.runeMat = glowMat(0xd8f27a, 0.5);
    const ring = new THREE.Mesh(eg('arenaRuneRing', () => new THREE.RingGeometry(4.65, 4.8, 48)), this.runeMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    this.arenaGroup.add(ring);
    this.arenaRuneRing = ring;
    const innerRing = new THREE.Mesh(eg('arenaInnerRing', () => new THREE.RingGeometry(3.85, 3.89, 48)), this.runeMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.005;
    this.arenaGroup.add(innerRing);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const g = new THREE.Mesh(eg('arenaGlyph', () => new THREE.BoxGeometry(0.3, 0.012, 0.07)), this.runeMat);
      g.position.set(Math.cos(a) * 4.35, 0.008, Math.sin(a) * 4.35);
      g.rotation.y = -a + 0.5;
      this.arenaGroup.add(g);
    }
  }

  _buildPreviewPodium() {
    // Тёмный пол под подиумом, чтобы превью имело атмосферный тёмный фон без яркого ландшафта
    const floor = new THREE.Mesh(
      eg('podFloor', () => new THREE.CircleGeometry(22, 40)),
      stdMat(0x141729, { roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.012;
    floor.receiveShadow = true;
    this.previewPodium.add(floor);
    const stoneMat = stdMat(0x3b3d52, { roughness: 0.72, metalness: 0.15 });
    const goldMat = stdMat(0xd8ad48, { roughness: 0.35, metalness: 0.7, emissive: 0x5c3c0a, emissiveIntensity: 0.35 });
    const goldGlow = glowMat(0xffc857, 0.75);
    const base = new THREE.Mesh(eg('podBase', () => new THREE.CylinderGeometry(1.62, 1.88, PODIUM_Y, 12)), stoneMat);
    base.position.y = PODIUM_Y / 2;
    base.receiveShadow = true;
    base.castShadow = true;
    this.previewPodium.add(base);
    const rim = new THREE.Mesh(eg('podRim', () => new THREE.TorusGeometry(1.63, 0.035, 6, 24)), goldMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = PODIUM_Y - 0.01;
    this.previewPodium.add(rim);

    const rg = new THREE.Group();
    this.previewPodium.add(rg);
    this.previewRuneGroup = rg;
    const rr = new THREE.Mesh(eg('podRing', () => new THREE.RingGeometry(1.18, 1.36, 40)), goldGlow);
    rr.rotation.x = -Math.PI / 2;
    rr.position.y = PODIUM_Y + 0.008;
    rg.add(rr);
    const rr2 = new THREE.Mesh(eg('podRing2', () => new THREE.RingGeometry(0.82, 0.86, 32)), goldGlow);
    rr2.rotation.x = -Math.PI / 2;
    rr2.position.y = PODIUM_Y + 0.009;
    rg.add(rr2);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rune = new THREE.Mesh(eg('podGlyph', () => new THREE.OctahedronGeometry(0.07, 0)), goldGlow);
      rune.position.set(Math.cos(a) * 1.27, PODIUM_Y + 0.012, Math.sin(a) * 1.27);
      rune.scale.set(1.4, 0.12, 0.7);
      rune.rotation.y = -a;
      rg.add(rune);
    }
    // Четыре малых жаровника вокруг подиума
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.25 + (i * Math.PI) / 2;
      const x = Math.cos(a) * 2.35, z = Math.sin(a) * 2.35;
      const post = new THREE.Mesh(eg('brazierPost', () => new THREE.CylinderGeometry(0.09, 0.13, 0.85, 6)), stoneMat);
      post.position.set(x, 0.425, z);
      post.castShadow = true;
      this.previewPodium.add(post);
      const fire = new THREE.Mesh(eg('brazierFire', () => new THREE.ConeGeometry(0.12, 0.32, 6)), glowMat(0xff9d3b, 0.9));
      fire.position.set(x, 1.0, z);
      this.previewPodium.add(fire);
    }
    this.previewPodium.visible = false;
  }

  /* ---------------------------------------------------------------- */
  /* Пулы объектов: частицы (90), кольца (10), дуги (5), снаряды (6), цифры (20) */
  /* ---------------------------------------------------------------- */

  _buildPools() {
    // Частицы
    const pGeo = eg('poolParticle', () => new THREE.IcosahedronGeometry(0.06, 0));
    this.particles = [];
    this.particleCursor = 0;
    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 1,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const m = new THREE.Mesh(pGeo, mat);
      m.visible = false;
      this.fxGroup.add(m);
      this.particles.push({ mesh: m, mat, active: false, start: 0, life: 1, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, g: 0, size: 1 });
    }

    // Расходящиеся кольца (земля и билборды)
    const rGeo = eg('poolRing', () => new THREE.RingGeometry(0.86, 1, 32));
    this.rings = [];
    this.ringCursor = 0;
    for (let i = 0; i < 10; i++) {
      const mat = glowMat(0xffd84a, 0.8);
      const m = new THREE.Mesh(rGeo, mat);
      m.visible = false;
      this.fxGroup.add(m);
      this.rings.push({ mesh: m, mat, active: false, start: 0, life: 500, s0: 0.3, s1: 2, billboard: false, flat: true });
    }

    // Дуги взмаха
    const aGeo = eg('poolArc', () => new THREE.RingGeometry(0.56, 0.88, 24, 1, 0, Math.PI * 1.25));
    this.arcs = [];
    this.arcCursor = 0;
    for (let i = 0; i < 5; i++) {
      const mat = glowMat(0xfff0c4, 0.95);
      const m = new THREE.Mesh(aGeo, mat);
      m.visible = false;
      this.fxGroup.add(m);
      this.arcs.push({ mesh: m, mat, active: false, start: 0, life: 230, rot: 0 });
    }

    // Снаряды
    this.projectiles = [];
    const coreGeo = eg('projCore', () => new THREE.SphereGeometry(0.11, 8, 6));
    const haloGeo = eg('projHalo', () => new THREE.SphereGeometry(0.26, 8, 6));
    const shaftGeo = eg('arrShaft', () => {
      const g = new THREE.CylinderGeometry(0.016, 0.016, 0.72, 5);
      g.rotateX(Math.PI / 2);
      return g;
    });
    const tipGeo = eg('arrTip', () => {
      const g = new THREE.ConeGeometry(0.045, 0.13, 5);
      g.rotateX(Math.PI / 2);
      return g;
    });
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const haloMat = glowMat(0xffffff, 0.35);
      const core = new THREE.Mesh(coreGeo, coreMat);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      g.add(core); g.add(halo);
      const arrow = new THREE.Group();
      const aMat = stdMat(0x8a5a2c, { roughness: 0.8 });
      const tMat = stdMat(0xd9e2ec, { metalness: 0.7, roughness: 0.3 });
      arrow.add(new THREE.Mesh(shaftGeo, aMat));
      const tip = new THREE.Mesh(tipGeo, tMat);
      tip.position.z = 0.4;
      arrow.add(tip);
      const fl = new THREE.Mesh(eg('arrFl', () => new THREE.BoxGeometry(0.08, 0.09, 0.06)), tMat);
      fl.position.z = -0.3;
      arrow.add(fl);
      arrow.visible = false;
      g.add(arrow);
      g.visible = false;
      this.fxGroup.add(g);
      this.projectiles.push({
        group: g, core, halo, coreMat, haloMat, arrow,
        active: false, start: new THREE.Vector3(), ctrl: new THREE.Vector3(), end: new THREE.Vector3(),
        startMs: 0, durMs: 360, trailAcc: 0, color: 0xffffff, style: 'orb', lastPos: new THREE.Vector3(),
      });
    }

    // Цифры урона (20 переиспользуемых div)
    this.floatTexts = [];
    this.textCursor = 0;
    if (this.overlay) this._ensureFloatDivs();
  }

  _ensureFloatDivs() {
    if (this.floatTexts.length || !this.overlay || typeof document === 'undefined') return;
    for (let i = 0; i < 20; i++) {
      const el = document.createElement('div');
      el.style.cssText = [
        'position:absolute', 'left:0', 'top:0', 'pointer-events:none', 'opacity:0',
        'font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
        'font-weight:800', 'font-size:22px', 'white-space:nowrap',
        'text-shadow:0 2px 6px rgba(0,0,0,.92),0 0 12px rgba(0,0,0,.55)',
        'will-change:transform,opacity', 'display:none',
      ].join(';');
      this.overlay.appendChild(el);
      this.floatTexts.push({ el, active: false, start: 0, life: 900, wx: 0, wy: 0, wz: 0, follow: null, dy: 0, scale: 1 });
    }
  }

  /* ---------------------------------------------------------------- */
  /* HTML-оверлей: полоски HP/щит/стан, цифры, баннеры                  */
  /* ---------------------------------------------------------------- */

  _buildOverlay() {
    if (this.overlay || !this.containerEl || typeof document === 'undefined') return;
    const ov = document.createElement('div');
    ov.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;pointer-events:none;z-index:2;';
    this.containerEl.appendChild(ov);
    this.overlay = ov;
    this._ensureFloatDivs();

    const makePlate = (isEnemy) => {
      const root = document.createElement('div');
      root.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;display:none;will-change:transform;text-align:center;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;';
      const nameEl = document.createElement('div');
      nameEl.style.cssText = 'display:inline-block;padding:1px 8px;margin-bottom:2px;border-radius:8px;background:rgba(10,12,22,.72);color:' + (isEnemy ? '#ffb9a8' : '#ffe4a3') + ';font-size:12px;font-weight:700;white-space:nowrap;text-shadow:0 1px 2px #000;';
      const bar = document.createElement('div');
      bar.style.cssText = 'position:relative;width:134px;height:15px;margin:0 auto;border-radius:8px;background:rgba(10,12,20,.86);border:1px solid rgba(255,255,255,.28);overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.45);';
      const hpFill = document.createElement('div');
      hpFill.style.cssText = 'position:absolute;left:0;top:0;bottom:0;width:100%;border-radius:7px;transition:width .16s ease;background:' + (isEnemy ? 'linear-gradient(90deg,#b82030,#ee4444)' : 'linear-gradient(90deg,#259e4a,#5ce07c)') + ';';
      const shFill = document.createElement('div');
      shFill.style.cssText = 'position:absolute;left:0;top:0;bottom:0;width:0%;background:rgba(95,210,255,.58);border-right:1px solid rgba(170,240,255,.85);transition:width .16s ease;';
      const hpText = document.createElement('div');
      hpText.style.cssText = 'position:absolute;inset:0;color:#fff;font-size:10px;font-weight:800;line-height:14px;text-shadow:0 1px 2px #000;';
      const stunEl = document.createElement('div');
      stunEl.style.cssText = 'position:absolute;right:-22px;top:-2px;font-size:15px;display:none;filter:drop-shadow(0 0 4px #ffea00);';
      stunEl.textContent = '💫';
      bar.appendChild(hpFill); bar.appendChild(shFill); bar.appendChild(hpText);
      root.appendChild(nameEl); root.appendChild(bar); root.appendChild(stunEl);
      ov.appendChild(root);
      return { root, nameEl, hpFill, shFill, hpText, stunEl, hpColor: hpFill.style.background, isEnemy };
    };
    this.plates = { player: makePlate(false), enemy: makePlate(true) };

    this._bannerEl = document.createElement('div');
    this._bannerEl.style.cssText = [
      'position:absolute', 'left:50%', 'top:13%', 'transform:translateX(-50%)',
      'max-width:86%', 'padding:7px 18px', 'border-radius:14px',
      'background:rgba(16,14,30,.82)', 'border:1px solid rgba(255,210,110,.55)',
      'color:#ffe6ad', 'font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
      'font-weight:700', 'font-size:14px', 'text-align:center', 'pointer-events:none',
      'box-shadow:0 4px 18px rgba(0,0,0,.45)', 'opacity:0', 'transition:opacity .2s ease',
      'display:none', 'white-space:normal',
    ].join(';');
    ov.appendChild(this._bannerEl);

    this._ctxBanner = document.createElement('div');
    this._ctxBanner.textContent = 'Перезагрузка 3D…';
    this._ctxBanner.style.cssText = [
      'position:absolute', 'left:50%', 'top:42%', 'transform:translate(-50%,-50%)',
      'padding:12px 24px', 'border-radius:14px', 'background:rgba(12,12,26,.88)',
      'color:#ffd98a', 'font-weight:700', 'font-family:system-ui,sans-serif',
      'display:none', 'z-index:30', 'pointer-events:none',
    ].join(';');
    ov.appendChild(this._ctxBanner);
  }

  updateBars(snapshot = {}) {
    if (!snapshot || typeof snapshot !== 'object') return;
    const keys = ['playerHp', 'playerMaxHp', 'enemyHp', 'enemyMaxHp', 'playerShield', 'enemyShield', 'playerStun', 'enemyStun'];
    for (const k of keys) {
      if (snapshot[k] !== undefined && snapshot[k] !== null && Number.isFinite(Number(snapshot[k]))) {
        this.barState[k] = Number(snapshot[k]);
      }
    }
    // Явные значения из состояния боя важнее временного показа эффекта
    if ('playerShield' in snapshot && this.playerFig) this.playerFig.shieldForced = false;
    if ('enemyShield' in snapshot && this.enemyFig) this.enemyFig.shieldForced = false;
    if ('playerStun' in snapshot && this.playerFig) this.playerFig.stunForced = false;
    if ('enemyStun' in snapshot && this.enemyFig) this.enemyFig.stunForced = false;

    if (snapshot.summonActive === false) this.clearSummons();

    this._syncFigureVisualStates();
    this._refreshBarDOM('player');
    this._refreshBarDOM('enemy');
  }

  _syncFigureVisualStates() {
    const pairs = [
      ['player', this.playerFig], ['enemy', this.enemyFig],
    ];
    for (const [side, fig] of pairs) {
      if (!fig) continue;
      const sh = this.barState[side + 'Shield'] || 0;
      const st = this.barState[side + 'Stun'] || 0;
      if (fig.shieldMesh) {
        fig.shieldMesh.visible = !fig.isDeadVisual && (sh > 0 || !!fig.shieldForced);
      }
      if (fig.stunGroup) {
        fig.stunGroup.visible = !fig.isDeadVisual && (st > 0 || !!fig.stunForced);
      }
    }
  }

  _refreshBarDOM(side) {
    if (!this.plates || !this.barsVisible) {
      if (this.plates) {
        this.plates.player.root.style.display = 'none';
        this.plates.enemy.root.style.display = 'none';
      }
      return;
    }
    const fig = side === 'player' ? this.playerFig : this.enemyFig;
    const p = this.plates[side];
    if (!fig || !p) { if (p) p.root.style.display = 'none'; return; }
    p.root.style.display = 'block';
    p.nameEl.textContent = fig.name || (side === 'player' ? 'Герой' : 'Враг');
    const hp = Math.max(0, this.barState[side + 'Hp'] ?? 0);
    const maxHp = Math.max(1, this.barState[side + 'MaxHp'] || 1);
    const sh = Math.max(0, this.barState[side + 'Shield'] || 0);
    const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    const shPct = Math.max(0, Math.min(100, (sh / maxHp) * 100));
    p.hpFill.style.width = pct + '%';
    p.shFill.style.width = shPct + '%';
    p.hpFill.style.background = hp <= 0 ? '#5a5f6b' : p.hpColor;
    p.hpText.textContent = sh > 0 ? `${Math.round(hp)}/${Math.round(maxHp)} +${Math.round(sh)}` : `${Math.round(hp)}/${Math.round(maxHp)}`;
    p.stunEl.style.display = ((this.barState[side + 'Stun'] || 0) > 0 || fig.stunForced) && !fig.isDeadVisual ? 'block' : 'none';
  }

  _floatText(text, color = '#ffffff', size = 22, fig = null, worldPos = null) {
    if (!this.floatTexts.length && this.overlay) this._ensureFloatDivs();
    if (!this.floatTexts.length) return;
    const slot = this.floatTexts[this.textCursor % this.floatTexts.length];
    this.textCursor = (this.textCursor + 1) % this.floatTexts.length;
    slot.active = true;
    slot.start = this._now();
    slot.life = size >= 26 ? 1050 : 880;
    slot.follow = fig;
    slot.dy = fig ? fig.headTopY + 0.35 : 0;
    if (worldPos) { slot.wx = worldPos.x; slot.wy = worldPos.y; slot.wz = worldPos.z; }
    else if (fig) {
      slot.wx = fig.root.position.x + (Math.random() - 0.5) * 0.25;
      slot.wy = fig.root.position.y + fig.headTopY + 0.35;
      slot.wz = fig.root.position.z;
    }
    slot.el.textContent = text;
    slot.el.style.color = color;
    slot.el.style.fontSize = size + 'px';
    slot.el.style.display = 'block';
    slot.el.style.opacity = '1';
  }

  _showBanner(text) {
    if (!this._bannerEl || !text) return;
    this._bannerEl.textContent = String(text);
    this._bannerEl.style.display = 'block';
    this._bannerEl.style.opacity = '1';
    if (this._bannerTimer) clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      if (this._bannerEl) this._bannerEl.style.opacity = '0';
    }, 700);
    // Полное скрытие после плавного затухания (итого ~0.9с)
    const gen = this.generation;
    setTimeout(() => {
      if (this._bannerEl && gen === this.generation && this._bannerEl.style.opacity === '0') {
        this._bannerEl.style.display = 'none';
      }
    }, 950);
  }

  _hideBanner() {
    if (this._bannerTimer) { clearTimeout(this._bannerTimer); this._bannerTimer = null; }
    if (this._bannerEl) { this._bannerEl.style.opacity = '0'; this._bannerEl.style.display = 'none'; }
  }

  _resize() {
    if (this.disposed) return;
    let w = 800, h = 600;
    if (this.containerEl) {
      w = this.containerEl.clientWidth || 0;
      h = this.containerEl.clientHeight || 0;
      if ((!w || !h) && this.containerEl.getBoundingClientRect) {
        const r = this.containerEl.getBoundingClientRect();
        w = w || r.width; h = h || r.height;
      }
    }
    w = Math.max(1, w || 800);
    h = Math.max(1, h || 600);
    this.width = w; this.heightPx = h;
    this.aspect = w / h;
    if (this.camera) {
      this.camera.aspect = this.aspect;
      this.camera.updateProjectionMatrix();
    }
    if (this.renderer) {
      try { this.renderer.setSize(w, h, false); } catch (_) {}
    }
    if (this.mode === 'battle') {
      const maxH = Math.max(this.playerFig?.headTopY || 2, this.enemyFig?.headTopY || 2) * 1.26 + 0.35;
      const bc = computeBattleCamera(this.aspect, maxH);
      this._camBase.copy(bc.position);
      this._camTarget.copy(bc.target);
      if (this.camera) { this.camera.fov = bc.fov; this.camera.updateProjectionMatrix(); }
    } else if (this.mode === 'preview' && this.playerFig) {
      this._fitPreviewCamera(this.playerFig);
    } else if (this.mode === 'idle') {
      this._setIdleCameraPose();
    }
  }

  setQuality(level) {
    this.quality = level === 'low' ? 'low' : 'high';
    this._applyQuality();
  }

  _applyQuality() {
    if (!this.renderer) return;
    const high = this.quality === 'high';
    try {
      this.renderer.shadowMap.enabled = high;
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.setPixelRatio(high ? Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2) : 1);
      if (this.scene) {
        this.scene.traverse((o) => {
          if (o.material) {
            const list = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of list) m.needsUpdate = true;
          }
        });
      }
      this._resize();
    } catch (_) {}
  }

  setShakeEnabled(flag) { this.shakeEnabled = !!flag; }
  setMuted(flag) { this.muted = !!flag; this.sound.setMuted(this.muted); }

  /* ---------------------------------------------------------------- */
  /* Регионы и декорации                                                */
  /* ---------------------------------------------------------------- */

  setRegionTheme(regionId) {
    const id = REGION_THEMES[regionId] ? regionId : (regionId || 'plains');
    this.regionId = id;
    if (!this._coreReady) return;
    const theme = REGION_THEMES[id] || {
      sky: 0x2b3450, fog: 0x36415e, fogNear: 14, fogFar: 44, ground: 0x485062, arena: 0x5d6475,
      rune: 0x8fc4ff, hemiSky: 0xcfdcff, hemiGround: 0x2c3342, sun: 2.1, rim: 0x77a4ff,
    };
    this._theme = theme;
    if (this.renderer) this.renderer.setClearColor(theme.sky, 1);
    if (this.scene) this.scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar);
    this.groundMat.color.setHex(theme.ground);
    this.arenaMat.color.setHex(theme.arena);
    this.runeMat.color.setHex(theme.rune);
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.dirLight.intensity = theme.sun;
    this.rimLight.color.setHex(theme.rim);

    // Пересобираем декорации региона
    this._disposeGroupChildren(this.envGroup);
    this._buildRegionDecor(id);
  }

  _envMat(opts) {
    if (!this._envMats) this._envMats = [];
    const m = stdMat(opts.color, opts);
    this._envMats.push(m);
    return m;
  }

  _envMesh(parent, g, m, x, y, z, sx = 1, sy = 1, sz = 1) {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  _buildRegionDecor(id) {
    this._envMats = [];
    const g = this.envGroup;
    const rockGeo = eg('envRock', () => new THREE.DodecahedronGeometry(1, 0));
    const coneGeo = eg('envCone', () => new THREE.ConeGeometry(1, 1, 6));
    const boxGeo = eg('envBox', () => new THREE.BoxGeometry(1, 1, 1));
    const cylGeo = eg('envCyl', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 7));
    const sphGeo = eg('envSph', () => new THREE.SphereGeometry(1, 8, 6));
    const octGeo = eg('envOct', () => new THREE.OctahedronGeometry(1, 0));

    const fir = (x, z, s) => {
      const trunkM = this._envMat({ color: 0x4b3423 });
      const leafM = this._envMat({ color: 0x244d2c });
      this._envMesh(g, cylGeo, trunkM, x, 0.8 * s, z, 0.45 * s, 1.6 * s, 0.45 * s);
      for (let k = 0; k < 3; k++) {
        const c = this._envMesh(g, coneGeo, leafM, x, (1.5 + k * 0.95) * s, z, (1.45 - k * 0.32) * s, (1.7 - k * 0.2) * s, (1.45 - k * 0.32) * s);
        c.rotation.y = k * 0.5;
      }
    };

    // Вокруг арены по кольцу, чтобы не закрывать обзор
    const ringPos = (i, n, rMin, rMax) => {
      let a = (i / n) * Math.PI * 2 + (i % 2) * 0.21;
      const r = rMin + ((i * 37) % 10) / 10 * (rMax - rMin);
      let x = Math.cos(a) * r, z = Math.sin(a) * r;
      // Сектор перед камерой держим свободным: зеркалим высокие декорации на дальнюю сторону арены
      if (z > 3.2 && Math.abs(x) < 9.5) { z = -Math.abs(z); x = x >= 0 ? Math.abs(x) + 1.5 : -Math.abs(x) - 1.5; }
      return [x, z];
    };

    if (id === 'forest') {
      for (let i = 0; i < 28; i++) {
        const [x, z] = ringPos(i, 28, 7.2, 19);
        // Пропускаем зону прямо перед камерой
        if (z > 5.5 && Math.abs(x) < 6) continue;
        fir(x, z, 1.15 + ((i * 13) % 7) * 0.14);
      }
      const stoneM = this._envMat({ color: 0x4d584c });
      for (let i = 0; i < 12; i++) {
        const [x, z] = ringPos(i, 12, 6.4, 11);
        if (z > 5.5 && Math.abs(x) < 6) continue;
        const r = this._envMesh(g, rockGeo, stoneM, x, 0.3, z, 0.9, 0.6, 0.8);
        r.rotation.set(i, i * 0.4, 0);
      }
      const mushM = this._envMat({ color: 0x63e8ff, emissive: 0x2ab8d8, emissiveIntensity: 1.2 });
      for (let i = 0; i < 14; i++) {
        const a = i * 1.7;
        this._envMesh(g, sphGeo, mushM, Math.cos(a) * 6.2, 0.12, Math.sin(a) * 6.2, 0.14, 0.11, 0.14);
      }
    } else if (id === 'plains') {
      const hillM = this._envMat({ color: 0x5f8c3f });
      for (let i = 0; i < 16; i++) {
        const [x, z] = ringPos(i, 16, 10, 25);
        if (z > 8 && Math.abs(x) < 9) continue;
        this._envMesh(g, sphGeo, hillM, x, -1.2, z, 5 + (i % 4), 2.1 + (i % 3) * 0.6, 4.5 + (i % 3));
      }
      const stoneM = this._envMat({ color: 0x7f8278 });
      const grassM = this._envMat({ color: 0x86ad46 });
      for (let i = 0; i < 20; i++) {
        const [x, z] = ringPos(i, 20, 6.2, 12);
        if (z > 5.5 && Math.abs(x) < 6) continue;
        this._envMesh(g, rockGeo, stoneM, x, 0.22, z, 0.55, 0.4, 0.5).rotation.y = i;
        this._envMesh(g, coneGeo, grassM, x + 0.9, 0.3, z - 0.5, 0.35, 0.6, 0.35);
      }
    } else if (id === 'town') {
      const wallM = this._envMat({ color: 0xd8cbb4 });
      const woodM = this._envMat({ color: 0x5b3e28 });
      const roofM = this._envMat({ color: 0x8f3328 });
      const roofBlue = this._envMat({ color: 0x2c4f86 });
      // Средневековые дома с фахверком и двускатными/шатровыми крышами
      for (let i = 0; i < 10; i++) {
        const [x, z] = ringPos(i, 10, 10.5, 15);
        if (z > 7 && Math.abs(x) < 7) continue;
        const house = new THREE.Group();
        house.position.set(x, 0, z);
        house.lookAt(0, 0, 0);
        this._envMesh(house, boxGeo, wallM, 0, 1.5, 0, 2.8, 3.0, 2.4);
        this._envMesh(house, boxGeo, woodM, 0, 1.55, 1.21, 2.85, 0.14, 0.06);
        for (const bx of [-1.1, 0, 1.1]) this._envMesh(house, boxGeo, woodM, bx, 1.5, 1.21, 0.12, 3.0, 0.06);
        const roof = this._envMesh(house, coneGeo, i % 3 === 0 ? roofBlue : roofM, 0, 3.85, 0, 2.4, 1.8, 2.2);
        roof.rotation.y = Math.PI / 4;
        this._envMesh(house, boxGeo, woodM, 0, 0.9, 1.24, 0.65, 1.6, 0.08);
      }
      // Панорама старого города прямо за ареной, чтобы улица была видна в кадре
      for (let i = 0; i < 7; i++) {
        const hx = (i - 3) * 3.5 + (i % 2) * 0.7;
        const hz = -12.5 - (i % 2) * 2.8;
        const hh = 2.8 + (i % 3) * 0.6;
        const house = new THREE.Group();
        house.position.set(hx, 0, hz);
        this._envMesh(house, boxGeo, wallM, 0, hh * 0.5, 0, 3.0, hh, 2.6);
        this._envMesh(house, boxGeo, woodM, 0, hh * 0.62, 1.31, 3.05, 0.13, 0.06);
        for (const bx of [-1.2, 0, 1.2]) this._envMesh(house, boxGeo, woodM, bx, hh * 0.5, 1.31, 0.13, hh, 0.06);
        const roof = this._envMesh(house, coneGeo, i % 2 ? roofM : roofBlue, 0, hh + 1.0, 0, 2.55, 2.1, 2.3);
        roof.rotation.y = Math.PI / 4;
        this._envMesh(house, boxGeo, woodM, 0, 0.9, 1.33, 0.7, 1.7, 0.08);
        // Тёплые окна
        this._envMesh(house, boxGeo, this._envMat({ color: 0xffcf6e, emissive: 0xffa63b, emissiveIntensity: 0.9 }), -0.75, hh * 0.72, 1.33, 0.38, 0.42, 0.04);
        this._envMesh(house, boxGeo, this._envMat({ color: 0xffcf6e, emissive: 0xffa63b, emissiveIntensity: 0.9 }), 0.75, hh * 0.72, 1.33, 0.38, 0.42, 0.04);
        g.add(house);
      }

      // Колонны городской площади и знамёна
      const colM = this._envMat({ color: 0xb8b2a6 });
      const banM = this._envMat({ color: 0xc22736 });
      const goldM = this._envMat({ color: 0xe3b34b, emissive: 0x6a4508, emissiveIntensity: 0.4 });
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const x = side * (6.6 + k * 1.4), z = -2.5 - k * 2.2;
          this._envMesh(g, cylGeo, colM, x, 1.8, z, 0.65, 3.6, 0.65).castShadow = true;
          this._envMesh(g, boxGeo, colM, x, 3.65, z, 0.95, 0.18, 0.95);
          this._envMesh(g, cylGeo, woodM, x, 4.5, z, 0.1, 2.2, 0.1);
          const flag = this._envMesh(g, boxGeo, banM, x + side * 0.45, 4.85, z, 0.85, 1.1, 0.03);
          flag.userData.flag = true;
          this._envMesh(g, boxGeo, goldM, x + side * 0.45, 5.38, z, 0.86, 0.06, 0.04);
        }
      }
    } else if (id === 'mountains') {
      const rockM = this._envMat({ color: 0x6d7582 });
      const darkRock = this._envMat({ color: 0x545d6b });
      const snowM = this._envMat({ color: 0xf1f6fc, roughness: 0.7 });
      for (let i = 0; i < 14; i++) {
        const [x, z] = ringPos(i, 14, 12, 24);
        if (z > 8 && Math.abs(x) < 8) continue;
        const h = 6 + (i % 4) * 2.2;
        const peak = this._envMesh(g, coneGeo, i % 2 ? rockM : darkRock, x, h * 0.5 - 0.5, z, 4.2, h, 4.2);
        peak.rotation.y = i * 0.7;
        this._envMesh(g, coneGeo, snowM, x, h * 0.86, z, 1.55, h * 0.28, 1.55).rotation.y = i * 0.7;
      }
      for (let i = 0; i < 16; i++) {
        const [x, z] = ringPos(i, 16, 6.3, 10.5);
        if (z > 5.5 && Math.abs(x) < 6) continue;
        this._envMesh(g, rockGeo, rockM, x, 0.45, z, 1.1, 0.85, 0.9).rotation.set(i, i, 0.3);
        this._envMesh(g, sphGeo, snowM, x + 0.3, 0.04, z + 0.4, 1.4, 0.09, 1.1);
      }
    } else if (id === 'swamp') {
      const waterM = this._envMat({ color: 0x162a24, roughness: 0.2, metalness: 0.55 });
      const mudM = this._envMat({ color: 0x3d3d27 });
      const barkM = this._envMat({ color: 0x3a2e23 });
      const wispM = this._envMat({ color: 0x9dff6b, emissive: 0x6dff3b, emissiveIntensity: 1.8 });
      const water = this._envMesh(g, eg('swampWater', () => new THREE.CircleGeometry(42, 32)), waterM, 0, -0.15, 0);
      water.rotation.x = -Math.PI / 2;
      for (let i = 0; i < 18; i++) {
        const [x, z] = ringPos(i, 18, 6.4, 15);
        if (z > 5.5 && Math.abs(x) < 6) continue;
        this._envMesh(g, sphGeo, mudM, x, -0.15, z, 1.2, 0.5, 1.1);
        // Мёртвые кривые деревья
        if (i % 2 === 0) {
          const t = this._envMesh(g, cylGeo, barkM, x, 1.4, z, 0.36, 2.8, 0.36);
          t.rotation.z = (i % 4 === 0 ? 1 : -1) * 0.16;
          const b1 = this._envMesh(g, cylGeo, barkM, x + 0.4, 2.5, z, 0.16, 1.3, 0.16);
          b1.rotation.z = -0.85;
          const b2 = this._envMesh(g, cylGeo, barkM, x - 0.45, 2.1, z, 0.14, 1.1, 0.14);
          b2.rotation.z = 0.95;
        }
      }
      this._wisps = [];
      for (let i = 0; i < 10; i++) {
        const a = i * 0.63;
        const w = this._envMesh(g, sphGeo, wispM, Math.cos(a) * (6.5 + (i % 3)), 0.9 + (i % 4) * 0.35, Math.sin(a) * (6.5 + (i % 3)), 0.09, 0.09, 0.09);
        w.userData.baseY = w.position.y;
        w.userData.phase = i;
        this._wisps.push(w);
      }
    } else if (id === 'rift') {
      const darkStone = this._envMat({ color: 0x2a1f42, roughness: 0.6 });
      const crysM = this._envMat({ color: 0xb455ff, emissive: 0x8d24ff, emissiveIntensity: 1.3, roughness: 0.25 });
      const crysCyan = this._envMat({ color: 0x55d8ff, emissive: 0x2299ff, emissiveIntensity: 1.1, roughness: 0.25 });
      this._floatCrystals = [];
      for (let i = 0; i < 22; i++) {
        const [x, z] = ringPos(i, 22, 6.4, 16);
        if (z > 7 && Math.abs(x) < 5) continue;
        const h = 2.5 + (i % 5) * 1.2;
        const c = this._envMesh(g, octGeo, i % 3 === 0 ? crysCyan : crysM, x, h * 0.55 + 0.5, z, 0.55, h * 0.55, 0.55);
        c.rotation.z = (i % 2 ? 1 : -1) * 0.18;
        if (i % 2 === 0) {
          const fl = this._envMesh(g, octGeo, crysCyan, x * 0.85, 2.2 + (i % 4) * 0.7, z * 0.85, 0.26, 0.55, 0.26);
          fl.userData.baseY = fl.position.y;
          fl.userData.phase = i;
          this._floatCrystals.push(fl);
        }
        // Каменные скалы разлома
        this._envMesh(g, rockGeo, darkStone, x * 1.05, 0.4, z * 1.05, 0.9, 0.8, 0.8);
      }
      // Гигантский Разлом в небе — светящийся портал-кольцо
      const portal = new THREE.Group();
      portal.position.set(0, 8.5, -14);
      portal.rotation.x = 0.2;
      g.add(portal);
      const pRing = new THREE.Mesh(eg('riftPortal', () => new THREE.TorusGeometry(3.2, 0.22, 8, 32)), glowMat(0xd44dff, 0.85));
      pRing.scale.set(1.35, 0.72, 1);
      portal.add(pRing);
      const pCore = new THREE.Mesh(eg('riftCore', () => new THREE.CircleGeometry(2.9, 32)), glowMat(0x7a2cff, 0.38));
      pCore.scale.set(1.35, 0.72, 1);
      portal.add(pCore);
      this._riftPortal = portal;
    } else if (id === 'citadel') {
      const obsM = this._envMat({ color: 0x1f1b24, roughness: 0.5, metalness: 0.3 });
      const ironM = this._envMat({ color: 0x3b3138, metalness: 0.6, roughness: 0.4 });
      const fireM = glowMat(0xff5a1f, 0.95);
      this._brazierFires = [];
      for (let i = 0; i < 14; i++) {
        const [x, z] = ringPos(i, 14, 8.5, 17);
        if (z > 7 && Math.abs(x) < 6) continue;
        const spire = this._envMesh(g, coneGeo, obsM, x, 4.5, z, 1.7, 9 + (i % 3) * 2.5, 1.7);
        spire.rotation.y = i;
        this._envMesh(g, cylGeo, obsM, x, 1.2, z, 2.1, 2.4, 2.1);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        const x = Math.cos(a) * 6.7, z = Math.sin(a) * 6.7;
        this._envMesh(g, cylGeo, ironM, x, 0.75, z, 0.3, 1.5, 0.3).castShadow = true;
        this._envMesh(g, coneGeo, ironM, x, 1.62, z, 0.7, 0.42, 0.7).rotation.x = Math.PI;
        const f = this._envMesh(g, coneGeo, fireM, x, 2.05, z, 0.34, 0.85, 0.34);
        f.userData.phase = i;
        this._brazierFires.push(f);
      }
    } else {
      // Для town-фолбэка и прочего — пара камней, чтобы арена не была пустой
      const stoneM = this._envMat({ color: 0x777b86 });
      for (let i = 0; i < 10; i++) {
        const [x, z] = ringPos(i, 10, 7, 11);
        this._envMesh(g, rockGeo, stoneM, x, 0.3, z, 0.8, 0.6, 0.7);
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Фигуры, щиты, звёзды стана, призывы                                */
  /* ---------------------------------------------------------------- */

  _makeShieldBubble(model) {
    const g = new THREE.Group();
    const r = Math.max(0.85, Math.min(model.height * 0.48, model.bodyHalfWidth + 0.75));
    const mat = new THREE.MeshBasicMaterial({
      color: 0x5fd4ff, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const sphere = new THREE.Mesh(eg('shieldSphere', () => new THREE.SphereGeometry(1, 16, 12)), mat);
    sphere.scale.setScalar(r);
    g.add(sphere);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xa8ecff, wireframe: true, transparent: true, opacity: 0.12,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const ico = new THREE.Mesh(eg('shieldIco', () => new THREE.IcosahedronGeometry(1.01, 1)), wireMat);
    ico.scale.setScalar(r);
    g.add(ico);
    g.position.y = Math.max(0.6, r * 0.82);
    g.visible = false;
    model.root.add(g);
    g.userData.radius = r;
    g.userData.mat = mat;
    g.userData.wireMat = wireMat;
    return g;
  }

  _makeStunGroup(model) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffe14d, emissive: 0xffc400, emissiveIntensity: 1.5, roughness: 0.3, flatShading: true,
    });
    const starGeo = eg('stunStar', () => new THREE.OctahedronGeometry(0.085, 0));
    const rad = Math.min(0.62, Math.max(0.28, model.bodyHalfWidth * 0.85));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const s = new THREE.Mesh(starGeo, mat);
      s.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
      s.scale.y = 1.5;
      g.add(s);
    }
    g.position.y = model.headTopY + 0.22;
    g.visible = false;
    model.root.add(g);
    return g;
  }

  _createFigure(model, opts = {}) {
    const name = opts.name || model.name || (opts.isHero ? 'Герой' : 'Враг');
    const anim = new AnimController(THREE, { root: model.root, rig: model.rig, onFlash: null });
    const fig = {
      model, root: model.root, inner: model.inner, rig: model.rig, anim, mats: model.mats,
      height: model.height, headTopY: model.headTopY, bodyHalfWidth: model.bodyHalfWidth || 0.5,
      name, isHero: !!opts.isHero, isEnemy: !!opts.isEnemy,
      isDeadVisual: false, flashUntil: 0, wasFlashing: false,
      shieldForced: false, stunForced: false, override: null, popStartMs: 0,
      homePos: new THREE.Vector3(), homeRotY: 0,
      phase: Math.random() * Math.PI * 2,
      extras: model.extras || [], extraArms: model.extraArms || [],
      baseRotZMap: null,
    };
    fig.shieldMesh = this._makeShieldBubble(model);
    fig.stunGroup = this._makeStunGroup(model);
    this.scene.add(model.root);
    return fig;
  }

  _placeFigure(fig, x, y, z, rotY) {
    if (!fig) return;
    fig.anim.cancelAll();
    fig.isDeadVisual = false;
    fig.override = null;
    fig.root.visible = true;
    fig.root.scale.setScalar(1);
    fig.root.position.set(x, y, z);
    fig.root.rotation.set(0, rotY, 0);
    fig.homePos.set(x, y, z);
    fig.homeRotY = rotY;
    // ВАЖНО: строго ПОСЛЕ установки позиции и поворота!
    fig.anim.captureRootHome();
    fig.anim.play('idle');
  }

  _disposeModelRoot(root, matsList) {
    if (!root) return;
    if (root.parent) root.parent.remove(root);
    const seen = new Set();
    for (const m of matsList || []) {
      if (m && !seen.has(m)) { seen.add(m); try { m.dispose(); } catch (_) {} }
    }
    root.traverse((o) => {
      if (o.geometry && !o.geometry.userData?.sharedGeo) { try { o.geometry.dispose(); } catch (_) {} }
      if (o.material) {
        const list = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of list) {
          if (m && !seen.has(m)) { seen.add(m); try { m.dispose(); } catch (_) {} }
        }
      }
    });
  }

  _removeFigure(fig) {
    if (!fig) return;
    try { fig.anim.dispose(); } catch (_) {}
    this._disposeModelRoot(fig.root, fig.mats);
    if (fig._shieldMats) { for (const m of fig._shieldMats) m.dispose(); }
  }

  spawnHero(char) {
    this._ensureCore();
    if (this.playerFig) {
      this._removeFigure(this.playerFig);
      this.playerFig = null;
    }
    const model = buildHeroModel(THREE, char || {});
    const fig = this._createFigure(model, { isHero: true, name: char?.name || 'Герой' });
    this.playerFig = fig;
    this._placeFigure(fig, 0, 0, 0, 0.35);
    return fig;
  }

  spawnEnemy(enemyData = {}, kind = 'mob') {
    this._ensureCore();
    if (this.enemyFig) {
      this._removeFigure(this.enemyFig);
      this.enemyFig = null;
    }
    const model = buildEnemyModel(THREE, enemyData || {}, kind || 'mob');
    if ((kind === 'elite') && !model.isBoss && model.inner) {
      model.inner.scale.setScalar(1.12);
      model.headTopY *= 1.12;
      model.bodyHalfWidth *= 1.12;
      model.height *= 1.12;
    }
    const fig = this._createFigure(model, { isEnemy: true, name: enemyData?.name || (model.isBoss ? 'Владыка Хаоса' : 'Слуга Хаоса') });
    this.enemyFig = fig;
    this._placeFigure(fig, ENEMY_X, 0, 0, -Math.PI / 2);
    return fig;
  }

  clearSummons() {
    if (this.summonActor) {
      this._removeFigure(this.summonActor);
      const idx = this.summonActor ? this.figures.indexOf(this.summonActor) : -1;
      if (idx >= 0) this.figures.splice(idx, 1);
    } else if (this.summonMesh) {
      this._disposeModelRoot(this.summonMesh, null);
    }
    this.summonMesh = null;
    this.summonActor = null;
  }

  _sleep(ms) {
    return new Promise((resolve) => {
      const rec = { resolve, timer: null };
      rec.timer = setTimeout(() => {
        this._timers.delete(rec);
        resolve(true);
      }, Math.max(0, ms));
      this._timers.add(rec);
    });
  }

  _clearTimers() {
    for (const rec of Array.from(this._timers)) {
      clearTimeout(rec.timer);
      try { rec.resolve(false); } catch (_) {}
    }
    this._timers.clear();
  }

  _resetTransient({ cancelTimers = true } = {}) {
    if (cancelTimers) this._clearTimers();
    this._hideBanner();
    for (const p of this.particles) { p.active = false; p.mesh.visible = false; }
    for (const r of this.rings) { r.active = false; r.mesh.visible = false; }
    for (const a of this.arcs) { a.active = false; a.mesh.visible = false; }
    for (const p of this.projectiles) { p.active = false; p.group.visible = false; }
    for (const t of this.floatTexts) { t.active = false; t.follow = null; t.el.style.opacity = '0'; t.el.style.display = 'none'; }
    for (const l of this.fxLights) l.intensity = 0;
    this.shakeTrauma = 0;
  }

  _beginSceneChange() {
    this.generation++;
    this._resetTransient({ cancelTimers: true });
    if (this.playerFig) { this._removeFigure(this.playerFig); this.playerFig = null; }
    if (this.enemyFig) { this._removeFigure(this.enemyFig); this.enemyFig = null; }
    this.clearSummons();
  }

  clearArena() {
    this._beginSceneChange();
    this.barsVisible = false;
    this._refreshBarDOM('player');
  }

  startBattle(char, battleState = {}, kind = null) {
    this._ensureCore();
    this._beginSceneChange();
    const bs = battleState || {};
    const battleKind = kind || bs.kind || 'mob';
    const reg = char?.region_id || this.regionId || 'plains';
    this.setRegionTheme(reg);
    this.mode = 'battle';
    this.arenaGroup.visible = true;
    this.previewPodium.visible = false;
    this.envGroup.visible = true;
    this.previewLight.intensity = 0;

    const hero = this.spawnHero(char || {});
    // Лёгкая 3/4-разворотка (~15° к камере): бойцы смотрят друг на друга, но видны и лица, и грудь
    this._placeFigure(hero, PLAYER_X, 0, 0, Math.PI / 2 - 0.26);
    const enemy = this.spawnEnemy(bs.enemy || {}, battleKind);
    this._placeFigure(enemy, ENEMY_X, 0, 0, -Math.PI / 2 + 0.26);

    hero.shieldForced = false; hero.stunForced = false;
    enemy.shieldForced = false; enemy.stunForced = false;
    hero.isDeadVisual = false; enemy.isDeadVisual = false;
    this.barState = {
      playerHp: Number(bs.playerHp ?? char?.hp ?? 100),
      playerMaxHp: Number(bs.playerMaxHp ?? char?.hp ?? 100) || 100,
      enemyHp: Number(bs.enemyHp ?? bs.enemy?.hp ?? 100),
      enemyMaxHp: Number(bs.enemyMaxHp ?? bs.enemy?.hp ?? 100) || 100,
      playerShield: Number(bs.playerShield || 0),
      enemyShield: Number(bs.enemyShield || 0),
      playerStun: Number(bs.playerStun || 0),
      enemyStun: Number(bs.enemyStun || 0),
    };
    this.barsVisible = true;
    this._syncFigureVisualStates();
    this._refreshBarDOM('player');
    this._refreshBarDOM('enemy');

    const maxH = Math.max(hero.headTopY, enemy.headTopY) * 1.26 + 0.35;
    const bc = computeBattleCamera(this.aspect || 1.6, maxH);
    this._camBase.copy(bc.position);
    this._camTarget.copy(bc.target);
    this.camera.fov = bc.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(bc.position);
    this.camera.lookAt(bc.target);
  }

  showHeroPreview(charLike = {}) {
    this._ensureCore();
    this._beginSceneChange();
    this.mode = 'preview';
    this.arenaGroup.visible = false;
    this.previewPodium.visible = true;
    this.envGroup.visible = false;
    this.previewLight.intensity = 16;
    this.previewLight.position.set(1.5, PODIUM_Y + 4.1, 2.6);
    if (this.renderer) this.renderer.setClearColor(0x0d1020, 1);
    this.scene.fog = new THREE.Fog(0x0d1020, 8, 26);

    // Даже без equipment/level принимаем частичный объект выбора
    const model = buildHeroModel(THREE, charLike || {});
    const fig = this._createFigure(model, { isHero: true, name: charLike?.name || 'Герой' });
    this.playerFig = fig;
    this.previewAngle = 0.24;
    this._placeFigure(fig, 0, PODIUM_Y, 0, this.previewAngle);
    this.barsVisible = false;
    this._refreshBarDOM('player');
    this._fitPreviewCamera(fig);
  }

  _fitPreviewCamera(fig) {
    const asp = this.aspect || 1.6;
    const camera = this.camera;
    const baseY = PODIUM_Y;
    // Учитываем и макушку шлема, и верх посоха (model.height — по bounding box)
    const topY = PODIUM_Y + Math.max(fig.headTopY + 0.12, (fig.height || fig.headTopY) + 0.08);
    const midY = (baseY + topY) * 0.5;
    const heightSpan = Math.max(1.1, topY - baseY);
    camera.fov = asp < 1 ? 42 : 38;
    camera.updateProjectionMatrix();

    // Цель размещения фигуры на экране: на портрете — верхняя половина, на ПК — левее правой панели
    const wantMidNdcY = asp < 1 ? 0.48 : 0.05;
    const wantMidNdcX = asp < 1 ? 0 : -0.3;
    const wantHalfSpanNdcY = asp < 1 ? 0.36 : 0.72;

    const camDir = new THREE.Vector3(0, 0.24, 1).normalize();
    let dist = 4.5, lookY = midY, lookX = 0;
    const testCam = new THREE.PerspectiveCamera(camera.fov, asp, 0.1, 100);
    for (let outer = 0; outer < 4; outer++) {
      // Бисекция дистанции под требуемую высоту в NDC
      let lo = 1.5, hi = 20;
      for (let i = 0; i < 20; i++) {
        dist = (lo + hi) / 2;
        testCam.position.set(lookX, lookY + dist * camDir.y, dist * camDir.z);
        testCam.lookAt(lookX, lookY, 0);
        testCam.updateMatrixWorld(true);
        const a = new THREE.Vector3(0, baseY, 0).project(testCam);
        const b = new THREE.Vector3(0, topY, 0).project(testCam);
        if ((b.y - a.y) * 0.5 > wantHalfSpanNdcY) lo = dist; else hi = dist;
      }
      dist = hi;
      // Подбор lookY (смещает фигуру вверх/вниз по экрану) и lookX
      for (let k = 0; k < 4; k++) {
        testCam.position.set(lookX, lookY + dist * camDir.y, dist * camDir.z);
        testCam.lookAt(lookX, lookY, 0);
        testCam.updateMatrixWorld(true);
        const feet = new THREE.Vector3(0, baseY, 0).project(testCam);
        const head = new THREE.Vector3(0, topY, 0).project(testCam);
        const midNdcY = (feet.y + head.y) * 0.5;
        const midNdcX = (feet.x + head.x) * 0.5;
        lookY += (midNdcY - wantMidNdcY) * heightSpan * 0.9;
        lookX += midNdcX * heightSpan * 1.4;
      }
    }
    camera.position.set(lookX, lookY + dist * camDir.y, dist * camDir.z);
    camera.lookAt(lookX, lookY, 0);
    camera.updateProjectionMatrix();
    this._camBase.copy(camera.position);
    this._camTarget.set(lookX, lookY, 0);
  }

  showRegionIdle(char, regionId) {
    this._ensureCore();
    this._beginSceneChange();
    this.mode = 'idle';
    this.setRegionTheme(regionId || char?.region_id || this.regionId || 'plains');
    this.arenaGroup.visible = true;
    this.previewPodium.visible = false;
    this.envGroup.visible = true;
    this.previewLight.intensity = 0;
    this.barsVisible = false;
    this._refreshBarDOM('player');
    if (char) {
      const fig = this.spawnHero(char);
      this._placeFigure(fig, -0.35, 0, 0, 0.42);
    }
    this._setIdleCameraPose();
  }

  _setIdleCameraPose() {
    const asp = this.aspect || 1.6;
    if (asp < 1) {
      this._camBase.set(1.9, 2.9, 7.6);
      this._camTarget.set(-0.2, 0.55, 0);
      this.camera.fov = 44;
    } else {
      this._camBase.set(2.3, 2.05, 5.2);
      this._camTarget.set(-0.1, 1.0, 0);
      this.camera.fov = 42;
    }
    this.camera.position.copy(this._camBase);
    this.camera.lookAt(this._camTarget);
    this.camera.updateProjectionMatrix();
  }

  /* ---------------------------------------------------------------- */
  /* Эффекты: частицы, кольца, дуги, снаряды, вспышки                   */
  /* ---------------------------------------------------------------- */

  _burst(pos, color, count = 20, speed = 2.6, lifeMs = 550, gravity = -3.4, upBias = 1.2, size = 1) {
    const n = this.quality === 'low' ? Math.max(2, Math.ceil(count / 3)) : count;
    const colors = Array.isArray(color) ? color : [color];
    const now = this._now();
    for (let i = 0; i < n; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      p.active = true;
      p.start = now;
      p.life = lifeMs * (0.7 + Math.random() * 0.6);
      p.ox = pos.x + (Math.random() - 0.5) * 0.22;
      p.oy = pos.y + (Math.random() - 0.5) * 0.22;
      p.oz = pos.z + (Math.random() - 0.5) * 0.22;
      const a = Math.random() * Math.PI * 2;
      const b = (Math.random() - 0.5) * Math.PI;
      const sp = speed * (0.35 + Math.random() * 0.65);
      p.vx = Math.cos(a) * Math.cos(b) * sp;
      p.vy = Math.sin(b) * sp + upBias;
      p.vz = Math.sin(a) * Math.cos(b) * sp;
      p.g = gravity;
      p.size = size * (0.65 + Math.random() * 0.8);
      p.mat.color.setHex(colors[i % colors.length]);
      p.mat.opacity = 1;
      p.mesh.position.set(p.ox, p.oy, p.oz);
      p.mesh.scale.setScalar(p.size);
      p.mesh.visible = true;
    }
  }

  _spawnRing(pos, color = 0xffd84a, s0 = 0.3, s1 = 2.4, lifeMs = 520, flat = true) {
    const r = this.rings[this.ringCursor % this.rings.length];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.active = true;
    r.start = this._now();
    r.life = lifeMs;
    r.s0 = s0; r.s1 = s1;
    r.billboard = !flat;
    r.mat.color.setHex(color);
    r.mat.opacity = 0.85;
    r.mesh.position.copy(pos);
    if (flat) r.mesh.rotation.set(-Math.PI / 2, 0, 0);
    else if (this.camera) r.mesh.lookAt(this.camera.position);
    r.mesh.scale.setScalar(s0);
    r.mesh.visible = true;
  }

  _spawnArc(pos, color = 0xfff0c4) {
    const a = this.arcs[this.arcCursor % this.arcs.length];
    this.arcCursor = (this.arcCursor + 1) % this.arcs.length;
    a.active = true;
    a.start = this._now();
    a.life = 230;
    a.rot = -0.8 + Math.random() * 1.6;
    a.mat.color.setHex(color);
    a.mat.opacity = 0.95;
    a.mesh.position.copy(pos);
    if (this.camera) {
      a.mesh.lookAt(this.camera.position);
      a.mesh.rotateZ(a.rot);
    }
    a.mesh.scale.setScalar(0.75);
    a.mesh.visible = true;
  }

  _flashLight(pos, color = 0xffaa44, intensity = 7) {
    if (!this.fxLights.length) return;
    const l = this.fxLights[this._fxLightCursor % this.fxLights.length];
    this._fxLightCursor = (this._fxLightCursor + 1) % this.fxLights.length;
    l.color.setHex(color);
    l.position.set(pos.x, pos.y + 0.3, pos.z + 0.3);
    l.intensity = intensity;
    l.userData.start = this._now();
    l.userData.baseI = intensity;
  }

  _flashFigure(fig, colorHex = 0xff4a30, durationMs = 180) {
    if (!fig || !fig.mats) return;
    for (const m of fig.mats) {
      if (!m || !m.emissive) continue;
      if (m.userData.baseEmissive === undefined) {
        m.userData.baseEmissive = m.emissive.getHex();
        m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 1;
      }
      m.emissive.setHex(colorHex);
      m.emissiveIntensity = 1.35;
    }
    fig.flashUntil = this._now() + durationMs;
    fig.wasFlashing = true;
  }

  _restoreFigureMaterials(fig) {
    if (!fig || !fig.mats) return;
    for (const m of fig.mats) {
      if (!m || !m.emissive || m.userData.baseEmissive === undefined) continue;
      m.emissive.setHex(m.userData.baseEmissive);
      m.emissiveIntensity = m.userData.baseEmissiveIntensity ?? 1;
    }
    fig.wasFlashing = false;
  }

  _chestWorld(fig, out) {
    if (!fig) return out.set(0, 1, 0);
    fig.inner.updateWorldMatrix(true, false);
    return out.copy(fig.model.chestLocal).applyMatrix4(fig.inner.matrixWorld);
  }

  _muzzleWorld(fig, targetFig, out) {
    const pivot = fig?.model?.weaponPivot;
    if (pivot && pivot.userData.isStaff) {
      const weap = pivot.children[0];
      if (weap) {
        weap.updateWorldMatrix(true, false);
        return out.set(0, 1.12, 0).applyMatrix4(weap.matrixWorld);
      }
    }
    if (fig?.rig?.armR) {
      fig.rig.armR.updateWorldMatrix(true, false);
      out.set(0, -0.55, 0).applyMatrix4(fig.rig.armR.matrixWorld);
    } else if (fig) {
      out.copy(fig.root.position).add(new THREE.Vector3(0, 1.2, 0));
    }
    if (targetFig) {
      this._chestWorld(targetFig, this._tmpV3);
      this._tmpV2.copy(this._tmpV3).sub(out).setY(0).normalize();
      out.addScaledVector(this._tmpV2, 0.35);
    }
    return out;
  }

  _launchProjectile(start, end, color, style = 'orb', durMs = 360, arcH = 0.85) {
    let slot = this.projectiles.find((p) => !p.active);
    if (!slot) {
      this._projCursor = ((this._projCursor || 0) + 1) % this.projectiles.length;
      slot = this.projectiles[this._projCursor];
    }
    slot.active = true;
    slot.start.copy(start);
    slot.end.copy(end);
    slot.ctrl.copy(start).add(end).multiplyScalar(0.5);
    slot.ctrl.y = Math.max(start.y, end.y) * 0.5 + arcH;
    slot.startMs = this._now();
    slot.durMs = durMs;
    slot.lastTrailMs = slot.startMs;
    slot.color = color;
    slot.style = style;
    slot.coreMat.color.setHex(color);
    slot.haloMat.color.setHex(color);
    const isArrow = style === 'arrow';
    slot.core.visible = !isArrow;
    slot.halo.visible = !isArrow;
    slot.arrow.visible = isArrow;
    slot.group.position.copy(start);
    slot.group.visible = true;
  }

  _playClip(fig, name, opts = {}, maxMs = null) {
    if (!fig || !fig.anim) return Promise.resolve();
    const dur = opts.duration || 0.6;
    const p = Promise.resolve(fig.anim.play(name, opts)).catch(() => {});
    const timeoutMs = maxMs ?? Math.min(1500, dur * 1000 + 220);
    return Promise.race([p, this._sleep(timeoutMs)]);
  }

  /* ---------------------------------------------------------------- */
  /* События боя                                                       */
  /* ---------------------------------------------------------------- */

  playEvent(ev = {}) {
    const gen = this.generation;
    if (this.disposed || !this._coreReady) return Promise.resolve();
    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(safety);
        resolve();
      };
      // Страховка: событие обязано завершиться максимум через 2.5с
      const safety = setTimeout(finish, 2500);
      Promise.resolve(this._runEvent(ev || {}, gen)).then(finish, finish);
    });
  }

  _sideFig(side) {
    return side === 'enemy' ? this.enemyFig : this.playerFig;
  }

  async _runEvent(ev, gen) {
    try {
      switch (ev.type) {
        case 'attack': return await this._evAttack(ev, gen);
        case 'heal': return await this._evHeal(ev, gen);
        case 'shield': return await this._evShield(ev, gen);
        case 'buff': return await this._evBuff(ev, gen);
        case 'stun': return await this._evStun(ev, gen);
        case 'dodge': return await this._evDodge(ev, gen);
        case 'dot': return await this._evDot(ev, gen);
        case 'summon': return await this._evSummon(ev, gen);
        case 'status':
          this._showBanner(ev.text || '');
          await this._sleep(200);
          return;
        case 'end': return await this._evEnd(ev, gen);
        default:
          await this._sleep(100);
          return;
      }
    } catch (err) {
      // Любая внутренняя ошибка не должна завесить бой — делаем короткую паузу
      await this._sleep(60);
    }
  }

  async _evAttack(ev, gen) {
    const actorKey = ev.actor || 'player';
    const targetKey = ev.target || (actorKey === 'enemy' ? 'player' : 'enemy');
    let attacker = actorKey === 'summon' && this.summonActor && !this.summonActor.isDeadVisual
      ? this.summonActor
      : this._sideFig(actorKey);
    const target = this._sideFig(targetKey);
    if (!attacker || !target) { await this._sleep(120); return; }

    const schoolColor = ev.school ? (SCHOOL_COLORS[ev.school] || 0x9b7bff) : (attacker.model.schoolColor || 0x7ab8ff);
    const skillMagic = typeof ev.skillName === 'string' && /маг|заклин|огнен|пламен|шар|разряд|молни|тьм|тьм|тенев|свет|сияни|дух|звер|природ|прокля|порч|чум|пчел|жало|кристал/i.test(ev.skillName);
    const isMagic = !!(ev.magic || ev.school || skillMagic || attacker.model.classId === 'mage');
    const isArrow = !isMagic && !!attacker.model.bowPivot && !attacker.model.isQuadruped;

    if (isMagic || isArrow) {
      await this._rangedAttack(ev, attacker, target, gen, isMagic, isArrow, schoolColor);
    } else {
      await this._meleeAttack(ev, attacker, target, gen, schoolColor);
    }
  }

  async _meleeAttack(ev, attacker, target, gen, schoolColor) {
    const home = attacker.homePos.clone();
    const targetRoot = target.root.position.clone();
    const dir = targetRoot.clone().sub(home);
    dir.y = 0;
    const d0 = dir.length() || 4.8;
    dir.normalize();
    const gap = Math.min(d0 * 0.84, target.bodyHalfWidth * 0.85 + 1.05);
    const strike = targetRoot.clone().addScaledVector(dir, -gap);
    strike.y = home.y;

    let contacted = false;
    const contactPoint = new THREE.Vector3();
    const contactOnce = () => {
      if (contacted || gen !== this.generation || this.disposed) return;
      contacted = true;
      this._chestWorld(target, contactPoint);
      // Точка контакта чуть ближе к центру арены
      contactPoint.x -= dir.x * 0.25;
      this._applyHitVisual(ev, attacker, target, gen, { magic: false, color: schoolColor, point: contactPoint });
    };

    const startMs = this._now();
    if (!attacker.anim.dead) {
      attacker.anim.play('attack', { duration: 0.72, hitAt: 0.44, onHit: contactOnce }).catch(() => {});
      attacker.override = {
        type: 'melee', startMs, durMs: 710, from: home, to: strike, dir,
        basePivotX: attacker.model.basePivotX ?? 1.05,
        baseArmL: attacker.rig.armL ? (attacker.rig.armL.userData.baseRx ?? -0.12) : -0.12,
      };
    }
    // Резервный контакт по реальному таймеру — сработает даже при dt=0 / скрытой вкладке
    this._sleep(310).then(() => contactOnce());
    await this._sleep(750);
    if (attacker.override && attacker.override.startMs === startMs) {
      attacker.override = null;
      attacker.root.position.copy(home);
      attacker.root.rotation.y = attacker.homeRotY;
    }
  }

  async _rangedAttack(ev, attacker, target, gen, isMagic, isArrow, schoolColor) {
    let launched = false;
    let impactDone = false;
    const impact = () => {
      if (impactDone || gen !== this.generation || this.disposed) return;
      impactDone = true;
      const pos = new THREE.Vector3();
      this._chestWorld(target, pos);
      const color = isMagic ? schoolColor : (ev.crit ? 0xffd84a : 0xdce8ff);
      this._burst(pos, isMagic ? [color, 0xffffff] : [0xffffff, color, 0xffcc66], isMagic ? 30 : 22, isMagic ? 3.3 : 2.8, 600, -3.2, 1.1, 1.1);
      this._spawnRing(new THREE.Vector3(pos.x, Math.max(0.03, target.root.position.y + 0.03), pos.z), color, 0.25, 1.9, 420, true);
      this._flashLight(pos, color, isMagic ? 8 : 4);
      this._applyHitVisual(ev, attacker, target, gen, { magic: isMagic, color, point: pos, skipBurst: true });
    };

    const launchOnce = () => {
      if (launched || gen !== this.generation || this.disposed) return;
      launched = true;
      const start = new THREE.Vector3();
      const end = new THREE.Vector3();
      this._muzzleWorld(attacker, target, start);
      this._chestWorld(target, end);
      const flightMs = isArrow ? 270 : 350;
      this._launchProjectile(start, end, isMagic ? schoolColor : 0xffe0a0, isArrow ? 'arrow' : 'orb', flightMs, isArrow ? 0.22 : 0.85);
      this._burst(start, isMagic ? schoolColor : 0xffe0a0, isMagic ? 10 : 4, 1.2, 260, 0, 0.3, 0.65);
      if (isMagic) this.sound.play('magic', ev.school);
    };

    const castDur = isArrow ? 0.56 : 0.66;
    if (!attacker.anim.dead) {
      if (isArrow) {
        // Лучник натягивает лук — стрелу запускаем по таймеру на выстреле
        attacker.override = { type: 'shoot', startMs: this._now(), durMs: 560, baseArmL: attacker.rig.armL?.userData.baseRx ?? -0.12 };
        this._playClip(attacker, 'cast', { duration: castDur, hitAt: 0.42, onHit: launchOnce }, 900);
      } else {
        attacker.anim.play('cast', { duration: castDur, hitAt: 0.4, onHit: launchOnce }).catch(() => {});
      }
    }
    await this._sleep(isArrow ? 235 : 265);
    launchOnce();
    const flightMs = isArrow ? 275 : 355;
    await this._sleep(flightMs);
    impact();
    await this._sleep(140);
    if (attacker.override && attacker.override.type === 'shoot') attacker.override = null;
  }

  _applyHitVisual(ev, attacker, target, gen, opts = {}) {
    if (gen !== this.generation || this.disposed) return;
    if (ev.dodged) {
      if (!target.anim.dead) this._playClip(target, 'dodge', { duration: 0.46 }, 700);
      this._floatText('Уклонение', '#7ee8ff', 20, target);
      const p = opts.point || this._chestWorld(target, new THREE.Vector3());
      this._burst(p, 0x7ee8ff, 12, 1.8, 420, 0, 0.5, 0.8);
      this.sound.play('dodge');
      return;
    }

    if (!target.anim.dead) {
      this._playClip(target, 'hit', { duration: 0.36 }, 620);
      target.isDeadVisual = false;
    }
    this._flashFigure(target, 0xff4a30, 175);
    const amount = Math.round(Number(ev.damage || 0));
    const isCrit = !!ev.crit;
    const narrow = (this.width || 800) < 520;
    if (isCrit) this._floatText(`КРИТ −${amount}!`, '#ffd54a', narrow ? 25 : 29, target);
    else this._floatText(`−${amount}`, '#ffffff', narrow ? 20 : 22, target);

    const p = opts.point || this._chestWorld(target, new THREE.Vector3());
    if (!opts.skipBurst) {
      this._burst(p, isCrit ? [0xffd84a, 0xff8a2a, 0xffffff] : [0xffffff, opts.color || 0xffd28a, 0xff9c5a], isCrit ? 36 : 24, isCrit ? 3.8 : 2.9, 520, -4.0, 1.3, isCrit ? 1.25 : 1);
      this._spawnArc(p, isCrit ? 0xffd84a : 0xfff3d1);
      this._flashLight(p, isCrit ? 0xffc23d : 0xffe0b0, isCrit ? 7 : 4);
    } else {
      // Для магии — силуэтная вспышка при крите поверх взрыва
      if (isCrit) this._spawnArc(p, 0xffd84a);
    }
    if (this.shakeEnabled) this.shakeTrauma = Math.min(1, this.shakeTrauma + (isCrit ? 0.75 : opts.magic ? 0.36 : 0.28));
    if (opts.magic) {
      if (ev.school === 'fire') this.sound.play('fireball');
      else if (!opts.magicSilent) this.sound.play('magic', ev.school);
    } else {
      this.sound.play(isCrit ? 'crit' : 'sword');
    }
    if (isCrit && opts.magic) this.sound.play('crit');

    if (ev.heal && Number(ev.heal) > 0 && attacker) {
      const hAmount = Math.round(Number(ev.heal));
      this._floatText(`+${hAmount}`, '#5dff9a', 22, attacker);
      const ap = this._chestWorld(attacker, new THREE.Vector3());
      this._burst(ap, [0x5dff9a, 0xd8ff6b], 14, 1.6, 650, 1.4, 1.8, 0.9);
    }
  }

  async _evHeal(ev, gen) {
    const target = this._sideFig(ev.target || ev.actor || 'player');
    if (!target) { await this._sleep(150); return; }
    const caster = this._sideFig(ev.actor || 'player') || target;
    this._playClip(target, 'heal', { duration: 0.6 }, 900);
    if (caster !== target && !caster.anim.dead) this._playClip(caster, 'heal', { duration: 0.6 }, 900);
    const base = target.root.position.clone();
    const mid = this._chestWorld(target, new THREE.Vector3());
    this._spawnRing(new THREE.Vector3(base.x, base.y + 0.03, base.z), 0x5dff9a, 0.3, 2.1, 620, true);
    this._spawnRing(mid, 0xffe07a, 0.4, 1.4, 560, false);
    this._burst(mid, [0x5dff9a, 0xffe27a, 0xb6ff7a], 30, 1.6, 820, 1.2, 2.4, 1.05);
    this._flashLight(mid, 0x5dff9a, 5);
    this._floatText(`+${Math.round(Number(ev.amount || 0))}`, '#5dff9a', 24, target);
    this.sound.play('heal');
    await this._sleep(580);
  }

  async _evShield(ev, gen) {
    const target = this._sideFig(ev.target || 'player');
    if (!target) { await this._sleep(150); return; }
    target.shieldForced = true;
    const sideKey = (ev.target || 'player') === 'enemy' ? 'enemy' : 'player';
    target.barKey = sideKey;
    if (ev.amount) this.barState[sideKey + 'Shield'] = Math.max(this.barState[sideKey + 'Shield'] || 0, Math.round(Number(ev.amount) || 0));
    if (target.shieldMesh) target.shieldMesh.visible = true;
    this._refreshBarDOM(sideKey);
    if (!target.anim.dead) this._playClip(target, 'shield', { duration: 0.55 }, 900);
    const mid = this._chestWorld(target, new THREE.Vector3());
    this._burst(mid, [0x5fd4ff, 0xbdf3ff], 22, 2.0, 600, 0.4, 0.8, 1.0);
    this._spawnRing(new THREE.Vector3(target.root.position.x, target.root.position.y + 0.04, target.root.position.z), 0x5fd4ff, 0.4, 2.2, 520, true);
    const amount = Math.round(Number(ev.amount || 0));
    this._floatText(amount > 0 ? `Щит +${amount}` : 'Щит', '#7ee8ff', 20, target);
    this.sound.play('shield');
    await this._sleep(500);
  }

  async _evBuff(ev, gen) {
    const target = this._sideFig(ev.target || 'player');
    if (!target) { await this._sleep(150); return; }
    this._playClip(target, 'buff', { duration: 0.62 }, 950);
    const base = target.root.position.clone();
    this._spawnRing(new THREE.Vector3(base.x, base.y + 0.03, base.z), 0xffd84a, 0.35, 2.5, 680, true);
    this._spawnRing(new THREE.Vector3(base.x, base.y + 0.5, base.z), 0xffe89a, 0.2, 1.7, 620, false);
    const mid = this._chestWorld(target, new THREE.Vector3());
    this._burst(mid, [0xffd84a, 0xfff0a8], 28, 1.8, 780, 1.0, 2.5, 1.0);
    const label = ev.label || ev.text || ev.skillName || 'Усиление';
    this._floatText(String(label).slice(0, 26), '#ffd84a', 20, target);
    this.sound.play('buff');
    await this._sleep(540);
  }

  async _evStun(ev, gen) {
    const target = this._sideFig(ev.target || 'enemy');
    if (!target) { await this._sleep(150); return; }
    target.stunForced = true;
    if (target.stunGroup) target.stunGroup.visible = true;
    this._playClip(target, 'stun', { duration: 0.5 }, 850);
    const top = new THREE.Vector3();
    top.copy(target.model.headTopLocal).applyMatrix4(target.inner.matrixWorld);
    this._burst(top, [0xffe14d, 0xffffff], 18, 1.6, 600, -0.5, 1.0, 0.9);
    this._floatText('Оглушение', '#ffe066', 20, target);
    this.sound.play('stun');
    await this._sleep(480);
  }

  async _evDodge(ev, gen) {
    const target = this._sideFig(ev.target || 'player');
    if (!target) { await this._sleep(120); return; }
    this._playClip(target, 'dodge', { duration: 0.46 }, 800);
    this._floatText('Уклонение', '#7ee8ff', 20, target);
    this.sound.play('dodge');
    await this._sleep(460);
  }

  async _evDot(ev, gen) {
    const target = this._sideFig(ev.target || 'player');
    if (!target) { await this._sleep(120); return; }
    if (!target.anim.dead) this._playClip(target, 'hit', { duration: 0.32 }, 650);
    this._flashFigure(target, 0x9dff3c, 150);
    const mid = this._chestWorld(target, new THREE.Vector3());
    this._burst(mid, [0x6aff3c, 0xb44dff, 0x8dff6a], 26, 1.4, 780, 1.5, 2.0, 1.15);
    this._spawnRing(new THREE.Vector3(target.root.position.x, target.root.position.y + 0.03, target.root.position.z), 0x8aff2a, 0.25, 1.2, 520, true);
    this._floatText(`−${Math.round(Number(ev.amount || 0))}`, '#b5ff4d', 22, target);
    this.sound.play('dot');
    await this._sleep(480);
  }

  async _evSummon(ev, gen) {
    this.clearSummons();
    const type = ev.summonType || (/волк|wolf/i.test(ev.name || '') ? 'wolf' : 'skeleton');
    const model = buildSummonModel(THREE, type);
    const fig = this._createFigure(model, { isHero: false, isEnemy: false, name: ev.name || (type === 'wolf' ? 'Волк' : 'Скелет') });
    const baseX = this.playerFig ? this.playerFig.homePos.x : PLAYER_X;
    const baseZ = this.playerFig ? this.playerFig.homePos.z : 0;
    this._placeFigure(fig, baseX - 0.5, 0, baseZ + 1.05, Math.PI / 2);
    fig.popStartMs = this._now();
    fig.root.scale.setScalar(0.08);
    this.summonMesh = fig.root;
    this.summonActor = fig;

    const mid = this._chestWorld(fig, new THREE.Vector3());
    const col = type === 'wolf' ? 0x63d8ff : 0xb44dff;
    this._burst(mid, [col, 0xffffff], 30, 2.2, 700, -1, 1.8, 1.1);
    this._spawnRing(new THREE.Vector3(fig.root.position.x, 0.03, fig.root.position.z), col, 0.2, 1.6, 560, true);
    this._flashLight(mid, col, 6);
    this._floatText(fig.name, type === 'wolf' ? '#8fe8ff' : '#d49cff', 18, fig);
    this.sound.play('summon');
    await this._sleep(560);
  }

  async _evEnd(ev, gen) {
    const hero = this.playerFig;
    const enemy = this.enemyFig;
    const res = ev.result;
    if (res === 'won') {
      if (enemy && !enemy.isDeadVisual) {
        enemy.isDeadVisual = true;
        enemy.shieldForced = false; enemy.stunForced = false;
        this._syncFigureVisualStates();
        enemy.anim.play('death', { duration: 0.85 }).catch(() => {});
      }
      if (hero && !hero.anim.dead) {
        hero.anim.play('victory', { duration: 0.95 }).catch(() => {});
        for (const delay of [0, 240, 480]) {
          this._sleep(delay).then(() => {
            if (gen !== this.generation || this.disposed) return;
            const p = hero.root.position.clone().add(new THREE.Vector3(0, hero.headTopY + 0.6, 0));
            this._burst(p, [0xffd84a, 0xfff1a8, 0xffa62b], 30, 3.2, 950, -4.5, 2.2, 1.15);
          });
        }
        this._spawnRing(new THREE.Vector3(hero.root.position.x, 0.03, hero.root.position.z), 0xffd84a, 0.3, 3.4, 900, true);
      }
      this.sound.play('victory');
      await this._sleep(980);
    } else if (res === 'lost') {
      if (hero && !hero.anim.dead) {
        hero.isDeadVisual = true;
        hero.shieldForced = false; hero.stunForced = false;
        this._syncFigureVisualStates();
        hero.anim.play('death', { duration: 1.0 }).catch(() => {});
      }
      if (enemy && !enemy.anim.dead) this._playClip(enemy, 'victory', { duration: 0.9 }, 1100);
      if (hero) this._burst(this._chestWorld(hero, new THREE.Vector3()), [0x8b5cff, 0xff4444], 26, 2.0, 900, 0.2, 1.5, 1.1);
      this.sound.play('defeat');
      await this._sleep(1020);
    } else if (res === 'fled') {
      if (hero) {
        hero.override = {
          type: 'flee', startMs: this._now(), durMs: 820,
          from: hero.root.position.clone(),
          to: new THREE.Vector3(hero.homePos.x - 6.5, hero.homePos.y, hero.homePos.z + 0.6),
        };
      }
      this.sound.play('dodge');
      await this._sleep(860);
      if (gen === this.generation && hero) hero.root.visible = false;
    } else {
      await this._sleep(150);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Кадровый цикл: позы, оверрайды рывков, пулы, камера, оверлей        */
  /* ---------------------------------------------------------------- */

  update(dtRaw = 0.016) {
    if (this.disposed || !this._coreReady) return;
    const dt = Math.min(0.05, Math.max(0, Number(dtRaw) || 0));
    this._timeSec += dt;
    const now = this._now();

    // Фигуры
    for (const fig of [this.playerFig, this.enemyFig, this.summonActor]) {
      if (fig) this._updateFigure(fig, dt, now);
    }

    // Декорации регионов (парящие кристаллы, огни болот, пламя жаровен)
    if (this._floatCrystals) {
      for (const c of this._floatCrystals) {
        c.position.y = c.userData.baseY + Math.sin(this._timeSec * 1.6 + c.userData.phase) * 0.25;
        c.rotation.y += dt * 0.9;
      }
    }
    if (this._wisps) {
      for (const w of this._wisps) {
        w.position.y = w.userData.baseY + Math.sin(this._timeSec * 1.3 + w.userData.phase) * 0.3;
        w.position.x += Math.sin(this._timeSec * 0.7 + w.userData.phase) * dt * 0.25;
      }
    }
    if (this._brazierFires) {
      for (const f of this._brazierFires) {
        const s = 0.85 + Math.sin(this._timeSec * 11 + f.userData.phase * 2) * 0.16;
        f.scale.set(0.34 * s, 0.85 * s, 0.34 * s);
      }
    }
    if (this._riftPortal) this._riftPortal.rotation.z = Math.sin(this._timeSec * 0.4) * 0.15;
    if (this.previewRuneGroup && this.previewPodium.visible) this.previewRuneGroup.rotation.y += dt * 0.35;
    if (this.arenaRuneRing && this.mode !== 'preview') this.arenaRuneRing.rotation.z -= dt * 0.06;

    // Фоновые частицы среды (искры Разлома, светлячки, снег, пепел, туманные огни)
    this._ambientAcc += dt;
    const ambientStep = this.quality === 'low' ? 0.65 : 0.28;
    if (this._ambientAcc >= ambientStep && this.envGroup.visible && this.mode !== 'preview') {
      this._ambientAcc = 0;
      this._spawnAmbient();
    }

    // Пул частиц — аналитическая траектория от wall-clock (не зависит от dt)
    for (const p of this.particles) {
      if (!p.active) continue;
      const age = now - p.start;
      if (age >= p.life || age < -50) { p.active = false; p.mesh.visible = false; continue; }
      const t = age / p.life;
      const sec = age / 1000;
      p.mesh.position.set(
        p.ox + p.vx * sec,
        Math.max(0.02, p.oy + p.vy * sec + 0.5 * p.g * sec * sec),
        p.oz + p.vz * sec,
      );
      const s = p.size * (1 - t * 0.85);
      p.mesh.scale.setScalar(Math.max(0.05, s));
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 4;
      p.mat.opacity = 1 - t * t;
    }

    // Кольца
    for (const r of this.rings) {
      if (!r.active) continue;
      const t = (now - r.start) / r.life;
      if (t >= 1) { r.active = false; r.mesh.visible = false; continue; }
      const k = easeOutCubic(t);
      r.mesh.scale.setScalar(r.s0 + (r.s1 - r.s0) * k);
      r.mat.opacity = (1 - t) * 0.85;
    }

    // Дуги взмаха
    for (const a of this.arcs) {
      if (!a.active) continue;
      const t = (now - a.start) / a.life;
      if (t >= 1) { a.active = false; a.mesh.visible = false; continue; }
      a.mesh.scale.setScalar(0.75 + easeOutCubic(t) * 0.95);
      a.mat.opacity = (1 - t) * 0.95;
    }

    // Снаряды и их хвосты частиц
    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      const u = (now - pr.startMs) / pr.durMs;
      if (u >= 1 || u < 0) { pr.active = false; pr.group.visible = false; continue; }
      const inv = 1 - u;
      pr.group.position.set(
        inv * inv * pr.start.x + 2 * inv * u * pr.ctrl.x + u * u * pr.end.x,
        inv * inv * pr.start.y + 2 * inv * u * pr.ctrl.y + u * u * pr.end.y,
        inv * inv * pr.start.z + 2 * inv * u * pr.ctrl.z + u * u * pr.end.z,
      );
      if (pr.style === 'arrow') {
        // Касательная к квадратичной кривой Безье
        this._tmpV2.set(
          2 * inv * (pr.ctrl.x - pr.start.x) + 2 * u * (pr.end.x - pr.ctrl.x),
          2 * inv * (pr.ctrl.y - pr.start.y) + 2 * u * (pr.end.y - pr.ctrl.y),
          2 * inv * (pr.ctrl.z - pr.start.z) + 2 * u * (pr.end.z - pr.ctrl.z),
        ).add(pr.group.position);
        pr.group.lookAt(this._tmpV2);
      } else {
        const pulse = 1 + Math.sin(now * 0.03) * 0.12;
        pr.halo.scale.setScalar(pulse);
      }
      if (now - pr.lastTrailMs >= 28) {
        pr.lastTrailMs = now;
        this._emitTrailParticle(pr);
      }
    }

    // Световые вспышки
    for (const l of this.fxLights) {
      if (l.intensity > 0) {
        const age = now - (l.userData.start || now);
        const k = 1 - age / 360;
        l.intensity = k > 0 ? (l.userData.baseI || 6) * k * k : 0;
      }
    }

    // Камера
    if (this.mode === 'preview') {
      if (this.playerFig && !this.playerFig.isDeadVisual) {
        this.previewAngle += dt * 0.24;
        this.playerFig.root.rotation.y = this.previewAngle;
      }
      this.camera.position.set(
        this._camBase.x + Math.sin(this._timeSec * 0.4) * 0.07,
        this._camBase.y,
        this._camBase.z,
      );
      this.camera.lookAt(this._camTarget);
    } else if (this.mode === 'idle') {
      this.camera.position.set(
        this._camBase.x + Math.sin(this._timeSec * 0.22) * 0.55,
        this._camBase.y + Math.sin(this._timeSec * 0.31) * 0.12,
        this._camBase.z + Math.cos(this._timeSec * 0.2) * 0.25,
      );
      this.camera.lookAt(this._camTarget);
    } else if (this.mode === 'battle') {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.6);
      const mag = this.shakeEnabled ? this.shakeTrauma * this.shakeTrauma * 0.32 : 0;
      const ox = (Math.random() * 2 - 1) * mag;
      const oy = (Math.random() * 2 - 1) * mag;
      this.camera.position.set(this._camBase.x + ox, this._camBase.y + oy, this._camBase.z);
      this.camera.lookAt(this._camTarget);
    }

    this._updateOverlayPositions();
  }

  _emitTrailParticle(pr) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    const now = this._now();
    p.active = true;
    p.start = now;
    p.life = 260 + Math.random() * 80;
    p.ox = pr.group.position.x + (Math.random() - 0.5) * 0.06;
    p.oy = pr.group.position.y + (Math.random() - 0.5) * 0.06;
    p.oz = pr.group.position.z + (Math.random() - 0.5) * 0.06;
    p.vx = (Math.random() - 0.5) * 0.5;
    p.vy = (Math.random() - 0.5) * 0.5 + 0.2;
    p.vz = (Math.random() - 0.5) * 0.5;
    p.g = 0;
    p.size = pr.style === 'arrow' ? 0.45 : 0.85;
    p.mat.color.setHex(pr.color);
    p.mat.opacity = 0.9;
    p.mesh.position.set(p.ox, p.oy, p.oz);
    p.mesh.scale.setScalar(p.size);
    p.mesh.visible = true;
  }

  _spawnAmbient() {
    const id = this.regionId;
    const palettes = {
      rift: [0xc44dff, 0x7a2cff, 0x55d8ff],
      swamp: [0x9dff6b, 0x6dff3b],
      forest: [0xc8ff7a, 0x63e8ff],
      citadel: [0xff5a1f, 0xffaa33],
      mountains: [0xffffff, 0xd9ecff],
      town: [0xffd88a],
      plains: [0xfff3a8],
    };
    const cols = palettes[id] || palettes.plains;
    const pos = new THREE.Vector3((Math.random() - 0.5) * 14, id === 'mountains' ? 5.5 : 0.3 + Math.random() * 2, (Math.random() - 0.5) * 10 - 1);
    this._burst(pos, cols[0], 1, id === 'mountains' ? 0.5 : 0.35, id === 'mountains' ? 2200 : 1500, id === 'mountains' ? -0.4 : 0.6, id === 'mountains' ? -0.8 : 0.4, id === 'mountains' ? 0.8 : 0.55);
  }

  _updateFigure(fig, dt, now) {
    if (!fig.root || !fig.anim) return;
    fig.anim.update(dt);
    const rig = fig.rig;
    const model = fig.model;

    // Плавное появление призыва (не конфликтует с root.scale в death)
    if (fig.popStartMs) {
      const u = clamp01((now - fig.popStartMs) / 330);
      fig.root.scale.setScalar(Math.max(0.08, u < 1 ? easeOutCubic(u) * (1 + 0.15 * Math.sin(u * Math.PI)) : 1));
      if (u >= 1) fig.popStartMs = 0;
    }

    // После смерти поза остаётся лежать, без сжатия масштаба root (иначе босс «сдувается»)
    if (fig.anim.dead || fig.isDeadVisual && fig.anim.procedural?.name !== 'attack') {
      if (fig.anim.dead) fig.root.scale.setScalar(1);
    }

    // Рывки и выстрелы — поверх встроенных рывков AnimController (привязка точно к врагу)
    const o = fig.override;
    if (o) {
      const u = clamp01((now - o.startMs) / o.durMs);
      if (o.type === 'melee') {
        let k;
        if (u < 0.22) k = -0.14 * easeOutCubic(u / 0.22);
        else if (u < 0.44) k = -0.14 + 1.14 * easeOutCubic((u - 0.22) / 0.22);
        else if (u < 0.56) k = 1;
        else k = 1 - easeInOutQuad((u - 0.56) / 0.44);

        fig.root.position.lerpVectors(o.from, o.to, k);
        fig.root.rotation.y = Math.atan2(o.dir.x, o.dir.z);

        if (model.isQuadruped) {
          // Галоп волка и наклон при прыжке
          const run = Math.sin(now * 0.03) * 0.65 * (u < 0.8 ? 1 : 0.2);
          if (rig.legL) rig.legL.rotation.x = run;
          if (rig.armR) rig.armR.rotation.x = -run;
          if (rig.legR) rig.legR.rotation.x = -run;
          if (rig.armL) rig.armL.rotation.x = run;
          if (rig.body) rig.body.rotation.x = u > 0.28 && u < 0.52 ? -0.25 : 0;
        } else if (rig.armR) {
          const baseArm = rig.armR.userData.baseRx ?? -0.12;
          const baseP = o.basePivotX;
          let armRx, pivX;
          if (u < 0.28) {
            const w = easeOutCubic(u / 0.28);
            armRx = baseArm - 1.65 * w;
            pivX = baseP + 0.25 * w;
          } else if (u < 0.46) {
            const s = easeOutCubic((u - 0.28) / 0.18);
            armRx = (baseArm - 1.65) + ((baseArm - 0.35) - (baseArm - 1.65)) * s;
            pivX = (baseP + 0.25) + ((baseP + 1.2) - (baseP + 0.25)) * s;
          } else {
            const r = easeInOutQuad((u - 0.46) / 0.54);
            armRx = (baseArm - 0.35) + (baseArm - (baseArm - 0.35)) * r;
            pivX = (baseP + 1.2) + (baseP - (baseP + 1.2)) * r;
          }
          rig.armR.rotation.x = armRx;
          if (model.weaponPivot) model.weaponPivot.rotation.x = pivX;
          if (model.offhandPivot && rig.armL) {
            rig.armL.rotation.x = o.baseArmL - (u < 0.46 ? 1.4 * Math.sin(clamp01(u / 0.46) * Math.PI) : 0);
          }
          if (rig.body) rig.body.rotation.y = u < 0.3 ? -0.32 * (u / 0.3) : u < 0.5 ? 0.35 : 0.35 * (1 - u) * 2;
        }

        if (u >= 1) {
          fig.override = null;
          fig.root.position.copy(fig.homePos);
          fig.root.rotation.y = fig.homeRotY;
        }
      } else if (o.type === 'shoot') {
        const raise = u < 0.2 ? easeOutCubic(u / 0.2) : u < 0.72 ? 1 : 1 - easeInOutQuad((u - 0.72) / 0.28);
        if (rig.armL) rig.armL.rotation.x = o.baseArmL + (-1.5 - o.baseArmL) * raise;
        if (rig.armR) rig.armR.rotation.x = -0.3 - 1.15 * raise;
        if (u >= 1) fig.override = null;
      } else if (o.type === 'flee') {
        fig.root.position.lerpVectors(o.from, o.to, u);
        fig.root.rotation.y = -Math.PI / 2;
        const run = Math.sin(now * 0.024) * 0.85;
        if (rig.legL) rig.legL.rotation.x = run;
        if (rig.legR) rig.legR.rotation.x = -run;
        if (rig.armL) rig.armL.rotation.x = -run * 0.8 - 0.5;
        if (rig.armR) rig.armR.rotation.x = run * 0.8 - 0.5;
        if (u >= 1) { fig.override = null; fig.root.visible = false; }
      }
    } else {
      // Кисть при касте: посох направлен вперёд к врагу, а не за спину
      const proc = fig.anim.procedural;
      if (proc && (proc.name === 'cast' || proc.name === 'heal') && model.weaponPivot) {
        const u = clamp01(proc.elapsed / (proc.duration || 0.8));
        const lift = Math.sin(u * Math.PI);
        const baseP = model.basePivotX ?? 1.05;
        model.weaponPivot.rotation.x = model.weaponPivot.userData.isStaff
          ? baseP + 2.45 * lift
          : baseP + 0.85 * lift;
      }
      // В клипе buff AnimController накапливает root.rotation.y += t*2π каждый кадр — фиксируем разворот
      if (proc && (proc.name === 'buff' || proc.name === 'dispel')) {
        fig.root.rotation.y = fig.homeRotY;
      }
      // Боковой отскок уклонения вдоль Z, чтобы перекат был виден в профиль камеры
      if (proc && proc.name === 'dodge') {
        const u = clamp01(proc.elapsed / (proc.duration || 0.48));
        fig.root.position.z = fig.homePos.z + Math.sin(u * Math.PI) * (fig.isEnemy ? -0.65 : 0.65);
      }
    }

    // Лук всегда держим вертикально (компенсируем поворот плеча вокруг X)
    if (model.bowPivot && rig.armL) {
      model.bowPivot.rotation.x = -rig.armL.rotation.x;
    }

    // Плащ мягко покачивается
    if (rig.cape && !fig.anim.dead) {
      rig.cape.rotation.x = (rig.cape.userData.baseRotX ?? 0.16) + Math.sin(this._timeSec * 2.1 + fig.phase) * 0.07;
    }

    // Дополнительные пары рук (Слаанеш) синхронно с основными
    for (const ea of fig.extraArms) {
      if (ea.group && ea.source) {
        ea.group.rotation.x = ea.source.rotation.x + Math.sin(this._timeSec * 2.6 + ea.phase) * 0.22;
        ea.group.rotation.z = ea.source.rotation.z + (ea.offsetZ || 0);
      }
    }

    // Анимация вспомогательных деталей модели
    for (const ex of fig.extras) {
      if (!ex.obj) continue;
      switch (ex.kind) {
        case 'spin':
          ex.obj.rotation[ex.axis || 'y'] += (ex.speed || 1) * dt;
          break;
        case 'wing':
          if (ex.obj.userData.baseRz === undefined) ex.obj.userData.baseRz = ex.obj.rotation.z;
          ex.obj.rotation.z = ex.obj.userData.baseRz + Math.sin(this._timeSec * 2.2 + (ex.phase || 0)) * 0.14;
          break;
        case 'pendulum':
          ex.obj.rotation.z = Math.sin(this._timeSec * 2.4 + (ex.phase || 0)) * 0.18;
          break;
        case 'flicker': {
          const s = 0.92 + Math.sin(this._timeSec * 13) * 0.1;
          ex.obj.scale.set(s, s, s);
          if (ex.mat) ex.mat.opacity = 0.4 + Math.abs(Math.sin(this._timeSec * 9)) * 0.3;
          break;
        }
        case 'tail':
          ex.obj.rotation.z = Math.sin(this._timeSec * 6) * 0.3;
          break;
        case 'aura':
          ex.obj.rotation.z += dt * 0.5;
          if (ex.inner) ex.inner.rotation.z -= dt * 0.8;
          if (ex.mat) ex.mat.opacity = 0.32 + Math.sin(this._timeSec * 3) * 0.12;
          break;
        default: break;
      }
    }

    // Красная вспышка материалов (175–180 мс) и плавное возвращение к базовому emissive
    if (fig.wasFlashing && now >= fig.flashUntil) this._restoreFigureMaterials(fig);

    // Пульсация щита и вращение звёзд стана
    if (fig.shieldMesh?.visible) {
      const m = fig.shieldMesh.userData.mat;
      if (m) m.opacity = 0.14 + Math.sin(this._timeSec * 4) * 0.04;
      fig.shieldMesh.rotation.y += dt * 0.4;
    }
    if (fig.stunGroup?.visible) fig.stunGroup.rotation.y += dt * 3.2;
  }

  _updateOverlayPositions() {
    if (!this.camera) return;
    const w = this.width || this.containerEl?.clientWidth || 800;
    const h = this.heightPx || this.containerEl?.clientHeight || 600;

    if (this.plates && this.barsVisible) {
      const list = [['player', this.playerFig, this.plates.player], ['enemy', this.enemyFig, this.plates.enemy]];
      for (const [side, fig, p] of list) {
        if (!fig || !fig.root.visible) { p.root.style.display = 'none'; continue; }
        p.root.style.display = 'block';
        this._tmpV1.set(0, fig.headTopY + (fig.model.isBoss ? 0.46 : 0.28), 0).applyMatrix4(fig.root.matrixWorld);
        this._tmpV1.project(this.camera);
        if (this._tmpV1.z > 1 || this._tmpV1.z < -1) { p.root.style.display = 'none'; continue; }
        const sx = Math.max(72, Math.min(w - 72, (this._tmpV1.x * 0.5 + 0.5) * w));
        const sy = Math.max(28, Math.min(h - 12, (-this._tmpV1.y * 0.5 + 0.5) * h));
        p.root.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,-100%)`;
        p.stunEl.style.display = ((this.barState[side + 'Stun'] || 0) > 0 || fig.stunForced) && !fig.isDeadVisual ? 'block' : 'none';
      }
    }

    const now = this._now();
    for (const t of this.floatTexts) {
      if (!t.active) continue;
      const age = now - t.start;
      if (age >= t.life || age < -50) { t.active = false; t.el.style.display = 'none'; t.follow = null; continue; }
      const u = age / t.life;
      let wx = t.wx, wy = t.wy, wz = t.wz;
      if (t.follow && t.follow.root) {
        wx = t.follow.root.position.x;
        wy = t.follow.root.position.y + t.follow.headTopY + 0.35;
        wz = t.follow.root.position.z;
      }
      this._tmpV1.set(wx, wy, wz);
      this._tmpV1.y += easeOutCubic(u) * 0.85;
      this._tmpV1.project(this.camera);
      if (this._tmpV1.z > 1 || this._tmpV1.z < -1) { t.el.style.opacity = '0'; continue; }
      const sx = (this._tmpV1.x * 0.5 + 0.5) * w;
      const sy = (-this._tmpV1.y * 0.5 + 0.5) * h;
      const pop = u < 0.12 ? 0.6 + 0.5 * easeOutCubic(u / 0.12) : 1.1 - Math.min(0.1, (u - 0.12) * 0.3);
      const alpha = u < 0.65 ? 1 : Math.max(0, 1 - (u - 0.65) / 0.35);
      t.el.style.opacity = alpha.toFixed(3);
      t.el.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,-50%) scale(${pop.toFixed(2)})`;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Очистка                                                           */
  /* ---------------------------------------------------------------- */

  _disposeGroupChildren(groupObj) {
    if (!groupObj) return;
    const seenMats = new Set();
    for (const child of [...groupObj.children]) {
      child.traverse((o) => {
        if (o.geometry && !o.geometry.userData?.sharedGeo) {
          try { o.geometry.dispose(); } catch (_) {}
        }
        if (o.material) {
          const list = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of list) {
            if (!seenMats.has(m)) { seenMats.add(m); try { m.dispose(); } catch (_) {} }
          }
        }
      });
      groupObj.remove(child);
    }
    this._envMats = [];
    this._floatCrystals = null;
    this._wisps = null;
    this._brazierFires = null;
    this._riftPortal = null;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.generation++;
    this._clearTimers();
    this._hideBanner();

    if (this._raf && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this._raf);
    this._raf = 0;
    if (this._bgRenderTimer && typeof clearInterval !== 'undefined') clearInterval(this._bgRenderTimer);
    this._bgRenderTimer = 0;
    if (this._resizeObserver) { try { this._resizeObserver.disconnect(); } catch (_) {} this._resizeObserver = null; }
    if (this._winResize && typeof window !== 'undefined') window.removeEventListener('resize', this._winResize);

    for (const fig of [this.playerFig, this.enemyFig, this.summonActor]) {
      if (fig) { try { fig.anim.dispose(); } catch (_) {} }
    }
    this.playerFig = null; this.enemyFig = null; this.summonActor = null; this.summonMesh = null;

    if (this.scene) {
      this.scene.traverse((o) => {
        if (o.geometry && !o.geometry.userData?.sharedGeo) { try { o.geometry.dispose(); } catch (_) {} }
        if (o.material) {
          const list = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of list) { try { m.dispose(); } catch (_) {} }
        }
      });
    }

    WORLD_INSTANCES = Math.max(0, WORLD_INSTANCES - 1);
    if (WORLD_INSTANCES === 0) {
      for (const g of sharedGeometries().values()) { try { g.dispose(); } catch (_) {} }
      sharedGeometries().clear();
    }

    if (this.renderer) {
      try {
        this.canvas?.removeEventListener('webglcontextlost', this._onContextLost);
        this.canvas?.removeEventListener('webglcontextrestored', this._onContextRestored);
        this.renderer.dispose();
        this.renderer.forceContextLoss?.();
      } catch (_) {}
    }
    if (this.canvas?.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    if (this.overlay?.parentNode) this.overlay.parentNode.removeChild(this.overlay);
    this.containerEl?.removeEventListener?.('pointerdown', this._onPointerDown);

    this.sound.dispose();
    this.renderer = null; this.canvas = null; this.overlay = null; this.scene = null; this.camera = null;
  }
}

export default World3D;
