// src/ui/screens.js — интерфейс игры «Эпоха Разломов» (HUD, мастер героя, карта, бой, модалки)
import {
  RACES, CLASSES, SCHOOL_NAMES, MAGE_SCHOOL_BRANCHES, C_BRANCHES,
  CHAOS_ENEMIES, CHAOS_BOSSES, ITEMS, REGIONS, REGION_POS,
  EQUIP_SLOTS, SLOT_NAMES, xpForLevel,
} from '../core/data.js';
import { validateCharacter, canLearnTalent, getBranchesInfo } from '../core/engine.js';

const RARITY_NAMES = {
  common: 'Обычный', uncommon: 'Необычный', rare: 'Редкий', epic: 'Эпический', legendary: 'Легендарный',
};
const ROLE_NAMES = {
  tank: 'Защитник', dps: 'Урон', heal: 'Лечение', support: 'Поддержка', control: 'Контроль',
};
const CLASS_FALLBACK = {
  warrior: { icon: '⚔️', desc: 'Крепкий боец ближнего боя: щиты, стойкость и мощные удары.', role: 'Танк и мастер ближнего боя' },
  mage: { icon: '🔮', desc: 'Повелитель стихий и чародейства. Разрушителен, но уязвим без защиты.', role: 'Магический урон и заклинания' },
  rogue: { icon: '🗡️', desc: 'Мастер клинков, ядов и скрытности. Наносит смертельные критические удары.', role: 'Критический урон и контроль' },
  hunter: { icon: '🏹', desc: 'Следопыт и меткий стрелок, который удерживает дистанцию и ловит врагов в ловушки.', role: 'Дальний урон и ловушки' },
  shaman: { icon: '🌀', desc: 'Проводник духов предков: исцеляет союзников и обрушивает ярость духов.', role: 'Духовное исцеление и поддержка' },
};
const RACE_FALLBACK_ICONS = { human: '🛡️', dwarf: '⛏️', vampire: '🧛', elf: '🏹', greenskin: '👹' };

const SCHOOL_STYLE = {
  dark: {
    color: '#c084fc', glow: 'rgba(192,132,252,.22)', icon: '🌑',
    desc: 'Магия теней, проклятий и крови. Исцеляет чародея за счёт урона врага.',
  },
  fire: {
    color: '#fb923c', glow: 'rgba(251,146,60,.22)', icon: '🔥',
    desc: 'Сокрушительное пламя: самые мощные прямые и огненные заклинания урона.',
  },
  life: {
    color: '#4ade80', glow: 'rgba(74,222,128,.22)', icon: '🌿',
    desc: 'Целительная сила природы: исцеление ран и восстановление здоровья в бою.',
  },
  beast: {
    color: '#34d399', glow: 'rgba(52,211,153,.22)', icon: '🐺',
    desc: 'Духи дикой природы: призыв верных зверей-союзников и инстинкты охотника.',
  },
  light: {
    color: '#e5c36b', glow: 'rgba(229,195,107,.24)', icon: '☀️',
    desc: 'Священный свет: благодатные лучи, защита и укрепление боевого духа.',
  },
  greenskin: {
    color: '#a3e635', glow: 'rgba(163,230,53,.22)', icon: '⚡',
    desc: 'Дикая магия Вааагх! Грубая сила грома и неудержимого зелёного натиска.',
  },
};

const SLOT_ICONS = {
  weapon: '🗡️', armor: '🛡️', helmet: '⛑️', cloak: '🧥', ring: '💍', trinket: '🔮', consumable: '🧪',
};
const ENEMY_NAMES = Object.fromEntries((Array.isArray(CHAOS_ENEMIES) ? CHAOS_ENEMIES : []).map(e => [e.id, e.name]));
const BOSS_NAMES = Object.fromEntries((Array.isArray(CHAOS_BOSSES) ? CHAOS_BOSSES : []).map(b => [b.id, b.name]));
const KNOWN_REGION_IDS = ['town', 'plains', 'forest', 'mountains', 'swamp', 'rift', 'citadel'];
const FALLBACK_REGION_POS = {
  town: { x: 22, y: 72 }, plains: { x: 44, y: 62 }, forest: { x: 34, y: 30 },
  mountains: { x: 60, y: 34 }, swamp: { x: 55, y: 82 }, rift: { x: 78, y: 68 }, citadel: { x: 80, y: 26 },
};
const GRADE_NAMES = RARITY_NAMES;
const MAX_ROSTER_SIZE = 15;
const MAX_UPGRADE_LEVEL = 15;

const MODAL_TITLES = {
  character: 'Герой', roster: 'Мои герои', inventory: 'Сумка и снаряжение', talents: 'Древо талантов',
  quests: 'Задания', shop: 'Магазин', guild: 'Содружество', arena: 'Арена дуэлей',
  settings: 'Настройки', help: 'Справка путника', confirm: 'Подтверждение',
  battleResult: 'Итоги боя', battleBag: 'Сумка',
};
const KNOWN_MODALS = Object.keys(MODAL_TITLES);

function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function num(v, def = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}
function int(v, def = 0) { return Math.round(num(v, def)); }
function pctStr(cur, max) {
  const m = num(max, 0);
  if (m <= 0) return '0%';
  const p = Math.max(0, Math.min(100, (num(cur, 0) / m) * 100));
  return `${Math.round(p * 10) / 10}%`;
}
function fracPct(v) { return `${int(num(v, 0) * 100)}%`; }
function clampLevel(v, def = 1) {
  const fallback = Math.max(1, Math.min(60, Math.round(num(def, 1)) || 1));
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(60, Math.round(n)));
}

export class GameUI {
  constructor({ rootEl, modalEl, toastEl, actions, platform } = {}) {
    this.rootEl = rootEl || null;
    this.modalEl = modalEl || null;
    this.toastEl = toastEl || null;
    this.actions = actions || {};
    this.platform = platform || null;

    this.openStep = 1;          // 1 Раса, 2 Подраса, 3 Класс, 4 Школа (маг), 5 Имя
    this.heroName = '';
    this.talentTab = 'A';       // 'A' | 'B' | 'C'
    this.selectedItemId = null;
    this.lastState = null;
    this._lastScreen = null;
    this._lastModal = null;
    this.menuOpen = false;
    this._bound = false;

    this._handleClick = (e) => this.handleClick(e);
    this._handleInput = (e) => this.handleInput(e);
    this._handleChange = (e) => this.handleChange(e);
    this._handleKeyDown = (e) => this.handleKeyDown(e);

    if (this.rootEl?.addEventListener) {
      this.rootEl.addEventListener('click', this._handleClick);
      this.rootEl.addEventListener('input', this._handleInput);
      this.rootEl.addEventListener('change', this._handleChange);
    }
    if (this.modalEl?.addEventListener) {
      this.modalEl.addEventListener('click', this._handleClick);
      this.modalEl.addEventListener('input', this._handleInput);
      this.modalEl.addEventListener('change', this._handleChange);
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('keydown', this._handleKeyDown);
    }
    this._bound = true;
  }

  // ---------------- Публичный API ----------------

  render(state) {
    this.lastState = state || {};
    const s = this.lastState;
    const screen = s.screen || (s.char ? 'map' : 'create');

    if (screen !== this._lastScreen) {
      if (screen === 'create') {
        this.openStep = 1;
        this.heroName = s.creation?.name || '';
        this.menuOpen = false;
      }
      this._lastScreen = screen;
    }
    if (this.heroName === '' && s.creation?.name) this.heroName = s.creation.name;

    if (this.rootEl) {
      const doc = typeof document !== 'undefined' ? document : null;
      const active = doc?.activeElement || null;
      let focusInfo = null;
      if (active && this.rootEl.contains?.(active)) {
        const fid = active.id || '';
        const hasAttr = typeof active.getAttribute === 'function' ? active.getAttribute('data-elvl-num') !== null : false;
        if (fid === 'hero-name-input' || fid === 'enemy-level-input' || fid === 'arena-enemy-level-input' || fid === 'guild-name-input' || hasAttr) {
          let selStart = null, selEnd = null;
          try { selStart = active.selectionStart; selEnd = active.selectionEnd; } catch (_) { /* number input */ }
          focusInfo = { id: fid || (hasAttr ? 'enemy-level-input' : ''), selStart, selEnd, value: active.value };
        }
      }
      let regionScroll = 0;
      try { regionScroll = this.rootEl.querySelector?.('.region-card')?.scrollTop || 0; } catch (_) { /* noop */ }

      this.rootEl.classList.toggle('screen-create', screen === 'create');
      this.rootEl.classList.toggle('screen-battle', screen === 'battle');
      this.rootEl.classList.toggle('screen-map', screen === 'map');
      this.rootEl.classList.toggle('menu-open', !!this.menuOpen);
      this.rootEl.innerHTML = this.buildScreenHtml(s);
      if (regionScroll > 0) {
        const rc = this.rootEl.querySelector?.('.region-card');
        if (rc) rc.scrollTop = regionScroll;
      }
      if (focusInfo) {
        const sel = focusInfo.id ? `#${focusInfo.id}` : '[data-elvl-num]';
        const inp = this.rootEl.querySelector?.(sel);
        if (inp) {
          if (inp.value !== focusInfo.value) inp.value = focusInfo.value;
          inp.focus?.({ preventScroll: true });
          try {
            if (focusInfo.selStart != null && inp.setSelectionRange) inp.setSelectionRange(focusInfo.selStart, focusInfo.selEnd ?? focusInfo.selStart);
          } catch (_) { /* noop */ }
        }
      }
    }
    this.renderModal(s);
  }

  renderModal(state) {
    const s = state || this.lastState || {};
    if (!this.modalEl) return;
    const m = s.modal || null;
    let prevScroll = 0;
    if (m && m === this._lastModal) {
      try { prevScroll = this.modalEl.querySelector?.('.modal-body')?.scrollTop || 0; } catch (_) { /* noop */ }
    }
    this.modalEl.innerHTML = this.buildModalHtml(s);
    this._lastModal = m;
    if (prevScroll > 0 && m && m !== 'roster') {
      const body = this.modalEl.querySelector?.('.modal-body');
      if (body) body.scrollTop = prevScroll;
    }
  }

  renderBattleLive(state) {
    this.lastState = state || {};
    const s = this.lastState;
    if (!this.rootEl) return;
    const battleRoot = this.rootEl.querySelector?.('#battle-hud');
    if (!battleRoot) {
      if (s.screen === 'battle') this.render(s);
      return;
    }

    const b = s.battle || {};
    const pHp = num(b.playerHp, 0);
    const pMax = Math.max(1, num(b.playerMaxHp, 1));
    const eHp = num(b.enemyHp, 0);
    const eMax = Math.max(1, num(b.enemyMaxHp, 1));
    const setText = (id, txt) => {
      const el = this.rootEl.querySelector?.('#' + id);
      if (el) el.textContent = String(txt);
    };
    const setWidth = (id, val) => {
      const el = this.rootEl.querySelector?.('#' + id);
      if (el) el.style.width = val;
    };

    setText('b-player-hp-text', `${int(pHp)} / ${int(pMax)}`);
    setWidth('b-player-hp-fill', pctStr(pHp, pMax));
    setText('b-enemy-hp-text', `${int(eHp)} / ${int(eMax)}`);
    setWidth('b-enemy-hp-fill', pctStr(eHp, eMax));
    setText('b-round-num', `Раунд ${int(b.round, 1)}`);

    const pShield = int(b.playerShield, 0);
    const eShield = int(b.enemyShield, 0);
    const pShieldEl = this.rootEl.querySelector?.('#b-player-shield');
    if (pShieldEl) {
      pShieldEl.hidden = pShield <= 0;
      pShieldEl.textContent = `🛡 Щит: ${pShield}`;
    }
    const eShieldEl = this.rootEl.querySelector?.('#b-enemy-shield');
    if (eShieldEl) {
      eShieldEl.hidden = eShield <= 0;
      eShieldEl.textContent = `🛡 Щит: ${eShield}`;
    }

    const intentWrap = this.rootEl.querySelector?.('#b-intent-wrap');
    if (intentWrap) intentWrap.innerHTML = this._intentHtml(b);
    const stunWrap = this.rootEl.querySelector?.('#b-status-wrap');
    if (stunWrap) stunWrap.innerHTML = this._battleStatusesHtml(b);

    // Верхняя полоска HP героя
    const ch = s.char;
    if (ch) {
      setText('tb-hp-text', `${int(ch.hp)} / ${int(s.stats?.hp ?? ch.hp)}`);
      setWidth('tb-hp-fill', pctStr(ch.hp, s.stats?.hp ?? ch.hp));
      setText('tb-ap', `⚡ ${int(ch.ap)}`);
      setText('tb-gold', `💰 ${int(ch.gold)}`);
    }

    // Индикация хода и кнопки
    const busyEl = this.rootEl.querySelector?.('#b-busy-banner');
    if (busyEl) {
      busyEl.hidden = !s.busy;
      busyEl.textContent = `⚔ ${s.busyText || 'Идёт бой…'}`;
    }
    const actionsEl = this.rootEl.querySelector?.('#battle-actions-grid');
    if (actionsEl) {
      actionsEl.innerHTML = this._battleActionsHtml(s);
    }

    // Лог боя (внутренние контейнеры — открытый <details> не закрывается)
    const log = Array.isArray(b.log) ? b.log.filter(Boolean) : [];
    const recentEl = this.rootEl.querySelector?.('#b-log-recent');
    if (recentEl) {
      recentEl.innerHTML = log.slice(-2).map(line => `<div class="log-line">${esc(line)}</div>`).join('')
        || '<div class="log-line muted">Бой начинается…</div>';
    }
    const allEl = this.rootEl.querySelector?.('#b-log-all');
    if (allEl) {
      allEl.innerHTML = log.map(line => `<div class="log-line">${esc(line)}</div>`).join('');
    }
    const sumEl = this.rootEl.querySelector?.('#b-log-summary-label');
    if (sumEl) sumEl.textContent = `Весь лог боя (${log.length})`;
  }

  showToast(text, kind = 'info') {
    if (!this.toastEl || typeof document === 'undefined' || text === null || text === undefined) return;
    const allowed = ['info', 'good', 'warn', 'error'];
    const k = allowed.includes(kind) ? kind : 'info';
    const el = document.createElement('div');
    el.className = `toast toast-${k}`;
    el.textContent = String(text);
    this.toastEl.appendChild(el);
    while (this.toastEl.children && this.toastEl.children.length > 4) {
      const first = this.toastEl.children[0];
      this.toastEl.removeChild(first);
    }
    setTimeout(() => {
      el.classList.add('toast-out');
      setTimeout(() => {
        if (el.parentNode === this.toastEl) this.toastEl.removeChild(el);
      }, 240);
    }, 2800);
  }

  // ---------------- События ----------------

  handleClick(e) {
    const target = e.target;
    if (!target) return;

    if (target.classList?.contains('modal-backdrop')) {
      this.actions.closeModal?.();
      return;
    }

    const btn = target.closest?.('[data-act]');
    if (!btn) return;
    if (btn.disabled || btn.getAttribute?.('aria-disabled') === 'true') return;
    const act = btn.getAttribute('data-act');
    const id = btn.getAttribute('data-id') || '';
    const s = this.lastState || {};
    const a = this.actions;

    switch (act) {
      // Мастер создания героя (оптимистичное локальное отражение, если main.js ещё не обновил state)
      case 'selectRace': {
        this.openStep = 2;
        a.selectRace?.(id);
        const cr = this.lastState?.creation;
        if (cr && cr.raceId !== id) {
          this.lastState = { ...this.lastState, creation: { ...cr, raceId: id, subraceId: null, classId: null, school: null } };
        }
        this.render(this.lastState);
        break;
      }
      case 'selectSubrace': {
        this.openStep = 3;
        a.selectSubrace?.(id);
        const cr = this.lastState?.creation;
        if (cr && cr.subraceId !== id) {
          this.lastState = { ...this.lastState, creation: { ...cr, subraceId: id } };
        }
        this.render(this.lastState);
        break;
      }
      case 'selectClass': {
        this.openStep = id === 'mage' ? 4 : 5;
        a.selectClass?.(id);
        const cr = this.lastState?.creation;
        if (cr && cr.classId !== id) {
          this.lastState = { ...this.lastState, creation: { ...cr, classId: id, school: id === 'mage' ? cr.school : null } };
        }
        this.render(this.lastState);
        break;
      }
      case 'selectSchool': {
        this.openStep = 5;
        a.selectSchool?.(id);
        const cr = this.lastState?.creation;
        if (cr && cr.school !== id) {
          this.lastState = { ...this.lastState, creation: { ...cr, school: id } };
        }
        this.render(this.lastState);
        break;
      }
      case 'stepBack': {
        let prev = this.openStep - 1;
        if (prev === 4 && s.creation?.classId !== 'mage') prev = 3;
        this.openStep = Math.max(1, prev);
        this.render(s);
        break;
      }
      case 'gotoStep': {
        const n = int(btn.getAttribute('data-step'), 1);
        if (this._canGoStep(s, n)) {
          this.openStep = n;
          this.render(s);
        }
        break;
      }
      case 'changeRace':
        this.openStep = 1;
        this.render(s);
        break;
      case 'createHero': {
        const inp = this.rootEl?.querySelector?.('#hero-name-input') || this.modalEl?.querySelector?.('#hero-name-input');
        const val = String(inp?.value ?? this.heroName ?? '').trim();
        this.heroName = val;
        a.createHero?.(val);
        break;
      }

      // Карта
      case 'selectRegion':
        a.selectRegion?.(id);
        break;
      case 'travel':
        a.travel?.(id);
        break;
      case 'startFight': {
        const kind = btn.getAttribute('data-kind') || 'mob';
        const targetId = btn.getAttribute('data-target-id') || null;
        a.startFight?.(kind, targetId);
        break;
      }
      case 'setEnemyLevel': {
        const lv = clampLevel(btn.getAttribute('data-level'), this._currentEnemyLevel(s));
        a.setEnemyLevel?.(lv);
        this._syncEnemyLevelDom(lv);
        break;
      }
      case 'rest':
        a.rest?.();
        break;
      case 'toggleMapExpand':
        this.rootEl?.classList.toggle('map-toggled');
        break;
      case 'toggleMenu':
        this.menuOpen = !this.menuOpen;
        this.rootEl?.classList.toggle('menu-open', this.menuOpen);
        break;
      case 'menuModal':
        this.menuOpen = false;
        this.rootEl?.classList.remove('menu-open');
        a.openModal?.(id);
        break;
      case 'openModal':
        a.openModal?.(id);
        break;

      // Бой
      case 'combatAction': {
        const idx = int(btn.getAttribute('data-ca-idx'), -1);
        const list = Array.isArray(s.combatActions) ? s.combatActions : [];
        const actionObj = list[idx];
        if (!s.busy && actionObj && actionObj.enabled !== false && s.battle?.status === 'active') {
          a.combatAction?.(actionObj);
        }
        break;
      }

      // Модалки и герой
      case 'closeModal':
        a.closeModal?.();
        break;
      case 'equip':
        a.equip?.(id);
        this.renderModal(this.lastState);
        break;
      case 'unequip':
        a.unequip?.(btn.getAttribute('data-slot') || id);
        this.renderModal(this.lastState);
        break;
      case 'usePotionOut':
        a.usePotionOut?.(id);
        this.renderModal(this.lastState);
        break;
      case 'sellItem':
        a.sellItem?.(id);
        this.renderModal(this.lastState);
        break;
      case 'selectItem':
        this.selectedItemId = id;
        this.renderModal(s);
        break;
      case 'learnTalent':
        a.learnTalent?.(id);
        this.renderModal(this.lastState);
        break;
      case 'resetTalents':
        a.resetTalents?.();
        this.renderModal(this.lastState);
        break;
      case 'talentTab':
        this.talentTab = ['A', 'B', 'C'].includes(id) ? id : 'A';
        this.renderModal(s);
        break;
      case 'claimQuest':
        a.claimQuest?.(id);
        break;
      case 'buyItem':
        a.buyItem?.(id);
        this.renderModal(this.lastState);
        break;
      case 'createGuild': {
        const inp = this.modalEl?.querySelector?.('#guild-name-input');
        a.createGuild?.(String(inp?.value ?? '').trim());
        break;
      }
      case 'joinGuild':
        a.joinGuild?.(id);
        this.renderModal(this.lastState);
        break;
      case 'leaveGuild':
        a.leaveGuild?.();
        this.renderModal(this.lastState);
        break;
      case 'startArena':
        a.startArena?.();
        break;
      case 'switchCharacter':
        a.switchCharacter?.(id);
        break;
      case 'startCreateAdditionalHero':
        this.menuOpen = false;
        this.rootEl?.classList.remove('menu-open');
        a.startCreateAdditionalHero?.();
        break;
      case 'deleteCharacter':
        a.deleteCharacter?.(id || s.char?.id);
        break;
      case 'enhanceItem':
        a.enhanceItem?.(id);
        this.renderModal(this.lastState);
        break;
      case 'toggleMute':
        a.toggleMute?.();
        this.renderModal(this.lastState);
        break;
      case 'toggleQuality':
        a.toggleQuality?.();
        this.renderModal(this.lastState);
        break;
      case 'toggleShake':
        a.toggleShake?.();
        this.renderModal(this.lastState);
        break;
      case 'saveNow':
        a.saveNow?.();
        break;
      case 'shareGame':
        a.shareGame?.();
        break;
      case 'confirmAction':
        a.confirmAction?.(btn.getAttribute('data-key') || '');
        break;
      case 'closeBattleResult':
        a.closeBattleResult?.();
        break;
      default:
        break;
    }
  }

  handleInput(e) {
    const t = e.target;
    if (!t) return;
    if (t.id === 'hero-name-input') {
      this.heroName = String(t.value ?? '');
      if (t.value !== t.value.trimStart()) {
        // не трогаем сам input, только превью
      }
      const namePreview = this.rootEl?.querySelector?.('#hero-name-preview');
      if (namePreview) {
        namePreview.textContent = this.heroName.trim() || 'Безымянный герой';
      }
      const btn = this.rootEl?.querySelector?.('#btn-create-hero-name');
      if (btn && this._creationReady(this.lastState || {})) {
        btn.textContent = this.heroName.trim()
          ? `⚔ Создать: ${this.heroName.trim()}`
          : '⚔ Создать героя';
      }
      return;
    }
    const isEnemyField = (t.getAttribute && (t.getAttribute('data-elvl-range') !== null || t.getAttribute('data-elvl-num') !== null));
    if (isEnemyField && t.value !== '' && Number.isFinite(Number(t.value))) {
      this._syncEnemyLevelDom(clampLevel(t.value, this._currentEnemyLevel()), t);
    }
  }

  handleChange(e) {
    const t = e?.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-elvl-range') !== null || t.getAttribute('data-elvl-num') !== null) {
      const lv = clampLevel(t.value, this._currentEnemyLevel());
      t.value = String(lv);
      this.actions.setEnemyLevel?.(lv);
      this._syncEnemyLevelDom(lv);
    }
  }

  _currentEnemyLevel(state) {
    const s = state || this.lastState || {};
    return clampLevel(s.selectedEnemyLevel ?? s.char?.level ?? 1, s.char?.level || 1);
  }

  _syncEnemyLevelDom(lv, skipEl = null) {
    const lvl = clampLevel(lv, 1);
    const pct = `${((lvl - 1) / 59) * 100}%`;
    const collect = (sel) => {
      const out = [];
      for (const root of [this.rootEl, this.modalEl]) {
        if (root?.querySelectorAll) {
          try { out.push(...root.querySelectorAll(sel)); } catch (_) { /* noop */ }
        }
      }
      if (!out.length && typeof document !== 'undefined' && document.querySelectorAll) {
        try { out.push(...document.querySelectorAll(sel)); } catch (_) { /* noop */ }
      }
      return out;
    };
    collect('[data-elvl-label]').forEach(el => { el.textContent = String(lvl); });
    collect('[data-elvl-full-label]').forEach(el => { el.textContent = `Уровень соперника: ${lvl}`; });
    collect('[data-elvl-range]').forEach(el => {
      if (el !== skipEl) el.value = String(lvl);
      el.style?.setProperty?.('--range-pct', pct);
    });
    collect('[data-elvl-num]').forEach(el => { if (el !== skipEl) el.value = String(lvl); });
    collect('[data-lvl-minus]').forEach(el => { el.disabled = lvl <= 1; el.setAttribute?.('data-level', String(Math.max(1, lvl - 1))); });
    collect('[data-lvl-plus]').forEach(el => { el.disabled = lvl >= 60; el.setAttribute?.('data-level', String(Math.min(60, lvl + 1))); });
    collect('[data-preset-kind]').forEach(btn => {
      const kind = btn.getAttribute('data-preset-kind') || '';
      const target = int(btn.getAttribute('data-level'), lvl);
      const heroLv = int(btn.getAttribute('data-hero-level'), 1);
      const active = kind === 'self' ? lvl === heroLv : (target === lvl && target !== heroLv);
      btn.classList?.toggle('active', active);
    });
  }

  _battleCosts(state) {
    const bc = state?.battleCosts || {};
    const ba = state?.battleApInfo || {};
    const pick = (k, def) => int(bc[k] ?? ba[k]?.cost, def) || def;
    return { mob: pick('mob', 5), elite: pick('elite', 8), boss: pick('boss', 15), pvp: pick('pvp', 10) };
  }

  _battleAp(state, kind) {
    const costs = this._battleCosts(state);
    const cost = costs[kind] || costs.mob || 5;
    const info = state?.battleApInfo?.[kind];
    const ok = typeof info?.ok === 'boolean' ? info.ok : num(state?.char?.ap, 0) >= cost;
    let reason = info && info.reason != null ? String(info.reason) : '';
    if (!ok && !reason) reason = `Недостаточно ОД: нужно ${cost} ОД`;
    return { cost, ok, reason };
  }

  _scaledRawStats(raw, plus) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    const u = Math.max(0, int(plus, 0));
    const mult = 1 + 0.1 * u;
    for (const k of ['atk', 'def', 'hp', 'spell_power']) {
      if (raw[k] !== undefined && raw[k] !== null) out[k] = Math.round(num(raw[k], 0) * mult);
    }
    for (const k of ['crit', 'dodge']) {
      if (raw[k] !== undefined && raw[k] !== null) out[k] = num(raw[k], 0) * (1 + 0.05 * u);
    }
    if (raw.heal !== undefined && raw.heal !== null) out.heal = Math.round(num(raw.heal, 0));
    return out;
  }

  _itemView(state, itemId, rawOverride = null) {
    if (!itemId && !rawOverride) return null;
    const raw = ITEMS[itemId] || rawOverride || null;
    const srcRaw = state?.itemViews && itemId ? state.itemViews[itemId] : null;
    const src = srcRaw && typeof srcRaw === 'object' ? srcRaw : {};

    const baseName = src.baseName || raw?.name || src.name || String(itemId || 'Предмет');
    const plus = Math.max(0, int(src.plus ?? state?.char?.item_upgrades?.[itemId], 0));
    const baseLevel = Math.max(1, int(src.baseLevel ?? raw?.level, 1));
    const level = Math.max(1, int(src.level, baseLevel + plus));
    const slot = src.slot || raw?.slot || 'consumable';
    const grade = src.grade || src.rarity || raw?.grade || raw?.rarity || 'common';
    const gradeName = src.gradeName || GRADE_NAMES[grade] || RARITY_NAMES[grade] || grade;
    const heal = num(src.heal ?? raw?.heal, 0);
    const shield = num(src.shield ?? raw?.shield, 0);
    const apRestore = num(src.ap_restore ?? raw?.ap_restore, 0);
    const value = num(src.value ?? raw?.value, 0);
    const name = src.name || (plus > 0 ? `${baseName} +${plus}` : baseName);

    let statsText = typeof src.statsText === 'string' && src.statsText.trim() ? src.statsText.trim() : '';
    if (!statsText) {
      if (apRestore > 0) statsText = `Восстанавливает +${int(apRestore)} ОД (пьётся вне боя)`;
      else if (slot === 'consumable') {
        const parts = [];
        if (heal > 0) parts.push(`Лечит ${int(heal)} HP`);
        if (shield > 0) parts.push(`Щит +${int(shield)}`);
        statsText = parts.join(', ') || (raw?.desc ? String(raw.desc) : 'Расходный предмет');
      } else {
        const st = this._scaledRawStats(raw || src, plus);
        const parts = [];
        if (num(st.atk, 0)) parts.push(`+${int(st.atk)} АТК`);
        if (num(st.def, 0)) parts.push(`+${int(st.def)} ЗАЩ`);
        if (num(st.hp, 0)) parts.push(`+${int(st.hp)} HP`);
        if (num(st.spell_power, 0)) parts.push(`+${int(st.spell_power)} к заклинаниям`);
        if (num(st.crit, 0)) parts.push(`+${fracPct(st.crit)} крита`);
        if (num(st.dodge, 0)) parts.push(`+${fracPct(st.dodge)} уклонения`);
        statsText = parts.join(', ') || 'Особый предмет';
      }
    }

    const uRaw = src.upgrade && typeof src.upgrade === 'object' ? src.upgrade : {};
    const maxLevel = Math.max(1, int(uRaw.maxLevel, MAX_UPGRADE_LEVEL) || MAX_UPGRADE_LEVEL);
    const upLevel = int(uRaw.level, plus);
    const calcCost = Math.max(8, Math.round((value || 20) * 0.5 * (plus + 1)));
    const uCostNum = Number(uRaw.cost);
    const cost = Number.isFinite(uCostNum) && (uCostNum > 0 || upLevel >= maxLevel) ? Math.max(0, Math.round(uCostNum)) : calcCost;

    let canEnhance, reason;
    if (uRaw.canEnhance === true) {
      canEnhance = true;
      reason = uRaw.reason ? String(uRaw.reason) : '';
    } else if (uRaw.reason && String(uRaw.reason).trim()) {
      canEnhance = false;
      reason = String(uRaw.reason);
    } else {
      const ch = state?.char || {};
      const gold = num(ch.gold, 0);
      const owned = (EQUIP_SLOTS || []).includes(slot)
        && (ch.equipment?.[slot] === itemId || num(ch.inventory?.[itemId], 0) > 0);
      if (upLevel >= maxLevel || plus >= maxLevel) { canEnhance = false; reason = `Достигнут максимум прокачки (+${maxLevel})`; }
      else if (!owned) { canEnhance = false; reason = 'Предмет у вас отсутствует'; }
      else if (gold < cost) { canEnhance = false; reason = 'Недостаточно золота'; }
      else { canEnhance = true; reason = ''; }
    }

    return {
      id: itemId || src.id || raw?.id || '',
      name, baseName,
      icon: src.icon || raw?.icon || SLOT_ICONS[slot] || '🎁',
      slot, grade, gradeName, rarity: grade,
      level, baseLevel, plus,
      value, heal, shield, ap_restore: apRestore,
      statsText, desc: raw?.desc || '',
      upgrade: { level: upLevel, maxLevel, cost, canEnhance, reason },
    };
  }

  _gradeBadgeHtml(v, extraCls = '') {
    if (!v) return '';
    return `<span class="grade-tag rarity-${esc(v.grade)} ${esc(extraCls)}">${esc(v.gradeName)}</span>`;
  }

  _consumableText(v) {
    if (v.ap_restore > 0) return `Восстанавливает +${int(v.ap_restore)} ОД (пьётся вне боя)`;
    const parts = [];
    if (v.heal > 0) parts.push(`Лечит ${int(v.heal)} HP`);
    if (v.shield > 0) parts.push(`Щит +${int(v.shield)}`);
    return parts.join(', ') || 'Расходный предмет';
  }

  _apPotionDrinkButtonHtml(state, cls = 'btn-ap') {
    const ch = state.char || {};
    const count = Math.max(0, int(ch.inventory?.ap_potion, 0));
    if (count <= 0) return '';
    const maxAp = Math.max(1, int(ch.max_ap, 100));
    const fullAp = num(ch.ap, 0) >= maxAp;
    return `<button type="button" class="btn ${cls} btn-ap-quick" data-act="usePotionOut" data-id="ap_potion" ${fullAp ? 'disabled title="Очки действия уже полные"' : 'title="Восстановить 20 ОД за 1 эликсир бодрости"'}>⚡ Выпить эликсир ОД (+20) · ×${count}</button>`;
  }

  _enhanceControlHtml(state, id, v, compact = false) {
    const u = v.upgrade || {};
    const atMax = int(u.level, 0) >= int(u.maxLevel, MAX_UPGRADE_LEVEL);
    const maxPlus = int(u.maxLevel, MAX_UPGRADE_LEVEL);
    const label = atMax ? `Макс. прокачка (+${maxPlus})` : `Прокачать за ${int(u.cost, 0)} 💰`;
    const tip = u.canEnhance ? `+10% к бонусам вещи за уровень (сейчас ${label})` : (u.reason || label);
    let note = '';
    if (!u.canEnhance) {
      if (!(compact && u.reason === 'Предмет у вас отсутствует')) {
        note = `<div class="upgrade-note">${esc(atMax ? `Макс. +${maxPlus}` : (u.reason || 'Недоступно'))}</div>`;
      }
    } else if (!compact) {
      note = '<div class="upgrade-note upgrade-note-dim">+10% к характеристикам вещи за уровень</div>';
    }
    return `<div class="enhance-box"><button type="button" class="btn ${u.canEnhance ? 'btn-primary' : 'btn-ghost'} btn-xs enhance-btn" data-act="enhanceItem" data-id="${esc(id)}" ${u.canEnhance ? '' : 'disabled'} title="${esc(tip)}">${label}</button>${note}</div>`;
  }

  _enemyLevelControlsHtml(state, opts = {}) {
    const lv = this._currentEnemyLevel(state);
    const heroLv = clampLevel(state.char?.level ?? 1, 1);
    const pct = `${((lv - 1) / 59) * 100}%`;
    const presets = [
      { kind: 'self', label: 'Как я', target: heroLv },
      { kind: 'm5', label: '−5', target: Math.max(1, heroLv - 5) },
      { kind: 'p5', label: '+5', target: Math.min(60, heroLv + 5) },
      { kind: 'p10', label: '+10', target: Math.min(60, heroLv + 10) },
    ];
    const chipsHtml = presets.map(p => {
      const active = p.kind === 'self' ? lv === heroLv : (p.target === lv && p.target !== heroLv);
      return `<button type="button" class="lvl-chip ${active ? 'active' : ''}" data-act="setEnemyLevel" data-level="${p.target}" data-preset-kind="${p.kind}" data-hero-level="${heroLv}" title="Установить уровень противника: ${p.target}">${esc(p.label)}</button>`;
    }).join('');

    const numId = opts.inputId || 'enemy-level-input';
    const rangeId = opts.inputId ? `${opts.inputId}-range` : 'enemy-level-range';

    return `
      <div class="trial-stepper">
        <button type="button" class="btn btn-ghost step-btn" data-act="setEnemyLevel" data-level="${Math.max(1, lv - 1)}" data-lvl-minus ${lv <= 1 ? 'disabled' : ''} aria-label="Уменьшить уровень противника" title="Уменьшить на 1">−</button>
        <input type="number" id="${esc(numId)}" class="enemy-lvl-input" data-elvl-num min="1" max="60" step="1" inputmode="numeric" value="${lv}" aria-label="Уровень противника" title="Введи уровень противника (1–60)" />
        <button type="button" class="btn btn-ghost step-btn" data-act="setEnemyLevel" data-level="${Math.min(60, lv + 1)}" data-lvl-plus ${lv >= 60 ? 'disabled' : ''} aria-label="Увеличить уровень противника" title="Увеличить на 1">+</button>
        <span class="trial-stepper-hint">Уровень <b><span data-elvl-label>${lv}</span></b> из 60</span>
      </div>
      <div class="lvl-presets">${chipsHtml}</div>
      <input type="range" id="${esc(rangeId)}" class="enemy-lvl-range" data-elvl-range min="1" max="60" step="1" value="${lv}" style="--range-pct:${pct}" aria-label="Ползунок уровня противника" />`;
  }

  handleKeyDown(e) {
    if (!e || e.defaultPrevented) return;
    const s = this.lastState || {};
    if (s.screen !== 'battle' || s.modal || s.busy) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const n = Number(e.key);
    if (!Number.isInteger(n) || n < 1 || n > 9) return;
    const list = Array.isArray(s.combatActions) ? s.combatActions : [];
    const act = list[n - 1];
    if (act && act.enabled !== false && s.battle?.status === 'active') {
      this.actions.combatAction?.(act);
      e.preventDefault?.();
    }
  }

  // ---------------- Чистая генерация HTML ----------------

  buildScreenHtml(state) {
    const s = state || {};
    const screen = s.screen || (s.char ? 'map' : 'create');
    if (screen === 'create') return this._buildCreateHtml(s);
    if (screen === 'battle') return this._topbarHtml(s) + this._buildBattleHtml(s);
    return this._topbarHtml(s) + this._buildMapHtml(s) + this._bottomNavHtml(s);
  }

  buildModalHtml(state) {
    const s = state || {};
    const m = s.modal;
    if (!m || !KNOWN_MODALS.includes(m)) return '';
    let body = '';
    switch (m) {
      case 'character': body = this._modalCharacter(s); break;
      case 'roster': body = this._modalRoster(s); break;
      case 'inventory':
      case 'battleBag': body = this._modalInventory(s); break;
      case 'talents': body = this._modalTalents(s); break;
      case 'quests': body = this._modalQuests(s); break;
      case 'shop': body = this._modalShop(s); break;
      case 'guild': body = this._modalGuild(s); break;
      case 'arena': body = this._modalArena(s); break;
      case 'settings': body = this._modalSettings(s); break;
      case 'help': body = this._modalHelp(s); break;
      case 'confirm': body = this._modalConfirm(s); break;
      case 'battleResult': body = this._modalBattleResult(s); break;
      default: return '';
    }
    const wideCls = ['talents', 'help', 'inventory', 'shop', 'roster'].includes(m) ? ' modal-wide' : '';
    const charCls = m === 'character' ? ' modal-right-dock' : (m === 'roster' ? ' roster-modal' : '');
    let subtitle = '';
    if (m === 'character' && s.char) {
      subtitle = `<div class="modal-subtitle">${esc(s.char.name || 'Герой')} · Уровень ${int(s.char.level, 1)}</div>`;
    } else if (m === 'roster') {
      const maxR = Math.max(1, int(s.rosterInfo?.max, MAX_ROSTER_SIZE) || MAX_ROSTER_SIZE);
      const listLen = Array.isArray(s.rosterInfo?.list) ? s.rosterInfo.list.length : (s.char ? 1 : 0);
      const cntR = Math.max(0, int(s.rosterInfo?.count, listLen));
      subtitle = `<div class="modal-subtitle">Героев на аккаунте: ${cntR} / ${maxR}</div>`;
    }
    const title = m === 'battleResult' ? '<div class="result-eyebrow">Итоги сражения</div>' : `<h2 class="modal-title">${esc(MODAL_TITLES[m] || '')}</h2>`;
    const bodyCls = m === 'roster' ? 'modal-body modal-body-roster' : 'modal-body';
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true">
        <div class="modal-window panel${wideCls}${charCls}">
          <div class="modal-header">
            <div>${title}${subtitle}</div>
            <button type="button" class="modal-close btn-ghost" data-act="closeModal" aria-label="Закрыть" title="Закрыть">×</button>
          </div>
          <div class="${bodyCls}">${body}</div>
        </div>
      </div>`;
  }

  // ================= ВЕРХНИЙ СТАТУС-БАР =================

  _topbarHtml(state) {
    const ch = state.char || {};
    const stats = state.stats || {};
    const level = int(ch.level, 1);
    const hp = int(ch.hp, 0);
    const maxHp = int(stats.hp ?? ch.hp, 1);
    const xp = int(ch.xp, 0);
    const nextXp = int(xpForLevel(level + 1), Math.max(1, xp));
    // Если xp — прогресс внутри текущего уровня, либо суммарный — аккуратно показываем долю
    const prevXp = level > 1 ? int(xpForLevel(level), 0) : 0;
    const curIntoLevel = Math.max(0, Math.min(nextXp - prevXp || nextXp, xp - (xp >= nextXp ? prevXp : 0)));
    const xpNeed = Math.max(1, (nextXp - prevXp) > 0 ? nextXp - prevXp : nextXp);
    const xpShow = nextXp > 0 && xp <= nextXp && prevXp === 0 ? xp : curIntoLevel;
    const ap = int(ch.ap, 0);
    const maxAp = int(ch.max_ap, 100);
    const gold = int(ch.gold, 0);
    const regionName = REGIONS[ch.region_id]?.name || REGIONS[state.regionInfo?.id]?.name || 'Путешествие';
    const pLabel = state.platform?.label || this.platform?.label || 'Браузер';

    return `
      <header class="topbar panel">
        <div class="tb-main">
          <div class="tb-name-box">
            <span class="tb-level">Ур. ${level}</span>
            <span class="tb-name">${esc(ch.name || 'Герой')}</span>
          </div>
          <div class="tb-chips">
            <span class="chip chip-hp" title="Здоровье">❤️ <b id="tb-hp-text">${hp} / ${maxHp}</b>
              <span class="mini-bar"><span class="mini-fill hp-fill" id="tb-hp-fill" style="width:${pctStr(hp, maxHp)}"></span></span>
            </span>
            <span class="chip chip-ap" title="Очки действия (ОД) — тратятся на переходы и бои">⚡ <b id="tb-ap">${ap}</b><span class="muted-sm">/${maxAp}</span></span>
            <span class="chip chip-gold" title="Золото">💰 <b id="tb-gold">${gold}</b></span>
          </div>
        </div>
        <div class="tb-sub">
          <span class="tb-xp" title="Опыт до следующего уровня">XP ${xpShow}/${xpNeed}
            <span class="mini-bar xp-bar"><span class="mini-fill xp-fill" style="width:${pctStr(xpShow, xpNeed)}"></span></span>
          </span>
          <span class="tb-region">📍 ${esc(regionName)}</span>
          <span class="tb-platform">${esc(pLabel)}</span>
        </div>
      </header>`;
  }

  // ================= МАСТЕР СОЗДАНИЯ ГЕРОЯ =================

  _effectiveSchools(race, sub) {
    if (!race) return [];
    if (sub && Array.isArray(sub.allowed_mage_schools)) return sub.allowed_mage_schools;
    return Array.isArray(race.allowed_mage_schools) ? race.allowed_mage_schools : [];
  }

  _canGoStep(s, n) {
    const c = s.creation || {};
    if (n <= 1) return true;
    if (!c.raceId || !RACES[c.raceId]) return false;
    if (n === 2) return true;
    if (!c.subraceId) return false;
    if (n === 3) return true;
    if (!c.classId) return false;
    if (n === 4) return c.classId === 'mage';
    if (n === 5) return true;
    return false;
  }

  _creationReady(s) {
    const c = s?.creation || {};
    if (!c.raceId || !c.subraceId || !c.classId) return false;
    const school = c.classId === 'mage' ? (c.school || null) : null;
    if (c.classId === 'mage' && !school) return false;
    try {
      const errs = validateCharacter(c.raceId, c.subraceId, c.classId, school);
      return Array.isArray(errs) ? errs.length === 0 : true;
    } catch (_) {
      return true;
    }
  }

  _buildCreateHtml(state) {
    const c = state?.creation || {};
    const race = c.raceId ? RACES[c.raceId] : null;
    const sub = race?.subraces?.find(sr => sr.id === c.subraceId) || null;
    let step = int(this.openStep, 1);
    if (step === 4 && c.classId !== 'mage') step = 5;
    if (step > 1 && !race) step = 1;
    this.openStep = step;

    const steps = [
      { n: 1, short: 'Раса' },
      { n: 2, short: 'Подраса' },
      { n: 3, short: 'Класс' },
      ...(c.classId === 'mage' ? [{ n: 4, short: 'Школа' }] : []),
      { n: 5, short: 'Герой' },
    ];
    const stageTitles = {
      1: ['Выбери расу', 'Каждая раса обладает уникальным талантом и своим характером'],
      2: ['Выбери подрасу', sub ? sub.name : (race ? `Наследие народа: ${race.name}` : 'Происхождение определяет бонус и доступные пути')],
      3: ['Выбери класс', race && sub ? `Кем станет ${sub.name.toLowerCase()}? Некоторые пути закрыты законами мира` : 'Путь воина, мага, разбойника, охотника или шамана'],
      4: ['Выбери школу магии', sub ? `Для подрасы «${sub.name}» доступны эти школы магии` : 'Школа определяет заклинания ветки A'],
      5: ['Имя и старт', 'Твой герой готов вступить в Эпоху Разломов'],
    };
    const [title, subtitle] = stageTitles[step] || stageTitles[1];

    const clsObj = c.classId ? CLASSES[c.classId] : null;
    const heroSub = race
      ? [race.name, sub?.name, clsObj ? `${clsObj.icon || CLASS_FALLBACK[c.classId]?.icon || ''} ${clsObj.name}` : '']
        .filter(Boolean).join(' · ')
      : 'Фигура героя уже видна на подиуме — выбор мгновенно меняет внешность';

    const stepsHtml = steps.map((st, idx) => {
      const done = st.n < step || (st.n < 5 && this._canGoStep(state, st.n + 1) && st.n !== step);
      const active = st.n === step;
      const can = this._canGoStep(state, st.n);
      const posNum = idx + 1;
      return `<button type="button" class="wiz-step ${active ? 'active' : ''} ${done ? 'done' : ''}" data-act="gotoStep" data-step="${st.n}" ${!can ? 'disabled' : ''} title="${esc(st.short)}">
        <span class="wiz-step-num">${active ? posNum : (done ? '✓' : posNum)}</span><span class="wiz-step-label">${esc(st.short)}</span>
      </button>`;
    }).join('');

    let bodyHtml = '';
    if (step === 1) bodyHtml = this._wizRacesHtml(state);
    else if (step === 2) bodyHtml = this._wizSubracesHtml(race);
    else if (step === 3) bodyHtml = this._wizClassesHtml(state, race, sub);
    else if (step === 4) bodyHtml = this._wizSchoolsHtml(race, sub);
    else bodyHtml = this._wizNameHtml(state, race, sub, clsObj);

    const backBtn = step > 1
      ? `<button type="button" class="btn btn-ghost wiz-back" data-act="stepBack">← Назад</button>`
      : `<span class="wiz-brand">⚔ Эпоха Разломов</span>`;

    const footerBtn = step === 5 ? `
      <div class="create-footer">
        <button type="button" class="btn btn-primary btn-create-big" id="btn-create-hero-name" data-act="createHero" ${this._creationReady(state) ? '' : 'disabled title="Сначала выбери расу, подрасу, класс и школу магии"'}>
          ⚔ Создать героя
        </button>
        ${!this._creationReady(state) ? '<div class="warn-note center">Нужно выбрать расу, подрасу, класс и школу магии</div>' : ''}
      </div>` : '';

    return `
      <div class="create-wrap">
        <div class="create-stage-badge panel-soft">
          <div class="stage-eyebrow">${step === 5 ? esc(race ? race.name : 'Новый герой') : `Шаг ${steps.findIndex(x => x.n === step) + 1} из ${steps.length}`}</div>
          <div class="stage-title" id="stage-title">${step === 5 ? '<span id="hero-name-preview">' + esc(this.heroName.trim() || 'Имя твоего героя') + '</span>' : esc(title)}</div>
          <div class="stage-sub">${step === 5 ? esc(heroSub) : esc(subtitle)}</div>
        </div>

        <section class="create-panel panel">
          <div class="create-top">
            <div class="wiz-nav">${backBtn}</div>
            <div class="wiz-steps">${stepsHtml}</div>
          </div>
          <div class="create-summary-line">${esc(title)}</div>
          <div class="create-body scroll-y">${int(state.rosterInfo?.count, 0) > 0 ? `<div class="hint-banner roster-create-note"><div>👥 На аккаунте уже героев: <b>${Math.max(0, int(state.rosterInfo?.count, 0))} из ${Math.max(1, int(state.rosterInfo?.max, MAX_ROSTER_SIZE) || MAX_ROSTER_SIZE)}</b>. Новый герой добавится к ним — текущие сохранятся.</div><button type="button" class="btn btn-ghost btn-xs" data-act="openModal" data-id="roster">Открыть список героев</button></div>` : ''}${bodyHtml}</div>
          ${footerBtn}
        </section>
      </div>`;
  }

  _wizRacesHtml(state) {
    const selId = state?.creation?.raceId;
    const list = Object.values(RACES || {}).filter(Boolean);
    return `<div class="choice-list">${list.map(r => {
      const sel = selId === r.id;
      const icon = r.icon || RACE_FALLBACK_ICONS[r.id] || '🛡️';
      const schools = Array.isArray(r.allowed_mage_schools) ? r.allowed_mage_schools : [];
      const tags = [];
      tags.push(r.has_mages ? `<span class="tag tag-good">Маги: ${schools.length}</span>` : '<span class="tag tag-dim">Без магов</span>');
      return `
        <button type="button" class="choice-card ${sel ? 'selected' : ''}" data-act="selectRace" data-id="${esc(r.id)}">
          <div class="choice-icon">${esc(icon)}</div>
          <div class="choice-main">
            <div class="choice-title">${esc(r.name || r.id)}</div>
            ${r.desc ? `<div class="choice-desc">${esc(r.desc)}</div>` : ''}
            <div class="choice-bonus">✦ <b>${esc(r.racial_bonus?.name || 'Талант')}</b>: ${esc(r.racial_bonus?.desc || '')}</div>
            <div class="tag-row">${tags.join('')}</div>
          </div>
          <div class="choice-arrow">${sel ? '✓' : '›'}</div>
        </button>`;
    }).join('')}</div>`;
  }

  _wizSubracesHtml(race) {
    if (!race) return '<div class="empty-state">Сначала выбери расу.</div>';
    const subs = Array.isArray(race.subraces) ? race.subraces : [];
    return `<div class="choice-list">${subs.map(sr => {
      const schools = Array.isArray(sr.allowed_mage_schools) ? sr.allowed_mage_schools : (race.allowed_mage_schools || []);
      const blocked = Array.isArray(sr.blocked_classes) ? sr.blocked_classes : [];
      const tags = [];
      if (!race.has_mages || schools.length === 0) tags.push('<span class="tag tag-dim">Магия недоступна</span>');
      else tags.push(`<span class="tag tag-magic">Школы: ${schools.map(s => esc(SCHOOL_NAMES[s] || s)).join(', ')}</span>`);
      for (const bc of blocked) {
        tags.push(`<span class="tag tag-warn">Нет класса: ${esc(CLASSES[bc]?.name || bc)}</span>`);
      }
      if (!blocked.includes('shaman')) {
        // мягкая подсказка о шамане показывается на шаге класса
      }
      return `
        <button type="button" class="choice-card" data-act="selectSubrace" data-id="${esc(sr.id)}">
          <div class="choice-icon">🎖️</div>
          <div class="choice-main">
            <div class="choice-title">${esc(sr.name || sr.id)}</div>
            <div class="choice-bonus">✦ <b>${esc(sr.bonus?.name || 'Бонус')}</b>: ${esc(sr.bonus?.desc || '')}</div>
            <div class="tag-row">${tags.join('')}</div>
          </div>
          <div class="choice-arrow">›</div>
        </button>`;
    }).join('')}</div>`;
  }

  _wizClassesHtml(state, race, sub) {
    const selId = state?.creation?.classId;
    if (!race || !sub) return '<div class="empty-state">Сначала выбери расу и подрасу.</div>';
    const schoolCandidate = (this._effectiveSchools(race, sub)[0]) || null;
    const cards = Object.values(CLASSES || {}).filter(Boolean).map(cls => {
      const id = cls.id;
      let errors = [];
      try { errors = validateCharacter(race.id, sub.id, id, id === 'mage' ? schoolCandidate : null) || []; } catch (_) { errors = []; }
      const ok = errors.length === 0;
      const fb = CLASS_FALLBACK[id] || {};
      const branches = [cls.A?.name, id === 'mage' ? `Магия школы` : cls.B?.name].filter(Boolean).join(' · ');
      const reason = ok ? '' : (errors[0] || 'Недоступно этой подрасе');
      return `
        <button type="button" class="choice-card class-card ${ok ? '' : 'locked'} ${selId === id ? 'selected' : ''}" data-act="selectClass" data-id="${esc(id)}" ${ok ? '' : 'disabled'} title="${esc(ok ? (cls.roleDesc || fb.role || '') : reason)}">
          <div class="choice-icon">${esc(cls.icon || fb.icon || '⚔️')}</div>
          <div class="choice-main">
            <div class="choice-title">${esc(cls.name || id)}</div>
            <div class="choice-desc">${esc(cls.roleDesc || fb.role || fb.desc || '')}</div>
            ${branches ? `<div class="choice-muted">Ветки: ${esc(branches)}</div>` : ''}
            ${!ok ? `<div class="lock-reason">🔒 ${esc(reason)}</div>` : ''}
          </div>
          <div class="choice-arrow">${ok ? '›' : ''}</div>
        </button>`;
    });
    return `<div class="hint-banner">Доступные классы подсвечены. Закрытые пути видны вместе с причиной — мир живёт по своим законам.</div>
      <div class="choice-list">${cards.join('')}</div>`;
  }

  _wizSchoolsHtml(race, sub) {
    const allowed = this._effectiveSchools(race, sub);
    if (!allowed.length) {
      return '<div class="empty-state">Этой подрасе не доступна магия. Вернись назад и выбери другой класс.</div>';
    }
    const cards = allowed.map(sid => {
      const st = SCHOOL_STYLE[sid] || { color: '#60a5fa', glow: 'rgba(96,165,250,.2)', icon: '✨', desc: '' };
      const name = SCHOOL_NAMES?.[sid] || sid;
      const branch = MAGE_SCHOOL_BRANCHES?.[sid];
      const actives = (branch?.talents || []).filter(t => t?.kind === 'active').slice(0, 3);
      return `
        <button type="button" class="school-card" data-act="selectSchool" data-id="${esc(sid)}" style="--school-color:${esc(st.color)}; --school-glow:${esc(st.glow)}">
          <div class="school-head">
            <span class="school-icon">${esc(st.icon)}</span>
            <span class="school-name">${esc(name)}</span>
            <span class="school-arrow">›</span>
          </div>
          <div class="school-desc">${esc(st.desc)}</div>
          ${actives.length ? `<div class="school-spells"><span class="muted-sm">Заклинания ветки A:</span><ul>${actives.map(t => `<li><b>${esc(t.name)}</b> — ${esc(t.desc || '')}</li>`).join('')}</ul></div>` : ''}
        </button>`;
    });
    return `<div class="choice-list school-list">${cards.join('')}</div>`;
  }

  _wizNameHtml(state, race, sub, cls) {
    const c = state?.creation || {};
    const val = this.heroName || c.name || '';
    const school = c.classId === 'mage' && c.school ? SCHOOL_NAMES[c.school] : null;
    const branches = [];
    try {
      const dummy = {
        class_id: c.classId, mage_school: c.school, subrace_id: c.subraceId, learnedTalents: [],
      };
      getBranchesInfo(dummy)?.forEach(info => { if (info?.branch?.name) branches.push(info.branch.name); });
    } catch (_) { /* noop */ }

    return `
      <div class="hero-summary-card panel-soft">
        <div class="hsc-title">Карточка будущего героя</div>
        <div class="hsc-row"><span>Раса</span><b>${esc(race?.name || '—')} ${race?.icon ? esc(race.icon) : ''}</b></div>
        <div class="hsc-row"><span>Подраса</span><b>${esc(sub?.name || '—')}</b></div>
        <div class="hsc-row"><span>Класс</span><b>${esc(cls?.name || '—')} ${cls?.icon ? esc(cls.icon) : ''}</b></div>
        ${school ? `<div class="hsc-row"><span>Школа магии</span><b style="color:${esc(SCHOOL_STYLE[c.school]?.color || '#e5c36b')}">${esc(school)}</b></div>` : ''}
        ${branches.length ? `<div class="hsc-branches">Ветки талантов: ${esc(branches.join(' · '))}</div>` : ''}
        ${race?.racial_bonus ? `<div class="hsc-perk">✦ ${esc(race.racial_bonus.name)}: ${esc(race.racial_bonus.desc)}</div>` : ''}
        ${sub?.bonus ? `<div class="hsc-perk">✦ ${esc(sub.bonus.name)}: ${esc(sub.bonus.desc)}</div>` : ''}
        <button type="button" class="btn btn-ghost btn-sm change-race-btn" data-act="changeRace">↺ Сменить расу</button>
      </div>
      <label class="field-label" for="hero-name-input">Имя героя</label>
      <input type="text" id="hero-name-input" class="text-input hero-name-input" maxlength="24" placeholder="Введи имя героя…" value="${esc(val)}" autocomplete="off" spellcheck="false" />
      <div class="field-hint">До 24 символов. Если оставить пустым — герой получит достойное имя по судьбе.</div>`;
  }

  // ================= ЭКРАН КАРТЫ =================

  _mapData(state) {
    const ch = state.char || {};
    const curId = ch.region_id || 'plains';
    const selId = state.selectedRegionId || state.regionInfo?.id || curId;
    const data = REGIONS[selId] || state.regionInfo?.data || {};
    const info = state.regionInfo || {};
    const isCurrent = typeof info.isCurrent === 'boolean' ? info.isCurrent : selId === curId;
    const apCost = int(info.travelCost ?? data.ap_cost, 0);
    let canTravel = info.canTravel;
    let travelReason = info.travelReason || '';
    if (typeof canTravel !== 'boolean') {
      canTravel = !isCurrent && num(ch.ap, 0) >= apCost;
      if (isCurrent) travelReason = 'Вы уже здесь';
      else if (!canTravel) travelReason = `Нужно ${apCost} ОД (у вас ${int(ch.ap, 0)})`;
    }
    return { curId, selId, data, info, isCurrent, apCost, canTravel, travelReason };
  }

  _regionTypeLabel(id, d) {
    if (id === 'town' || d?.safe) return 'Безопасный город';
    if (id === 'citadel') return 'Цитадель боссов';
    if (id === 'rift') return 'Зачарованный разлом';
    return 'Дикие земли';
  }

  _buildMapHtml(state) {
    const { curId, selId, data, isCurrent, apCost, canTravel, travelReason } = this._mapData(state);
    const curRegion = REGIONS[curId] || {};
    const neighbors = Array.isArray(curRegion.neighbors) ? curRegion.neighbors : [];
    const enemyLv = this._currentEnemyLevel(state);

    // Мини-карта (узлы и связи)
    const ids = KNOWN_REGION_IDS.filter(id => REGIONS[id]);
    Object.keys(REGIONS || {}).forEach(id => { if (!ids.includes(id)) ids.push(id); });
    const posOf = (id) => {
      const p = REGION_POS?.[id] || FALLBACK_REGION_POS[id] || { x: 50, y: 50 };
      return { x: num(p.x, 50), y: num(p.y, 50) };
    };
    const lines = [];
    ids.forEach(id => {
      const nb = Array.isArray(REGIONS[id]?.neighbors) ? REGIONS[id].neighbors : [];
      nb.forEach(nid => {
        if (String(id) < String(nid) && REGIONS[nid]) {
          const a = posOf(id), b = posOf(nid);
          const hi = id === curId || nid === curId;
          lines.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="mm-line ${hi ? 'near' : ''}" vector-effect="non-scaling-stroke" />`);
        }
      });
    });
    const nodes = ids.map(id => {
      const p = posOf(id);
      const r = REGIONS[id];
      const isCur = id === curId;
      const isSel = id === selId;
      const isNei = neighbors.includes(id);
      const cost = int(r.ap_cost, 0);
      const reachable = isNei && num(state.char?.ap, 0) >= cost;
      const cls = [isCur ? 'mm-current' : '', isSel ? 'mm-selected' : '', isNei ? 'mm-neighbor' : '', !isCur && !isNei ? 'mm-far' : '', isNei && !reachable ? 'mm-noap' : ''].filter(Boolean).join(' ');
      const shortMap = { town: 'Столица', plains: 'Равнины', forest: 'Лес', mountains: 'Горы', swamp: 'Болота', rift: 'Разлом', citadel: 'Цитадель' };
      const shortName = shortMap[id] || String(r.name || id).split(' ').slice(-1)[0];
      const tip = `${r.name}: ${isCur ? 'вы здесь' : `переход ${cost} ОД`}`;
      return `<button type="button" class="mm-node ${cls}" data-act="selectRegion" data-id="${esc(id)}" style="left:${p.x}%; top:${p.y}%" title="${esc(tip)}">
        <span class="mm-dot">${isCur ? '★' : (r.safe ? '🏰' : (r.bosses?.length || id === 'citadel' || id === 'rift' ? '💀' : '◆'))}</span>
        <span class="mm-label">${esc(shortName)}</span>
        ${!isCur && isNei ? `<span class="mm-cost">${cost}⚡</span>` : ''}
      </button>`;
    }).join('');

    const regionPills = ids.map(id => {
      const r = REGIONS[id];
      return `<button type="button" class="region-pill ${id === selId ? 'selected' : ''} ${id === curId ? 'current' : ''}" data-act="selectRegion" data-id="${esc(id)}">
        ${id === curId ? '📍' : (r.safe ? '🏰' : '⛰️')} ${esc(r.name || id)}
      </button>`;
    }).join('');

    const neiButtons = neighbors.map(nid => {
      const nr = REGIONS[nid];
      if (!nr) return '';
      const cost = int(nr.ap_cost, 0);
      const enough = num(state.char?.ap, 0) >= cost;
      return `<button type="button" class="btn btn-ghost btn-nei ${enough ? '' : 'dim-btn'}" data-act="travel" data-id="${esc(nid)}" ${enough ? '' : `disabled title="Нужно ${cost} ОД"`}>
        Идти: ${esc(nr.name)} <span class="ap-tag">⚡${cost}</span>
      </button>`;
    }).join('');

    const enemyIds = Array.isArray(data.enemies) ? data.enemies.filter(Boolean) : [];
    const bossIds = Array.isArray(data.bosses) ? data.bosses.filter(Boolean) : (data.boss ? [data.boss] : []);
    const enemyBadges = enemyIds.map(eid => `<span class="chip chip-enemy">${esc(ENEMY_NAMES[eid] || 'Враг Хаоса')}</span>`).join('');

    const mobAp = this._battleAp(state, 'mob');
    const eliteAp = this._battleAp(state, 'elite');
    const bossAp = this._battleAp(state, 'boss');

    const bossListHtml = bossIds.length ? `<div class="boss-block">
        <div class="muted-sm boss-caption">Владыки этого места · стоимость боя:</div>
        <div class="boss-row">${bossIds.map(bid => {
          const bname = BOSS_NAMES[bid] || 'Владыка Хаоса';
          const disabled = !(isCurrent && !state.busy && bossAp.ok);
          const tip = !isCurrent ? 'Нужно находиться в этом регионе' : (!bossAp.ok ? bossAp.reason : 'Сразиться с владыкой Хаоса');
          return `<button type="button" class="btn btn-boss" data-act="startFight" data-kind="boss" data-target-id="${esc(bid)}" ${disabled ? 'disabled' : ''} title="${esc(tip)}">👑 ${esc(bname)} <span class="boss-cost">· ${bossAp.cost} ОД</span></button>`;
        }).join('')}</div>
      </div>` : '';

    let travelBtn = '';
    if (!isCurrent) {
      travelBtn = `<button type="button" class="btn btn-primary region-travel-btn" data-act="travel" data-id="${esc(selId)}" ${canTravel && !state.busy ? '' : 'disabled'}>
        🧭 Идти сюда (${apCost} ОД)
      </button>${!canTravel && travelReason ? `<div class="reason-note">${esc(travelReason)}</div>` : ''}`;
    } else {
      travelBtn = '';
    }

    const isSafe = !!(data.safe || selId === 'town');
    const canFightBase = !!(isCurrent && !isSafe && enemyIds.length && !state.busy);
    const mobOk = canFightBase && mobAp.ok;
    const eliteOk = canFightBase && eliteAp.ok;
    const mobTip = !isCurrent ? 'Чтобы охотиться, нужно находиться в этом регионе'
      : (isSafe ? 'В безопасном городе нет врагов' : (!mobAp.ok ? mobAp.reason : 'Обычный бой с врагом Хаоса'));
    const eliteTip = !isCurrent ? 'Чтобы сразиться с элитой, прибудьте в регион'
      : (isSafe ? 'В безопасном городе нет элиты' : (!eliteAp.ok ? eliteAp.reason : 'Бой с сильным противником — больше наград'));

    const fightBtn = `<button type="button" class="btn btn-danger-ish" data-act="startFight" data-kind="mob" data-target-id="" ${mobOk ? '' : 'disabled'} title="${esc(mobTip)}">⚔ Охотиться <span class="cost-ap">· ${mobAp.cost} ОД</span></button>`;
    const eliteBtn = `<button type="button" class="btn btn-elite" data-act="startFight" data-kind="elite" data-target-id="" ${eliteOk ? '' : 'disabled'} title="${esc(eliteTip)}">💀 Элита Хаоса <span class="cost-ap">· ${eliteAp.cost} ОД</span></button>`;

    const apReasons = [];
    if (isCurrent && !isSafe && !state.busy) {
      if (!mobAp.ok && mobAp.reason) apReasons.push(mobAp.reason);
      if (!eliteAp.ok && eliteAp.reason && !apReasons.includes(eliteAp.reason)) apReasons.push(eliteAp.reason);
      if (bossIds.length && !bossAp.ok && bossAp.reason && !apReasons.includes(bossAp.reason)) apReasons.push(bossAp.reason);
    }
    const apReasonsHtml = apReasons.length ? `<div class="fight-reasons">${apReasons.map(r => `<div>${esc(r)}</div>`).join('')}</div>` : '';

    const campLabel = isSafe || data.rest_free ? '🏕 Отдых (бесплатно)' : '🏕 Привал (15 ОД)';
    const shopBtn = (data.shop || isSafe || data.shop === true)
      ? `<button type="button" class="btn btn-ghost" data-act="openModal" data-id="shop">🛒 Магазин</button>` : '';

    const potionQuickBtn = this._apPotionDrinkButtonHtml(state);

    return `
      <aside class="minimap-panel panel">
        <button type="button" class="minimap-header" data-act="toggleMapExpand" title="Открыть или свернуть мини-карту мира">
          <span class="mm-title">🗺 Карта мира</span>
          <span class="mm-toggle-label">▾</span>
        </button>
        <div class="mm-map-box">
          <svg class="mm-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${lines.join('')}</svg>
          ${nodes}
        </div>
        <div class="mm-legend"><span class="dot-cur">★</span> Вы здесь · цифра — цена перехода в ОД</div>
      </aside>

      <section class="region-card panel">
        <div class="region-card-head">
          <div>
            <div class="region-kicker">${esc(this._regionTypeLabel(selId, data))}${isCurrent ? ' · Текущий регион' : ''}</div>
            <h2 class="region-name">${esc(data.name || 'Регион')}</h2>
          </div>
          <button type="button" class="btn btn-ghost btn-sm reg-map-btn" data-act="toggleMapExpand" title="Показать мини-карту мира">🗺</button>
        </div>
        <div class="region-pills scroll-x">${regionPills}</div>
        ${!isCurrent ? travelBtn : ''}
        ${isCurrent && isSafe ? `<div class="here-badge here-badge-safe">🏰 Безопасный город — переходите в дикие земли для охоты</div>` : ''}
        ${data.desc ? `<p class="region-desc">${esc(data.desc)}</p>` : ''}
        ${enemyBadges ? `<div class="enemy-chips"><span class="muted-sm">Враги:</span> ${enemyBadges}</div>` : ''}

        <div class="region-actions">
          <div class="trial-box">
            <div class="trial-head">
              <span class="trial-title">⚔ Испытание врага</span>
              <span class="trial-lvl-badge">Ур. <span data-elvl-label>${enemyLv}</span></span>
            </div>
            ${this._enemyLevelControlsHtml(state)}
            ${isCurrent && !isSafe ? `<div class="fight-grid">${fightBtn}${eliteBtn}</div>${apReasonsHtml}` : ''}
            <div class="trial-legend">
              <div>Слабее на 5+ ур.: без опыта · сильнее на 5+: XP +10–20%</div>
              <div>При победе шанс зелья ОД ⚡ (эликсир +20 ОД)</div>
            </div>
          </div>

          ${bossListHtml}
          ${potionQuickBtn ? `<div class="quick-potion-wrap">${potionQuickBtn}</div>` : ''}
          ${isCurrent ? `<div class="camp-row">${shopBtn}<button type="button" class="btn btn-ghost" data-act="rest">${esc(campLabel)}</button></div>` : ''}
          ${neiButtons ? `<div class="nei-wrap"><div class="nei-caption">Переход к соседям из текущего региона:</div><div class="nei-list scroll-x">${neiButtons}</div></div>` : ''}
        </div>
      </section>

      <div class="map-tip">💡 Нажми на регион на мини-карте или в списке, чтобы узнать о нём, затем — «Идти сюда». ОД тратятся на переходы и бои.</div>

      <div class="quick-menu panel" role="menu">
        <button type="button" data-act="menuModal" data-id="roster"><span>👥</span> Мои герои</button>
        <button type="button" data-act="menuModal" data-id="character"><span>👤</span> Анкета героя</button>
        <button type="button" data-act="menuModal" data-id="guild"><span>🤝</span> Содружество</button>
        <button type="button" data-act="menuModal" data-id="arena"><span>⚔️</span> Арена</button>
        <button type="button" data-act="menuModal" data-id="shop"><span>🛒</span> Магазин</button>
        <button type="button" data-act="menuModal" data-id="settings"><span>⚙️</span> Настройки</button>
        <button type="button" data-act="menuModal" data-id="help"><span>📖</span> Справка</button>
      </div>
    `;
  }

  _bottomNavHtml(state) {
    const ch = state.char || {};
    const tp = Math.max(0, int(ch.talent_points, 0));
    const quests = Array.isArray(state.quests) ? state.quests : [];
    const claimable = quests.filter(q => q && q.claimable && !q.claimed).length;
    const rosterCount = Math.max(0, int(state.rosterInfo?.count, state.char ? 1 : 0));
    const btn = (id, icon, label, badge = 0, cls = '', badgeStatic = false) => `
      <button type="button" class="nav-btn ${cls}" data-act="openModal" data-id="${esc(id)}" title="${esc(label)}">
        <span class="nav-ico">${icon}${badge > 0 ? `<span class="badge nav-badge ${!badgeStatic && id === 'talents' ? 'badge-pulse' : ''}">${badge}</span>` : ''}</span>
        <span class="nav-label">${esc(label)}</span>
      </button>`;
    return `
      <nav class="bottom-nav panel">
        ${btn('roster', '👥', 'Герои', rosterCount, '', true)}
        ${btn('character', '👤', 'Анкета', 0, 'nav-wide-only')}
        ${btn('talents', '✨', 'Таланты', tp)}
        ${btn('inventory', '🎒', 'Сумка')}
        ${btn('quests', '📜', 'Задания', claimable)}
        ${btn('guild', '🤝', 'Содружество', 0, 'nav-wide-only')}
        ${btn('arena', '⚔️', 'Арена', 0, 'nav-wide-only')}
        ${btn('help', '📖', 'Справка', 0, 'nav-wide-only')}
        ${btn('settings', '⚙️', 'Настройки', 0, 'nav-wide-only')}
        <button type="button" class="nav-btn nav-menu-btn" data-act="toggleMenu" title="Меню">
          <span class="nav-ico">☰</span><span class="nav-label">Меню</span>
        </button>
      </nav>`;
  }

  // ================= ЭКРАН БОЯ =================

  _tierLabel(tier) {
    return { boss: 'Босс Хаоса', elite: 'Элита Хаоса', pvp: 'Дуэль героев', rare: 'Слуга Хаоса', mob: 'Слуга Хаоса' }[tier] || 'Враг Хаоса';
  }

  _intentHtml(b) {
    if (int(b.enemyStun, 0) > 0) {
      return '<div class="intent-box intent-stun">💫 Враг оглушён и пропустит ход!</div>';
    }
    const it = b.enemyIntent || {};
    if (!it.label) return '';
    const danger = it.type === 'heavy' || it.type === 'skill';
    const icon = it.type === 'curse' ? '☠️' : (danger ? '⚠️' : '⚔');
    return `<div class="intent-box ${danger ? 'intent-danger' : 'intent-normal'}">
      <span class="intent-text">${icon} ${danger ? 'ОПАСНО! ' : 'Враг готовит: '}${esc(it.label)}</span>
      ${danger ? '<span class="intent-tip">Поставь защиту, щит или оглуши!</span>' : ''}
    </div>`;
  }

  _battleStatusesHtml(b) {
    const out = [];
    if (int(b.playerStun, 0) > 0) out.push('<span class="chip chip-bad">💫 Ты оглушён</span>');
    if (Array.isArray(b.buffs) && b.buffs.length) out.push(`<span class="chip chip-buff">✨ Усиления: ${b.buffs.length}</span>`);
    if (Array.isArray(b.summons) && b.summons.length) out.push('<span class="chip chip-buff">🐾 Союзники в бою</span>');
    return out.join('');
  }

  _effectIcon(a) {
    if (a.kind === 'attack') return '⚔️';
    if (a.kind === 'defend') return '🛡️';
    if (a.kind === 'flee') return '🏃';
    if (a.kind === 'potion') return '🧪';
    // Поиск эффекта таланта по id в данных веток
    const findEffect = (talents) => {
      for (const t of (talents || [])) {
        if (t && t.id === a.id) return t.effect || {};
      }
      return null;
    };
    let eff = null;
    for (const cls of Object.values(CLASSES || {})) {
      eff = findEffect(cls?.A?.talents) || findEffect(cls?.B?.talents);
      if (eff) break;
    }
    if (!eff) {
      for (const br of Object.values(MAGE_SCHOOL_BRANCHES || {})) {
        eff = findEffect(br?.talents);
        if (eff) break;
      }
    }
    if (!eff) {
      for (const br of Object.values(C_BRANCHES || {})) {
        eff = findEffect(br?.talents);
        if (eff) break;
      }
    }
    const type = eff?.type || '';
    if (type === 'heal') return '💚';
    if (type === 'shield') return '🛡️';
    if (type === 'stun') return '💫';
    if (type === 'buff') return '⚡';
    if (type === 'dot') return '☠️';
    if (type === 'summon') return '🐺';
    if (type === 'dispel') return '✨';
    if (type === 'dodge_all') return '💨';
    if (type === 'taunt') return '🔥';
    if (type === 'damage') {
      const name = String(a.label || '');
      if (/огон|пламен|шар/i.test(name)) return '🔥';
      return eff.magic ? '🔮' : '⚔️';
    }
    return '✨';
  }

  _battleActionsHtml(state) {
    const b = state.battle || {};
    const list = Array.isArray(state.combatActions) ? state.combatActions : [];
    if (b.status && b.status !== 'active') {
      return '<div class="battle-end-banner">Бой завершён — подводим итоги…</div>';
    }
    if (!list.length) {
      return `<div class="battle-end-banner">${state.busy ? '⚔ Идёт бой…' : 'Подготовка действий…'}</div>`;
    }
    return list.map((a, idx) => {
      if (!a) return '';
      const cd = int(a.cooldown, 0);
      const disabled = !!state.busy || a.enabled === false || cd > 0 || b.status !== 'active';
      const kind = a.kind || 'skill';
      const icon = this._effectIcon(a);
      const reason = a.reason || (cd > 0 ? `Перезарядка: ${cd} х.` : '');
      const clsMap = {
        attack: 'act-attack btn-primary', skill: 'act-skill', potion: 'act-potion',
        defend: 'act-defend', flee: 'act-flee',
      };
      const cls = clsMap[kind] || 'act-skill';
      let label = a.label || (kind === 'attack' ? 'Атака' : 'Умение');
      if (kind === 'potion' && !/×/.test(label) && state.char?.inventory?.[a.id]) {
        label = `${label} ×${int(state.char.inventory[a.id])}`;
      }
      return `
        <button type="button" class="btn combat-btn ${cls}" data-act="combatAction" data-ca-idx="${idx}" ${disabled ? 'disabled' : ''} title="${esc(reason || label)}">
          <span class="cb-icon">${icon}</span>
          <span class="cb-label">${esc(label)}</span>
          ${cd > 0 ? `<span class="cb-cd">⏳ ${cd} х.</span>` : ''}
          ${a.hotkeyHint ? '' : `<span class="cb-key">${idx + 1}</span>`}
          ${disabled && cd === 0 && reason && kind !== 'flee' ? `<span class="cb-sub">${esc(reason)}</span>` : ''}
        </button>`;
    }).join('');
  }

  _buildBattleHtml(state) {
    const b = state.battle || {};
    const ch = state.char || {};
    const eName = b.enemy?.name || 'Враг Хаоса';
    const pHp = int(b.playerHp, num(ch.hp, 1));
    const pMax = Math.max(1, int(b.playerMaxHp, num(state.stats?.hp, 1)));
    const eHp = int(b.enemyHp, num(b.enemy?.hp, 1));
    const eMax = Math.max(1, int(b.enemyMaxHp, num(b.enemy?.hp, 1)));
    const pShield = int(b.playerShield, 0);
    const eShield = int(b.enemyShield, 0);
    const log = Array.isArray(b.log) ? b.log.filter(Boolean) : [];

    return `
      <div id="battle-hud" class="battle-hud">
        <div class="battle-top">
          <div class="combat-card enemy-card panel">
            <div class="cc-head">
              <span class="cc-name">${esc(eName)}</span>
              <span class="chip chip-tier">${esc(this._tierLabel(b.kind))}</span>
            </div>
            <div class="bar-row">
              <div class="bar hp-bar"><div class="bar-fill hp-fill" id="b-enemy-hp-fill" style="width:${pctStr(eHp, eMax)}"></div></div>
              <span class="bar-val" id="b-enemy-hp-text">${eHp} / ${eMax}</span>
            </div>
            <div id="b-intent-wrap">${this._intentHtml(b)}</div>
          </div>

          <div class="combat-card hero-card panel">
            <div class="cc-head">
              <span class="cc-name">${esc(ch.name || 'Герой')}</span>
              <span class="round-badge" id="b-round-num">Раунд ${int(b.round, 1)}</span>
            </div>
            <div class="bar-row">
              <div class="bar hp-bar"><div class="bar-fill hp-fill" id="b-player-hp-fill" style="width:${pctStr(pHp, pMax)}"></div></div>
              <span class="bar-val" id="b-player-hp-text">${pHp} / ${pMax}</span>
            </div>
            <div class="shield-line">
              <span class="shield-pill" id="b-player-shield" ${pShield > 0 ? '' : 'hidden'}>🛡 Щит: ${pShield}</span>
              <span class="shield-pill enemy-shield-pill" id="b-enemy-shield" ${eShield > 0 ? '' : 'hidden'} title="Щит врага">🛡 Враг: ${eShield}</span>
            </div>
            <div id="b-status-wrap" class="status-wrap">${this._battleStatusesHtml(b)}</div>
          </div>
        </div>

        <section class="battle-actions panel">
          <div id="b-busy-banner" class="busy-banner" ${state.busy ? '' : 'hidden'}>⚔ ${esc(state.busyText || 'Идёт бой…')}</div>
          <div class="action-banner-row">
            <span class="turn-label">${state.busy ? 'Ожидание хода…' : (int(b.playerStun, 0) > 0 ? 'Ты оглушён — выбери любое действие' : 'Твой ход — выбери действие:')}</span>
            <details class="battle-log-details">
              <summary>📜 <span id="b-log-summary-label">Весь лог боя (${log.length})</span></summary>
              <div id="b-log-all" class="battle-log-all panel scroll-y">${log.map(l => `<div class="log-line">${esc(l)}</div>`).join('')}</div>
            </details>
          </div>
          <div class="battle-log-recent">
            <div id="b-log-recent">${log.slice(-2).map(l => `<div class="log-line">${esc(l)}</div>`).join('') || '<div class="log-line muted">Бой начинается…</div>'}</div>
          </div>
          <div id="battle-actions-grid" class="battle-actions-grid">
            ${this._battleActionsHtml(state)}
          </div>
        </section>
      </div>`;
  }

  // ================= МОДАЛЬНЫЕ ОКНА =================

  _statsRowsHtml(stats) {
    if (!stats || typeof stats !== 'object') return '';
    const defs = [
      ['hp', 'Здоровье (макс.)', false], ['attack', 'Атака', false], ['defense', 'Защита', false],
      ['spell_power', 'Сила заклинаний', false], ['crit', 'Шанс крита', true], ['dodge', 'Уклонение', true],
      ['lifesteal', 'Вампиризм', true], ['magic_resist', 'Сопротивление магии', true], ['armor', 'Броня (снижение)', true],
      ['damage_mult', 'Бонус к урону', true], ['heal_amp', 'Сила исцеления', true],
    ];
    const rows = [];
    for (const [key, label, isPct] of defs) {
      const v = stats[key];
      if (v === undefined || v === null || !Number.isFinite(Number(v))) continue;
      const val = isPct ? fracPct(v) : `${int(v)}`;
      rows.push(`<div class="stat-row"><span>${esc(label)}</span><b>${esc(val)}</b></div>`);
    }
    return rows.join('');
  }

  _itemBonusText(item) {
    if (!item || typeof item !== 'object') return '';
    const parts = [];
    if (num(item.atk, 0)) parts.push(`+${int(item.atk)} АТК`);
    if (num(item.def, 0)) parts.push(`+${int(item.def)} ЗАЩ`);
    if (num(item.hp, 0)) parts.push(`+${int(item.hp)} HP`);
    if (num(item.spell_power, 0)) parts.push(`+${int(item.spell_power)} к заклинаниям`);
    if (num(item.crit, 0)) parts.push(`+${fracPct(item.crit)} крита`);
    if (num(item.dodge, 0)) parts.push(`+${fracPct(item.dodge)} уклонения`);
    if (num(item.heal, 0)) parts.push(`Лечит ${int(item.heal)} HP`);
    if (num(item.shield, 0)) parts.push(`Щит ${int(item.shield)}`);
    return parts.join(' · ') || 'Особый предмет';
  }

  _itemDiffHtml(item, eq) {
    const keys = [['atk', 'АТК'], ['def', 'ЗАЩ'], ['hp', 'HP'], ['spell_power', 'ЗАКЛ'], ['heal', 'лечение']];
    const out = [];
    for (const [k, label] of keys) {
      const diff = num(item?.[k], 0) - num(eq?.[k], 0);
      if (diff !== 0) {
        const sign = diff > 0 ? '+' : '';
        out.push(`<span class="diff ${diff > 0 ? 'diff-up' : 'diff-down'}">${sign}${int(diff)} ${label} ${diff > 0 ? '▲' : '▼'}</span>`);
      }
    }
    if (num(item?.crit, 0) || num(item?.dodge, 0)) {
      const dc = Math.round((num(item?.crit, 0) - num(eq?.crit, 0)) * 100);
      const dd = Math.round((num(item?.dodge, 0) - num(eq?.dodge, 0)) * 100);
      if (dc) out.push(`<span class="diff ${dc > 0 ? 'diff-up' : 'diff-down'}">${dc > 0 ? '+' : ''}${dc}% крит ${dc > 0 ? '▲' : '▼'}</span>`);
      if (dd) out.push(`<span class="diff ${dd > 0 ? 'diff-up' : 'diff-down'}">${dd > 0 ? '+' : ''}${dd}% укл ${dd > 0 ? '▲' : '▼'}</span>`);
    }
    return out.length ? `<div class="diff-row">${out.join('')}</div>` : '<div class="diff-neutral">Те же боевые показатели</div>';
  }

  _modalCharacter(state) {
    const ch = state.char || {};
    const race = RACES[ch.race_id] || {};
    const sub = race.subraces?.find(sr => sr.id === ch.subrace_id) || {};
    const cls = CLASSES[ch.class_id] || {};
    const school = ch.mage_school ? SCHOOL_NAMES[ch.mage_school] : null;
    const eq = ch.equipment || {};

    const eqSummary = (Array.isArray(EQUIP_SLOTS) ? EQUIP_SLOTS : []).map(slot => {
      const itemId = eq[slot];
      const v = itemId ? this._itemView(state, itemId) : null;
      return `<div class="eq-mini"><span class="eq-mini-slot">${esc(SLOT_NAMES?.[slot] || slot)}${v ? ` · Ур. вещи ${int(v.level, 1)}` : ''}</span><span class="rarity-text rarity-${esc(v?.grade || 'common')}">${v ? esc(v.name) : '— пусто —'}</span></div>`;
    }).join('');

    return `
      <div class="char-grid">
        <div class="char-block panel-soft">
          <div class="char-identity">
            <div class="char-big-icon">${esc(cls.icon || CLASS_FALLBACK[ch.class_id]?.icon || '⚔️')}</div>
            <div>
              <div class="char-class-line">${esc(cls.name || ch.class_id || 'Герой')}${school ? ` · <span class="school-accent">${esc(school)}</span>` : ''}</div>
              <div class="muted">${esc(race.name || '')}${sub.name ? ` · ${esc(sub.name)}` : ''} · Уровень ${int(ch.level, 1)}</div>
            </div>
          </div>
          ${race.racial_bonus ? `<div class="perk-box"><b>Расовый дар — ${esc(race.racial_bonus.name)}</b><div>${esc(race.racial_bonus.desc)}</div></div>` : ''}
          ${sub.bonus ? `<div class="perk-box"><b>Бонус подрасы — ${esc(sub.bonus.name)}</b><div>${esc(sub.bonus.desc)}</div></div>` : ''}
          <div class="muted-sm char-meta">Побед: ${int(ch.kills ?? ch.totalKills, 0)} · Побед в дуэлях: ${int(ch.pvp_wins, 0)} · Рейтинг арены: ${int(ch.pvp_rating, 1000)}</div>
          ${ch.guild?.name ? `<div class="guild-pill">🤝 Содружество: ${esc(ch.guild.name)}</div>` : ''}
        </div>

        <div class="char-block panel-soft">
          <div class="block-title">Боевые характеристики</div>
          <div class="stats-table">${this._statsRowsHtml(state.stats) || '<div class="muted">Характеристики загружаются…</div>'}</div>
          <div class="block-title" style="margin-top:12px">Надетая экипировка</div>
          <div class="eq-mini-list">${eqSummary}</div>
        </div>
      </div>
      <div class="modal-footer-actions wrap">
        <button type="button" class="btn btn-primary" data-act="openModal" data-id="inventory">🎒 Открыть сумку</button>
        <button type="button" class="btn btn-ghost" data-act="openModal" data-id="talents">✨ Таланты (${int(ch.talent_points, 0)})</button>
      </div>
      <div class="char-manage-block">
        <button type="button" class="btn btn-ghost char-roster-btn" data-act="openModal" data-id="roster">👥 Переключить / создать героя</button>
        <button type="button" class="btn btn-danger-outline char-del-btn" data-act="deleteCharacter" data-id="${esc(ch.id || '')}">🗑 Удалить этого героя</button>
      </div>`;
  }

  _modalInventory(state) {
    const ch = state.char || {};
    const eq = ch.equipment || {};
    const inv = ch.inventory && typeof ch.inventory === 'object' ? ch.inventory : {};
    const maxAp = Math.max(1, int(ch.max_ap, 100));
    const fullAp = num(ch.ap, 0) >= maxAp;

    const slotsHtml = (Array.isArray(EQUIP_SLOTS) ? EQUIP_SLOTS : ['weapon', 'armor', 'helmet', 'cloak', 'ring', 'trinket']).map(slot => {
      const itemId = eq[slot];
      const v = itemId ? this._itemView(state, itemId) : null;
      const rar = v?.grade || 'common';
      return `
        <div class="equip-slot rarity-border-${esc(rar)}">
          <div class="es-label-row"><span class="es-label">${esc(SLOT_NAMES?.[slot] || slot)}</span>${v ? this._gradeBadgeHtml(v, 'grade-tag-mini') : ''}</div>
          ${v ? `
            <div class="es-item"><span class="es-icon">${esc(v.icon || SLOT_ICONS[slot] || '🎁')}</span><span class="rarity-text rarity-${esc(rar)}">${esc(v.name)}</span></div>
            <div class="es-lvl">Уровень вещи: ${int(v.level, 1)}</div>
            <div class="es-bonus">${esc(v.statsText)}</div>
            <div class="es-actions">
              <button type="button" class="btn btn-ghost btn-xs unequip-btn" data-act="unequip" data-slot="${esc(slot)}">Снять</button>
              ${this._enhanceControlHtml(state, itemId, v, true)}
            </div>
          ` : `
            <div class="es-empty">${esc(SLOT_ICONS[slot] || '◈')}<span>Пусто</span></div>
          `}
        </div>`;
    }).join('');

    const entries = Object.entries(inv)
      .map(([id, qty]) => ({ id, qty: int(qty), v: num(qty, 0) > 0 ? this._itemView(state, id) : null }))
      .filter(e => e.v && e.qty > 0);

    const selId = entries.find(e => e.id === this.selectedItemId) ? this.selectedItemId : entries[0]?.id;
    let detailHtml = '';
    if (selId) {
      const entry = entries.find(e => e.id === selId);
      const v = entry.v;
      const rar = v.grade || 'common';
      const isEquip = (EQUIP_SLOTS || []).includes(v.slot) || (v.slot && v.slot !== 'consumable' && !!ITEMS[entry.id] && ITEMS[entry.id].slot !== 'consumable');
      const eqId = isEquip && eq[v.slot] ? eq[v.slot] : null;
      const eqView = eqId ? this._itemView(state, eqId) : null;
      const eqRaw = eqId ? (ITEMS[eqId] || null) : null;
      const sellPrice = Math.max(1, Math.round(num(v.value, 0) * 0.5));

      let useBtnHtml = '';
      if (v.slot === 'consumable') {
        if (v.ap_restore > 0) {
          const btnTitle = fullAp ? 'Очки действия уже полные' : `Восстановить +${int(v.ap_restore)} ОД`;
          useBtnHtml = `<div class="enhance-box">
            <button type="button" class="btn btn-ap btn-sm" data-act="usePotionOut" data-id="${esc(entry.id)}" ${fullAp ? 'disabled' : ''} title="${esc(btnTitle)}">⚡ Выпить (+${int(v.ap_restore)} ОД)</button>
            ${fullAp ? '<div class="upgrade-note">Очки действия уже полные</div>' : ''}
          </div>`;
        } else {
          const lbl = v.heal > 0 ? `Выпить (${int(v.heal)} HP)` : 'Выпить';
          useBtnHtml = `<button type="button" class="btn btn-heal btn-sm" data-act="usePotionOut" data-id="${esc(entry.id)}">${lbl}</button>`;
        }
      }

      const consumableHint = v.ap_restore > 0
        ? 'Эликсир бодрости пьётся только вне боя: кнопкой «Выпить» здесь или прямо с карты. В бою зелье ОД не используется.'
        : 'В бою зелье лечения можно выпить из нижней панели действий. Вне боя выпей здесь, чтобы восстановить здоровье.';

      detailHtml = `
        <div class="item-detail panel-soft rarity-border-${esc(rar)}">
          <div class="id-head">
            <span class="id-icon">${esc(v.icon || SLOT_ICONS[v.slot] || '🎁')}</span>
            <div>
              <div class="id-name rarity-text rarity-${esc(rar)}">${esc(v.name)}</div>
              <div class="id-meta-line">${this._gradeBadgeHtml(v)} <span class="muted-sm">${esc(SLOT_NAMES?.[v.slot] || (v.slot === 'consumable' ? 'Расходник' : v.slot))} · В сумке: ${entry.qty}</span></div>
            </div>
          </div>
          ${isEquip ? `<div class="id-lvl-line">Уровень вещи: ${int(v.level, 1)} <span class="muted-sm">(база ${int(v.baseLevel, 1)} · прокачка +${int(v.plus, 0)})</span></div>` : ''}
          <div class="id-bonus">${esc(isEquip ? v.statsText : this._consumableText(v))}</div>
          ${v.desc && v.desc !== v.statsText ? `<div class="item-desc-text">${esc(v.desc)}</div>` : ''}
          ${isEquip ? `<div class="compare-box">
            <div class="muted-sm">Сравнение с надетым (${eqView ? esc(eqView.name) : 'слот пуст'}):</div>
            ${this._itemDiffHtml(this._scaledRawStats(ITEMS[entry.id] || {}, v.plus), this._scaledRawStats(eqRaw || {}, eqView?.plus || 0))}
          </div>` : `<div class="field-hint">${esc(consumableHint)}</div>`}
          <div class="id-actions">
            ${isEquip ? `<button type="button" class="btn btn-primary btn-sm" data-act="equip" data-id="${esc(entry.id)}">Надеть</button>` : ''}
            ${isEquip ? this._enhanceControlHtml(state, entry.id, v, false) : ''}
            ${useBtnHtml}
            <button type="button" class="btn btn-ghost btn-sm" data-act="sellItem" data-id="${esc(entry.id)}">Продать за ${sellPrice} 💰</button>
          </div>
        </div>`;
    }

    const bagHtml = entries.length ? entries.map(({ id, qty, v }) => {
      const rar = v.grade || 'common';
      const isSel = id === selId;
      const isEquip = v.slot !== 'consumable';
      const metaLine = isEquip ? `${v.gradeName} · Ур. вещи ${int(v.level, 1)}` : v.gradeName;
      const bonusText = isEquip ? v.statsText : this._consumableText(v);
      return `
        <button type="button" class="bag-item rarity-border-${esc(rar)} ${isSel ? 'selected' : ''}" data-act="selectItem" data-id="${esc(id)}">
          <span class="bi-icon">${esc(v.icon || SLOT_ICONS[v.slot] || '🎁')}</span>
          <span class="bi-body">
            <span class="bi-name rarity-text rarity-${esc(rar)}">${esc(v.name)}</span>
            <span class="bag-lvl">${esc(metaLine)}</span>
            <span class="bi-bonus">${esc(bonusText)}</span>
          </span>
          <span class="bi-qty">×${qty}</span>
        </button>`;
    }).join('') : `
      <div class="empty-state empty-bag">
        <div class="empty-icon">🎒</div>
        <div class="empty-title">Сумка пуста</div>
        <div class="empty-text">Побеждай врагов на карте и забирай награды в заданиях — добыча появится здесь.</div>
      </div>`;

    return `
      <div class="inv-section-title">Надето на герое — прокачка работает и на надетых вещах</div>
      <div class="equip-grid">${slotsHtml}</div>
      <div class="inv-section-title">Сумка — выбери предмет для сравнения и прокачки</div>
      <div class="inv-layout">
        <div class="bag-list scroll-y">${bagHtml}</div>
        <div class="inv-detail-col">${detailHtml || ''}</div>
      </div>`;
  }

  _rosterIcons(item, state) {
    let raceId = item.raceId || item.race_id || '';
    let classId = item.classId || item.class_id || '';
    const ch = state.char || {};
    const isCurrentChar = item.isActive || (item.id && ch.id && item.id === ch.id) || item._fallback;
    if (!raceId && isCurrentChar) raceId = ch.race_id || '';
    if (!classId && isCurrentChar) classId = ch.class_id || '';
    if (!raceId && item.raceLabel) {
      raceId = Object.values(RACES || {}).find(r => r && String(item.raceLabel).includes(r.name))?.id || '';
    }
    if (!classId && item.classLabel) {
      classId = Object.values(CLASSES || {}).find(c => c && String(item.classLabel).includes(c.name))?.id || '';
    }
    const raceIcon = RACES[raceId]?.icon || RACE_FALLBACK_ICONS[raceId] || '🛡️';
    const clsIcon = CLASSES[classId]?.icon || CLASS_FALLBACK[classId]?.icon || '⚔️';
    return { raceIcon, clsIcon };
  }

  _modalRoster(state) {
    const ri = state.rosterInfo && typeof state.rosterInfo === 'object' ? state.rosterInfo : null;
    let list = [];
    if (ri && Array.isArray(ri.list)) list = ri.list.filter(x => x && typeof x === 'object');

    if (!ri) {
      const ch = state.char;
      if (ch) {
        const race = RACES[ch.race_id] || {};
        const sub = race.subraces?.find(sr => sr.id === ch.subrace_id) || {};
        list = [{
          _fallback: true,
          id: ch.id || '',
          name: ch.name || 'Герой',
          raceLabel: race.name || ch.race_id || '',
          subraceLabel: sub.name || ch.subrace_id || '',
          classLabel: CLASSES[ch.class_id]?.name || ch.class_id || '',
          level: int(ch.level, 1) || 1,
          regionLabel: REGIONS[ch.region_id]?.name || '',
          hp: num(ch.hp, 1),
          maxHp: num(state.stats?.hp, num(ch.hp, 1) || 1) || 1,
          isActive: true,
        }];
      }
    }

    const maxCount = Math.max(1, int(ri?.max, MAX_ROSTER_SIZE) || MAX_ROSTER_SIZE);
    const count = Math.max(0, int(ri?.count, list.length));
    const canCreate = typeof ri?.canCreate === 'boolean' ? ri.canCreate : count < maxCount;
    const createDisabled = !canCreate || count >= maxCount;

    const cardsHtml = list.length ? list.map(item => {
      const { raceIcon, clsIcon } = this._rosterIcons(item, state);
      const name = item.name || 'Герой';
      const lv = Math.max(1, int(item.level, 1) || 1);
      const rl = item.raceLabel ? String(item.raceLabel) : '';
      const sl = item.subraceLabel ? String(item.subraceLabel) : '';
      const cl = item.classLabel ? String(item.classLabel) : '';
      const lineage = [rl, (sl && !rl.includes(sl)) ? sl : '', cl].filter(Boolean).join(' · ') || 'Герой мира';
      const region = item.regionLabel ? String(item.regionLabel) : '';
      const hp = Math.max(0, int(item.hp, 0));
      const maxHp = Math.max(1, int(item.maxHp, hp || 1));
      const isActive = !!item.isActive || (!!ri?.activeId && item.id === ri.activeId);
      const cid = item.id ? String(item.id) : '';
      const canTarget = !!cid;

      const actionBtn = isActive
        ? `<span class="roster-active-badge">✓ Выбран сейчас</span><button type="button" class="btn btn-ghost btn-sm rc-sheet-btn" data-act="openModal" data-id="character">Анкета и характеристики</button>`
        : (canTarget
          ? `<button type="button" class="btn btn-primary btn-sm rc-choose-btn" data-act="switchCharacter" data-id="${esc(cid)}">Выбрать героя</button>`
          : `<span class="muted-sm">Недоступно</span>`);

      const delBtn = canTarget
        ? `<button type="button" class="roster-del-btn" data-act="deleteCharacter" data-id="${esc(cid)}" title="Удалить этого персонажа" aria-label="Удалить героя ${esc(name)}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/><path d="M10 11v5M14 11v5"/></svg></button>`
        : '';

      return `
        <div class="roster-card panel-soft ${isActive ? 'is-active' : ''}">
          <div class="rc-top">
            <div class="rc-avatar"><span class="rc-cls-ico">${esc(clsIcon)}</span><span class="rc-race-ico" title="${esc(rl)}">${esc(raceIcon)}</span></div>
            <div class="rc-main">
              <div class="rc-name-row"><span class="rc-name">${esc(name)}</span><span class="rc-lvl-badge">Ур. ${lv}</span></div>
              <div class="rc-lineage">${esc(lineage)}</div>
              ${region ? `<div class="rc-region">📍 ${esc(region)}</div>` : ''}
            </div>
            ${delBtn}
          </div>
          <div class="rc-bottom">
            <div class="rc-hp" title="Здоровье героя"><span class="rc-hp-bar"><span class="rc-hp-fill" style="width:${pctStr(hp, maxHp)}"></span></span><span class="rc-hp-text">❤️ ${hp}/${maxHp}</span></div>
            <div class="rc-actions">${actionBtn}</div>
          </div>
        </div>`;
    }).join('') : `
      <div class="empty-state roster-empty">
        <div class="empty-icon">👥</div>
        <div class="empty-title">На аккаунте пока нет героев</div>
        <div class="empty-text">Создай первого героя — у тебя может быть до ${maxCount} персонажей одновременно.</div>
      </div>`;

    const limitNote = createDisabled
      ? `<div class="roster-limit-note">Достигнут максимум — ${maxCount} персонажей на аккаунте. Можно прокачивать любого из списка или удалить лишнего</div>`
      : `<div class="muted-sm roster-foot-hint">У каждого героя свой уровень, таланты, сумка и регион.</div>`;

    return `
      <div class="roster-list scroll-y">${cardsHtml}</div>
      <div class="roster-footer">
        <button type="button" class="btn btn-primary btn-big roster-create-btn" data-act="startCreateAdditionalHero" ${createDisabled ? 'disabled title="Достигнут лимит персонажей"' : 'title="Перейти к созданию нового героя — текущие герои сохранятся"'}>➕ Создать нового героя (${count}/${maxCount})</button>
        ${limitNote}
      </div>`;
  }

  _branchesSafe(char) {
    try {
      const res = getBranchesInfo(char);
      if (Array.isArray(res) && res.length) return res;
    } catch (_) { /* fallback ниже */ }
    const cls = CLASSES[char?.class_id] || {};
    const aBranch = char?.class_id === 'mage' ? (MAGE_SCHOOL_BRANCHES?.[char?.mage_school] || cls.A) : cls.A;
    const cBranch = C_BRANCHES?.[char?.subrace_id] || null;
    const learned = new Set(Array.isArray(char?.learnedTalents) ? char.learnedTalents : []);
    const mk = (key, branch) => {
      const talents = Array.isArray(branch?.talents) ? branch.talents : [];
      const points = talents.filter(t => t && learned.has(t.id)).length;
      return { key, branch: branch || { name: 'Ветка', role: 'support', talents: [] }, points, maxPoints: 25, unlockedC: key !== 'C' ? true : (num(char?.level, 1) >= 10 && points >= 0) };
    };
    return [mk('A', aBranch), mk('B', cls.B), mk('C', cBranch)];
  }

  _canLearnSafe(char, id) {
    try {
      const r = canLearnTalent(char, id);
      return { ok: !!r?.ok, reason: r?.reason || '' };
    } catch (_) {
      return { ok: false, reason: 'Сначала выполни условия ветки' };
    }
  }

  _modalTalents(state) {
    const ch = state.char || {};
    const learned = new Set(Array.isArray(ch.learnedTalents) ? ch.learnedTalents : []);
    const tp = int(ch.talent_points, 0);
    const branches = this._branchesSafe(ch);
    if (!['A', 'B', 'C'].includes(this.talentTab)) this.talentTab = 'A';

    const tabs = branches.map(b => {
      const letter = b.key || 'A';
      const locked = letter === 'C' && b.unlockedC === false;
      return `<button type="button" class="ttab ${this.talentTab === letter ? 'active' : ''}" data-act="talentTab" data-id="${esc(letter)}">
        ${locked ? '🔒 ' : ''}<b>${esc(letter)}</b> · ${esc(ROLE_NAMES[b.branch?.role] || b.branch?.name || '')}
      </button>`;
    }).join('');

    const cols = branches.map(b => {
      const letter = b.key || 'A';
      const br = b.branch || { name: 'Ветка', role: 'support', talents: [] };
      const talents = (Array.isArray(br.talents) ? br.talents : []).filter(Boolean);
      const cUnlockNote = letter === 'C' && b.unlockedC === false
        ? `<div class="branch-lock-note">🔒 Ветка C открывается с 10 уровня и после 5 очков в ветках A и B</div>` : '';
      const list = talents.map(t => {
        const isLearned = learned.has(t.id);
        const chk = isLearned ? { ok: false, reason: '' } : this._canLearnSafe(ch, t.id);
        const icon = t.kind === 'active' ? this._effectIcon({ id: t.id, kind: 'skill', label: t.name }) : '✦';
        return `
          <div class="talent-card ${isLearned ? 't-learned' : (chk.ok ? 't-available' : 't-locked')}">
            <div class="t-head">
              <span class="t-icon">${icon}</span>
              <span class="t-name">${esc(t.name || 'Талант')}</span>
              <span class="chip chip-kind">${t.kind === 'active' ? 'Активный' : 'Пассивный'}</span>
            </div>
            <div class="t-desc">${esc(t.desc || '')}</div>
            <div class="t-meta">
              ${t.kind === 'active' ? `<span class="muted-sm">Перезарядка: ${int(t.cooldown, 0)} раунд(а)</span>` : `<span class="muted-sm">Постоянный эффект</span>`}
              ${isLearned ? '<span class="t-badge learned-badge">✅ Изучено</span>'
                : (chk.ok ? `<button type="button" class="btn btn-primary btn-sm" data-act="learnTalent" data-id="${esc(t.id)}">Изучить (1 оч.)</button>`
                  : `<span class="t-badge lock-badge">${tp <= 0 ? 'Нет свободных очков' : esc(chk.reason || 'Недоступно')}</span>`)}
            </div>
          </div>`;
      }).join('') || '<div class="empty-state">В этой ветке пока нет талантов.</div>';

      return `
        <div class="talent-col ${this.talentTab === letter ? 'active' : ''}" data-branch="${esc(letter)}">
          <div class="branch-head">
            <div class="branch-letter">${esc(letter)}</div>
            <div>
              <div class="branch-name">${esc(br.name || 'Ветка')}</div>
              <div class="muted-sm">Роль: ${esc(ROLE_NAMES[br.role] || br.role || 'Универсальная')} · ${int(b.points, 0)}/${int(b.maxPoints, 25)}</div>
            </div>
          </div>
          ${cUnlockNote}
          <div class="talent-list">${list}</div>
        </div>`;
    }).join('');

    return `
      <div class="talent-toolbar">
        <div class="tp-counter">✨ Свободные очки талантов: <b class="gold-text">${tp}</b></div>
        ${learned.size > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-act="resetTalents">Сбросить таланты</button>` : ''}
      </div>
      <div class="muted-sm talent-subnote">Очко даётся за каждый новый уровень. В каждую ветку можно вложить до 25 талантов.</div>
      <div class="talent-tabs">${tabs}</div>
      <div class="talent-grid">${cols}</div>`;
  }

  _modalQuests(state) {
    const list = Array.isArray(state.quests) ? state.quests.filter(Boolean) : [];
    if (!list.length) {
      return `<div class="empty-state"><div class="empty-icon">📜</div><div class="empty-title">Заданий пока нет</div><div class="empty-text">Новые поручения появятся по мере исследования мира.</div></div>`;
    }
    return `<div class="quest-list">${list.map(q => {
      const prog = int(q.progress, 0), target = Math.max(1, int(q.target, 1));
      const claimed = !!q.claimed;
      const canClaim = !!q.claimable && !claimed;
      return `
        <div class="quest-card panel-soft ${claimed ? 'quest-done' : ''}">
          <div class="q-head"><span class="q-title">${esc(q.title || 'Задание')}</span>${claimed ? '<span class="chip chip-good">Выполнено</span>' : (canClaim ? '<span class="chip chip-gold">Награда готова!</span>' : '')}</div>
          ${q.desc ? `<div class="q-desc">${esc(q.desc)}</div>` : ''}
          <div class="bar-row"><div class="bar xp-bar"><div class="bar-fill xp-fill" style="width:${pctStr(prog, target)}"></div></div><span class="bar-val">${prog} / ${target}</span></div>
          <div class="q-foot">
            <span class="q-reward">${esc(q.rewardText || 'Награда за выполнение')}</span>
            ${claimed ? '<span class="claimed-label">Получено ✅</span>'
              : `<button type="button" class="btn ${canClaim ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="claimQuest" data-id="${esc(q.id)}" ${canClaim ? '' : 'disabled'}>${canClaim ? 'Забрать награду' : `Прогресс ${prog}/${target}`}</button>`}
          </div>
        </div>`;
    }).join('')}</div>`;
  }

  _modalShop(state) {
    const gold = int(state.char?.gold, 0);
    let items = Array.isArray(state.shopItems) ? state.shopItems.filter(Boolean) : null;
    if (!items) {
      items = Object.values(ITEMS || {}).filter(it => it && it.rarity !== 'legendary').map(item => ({
        id: item.id, item, price: int(item.value, 10), basePrice: int(item.value, 10), discount: 0,
      }));
    }
    const entries = items.map(s => {
      const raw = s.item || ITEMS[s.id] || null;
      const id = s.id || raw?.id || '';
      const v = this._itemView(state, id, raw);
      if (!v) return null;
      const price = int(s.price ?? v.value, 0);
      const basePrice = int(s.basePrice ?? v.value, price);
      const discount = num(s.discount, 0);
      return { id, v, price, basePrice, discount };
    }).filter(Boolean);

    const renderCard = ({ id, v, price, basePrice, discount }) => {
      const rar = v.grade || 'common';
      const canBuy = gold >= price;
      const isPotion = v.slot === 'consumable';
      const bonus = isPotion ? this._consumableText(v) : v.statsText;
      return `
        <div class="shop-card panel-soft rarity-border-${esc(rar)}">
          <div class="shop-icon">${esc(v.icon || SLOT_ICONS[v.slot] || '🎁')}</div>
          <div class="shop-body">
            <div class="shop-name rarity-text rarity-${esc(rar)}">${esc(v.name || 'Товар')}</div>
            <div class="shop-meta">${this._gradeBadgeHtml(v, 'grade-tag-mini')}${isPotion ? `<span class="muted-sm">${v.ap_restore > 0 ? '⚡ Эликсир ОД' : 'Зелье'}</span>` : `<span class="shop-lvl">Уровень вещи: ${int(v.level, 1)}</span>`}</div>
            <div class="shop-bonus">${esc(bonus)}</div>
            ${v.desc ? `<div class="shop-desc">${esc(v.desc)}</div>` : ''}
            ${discount > 0 ? `<div class="muted-sm good-text">Твоя скидка: ${fracPct(discount)}</div>` : ''}
          </div>
          <div class="shop-buy">
            <div class="price-box">${discount > 0 && basePrice > price ? `<span class="old-price">${basePrice}</span>` : ''}<span class="price">${price} 💰</span></div>
            <button type="button" class="btn ${canBuy ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="buyItem" data-id="${esc(id)}" ${canBuy ? '' : 'disabled title="Не хватает золота"'}>Купить</button>
            ${!canBuy ? '<div class="lock-reason-sm">Не хватает золота</div>' : ''}
          </div>
        </div>`;
    };

    const gear = entries.filter(e => e.v.slot !== 'consumable');
    const potions = entries.filter(e => e.v.slot === 'consumable');
    const gearHtml = gear.length ? `<div class="shop-section-title">⚔️ Оружие и снаряжение</div><div class="shop-list">${gear.map(renderCard).join('')}</div>` : '';
    const potionsHtml = potions.length ? `<div class="shop-section-title shop-potions-title">🧪 Зелья</div><div class="shop-list">${potions.map(renderCard).join('')}</div>` : '';

    return `
      <div class="shop-toolbar"><span>Твоё золото: <b class="gold-text">💰 ${gold}</b></span><span class="muted-sm">Прокачку купленных вещей можно делать в сумке</span></div>
      ${(gearHtml || potionsHtml) ? `${gearHtml}${potionsHtml}` : '<div class="empty-state">Магазин пуст.</div>'}`;
  }

  _modalGuild(state) {
    const ch = state.char || {};
    const g = ch.guild;
    const note = '<div class="muted-sm guild-note">В прототипе содружества локальные (участники — соратники NPC); общий сервер содружеств — следующий этап.</div>';
    if (g && typeof g === 'object') {
      const roleNames = { leader: 'Глава содружества', officer: 'Офицер', member: 'Боец содружества' };
      return `
        <div class="guild-hero panel-soft">
          <div class="guild-banner">🛡️</div>
          <h3 class="guild-title">${esc(g.name || 'Содружество')}</h3>
          <div class="chip-row-center">
            <span class="chip">Уровень ${int(g.level, 1)}</span>
            <span class="chip">Участников: ${int(g.membersCount, 1)}</span>
            <span class="chip chip-gold">${esc(roleNames[g.role] || 'Участник')}</span>
          </div>
          ${g.bonusDesc ? `<p class="guild-bonus">✦ Бонус содружества: ${esc(g.bonusDesc)}</p>` : '<p class="guild-bonus">✦ Вместе мы сильнее: +3% к защите и боевой дух.</p>'}
          <button type="button" class="btn btn-danger-outline" data-act="leaveGuild">Покинуть содружество</button>
        </div>
        ${note}`;
    }

    const guilds = Array.isArray(state.guildsList) ? state.guildsList.filter(Boolean) : [];
    const listHtml = guilds.map(item => `
      <div class="guild-card panel-soft">
        <div class="gc-head"><span class="gc-name">${esc(item.name || 'Содружество')}</span><span class="muted-sm">Бойцов: ${int(item.membersCount, 0)}</span></div>
        ${item.bonusDesc ? `<div class="gc-bonus">✦ ${esc(item.bonusDesc)}</div>` : ''}
        <button type="button" class="btn btn-primary btn-sm" data-act="joinGuild" data-id="${esc(item.id)}">Вступить бесплатно</button>
      </div>`).join('') || '<div class="muted">Список содружеств загружается…</div>';

    return `
      <div class="guild-create panel-soft">
        <div class="block-title">Основать своё содружество</div>
        <div class="field-hint">Собери товарищей под своим знаменем. Стоимость основания — 150 золота (у тебя ${int(ch.gold, 0)}).</div>
        <div class="guild-input-row">
          <input type="text" id="guild-name-input" class="text-input" maxlength="32" placeholder="Название содружества…" autocomplete="off" />
          <button type="button" class="btn btn-primary" data-act="createGuild" ${num(ch.gold, 0) >= 150 ? '' : 'disabled title="Нужно 150 золота"'}>Основать за 150 💰</button>
        </div>
      </div>
      <div class="block-title" style="margin:14px 0 8px">Существующие содружества</div>
      <div class="guild-list">${listHtml}</div>
      ${note}`;
  }

  _modalArena(state) {
    const ch = state.char || {};
    const pvpAp = this._battleAp(state, 'pvp');
    const lv = this._currentEnemyLevel(state);
    const duelDisabled = !!state.busy || !pvpAp.ok;
    const potionBtn = this._apPotionDrinkButtonHtml(state);
    return `
      <div class="arena-card panel-soft">
        <div class="arena-emblem">🏆</div>
        <div class="arena-rating-label">Твой рейтинг арены</div>
        <div class="arena-rating">${int(ch.pvp_rating, 1000)}</div>
        <div class="chip-row-center">
          <span class="chip chip-gold">Побед: ${int(ch.pvp_wins, 0)}</span>
          <span class="chip">За победу: +25 рейтинга и награды</span>
          <span class="chip">За поражение: −20 рейтинга</span>
        </div>
        <p class="arena-text">В дуэлях ты встретишься с тренировочными героями, которыми управляет ИИ. <b data-elvl-full-label>Уровень соперника: ${lv}</b> — настраивается здесь или на карте. Вступление в дуэль стоит ${int(pvpAp.cost, 10)} ОД.</p>
        <div class="trial-box arena-level-box">
          <div class="trial-head"><span class="trial-title">⚔ Уровень соперника</span><span class="trial-lvl-badge">Ур. <span data-elvl-label>${lv}</span></span></div>
          ${this._enemyLevelControlsHtml(state, { inputId: 'arena-enemy-level-input' })}
        </div>
        <p class="muted-sm">Реальные дуэли с живыми игроками по сети появятся с серверным этапом игры. За победу над слабым противником (ниже на 5+ уровней) опыт не даётся — за сильного (+5 ур.) бонус +10–20%.</p>
        <button type="button" class="btn btn-primary btn-big" data-act="startArena" ${duelDisabled ? 'disabled' : ''} title="${esc(!pvpAp.ok ? pvpAp.reason : 'Вступить в дуэль арены')}">⚔ Вступить в дуэль <span class="cost-ap">· ${int(pvpAp.cost, 10)} ОД</span></button>
        ${!pvpAp.ok && pvpAp.reason ? `<div class="reason-note arena-ap-note">${esc(pvpAp.reason)}</div>` : ''}
        ${potionBtn ? `<div class="quick-potion-wrap">${potionBtn}</div>` : ''}
      </div>`;
  }

  _modalSettings(state) {
    const soundOn = !state.muted;
    const qHigh = (state.quality || 'high') !== 'low';
    const shakeOn = state.shake !== false;
    const pLabel = state.platform?.label || this.platform?.label || 'Браузер';
    const row = (title, sub, valText, act, isOn) => `
      <div class="setting-row panel-soft">
        <div><div class="set-title">${esc(title)}</div><div class="muted-sm">${esc(sub)}</div></div>
        <button type="button" class="btn ${isOn ? 'btn-primary' : 'btn-ghost'} btn-toggle" data-act="${esc(act)}">${esc(valText)}</button>
      </div>`;
    return `
      <div class="settings-list">
        ${row('Звуковые эффекты', 'Удары, магия, вспышки и фанфары победы', soundOn ? '🔊 Вкл' : '🔇 Выкл', 'toggleMute', soundOn)}
        ${row('Качество графики', 'Высокое — тени и блики; Низкое — для слабых телефонов', qHigh ? '✨ Высокое' : '⚡ Низкое', 'toggleQuality', qHigh)}
        ${row('Тряска камеры', 'Отклик камеры при сильных ударах и критах', shakeOn ? 'Вкл' : 'Выкл', 'toggleShake', shakeOn)}
      </div>
      <div class="modal-footer-actions wrap">
        <button type="button" class="btn btn-primary" data-act="saveNow">💾 Сохранить прогресс</button>
        <button type="button" class="btn btn-ghost" data-act="shareGame">🔗 Скопировать ссылку-приглашение</button>
      </div>
      <div class="muted-sm settings-meta">Платформа запуска: <b>${esc(pLabel)}</b> · Прогресс также сохраняется автоматически после ключевых действий.</div>`;
  }

  _modalHelp(state) {
    const raceBlocks = Object.values(RACES || {}).filter(Boolean).map(r => {
      const subLines = (r.subraces || []).map(sr => {
        const schools = Array.isArray(sr.allowed_mage_schools) ? sr.allowed_mage_schools : (r.allowed_mage_schools || []);
        const classesHtml = Object.values(CLASSES || {}).map(cls => {
          let errs = [];
          try { errs = validateCharacter(r.id, sr.id, cls.id, cls.id === 'mage' ? (schools[0] || null) : null) || []; } catch (_) { errs = []; }
          const ok = errs.length === 0;
          return `<span class="cls-pill ${ok ? 'ok' : 'no'}" title="${esc(ok ? cls.name : (errs[0] || 'Недоступно'))}">${esc(cls.icon || '')} ${esc(cls.name)}${ok ? '' : ' ✕'}</span>`;
        }).join('');
        return `<div class="help-sub"><div class="hs-name">${esc(sr.name)} ${schools.length ? `<span class="muted-sm">(школы: ${schools.map(x => esc(SCHOOL_NAMES[x] || x)).join(', ')})</span>` : '<span class="muted-sm">(магия недоступна)</span>'}</div><div class="cls-pills">${classesHtml}</div></div>`;
      }).join('');
      return `<div class="help-race panel-soft"><b>${esc(r.icon || RACE_FALLBACK_ICONS[r.id] || '')} ${esc(r.name)}</b><div class="muted-sm">${esc(r.racial_bonus?.name || '')}: ${esc(r.racial_bonus?.desc || '')}</div>${subLines}</div>`;
    }).join('');

    const schoolRows = Object.keys(SCHOOL_STYLE).map(sid => {
      const st = SCHOOL_STYLE[sid];
      const br = MAGE_SCHOOL_BRANCHES?.[sid];
      const names = (br?.talents || []).filter(t => t.kind === 'active').map(t => t.name).join(', ');
      return `<li><b style="color:${esc(st.color)}">${esc(st.icon)} ${esc(SCHOOL_NAMES[sid] || sid)}</b> — ${esc(st.desc)}${names ? ` <span class="muted-sm">(активные: ${esc(names)})</span>` : ''}</li>`;
    }).join('');

    const bc = this._battleCosts(state);

    return `
      <div class="help-wrap">
        <details open class="help-sec"><summary>⚡ Очки действия (ОД), стоимость боя и эликсир бодрости</summary>
          <div class="help-sec-body">
            <p>Теперь бои тратят <b>ОД (⚡)</b> — поэтому каждое сражение — осознанный выбор. ОД списываются <b>один раз при старте боя</b> и больше во время раундов не снимаются:</p>
            <ul>
              <li><b>Охота (обычный враг)</b> — <b>${int(bc.mob, 5)} ОД</b> · <b>Элита Хаоса</b> — <b>${int(bc.elite, 8)} ОД</b> · <b>Босс</b> — <b>${int(bc.boss, 15)} ОД</b> · <b>Дуэль на арене</b> — <b>${int(bc.pvp, 10)} ОД</b>. В бою стоимость написана прямо на кнопках.</li>
              <li>Если ОД не хватает, кнопка боя серая и под ней видна причина («Недостаточно ОД…»). Максимум ОД — 100.</li>
              <li>ОД восстанавливаются <b>со временем сами</b> (примерно 2 ОД в минуту), а в <b>Столице Империи</b> бесплатный <b>Отдых</b> мгновенно восстанавливает здоровье и ОД. «Привал» в диком регионе стоит 15 ОД (если не бесплатный).</li>
              <li><b>Переходы между регионами</b> тоже тратят ОД — от 10 до 30 в зависимости от соседства. Планируй маршрут: в безопасном городе врагов нет.</li>
            </ul>
            <p><b>⚡ Эликсир бодрости (зелье ОД)</b> — восстанавливает <b>+20 ОД</b>:</p>
            <ul>
              <li>Выпадает после <b>победы</b> (шанс: моб ~15%, элита ~22%, босс ~45%, дуэль ~10%) и продаётся в <b>Магазине</b> в разделе «Зелья».</li>
              <li>Пьётся <b>только вне боя</b>: из сумки кнопкой «Выпить (+20 ОД)» или быстрой кнопкой «Выпить эликсир ОД» прямо на карте (и на арене). В бою его нет на нижней панели зелий.</li>
              <li>Если ОД уже полные, кнопка неактивна — <b>эликсир не тратится зря</b>. Возврат эликсиров с побед меньше затрат ОД на бои, поэтому «вечного двигателя» без регенерации нет — комбинируй отдых, регенерацию и эликсиры!</li>
            </ul>
          </div>
        </details>

        <details open class="help-sec"><summary>🎯 Уровень врага и как считается опыт</summary>
          <div class="help-sec-body">
            <ul>
              <li>В блоке <b>«Испытание врага»</b> на карте (и в модалке «Арена») выбери уровень противника от <b>1 до 60</b>: кнопками <b>− / +</b>, вводом числа, ползунком или быстрыми чипами «Как я», «−5», «+5», «+10». Уровень сохраняется при переключении регионов и используется в охоте, у элиты, у боссов и на арене.</li>
              <li><b>Базовый опыт уменьшен</b> по сравнению с ранней версией: путь до 10 уровня занимает порядка <b>30–55 боёв</b> с равными по силе врагами (выполнение заданий заметно ускоряет рост).</li>
              <li><b>Противник ниже тебя на 5 уровней и больше</b> — победа даёт <b>0 опыта</b> (плашка с пояснением в итогах боя). Зато <b>золото, убийства для заданий и добыча начисляются как обычно</b>!</li>
              <li><b>Противник сильнее тебя на 5 уровней и больше</b> — за победу начисляется <b>бонус +10–20% к базовому опыту</b> (золотая плашка в итогах боя). Но и бьёт такой враг намного больнее: используй щиты, защиту и оглушения.</li>
              <li>Если разница уровней от −4 до +4 — получаешь обычный опыт врага. Тратить ОД выгоднее всего на врагов близкого или чуть большего уровня.</li>
            </ul>
          </div>
        </details>

        <details class="help-sec"><summary>🛡️ Грейды вещей, уровень экипировки и прокачка</summary>
          <div class="help-sec-body">
            <p>У каждой вещи есть <b>грейд</b> (цвет рамки и плашки), <b>уровень вещи</b> и характеристики. Цвет текста в карточках тоже подсказывает грейд:</p>
            <div class="help-grades">
              <span class="grade-tag rarity-common">Обычный</span>
              <span class="grade-tag rarity-uncommon">Необычный</span>
              <span class="grade-tag rarity-rare">Редкий</span>
              <span class="grade-tag rarity-epic">Эпический</span>
              <span class="grade-tag rarity-legendary">Легендарный</span>
            </div>
            <ul>
              <li>Чем выше уровень врага, тем чаще падают вещи более высокого грейда и уровня. Не все редкие и легендарные вещи есть в магазине — часть можно выбить только в бою!</li>
              <li><b>Прокачка вещи (+1 … +15)</b> в разделе «Сумка» — кнопка <b>«Прокачать за … 💰»</b>. Прокачивать можно и <b>надетую</b> на герое вещь (прямо в карточке слота), и вещь из сумки.</li>
              <li>Каждый уровень прокачки даёт <b>+10% к плоским характеристикам вещи</b> (АТК, защита, HP, сила заклинаний) и мягко усиливает крит/уклонение. Наивысший уровень — <b>+15</b>.</li>
              <li>Цена зависит от ценности предмета и растёт с каждым уровнем прокачки. Название прокачанной вещи получает суффикс, например <b>«Рунный клинок +7»</b>. Если золота не хватает, кнопка подсвечивает причину.</li>
            </ul>
          </div>
        </details>

        <details class="help-sec"><summary>👥 До 15 героев на аккаунте: «Мои герои»</summary>
          <div class="help-sec-body">
            <ul>
              <li>На одном аккаунте можно иметь до <b>15 персонажей</b> одновременно. У каждого свой уровень, таланты, школа магии, экипировка, сумка и текущий регион.</li>
              <li>Открой <b>«Герои»</b> — первая кнопка нижней панели с иконкой 👥 (или «Меню» → «Мои герои»). Здесь список всех героев с их уровнем, здоровьем и регионом.</li>
              <li>Кнопка <b>«Выбрать героя»</b> мгновенно переключает активного персонажа. У активного героя золотая рамка, плашка «Выбран сейчас» и кнопка <b>«Анкета и характеристики»</b>.</li>
              <li>Кнопка <b>«Создать нового героя (N/15)»</b> внизу окна переносит в мастер создания: <b>прежние герои не удаляются</b>, новый просто добавляется в ростер. При 15/15 кнопка неактивна, пока не удалите одного из героев.</li>
              <li>Маленькая кнопка корзины 🗑 на карточке героя удаляет выбранного персонажа — <b>всегда с окном подтверждения</b>. Удалять героя можно и из его «Анкеты». Если удалили последнего героя, игра предложит создать нового.</li>
            </ul>
          </div>
        </details>

        <details class="help-sec"><summary>⚔️ Классы и ограничения по расам и подрасам</summary>
          <div class="help-sec-body">
            <p>В игре 5 классов: <b>Воин</b> (танк и мастер клинка), <b>Маг</b> (повелитель стихий), <b>Разбойник</b> (криты, яды и скрытность), <b>Охотник</b> (дальний бой и ловушки) и <b>Шаман</b> (исцеление духов и поддержка).</p>
            <ul>
              <li><b>Маги</b> есть не у всех: гномы не владеют магией совсем. У людей, вампиров, эльфов и зеленокожих список доступных школ зависит от расы и подрасы.</li>
              <li><b>Разбойник</b> недоступен у: подданных Бретонии, рыжебородых гномов, Дома Некрономикона, высших эльфов и диких орков.</li>
              <li><b>Шаман</b> доступен только двум наследиям: <b>Лесные эльфы</b> и <b>Дикие орки</b>.</li>
            </ul>
            ${raceBlocks}
          </div>
        </details>

        <details class="help-sec"><summary>🔮 Школы магии и кто их изучает</summary>
          <div class="help-sec-body">
            <p>Каждый маг выбирает <b>одну школу</b> — от неё зависит ветка талантов <b>A</b> и доступные заклинания. Ветка <b>B</b> у всех магов общая («Фокус»: щит и сила заклинаний).</p>
            <ul>${schoolRows}</ul>
            <p class="muted-sm">Доступ по народам: люди — почти все школы; вампиры — Тьма и Огонь; лесные эльфы — Жизнь и Зверь; высшие эльфы — Свет, Огонь, Жизнь; тёмные эльфы — Тьма и Огонь; зеленокожие — Магия Зелёных.</p>
          </div>
        </details>

        <details class="help-sec"><summary>🌳 Таланты и ветки A, B, C</summary>
          <div class="help-sec-body">
            <ul>
              <li><b>Ветка A</b> — главный путь класса (или выбранной школы магии), <b>Ветка B</b> — альтернативный стиль боя.</li>
              <li>Каждый новый уровень даёт <b>+1 очко талантов</b> (одно очко есть уже на старте). Изученный активный талант сразу появляется на панели боя!</li>
              <li><b>Ветка C</b> — уникальный путь твоей подрасы (например, «Праведный путь (Паладин)» у жителя Империи). Она открывается с <b>10 уровня</b> и после вложения <b>5 очков в ветки A и B</b>.</li>
              <li>В каждую ветку можно вложить не больше <b>25 талантов</b>. Сброс талантов бесплатный — можно смело пробовать разные сборки.</li>
            </ul>
          </div>
        </details>

        <details class="help-sec"><summary>🛡 Боевая система и намерение врага</summary>
          <div class="help-sec-body">
            <ul>
              <li>Бой идёт <b>по раундам</b>. Ты ходишь первым: <b>Атака</b>, изученные умения, <b>Зелье</b> или <b>Защита</b>, после чего действует враг.</li>
              <li><b>Намерение врага</b> показывает, что он сделает на своём ходу. Если горит красная плашка <b>«ОПАСНО!»</b> — жми <b>Защиту</b> (снижает урон наполовину и даёт щит), поставь <b>щит</b> заклинанием или <b>оглуши</b> врага.</li>
              <li><b>Щит</b> (голубая полоска) поглощает урон первым, <b>Оглушение</b> заставляет бойца пропустить ход, <b>уклонение</b> позволяет избежать атаки полностью, а <b>вампиризм</b> возвращает часть нанесённого урона в здоровье.</li>
              <li>У активных умений есть <b>перезарядка</b> в раундах — следи за счётчиком ⏳ на кнопке. Перед выбором действия можно выпить <b>зелье лечения</b>.</li>
              <li>Здоровье сохраняется между боями, но после поражения герой остаётся жив (минимум с 1 HP) и возвращается в мир.</li>
            </ul>
          </div>
        </details>

        <details class="help-sec"><summary>🗺 Карта, переходы и путешествие</summary>
          <div class="help-sec-body">
            <ul>
              <li>Выбери соседний регион на мини-карте или в списке и нажми <b>«Идти сюда»</b> — переход стоит указанное число <b>ОД</b> (⚡). Перемещаться можно только между соседними регионами, охотиться — только в том регионе, где ты сейчас находишься.</li>
              <li>В безопасном городе нет врагов, зато работают <b>Магазин</b> и бесплатный <b>Отдых</b> (восстанавливает и здоровье, и ОД). В диких землях «Привал» лечит здоровье за 15 ОД.</li>
              <li>В боях защищайся от тяжёлых ударов боссов — прямое лобовое столкновение без щитов и оглушений губительно. Здоровье сохраняется между боями, после поражения герой остаётся жив (минимум 1 HP).</li>
            </ul>
          </div>
        </details>

        <details class="help-sec"><summary>📜 Задания, содружества и арена</summary>
          <div class="help-sec-body">
            <ul>
              <li><b>Задания</b> — поручения на убийство врагов, боссов, переходы и победы на арене. Когда шкала прогресса полна, нажми «Забрать награду» в разделе «Задания». На кнопке «Задания» загорается бейдж с числом готовых наград.</li>
              <li><b>Содружества</b> — гильдии с полезными постоянными бонусами. Можно бесплатно вступить в одно из содружеств NPC или основать своё за 150 золота.</li>
              <li><b>Арена</b> — дуэли с героями под управлением ИИ. Начальный рейтинг — 1000. Победа приносит +25 рейтинга, золото и опыт.</li>
              <li><b>Сумка и инвентарь</b> — надетые предметы дают статы сразу. В сумке выбери любую вещь, чтобы сравнить её с надетой (зелёные ▲ — прибавка, красные ▼ — потеря), прокачать за золото, надеть или продать лишнее.</li>
            </ul>
          </div>
        </details>
      </div>`;
  }

  _modalConfirm(state) {
    const md = state.modalData || {};
    const key = String(md.actionKey || '');
    const isDelete = key.startsWith('deleteCharacter:') || md.confirmLabel === 'Удалить';
    const label = md.confirmLabel ? String(md.confirmLabel) : (isDelete ? 'Удалить' : 'Подтвердить');
    return `
      <div class="confirm-box">
        <div class="confirm-icon">${isDelete ? '🗑' : '❗'}</div>
        <h3 class="confirm-title">${esc(md.title || 'Подтверди действие')}</h3>
        <p class="confirm-text">${esc(md.text || 'Ты уверен, что хочешь продолжить?')}</p>
        <div class="modal-footer-actions center-actions">
          <button type="button" class="btn btn-ghost" data-act="closeModal">Отмена</button>
          <button type="button" class="btn ${isDelete ? 'btn-danger' : 'btn-primary'}" data-act="confirmAction" data-key="${esc(key)}">${esc(label)}</button>
        </div>
      </div>`;
  }

  _modalBattleResult(state) {
    const md = state.modalData || {};
    const b = state.battle || {};
    const rawRes = md.result || b.status || 'won';
    const res = rawRes === 'victory' ? 'won' : rawRes;
    const headMap = {
      won: ['🏆', 'Победа!', 'result-won'],
      lost: ['💀', 'Поражение', 'result-lost'],
      fled: ['🏃', 'Отступление', 'result-fled'],
    };
    const [icon, title, cls] = headMap[res] || headMap.won;
    const xp = int(md.xp, 0), gold = int(md.gold, 0), levels = int(md.levelsUp, 0);
    const bonusPct = Math.max(0, int(md.xpBonusPct, 0));
    const xpNote = md.xpNote ? String(md.xpNote) : '';

    const bcKind = md.kind || b.kind || (md.ratingDelta !== undefined ? 'pvp' : 'mob');
    const apRaw = md.apCost ?? b.apCost;
    const apSpent = apRaw !== undefined && apRaw !== null && Number.isFinite(Number(apRaw))
      ? Math.max(0, int(apRaw))
      : this._battleAp(state, ['mob', 'elite', 'boss', 'pvp'].includes(bcKind) ? bcKind : 'mob').cost;
    const eLvlRaw = md.enemyLevel ?? b.enemyLevel ?? b.enemy?.level;

    const lootIds = Array.isArray(md.loot) ? md.loot.filter(Boolean) : [];
    let lootNames = Array.isArray(md.lootNames) ? md.lootNames.filter(x => x !== null && x !== undefined && String(x) !== '') : null;
    if (!lootNames || !lootNames.length) {
      lootNames = lootIds.map(id => this._itemView(state, id)?.name || ITEMS[id]?.name || String(id));
    }
    const lootItems = lootNames.map((n, idx) => {
      let id = (lootIds.length === lootNames.length && lootIds[idx]) ? String(lootIds[idx]) : '';
      if (!id) {
        id = Object.keys(ITEMS || {}).find(k => ITEMS[k]?.name === String(n)) || '';
      }
      const isAp = id === 'ap_potion' || /бодрости/i.test(String(n));
      return { name: String(n), isAp };
    });
    const ratingDelta = md.ratingDelta;

    return `
      <div class="result-box ${cls}">
        <div class="result-icon">${icon}</div>
        <h2 class="result-title">${esc(title)}</h2>
        ${eLvlRaw !== undefined && eLvlRaw !== null && Number.isFinite(Number(eLvlRaw)) ? `<div class="result-enemy-lvl">Уровень противника: ${int(eLvlRaw, 1)}</div>` : ''}
        ${md.summary ? `<p class="result-summary">${esc(md.summary)}</p>` : ''}
        <div class="result-rewards">
          <div class="rr-row"><span>Потрачено на бой</span><b class="ap-spent-text">${apSpent} ОД ⚡</b></div>
          ${res !== 'fled' ? `
            <div class="rr-row"><span>Опыт (XP)</span><b class="${xp === 0 ? 'xp-zero-text' : 'xp-text'}">${xp === 0 ? '0' : '+' + xp}</b></div>
            <div class="rr-row"><span>Золото</span><b class="gold-text">${gold >= 0 ? '+' : ''}${gold} 💰</b></div>
          ` : '<div class="muted center">Ты покинул поле боя без награды, но сохранил жизнь. Потраченные на старт ОД не возвращаются.</div>'}
          ${res === 'won' && xp === 0 ? `<div class="xp-note-warn">${esc(xpNote || 'Противник ниже на 5+ уровней — опыт не начисляется. Золото и добыча получены.')}</div>` : ''}
          ${res === 'won' && bonusPct > 0 ? `<div class="xp-bonus-gold">Бонус за сильного противника: +${bonusPct}% опыта!</div>` : ''}
          ${xp === 0 && xpNote && res !== 'won' ? `<div class="xp-note-warn">${esc(xpNote)}</div>` : ''}
          ${levels > 0 ? `<div class="level-up-banner">✨ Новый уровень! Получено повышений: +${levels} (очки талантов в «Древе талантов»)</div>` : ''}
          ${ratingDelta !== undefined && ratingDelta !== null ? `<div class="rr-row"><span>Рейтинг арены</span><b class="${num(ratingDelta) >= 0 ? 'good-text' : 'bad-text'}">${num(ratingDelta) >= 0 ? '+' : ''}${int(ratingDelta)}</b></div>` : ''}
        </div>
        ${lootItems.length ? `<div class="loot-box"><div class="muted-sm">Добыча из боя:</div>${lootItems.map(li => li.isAp
          ? `<div class="loot-item loot-item-ap">⚡ ${esc(li.name)} <span class="loot-tag-ap">ОД</span></div>`
          : `<div class="loot-item">🎁 ${esc(li.name)}</div>`).join('')}</div>` : ''}
        <button type="button" class="btn btn-primary btn-big result-continue" data-act="closeBattleResult">Продолжить</button>
      </div>`;
  }
}

export default GameUI;
