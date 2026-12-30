/**
 * anim_controller.js — контроллер анимаций для процедурных 3D-фигур и GLB-клипов.
 * THREE передаётся в конструктор (чтобы модуль работал с любым importmap/bundle и тестами).
 *
 * Пример:
 *   const anim = new AnimController(THREE, { root, rig, onFlash });
 *   await anim.play('attack', { onHit: () => applyDamageVisual() });
 */

const SYNONYMS = {
  attack: ['attack', 'attack_1', 'slash', 'hit_sword', 'melee'],
  cast: ['cast', 'spell', 'spellcast', 'shoot', 'magic'],
  idle: ['idle', 'breathing', 'stand'],
  walk: ['walk', 'run', 'running'],
  hit: ['hit', 'hurt', 'damage', 'impact'],
  death: ['death', 'die', 'dying'],
  victory: ['victory', 'win', 'cheer'],
  dodge: ['dodge', 'roll', 'evade'],
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class AnimController {
  constructor(THREE, opts = {}) {
    this.THREE = THREE;
    this.root = opts.root || null;
    this.rig = opts.rig || {};
    this.mixer = opts.mixer || null;
    this.clips = opts.animations || [];
    this.onFlash = opts.onFlash || null;
    this.currentAction = null;
    this.procedural = null;     // { name, elapsed, duration, onHit, hitAt, hitFired, resolve, base }
    this.time = Math.random() * 10;
    this.dead = false;
    this._finishedHandler = null;

    if (this.mixer) {
      this._finishedHandler = (e) => {
        if (this.procedural && this.procedural.waitingForMixer && e.action === this.currentAction) {
          const p = this.procedural;
          this.procedural = null;
          this._backToIdle();
          if (p.onDone) { try { p.onDone(); } catch (err) {} }
          p.resolve(p.name);
        }
      };
      this.mixer.addEventListener('finished', this._finishedHandler);
    }

    // Сохраняем базовые позы частей рига для возврата из процедурных клипов
    this.basePose = {};
    for (const [k, obj] of Object.entries(this.rig)) {
      if (obj && obj.position && obj.rotation) {
        this.basePose[k] = {
          pos: obj.position.clone(),
          rot: obj.rotation.clone(),
          scale: obj.scale ? obj.scale.clone() : null,
        };
      }
    }
  }

  findClip(name) {
    if (!this.clips.length) return null;
    const low = String(name).toLowerCase();
    const exact = this.clips.find((c) => (c.name || '').toLowerCase() === low);
    if (exact) return exact;
    const syns = SYNONYMS[low] || [low];
    for (const s of syns) {
      const found = this.clips.find((c) => (c.name || '').toLowerCase().includes(s));
      if (found) return found;
    }
    return null;
  }

  _backToIdle() {
    const idleClip = this.findClip('idle');
    if (!this.mixer || !idleClip || this.dead) return;
    this.playMixer(idleClip, false, 0.2);
  }

  playMixer(clip, once, fade = 0.15) {
    if (!this.mixer) return null;
    const next = this.mixer.clipAction(clip);
    const prev = this.currentAction;
    next.reset();
    const loopOnce = this.THREE.LoopOnce ?? 2200;
    const loopRepeat = this.THREE.LoopRepeat ?? 2201;
    if (once) {
      next.setLoop(loopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(loopRepeat, Infinity);
    }
    next.fadeIn(fade);
    next.play();
    if (prev && prev !== next) prev.fadeOut(fade);
    this.currentAction = next;
    return next;
  }

  resetPose({ keepDeath = false } = {}) {
    if (keepDeath && this.dead) return;
    this.dead = false;
    for (const [k, obj] of Object.entries(this.rig)) {
      const bp = this.basePose[k];
      if (!obj || !bp) continue;
      obj.position.copy(bp.pos);
      obj.rotation.copy(bp.rot);
      if (bp.scale && obj.scale) obj.scale.copy(bp.scale);
    }
    if (this.root && this._rootPos && this._rootRot) {
      this.root.position.copy(this._rootPos);
      this.root.rotation.copy(this._rootRot);
    }
  }

  captureRootHome() {
    if (this.root) {
      this._rootPos = this.root.position.clone();
      this._rootRot = this.root.rotation.clone();
    }
  }

  cancelAll({ keepDeath = false } = {}) {
    if (this.procedural) {
      const p = this.procedural;
      this.procedural = null;
      try { p.resolve(p.name); } catch (e) {}
    }
    if (this.mixer && this.currentAction) {
      try { this.currentAction.stop(); } catch (e) {}
      this.currentAction = null;
    }
    this.resetPose({ keepDeath });
  }

  dispose() {
    this.cancelAll();
    if (this.mixer && this._finishedHandler) {
      this.mixer.removeEventListener('finished', this._finishedHandler);
      this._finishedHandler = null;
    }
  }

  /**
   * Играет анимацию и возвращает Promise.
   * opts: { duration, fade, onHit, onDone, hitAt (0..1), loop }
   */
  play(name, opts = {}) {
    const key = String(name || 'idle').toLowerCase();
    // Смерть окончательна для этого экземпляра до явного resetPose
    if (this.dead && key !== 'death' && key !== 'idle') return Promise.resolve(key);

    if (this.procedural) {
      const old = this.procedural;
      this.procedural = null;
      try { old.resolve(old.name); } catch (e) {}
    }

    const clip = this.findClip(key);
    if (clip && this.mixer) {
      return this._playMixerClip(clip, key, opts);
    }
    return this._playProcedural(key, opts);
  }

  _playMixerClip(clip, key, opts) {
    const once = !opts.loop && key !== 'idle' && key !== 'walk';
    const prevAction = this.currentAction;
    const action = this.playMixer(clip, once, opts.fade ?? 0.14);
    let onHit = opts.onHit;
    const hitTimer = { done: false };
    const duration = opts.duration || clip.duration || 0.8;

    return new Promise((resolve) => {
      const proc = {
        name: key, elapsed: 0, duration,
        hitAt: opts.hitAt ?? 0.5, hitFired: false,
        onHit, onDone: opts.onDone, resolve,
        waitingForMixer: once,
      };
      this.procedural = proc;
      if (!once) {
        // Для циклического клипа резолвимся сразу (фоновый цикл)
        this.procedural = null;
        if (opts.onDone) { try { opts.onDone(); } catch (e) {} }
        resolve(key);
      }
    });
  }

  _playProcedural(key, opts) {
    if (key === 'idle' || key === 'walk') {
      // Циклический фоновый режим — флаг и немедленный resolve
      if (this.procedural) return Promise.resolve(key);
      this.currentProcLoop = key;
      return Promise.resolve(key);
    }

    const durations = {
      attack: 0.72, cast: 0.85, heal: 0.8, shield: 0.65,
      hit: 0.38, dodge: 0.48, stun: 0.5, death: 1.1, victory: 0.9, taunt: 0.6, buff: 0.7, dispel: 0.6,
    };
    if (key === 'death') this.dead = true;
    if (this.dead && key !== 'death') return Promise.resolve(key);

    return new Promise((resolve) => {
      this.currentProcLoop = 'idle';
      this.procedural = {
        name: key,
        elapsed: 0,
        duration: opts.duration || durations[key] || 0.7,
        hitAt: opts.hitAt ?? (key === 'attack' ? 0.48 : key === 'cast' ? 0.55 : 0.4),
        hitFired: false,
        onHit: opts.onHit,
        onDone: opts.onDone,
        resolve,
      };
    });
  }

  update(dtRaw) {
    const dt = Math.min(Math.max(dtRaw || 0, 0), 0.05);
    this.time += dt;
    if (this.mixer) {
      // Для GLB-клипов следим за onHit по времени проигрывания
      if (this.procedural && this.procedural.waitingForMixer) {
        const p = this.procedural;
        p.elapsed += dt;
        if (!p.hitFired && p.elapsed >= p.duration * p.hitAt) {
          p.hitFired = true;
          if (p.onHit) { try { p.onHit(); } catch (e) {} }
        }
      }
      this.mixer.update(dt);
      return;
    }

    // Фоновое дыхание/походка, когда нет активного разового клипа
    if (!this.procedural || this.procedural.name === 'idle') {
      this._applyIdle();
      return;
    }

    const p = this.procedural;
    p.elapsed += dt;
    const t = clamp01(p.elapsed / p.duration);
    this._applyClipPose(p.name, t);

    if (!p.hitFired && t >= p.hitAt) {
      p.hitFired = true;
      if (this.onFlash && (p.name === 'attack' || p.name === 'hit')) this.onFlash();
      if (p.onHit) { try { p.onHit(); } catch (e) {} }
    }

    if (t >= 1) {
      this.procedural = null;
      if (p.name !== 'death') {
        this.resetPose();
      } else if (p.onDone) {
        // падение остаётся на месте (не сбрасываем позу смерти)
      }
      if (p.onDone && p.name !== 'death') { try { p.onDone(); } catch (e) {} }
      if (p.name === 'death' && p.onDone) { try { p.onDone(); } catch (e) {} }
      p.resolve(p.name);
    }
  }

  _applyIdle() {
    const r = this.rig;
    const b = Math.sin(this.time * 2.2) * 0.04;
    if (r.body) r.body.position.y = (this.basePose.body?.pos.y || 0) + b;
    if (r.armL) r.armL.rotation.x = (this.basePose.armL?.rot.x || 0) + Math.sin(this.time * 2.2) * 0.06;
    if (r.armR) r.armR.rotation.x = (this.basePose.armR?.rot.x || 0) - Math.sin(this.time * 2.2) * 0.06;
    if (this.root && this.basePose.body) {
      // лёгкое покачивание корпуса вперёд-назад
      r.body.rotation.y = Math.sin(this.time * 0.9) * 0.06;
    }
  }

  _applyClipPose(key, t) {
    const r = this.rig;
    // Сбрасываем в базовую позу перед наложением кадра клипа (детерминированно и без дрейфа)
    for (const [k, obj] of Object.entries(r)) {
      const bp = this.basePose[k];
      if (!obj || !bp) continue;
      obj.position.copy(bp.pos);
      obj.rotation.copy(bp.rot);
      if (bp.scale && obj.scale) obj.scale.copy(bp.scale);
    }
    const bump = (x) => Math.sin(clamp01(x) * Math.PI); // 0→1→0

    if (key === 'attack') {
      // замах (0..0.35) → рывок и удар (0.35..0.65) → возврат (0.65..1)
      const lunge = t < 0.35 ? -0.15 * (t / 0.35) : t < 0.65 ? 0.95 * easeOutCubic((t - 0.35) / 0.3) : 0.95 * (1 - easeInOutQuad((t - 0.65) / 0.35));
      if (this.root && this._rootPos) {
        // Движение вперёд по локальной оси Z фигуры
        const dirZ = this.root.rotation.y;
        this.root.position.x = this._rootPos.x + Math.sin(dirZ) * lunge;
        this.root.position.z = this._rootPos.z + Math.cos(dirZ) * lunge;
      }
      const swing = t < 0.3 ? -1.4 * (t / 0.3) : t < 0.55 ? -1.4 + 2.8 * easeOutCubic((t - 0.3) / 0.25) : 1.4 * (1 - (t - 0.55) / 0.45);
      if (r.armR) r.armR.rotation.x += swing;
      if (r.body) r.body.rotation.y += t < 0.5 ? -0.35 * bump(t * 2) : -0.25;
    } else if (key === 'cast' || key === 'heal') {
      const lift = bump(t);
      if (r.armR) r.armR.rotation.x += -2.1 * lift;
      if (r.armL && key === 'heal') r.armL.rotation.x += -1.8 * lift;
      if (this.root && this._rootPos) this.root.position.y = this._rootPos.y + 0.25 * lift;
      if (r.body) r.body.rotation.y += 0.4 * lift;
    } else if (key === 'shield' || key === 'taunt') {
      const b2 = bump(t);
      if (r.armL) { r.armL.rotation.x += -1.3 * b2; r.armL.rotation.z += -0.4 * b2; }
      if (r.armR) r.armR.rotation.x += -1.1 * b2;
      if (r.body) r.body.rotation.x += -0.12 * b2;
    } else if (key === 'hit') {
      const b2 = Math.exp(-t * 6) * Math.sin(t * 25) * 0.5 + bump(t) * 0.6;
      if (r.body) r.body.rotation.x -= 0.35 * b2;
      if (this.root && this._rootPos) {
        const dirZ = this.root.rotation.y + Math.PI;
        this.root.position.x = this._rootPos.x + Math.sin(dirZ) * 0.25 * bump(t);
        this.root.position.z = this._rootPos.z + Math.cos(dirZ) * 0.25 * bump(t);
      }
    } else if (key === 'dodge') {
      const slide = Math.sin(t * Math.PI) * 0.7;
      if (this.root && this._rootPos) this.root.position.x = this._rootPos.x + Math.cos(this.root.rotation.y) * slide;
      if (r.body) r.body.rotation.z += -0.4 * bump(t);
    } else if (key === 'stun') {
      if (r.head) { r.head.rotation.z = Math.sin(this.time * 12) * 0.35; r.head.rotation.y = Math.sin(this.time * 9) * 0.5; }
      if (r.body) r.body.rotation.z = Math.sin(this.time * 7) * 0.08;
    } else if (key === 'death') {
      const k = easeInOutQuad(t);
      if (r.body) { r.body.rotation.x = -1.35 * k; r.body.position.y = (this.basePose.body?.pos.y || 0) - 0.25 * k; }
      if (r.armL) r.armL.rotation.z += 0.8 * k;
      if (r.armR) r.armR.rotation.z -= 0.8 * k;
      if (this.root) this.root.scale.setScalar(Math.max(0.55, 1 - 0.3 * k));
    } else if (key === 'victory') {
      const hop = Math.abs(Math.sin(t * Math.PI * 2)) * 0.35;
      if (this.root && this._rootPos) this.root.position.y = this._rootPos.y + hop;
      if (r.armR) r.armR.rotation.x = -2.6 * bump(t);
      if (r.armL) r.armL.rotation.x = -2.6 * bump(t);
    } else if (key === 'buff' || key === 'dispel') {
      if (this.root) this.root.rotation.y += t * Math.PI * 2;
    }
  }
}

export default AnimController;
