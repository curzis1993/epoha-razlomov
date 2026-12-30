// Центральный интегратор «Эпохи Разломов»: связывает движок (core), 3D-сцену (scene),
// интерфейс (ui) и платформенный мост (bridge) для ПК, мобильных, Telegram и VK.

import { Platform } from './bridge/platform.js';
import * as R from './core/roster.js';

const SAVE_KEY = 'rift_age_save_v1';
const SETTINGS_KEY = 'rift_age_settings_v1';

// Запасное распределение боссов по регионам, если в data.js у региона нет поля bosses.
const REGION_BOSSES_FALLBACK = {
  town: [],
  plains: [],
  forest: ['nurgle'],
  mountains: ['khorne'],
  swamp: ['slaanesh'],
  rift: ['tzinch'],
  citadel: ['archaon'],
};

const STARTER_WEAPON = {
  warrior: 'rusty_sword',
  mage: 'bone_staff',
  shaman: 'bone_staff',
  rogue: 'rogue_daggers',
  hunter: 'short_bow',
};

const DEFAULT_CREATION = {
  raceId: 'human',
  subraceId: 'empire',
  classId: 'warrior',
  school: null,
  name: '',
};

const state = {
  platform: { label: 'ПК / Браузер', isMobile: false },
  screen: 'create',
  modal: null,
  modalData: null,
  busy: false,
  busyText: '',
  quality: 'high',
  muted: false,
  shake: true,
  char: null,
  roster: null,          // мульти-ростер: { version:2, activeId, nextSeq, chars } (до 15 героев)
  selectedEnemyLevel: 1, // выбранный игроком уровень противника (1..60)
  selectedRegionId: 'plains',
  creation: { ...DEFAULT_CREATION },
  battle: null,
};

let D = null;          // data.js namespace
let E = null;          // engine.js namespace
let world = null;      // World3D instance
let ui = null;         // GameUI instance
let turnGeneration = 0; // токен для отмены старых циклов анимации боя

// Безопасный вызов методов 3D-сцены: декорации не должны ронять игровую логику.
function safeWorld(method, ...args) {
  if (!world || typeof world[method] !== 'function') return undefined;
  try {
    const res = world[method](...args);
    if (res && typeof res.catch === 'function') {
      return res.catch((err) => console.warn('[World3D]', method, err));
    }
    return res;
  } catch (err) {
    console.warn('[World3D]', method, err);
    return undefined;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saveGame(quiet = true) {
  try {
    if (state.roster) {
      // state.char — это та же ссылка, что и roster.chars[roster.activeId].
      // Если игрок удалил всех героев, сохраняем пустой ростер v2 (а НЕ null), чтобы старый сейв не воскрес.
      await Platform.saveData(SAVE_KEY, state.roster);
    } else if (state.char) {
      await Platform.saveData(SAVE_KEY, state.char);
    }
  } catch (err) {
    if (!quiet) ui?.showToast('Не удалось сохранить игру', 'error');
  }
}

async function saveSettings() {
  try {
    await Platform.saveData(SETTINGS_KEY, {
      muted: state.muted,
      quality: state.quality,
      shake: state.shake,
    });
  } catch (_) { /* игнорируем */ }
}

function syncBackButton() {
  if (state.modal) {
    Platform.showBackButton(() => actions.closeModal());
  } else {
    Platform.hideBackButton();
  }
}

function allowedSchoolsFor(raceId, subraceId) {
  const race = D.RACES[raceId];
  const sub = (D.SUB_RACES && D.SUB_RACES[subraceId]) ||
    (race && Array.isArray(race.subraces)
      ? race.subraces.find((s) => (s.id || s) === subraceId)
      : null);
  if (!race) return [];
  const list = (sub && sub.allowed_mage_schools) || race.allowed_mage_schools || [];
  return Array.isArray(list) ? list : [];
}

function normalizeCreationSelection() {
  const c = state.creation;
  const race = D.RACES[c.raceId] || D.RACES.human;
  const subs = race.subraces || [];
  const validSubIds = subs.map((s) => (typeof s === 'string' ? s : s.id));
  if (!validSubIds.includes(c.subraceId)) c.subraceId = validSubIds[0];

  // Если класс недоступен для новой расы/подрасы — возвращаем к воину.
  // Для проверки доступности самого класса мага подставляем разрешённую школу этой подрасы.
  const errs = E.validateCharacter(c.raceId, c.subraceId, c.classId, c.school);
  const probeSchool = allowedSchoolsFor(c.raceId, c.subraceId)[0] || null;
  const nonSchoolErrors = E.validateCharacter(c.raceId, c.subraceId, c.classId, probeSchool);
  if (c.classId !== 'mage' && errs.length > 0) c.classId = 'warrior';
  if (c.classId === 'mage' && nonSchoolErrors.length > 0) c.classId = 'warrior';

  if (c.classId === 'mage') {
    const schools = allowedSchoolsFor(c.raceId, c.subraceId);
    if (!schools.includes(c.school)) {
      c.school = schools.length === 1 ? schools[0] : null;
    }
  } else {
    c.school = null;
  }
}

function previewHeroObject(nameOverride) {
  if (state.screen === 'create' || !state.char) {
    const c = state.creation;
    const school = c.classId === 'mage'
      ? (c.school || allowedSchoolsFor(c.raceId, c.subraceId)[0] || 'fire')
      : null;
    const weapon = STARTER_WEAPON[c.classId] || 'rusty_sword';
    return {
      name: nameOverride || c.name || 'Герой',
      race_id: c.raceId,
      subrace_id: c.subraceId,
      class_id: c.classId,
      mage_school: school,
      level: 1,
      equipment: { weapon, armor: null, helmet: null, cloak: null, ring: null, trinket: null },
    };
  }
  return state.char;
}

function buildRegionInfo() {
  if (!state.char || !D) return null;
  const curId = state.char.region_id;
  const selId = state.selectedRegionId && D.REGIONS[state.selectedRegionId]
    ? state.selectedRegionId
    : curId;
  const curReg = D.REGIONS[curId] || D.REGIONS.plains;
  const reg = D.REGIONS[selId] || D.REGIONS.plains;
  const neighbors = (curReg.neighbors || []).map((nid) => {
    const nr = D.REGIONS[nid];
    if (!nr) return null;
    const cost = nr.ap_cost || 0;
    const canTravel = state.char.ap >= cost;
    return {
      id: nid,
      name: nr.name,
      ap_cost: cost,
      canTravel,
      reason: canTravel ? '' : `Нужно ${cost} ОД`,
    };
  }).filter(Boolean);

  const isCurrent = selId === curId;
  const isNeighbor = (curReg.neighbors || []).includes(selId);
  let canTravel = !isCurrent && isNeighbor && state.char.ap >= (reg.ap_cost || 0);
  let travelReason = '';
  if (isCurrent) travelReason = 'Вы уже в этом регионе';
  else if (!isNeighbor) travelReason = 'Регион не соседний с текущим — путь идёт через соседние области';
  else if (state.char.ap < (reg.ap_cost || 0)) travelReason = `Недостаточно ОД (нужно ${reg.ap_cost})`;

  const bosses = reg.bosses || REGION_BOSSES_FALLBACK[selId] || [];
  return {
    id: selId,
    data: { ...reg, id: selId, bosses },
    isCurrent,
    canTravel,
    travelReason,
    travelCost: reg.ap_cost || 0,
    neighbors,
  };
}

function rosterMaxCount() {
  return (R && R.MAX_CHARACTERS) || (D && D.MAX_CHARACTERS) || 15;
}

function ensureRoster() {
  if (!state.roster || typeof state.roster !== 'object' || !state.roster.chars) {
    state.roster = R.createRoster();
  }
  return state.roster;
}

function clampEnemyLevel(val, fallback = 1) {
  const n = Number(val);
  if (!Number.isFinite(n)) return Math.max(1, Math.min(60, Math.round(fallback) || 1));
  return Math.max(1, Math.min(60, Math.round(n)));
}

function ensureCharDefaults(c) {
  if (!c || typeof c !== 'object') return c;
  if (!c.equipment) c.equipment = { weapon: null, armor: null, helmet: null, cloak: null, ring: null, trinket: null };
  if (!c.inventory) c.inventory = { health_potion: 2 };
  if (!c.item_upgrades || typeof c.item_upgrades !== 'object') c.item_upgrades = {};
  if (typeof c.max_ap !== 'number' || c.max_ap < 1) c.max_ap = 100;
  if (typeof c.ap !== 'number') c.ap = c.max_ap;
  if (typeof c.region_id !== 'string' || !D.REGIONS[c.region_id]) c.region_id = 'plains';
  if (typeof c.level !== 'number' || c.level < 1) c.level = 1;
  return c;
}

function syncActiveCharFromRoster() {
  const roster = ensureRoster();
  state.char = R.getActiveCharacter(roster) || null;
  if (state.char) {
    ensureCharDefaults(state.char);
    state.selectedRegionId = state.char.region_id || 'plains';
  }
  return state.char;
}

function buildRosterInfo() {
  const max = rosterMaxCount();
  const list = [];
  if (state.roster && state.roster.chars) {
    for (const [id, c] of Object.entries(state.roster.chars)) {
      if (!c || typeof c !== 'object') continue;
      let maxHp = Number(c.max_hp) || Number(c.hp) || 100;
      try {
        const st = E.computeStats(c);
        if (st && st.hp) maxHp = st.hp;
      } catch (_) { /* оставляем текущий hp */ }
      const sub = D.SUB_RACES && D.SUB_RACES[c.subrace_id];
      const subName = (sub && sub.name) || c.subrace_id || '';
      const raceName = D.RACES[c.race_id]?.name || c.race_id || '';
      let className = D.CLASSES[c.class_id]?.name || c.class_id || '';
      if (c.class_id === 'mage' && c.mage_school && D.SCHOOLS?.[c.mage_school]?.name) {
        className = `${className} · ${D.SCHOOLS[c.mage_school].name}`;
      }
      const raceLabel = subName && !raceName.toLowerCase().includes(String(subName).toLowerCase())
        ? `${raceName} · ${subName}`
        : raceName;
      const hp = Math.max(0, Math.min(maxHp, Math.round(Number(c.hp) || 0)));
      list.push({
        id,
        name: c.name || 'Герой',
        raceLabel: raceLabel || raceName,
        subraceLabel: subName,
        classLabel: className,
        level: c.level || 1,
        regionLabel: D.REGIONS[c.region_id]?.name || c.region_id || '',
        hp,
        maxHp,
        isActive: Boolean(state.roster && state.roster.activeId === id),
      });
    }
  }
  const count = list.length;
  const canCreate = count < max;
  return {
    count,
    max,
    canCreate,
    limitReason: canCreate ? '' : `Достигнут максимум — ${max} персонажей на аккаунте`,
    activeId: state.roster ? state.roster.activeId : null,
    list,
  };
}

function buildState() {
  const char = state.char;
  let stats = null;
  let quests = [];
  let shopItems = [];
  let guildsList = [];
  let combatActions = [];
  if (char && E) {
    try { stats = E.computeStats(char); } catch (e) { console.warn(e); }
    try { quests = E.getQuestsInfo(char); } catch (e) { console.warn(e); }
    try { shopItems = E.getShopItems(char); } catch (e) { console.warn(e); }
    try { guildsList = E.getAvailableGuilds(); } catch (e) { console.warn(e); }
    if (state.screen === 'battle' && state.battle && state.battle.status === 'active') {
      try { combatActions = E.getPlayerActions(char, state.battle); } catch (e) { console.warn(e); }
    }
  }
  return {
    platform: state.platform,
    screen: state.screen,
    modal: state.modal,
    modalData: state.modalData,
    busy: state.busy,
    busyText: state.busyText,
    quality: state.quality,
    muted: state.muted,
    shake: state.shake,
    char,
    stats,
    quests,
    shopItems,
    guildsList,
    selectedRegionId: state.selectedRegionId,
    regionInfo: buildRegionInfo(),
    creation: state.creation,
    battle: state.battle,
    combatActions,
    rosterInfo: buildRosterInfo(),
    selectedEnemyLevel: clampEnemyLevel(state.selectedEnemyLevel, char ? char.level : 1),
    battleCosts: (() => {
      const fallback = { mob: 5, elite: 8, boss: 15, pvp: 10 };
      const out = { ...fallback, ...(D.BATTLE_AP_COST || {}) };
      if (E && typeof E.getBattleApCost === 'function') {
        for (const k of Object.keys(out)) {
          try { out[k] = E.getBattleApCost(k); } catch (_) { /* оставляем fallback */ }
        }
      }
      return out;
    })(),
    battleApInfo: (() => {
      const res = {};
      const costs = { mob: 5, elite: 8, boss: 15, pvp: 10, ...(D.BATTLE_AP_COST || {}) };
      for (const k of ['mob', 'elite', 'boss', 'pvp']) {
        if (!char || !E) {
          res[k] = { cost: costs[k], ok: false, reason: char ? '' : 'Сначала создайте героя' };
        } else if (typeof E.canStartBattle === 'function') {
          try { res[k] = E.canStartBattle(char, k); } catch (_) { res[k] = { cost: costs[k], ok: true, reason: '' }; }
        } else {
          res[k] = { cost: costs[k], ok: char.ap >= costs[k], reason: char.ap >= costs[k] ? '' : 'Недостаточно ОД' };
        }
      }
      return res;
    })(),
    itemViews: (() => {
      if (!D || !D.ITEMS) return {};
      const views = {};
      for (const id of Object.keys(D.ITEMS)) {
        try {
          if (E && typeof E.getItemView === 'function') {
            views[id] = E.getItemView(id, char);
          } else {
            const it = D.ITEMS[id];
            views[id] = { id, ...it, baseName: it.name, baseLevel: it.level || 1, plus: 0, grade: it.grade || it.rarity || 'common', gradeName: D.GRADE_NAMES?.[it.grade || it.rarity] || '', upgrade: { level: 0, maxLevel: 15, cost: 0, canEnhance: false, reason: '' } };
          }
        } catch (err) {
          console.warn('getItemView failed for', id, err);
        }
      }
      return views;
    })(),
  };
}

function renderFull() {
  if (!ui) return;
  ui.render(buildState());
  syncBackButton();
}

function renderLive() {
  if (!ui) return;
  if (typeof ui.renderBattleLive === 'function') {
    ui.renderBattleLive(buildState());
  } else {
    ui.render(buildState());
  }
}

function resultOf(res, successText) {
  if (res && res.ok) {
    if (successText) ui?.showToast(successText, 'good');
    saveGame(true);
    renderFull();
    return true;
  }
  const reason = (res && res.reason) || 'Действие невозможно';
  ui?.showToast(reason, 'warn');
  renderFull();
  return false;
}

async function leaveBattleToMap() {
  turnGeneration++;
  state.battle = null;
  state.modal = null;
  state.modalData = null;
  state.busy = false;
  state.busyText = '';
  state.screen = 'map';
  state.selectedRegionId = state.char ? state.char.region_id : 'plains';
  if (state.char) {
    safeWorld('setRegionTheme', state.char.region_id);
    safeWorld('showRegionIdle', state.char, state.char.region_id);
  }
  await saveGame(true);
  renderFull();
}

function startBattleCommon(char, enemyId, kind) {
  if (!char || state.busy) return;
  E.regenerateAp(char, Date.now());
  const normKind = kind === 'arena' ? 'pvp' : (kind || 'mob');
  if (typeof E.canStartBattle === 'function') {
    try {
      const chk = E.canStartBattle(char, normKind);
      if (chk && !chk.ok) {
        ui?.showToast(chk.reason || 'Бой сейчас недоступен', 'warn');
        renderFull();
        return;
      }
    } catch (_) { /* движок проверит сам при startBattle */ }
  } else {
    const reg0 = D.REGIONS[char.region_id];
    if (normKind !== 'pvp' && reg0 && reg0.safe) {
      ui?.showToast('В безопасном городе нет врагов — отправляйтесь в соседний регион', 'info');
      return;
    }
  }
  const enemyLvl = clampEnemyLevel(state.selectedEnemyLevel, char.level || 1);
  state.selectedEnemyLevel = enemyLvl;
  try {
    let battle;
    if (normKind === 'pvp') {
      battle = E.startArenaBattle(char, enemyLvl);
    } else {
      const reg = D.REGIONS[char.region_id];
      let targetId = enemyId;
      if (!targetId) {
        const pool = (reg && reg.enemies && reg.enemies.length)
          ? reg.enemies
          : (D.CHAOS_ENEMIES || []).map((e) => e.id);
        targetId = pool[Math.floor(Math.random() * pool.length)];
      }
      battle = E.startBattle(char, targetId, normKind, enemyLvl);
    }
    if (!battle || !battle.enemy) throw new Error('Движок вернул пустой бой');
    state.battle = battle;
    state.modal = null;
    state.modalData = null;
    state.screen = 'battle';
    state.busy = false;
    state.busyText = '';
    turnGeneration++;
    Platform.hideMainButton();
    safeWorld('startBattle', char, battle, battle.kind === 'pvp' ? 'pvp' : kind);
    Platform.haptic('light');
    awaitSaveSoon();
    renderFull();
  } catch (err) {
    console.error(err);
    const msg = String(err && err.message ? err.message : err || 'Ошибка');
    ui?.showToast(msg.startsWith('Не удалось начать бой') ? msg : 'Не удалось начать бой: ' + msg, msg.includes('ОД') ? 'warn' : 'error');
    renderFull();
  }
}

function awaitSaveSoon() {
  saveGame(true);
}

const actions = {
  // --- Создание персонажа ---
  selectRace(id) {
    if (!D.RACES[id]) return;
    state.creation.raceId = id;
    normalizeCreationSelection();
    safeWorld('showHeroPreview', previewHeroObject());
    renderFull();
  },
  selectSubrace(id) {
    const race = D.RACES[state.creation.raceId];
    const ids = (race?.subraces || []).map((s) => (typeof s === 'string' ? s : s.id));
    if (!ids.includes(id)) return;
    state.creation.subraceId = id;
    normalizeCreationSelection();
    safeWorld('showHeroPreview', previewHeroObject());
    renderFull();
  },
  selectClass(id) {
    if (!D.CLASSES || !D.CLASSES[id]) return;
    const schoolProbe = id === 'mage' ? (allowedSchoolsFor(state.creation.raceId, state.creation.subraceId)[0] || null) : null;
    const probeErrs = E.validateCharacter(state.creation.raceId, state.creation.subraceId, id, schoolProbe);
    if (probeErrs.length) {
      ui?.showToast(probeErrs[0], 'warn');
      return;
    }
    state.creation.classId = id;
    normalizeCreationSelection();
    safeWorld('showHeroPreview', previewHeroObject());
    renderFull();
  },
  selectSchool(id) {
    const schools = allowedSchoolsFor(state.creation.raceId, state.creation.subraceId);
    if (!schools.includes(id)) {
      ui?.showToast('Эта школа магии недоступна выбранной подрасе', 'warn');
      return;
    }
    state.creation.school = id;
    safeWorld('showHeroPreview', previewHeroObject());
    renderFull();
  },
  previewHero(name) {
    if (typeof name === 'string') state.creation.name = name;
    safeWorld('showHeroPreview', previewHeroObject());
  },
  backCreation() {
    // Возврат на предыдущий логический шаг мастера создания (сброс класса -> подраса/раса).
    if (state.creation.classId !== 'warrior') state.creation.classId = 'warrior';
    else if (state.creation.subraceId !== DEFAULT_CREATION.subraceId) state.creation.subraceId = DEFAULT_CREATION.subraceId;
    else state.creation.raceId = DEFAULT_CREATION.raceId;
    normalizeCreationSelection();
    safeWorld('showHeroPreview', previewHeroObject());
    renderFull();
  },
  createHero(rawName) {
    const roster = ensureRoster();
    const existingCount = R.listRosterCharacters(roster).length;
    const maxChars = rosterMaxCount();
    if (existingCount >= maxChars) {
      ui?.showToast(`Достигнут лимит: до ${maxChars} персонажей на аккаунте. Выберите существующего или удалите лишнего в разделе «Герои».`, 'warn');
      state.modal = 'roster';
      renderFull();
      return;
    }
    const name = String(rawName || state.creation.name || '').trim() || 'Странник Разлома';
    const c = state.creation;
    normalizeCreationSelection();
    let school = c.school;
    if (c.classId === 'mage' && !school) {
      school = allowedSchoolsFor(c.raceId, c.subraceId)[0] || null;
      c.school = school;
    }
    const errors = E.validateCharacter(c.raceId, c.subraceId, c.classId, school);
    if (errors.length) {
      ui?.showToast(errors.join('. '), 'error');
      return;
    }
    try {
      const created = E.createCharacter(name.slice(0, 24), c.raceId, c.subraceId, c.classId, school);
      if (!created || !created.race_id) throw new Error('Ошибка создания персонажа');
      delete created.id; // id в ростере назначает roster.js по своему nextSeq
      ensureCharDefaults(created);
      const addRes = R.addCharacterToRoster(roster, created);
      if (!addRes || !addRes.ok) {
        ui?.showToast(addRes?.reason || 'Не удалось добавить персонажа в ростер', 'warn');
        return;
      }
      syncActiveCharFromRoster();
      const char = state.char;
      char.ap = char.max_ap; // при создании нового героя ОД полные для первых боёв
      state.selectedEnemyLevel = char.level || 1;
      state.battle = null;
      state.selectedRegionId = char.region_id;
      state.screen = 'map';
      state.modal = null;
      state.modalData = null;
      E.regenerateAp(state.char, Date.now());
      saveGame(true);
      safeWorld('setRegionTheme', char.region_id);
      safeWorld('showRegionIdle', char, char.region_id);
      ui?.showToast(`Герой ${char.name} вступает в Эпоху Разломов! (${existingCount + 1}/${maxChars})`, 'good');
      Platform.haptic('medium');
      renderFull();
    } catch (err) {
      ui?.showToast('Не удалось создать героя: ' + err.message, 'error');
    }
  },

  // --- Навигация и модальные окна ---
  goScreen(name) {
    if (name !== 'map' && name !== 'create') return;
    if (name === 'create' && (state.char || (state.roster && Object.keys(state.roster.chars).length > 0))) {
      actions.startCreateAdditionalHero();
      return;
    }
    state.screen = name;
    state.modal = null;
    renderFull();
  },
  openModal(name, data = null) {
    if (state.busy && state.screen === 'battle') return;
    state.modal = name;
    state.modalData = data;
    renderFull();
  },
  closeModal() {
    if (state.modal === 'battleResult') {
      actions.closeBattleResult();
      return;
    }
    state.modal = null;
    state.modalData = null;
    renderFull();
  },
  confirmAction(actionKey) {
    state.modal = null;
    state.modalData = null;
    const key = String(actionKey || '');
    if (key.startsWith('deleteCharacter:')) {
      const charId = key.slice('deleteCharacter:'.length);
      actions._performDeleteCharacter(charId);
      return;
    }
    if (key === 'resetCharacter') {
      // Обратная совместимость: не стираем весь аккаунт — удаляем только активного героя через общий путь.
      if (state.char) actions._performDeleteCharacter(state.char.id);
      return;
    }
  },

  // --- Карта, регионы, отдых ---
  selectRegion(regionId) {
    if (!D.REGIONS[regionId]) return;
    state.selectedRegionId = regionId;
    renderFull();
  },
  travel(regionId) {
    if (!state.char || state.busy) return;
    E.regenerateAp(state.char, Date.now());
    const target = regionId || state.selectedRegionId;
    const res = E.travelRegion(state.char, target);
    if (res && res.ok) {
      state.selectedRegionId = state.char.region_id;
      safeWorld('setRegionTheme', state.char.region_id);
      safeWorld('showRegionIdle', state.char, state.char.region_id);
      resultOf(res);
    } else {
      resultOf(res);
    }
  },
  rest() {
    if (!state.char || state.busy) return;
    resultOf(E.restAtCamp(state.char));
  },

  // --- Бои ---
  startFight(kind = 'mob', enemyId = null, levelOverride) {
    if (levelOverride !== undefined && levelOverride !== null && levelOverride !== '') {
      state.selectedEnemyLevel = clampEnemyLevel(levelOverride, state.selectedEnemyLevel);
    }
    startBattleCommon(state.char, enemyId, kind || 'mob');
  },
  startArena() {
    startBattleCommon(state.char, null, 'pvp');
  },
  async combatAction(actionObj) {
    const battle = state.battle;
    if (!state.char || !battle || battle.status !== 'active' || state.busy) return;
    const key = typeof actionObj === 'string' ? actionObj : actionObj?.key;
    const id = typeof actionObj === 'string' ? null : actionObj?.id;
    if (!key) return;

    state.busy = true;
    state.busyText = 'Ход боя и анимация…';
    const myToken = ++turnGeneration;
    renderLive();

    let events = [];
    const prePH = battle.playerHp;
    const preEH = battle.enemyHp;
    try {
      const res = E.performTurn(state.char, battle, key, id);
      events = (res && res.events) || [];
    } catch (err) {
      console.error('performTurn error:', err);
      state.busy = false;
      state.busyText = '';
      ui?.showToast('Ошибка хода: ' + err.message, 'error');
      renderFull();
      return;
    }
    await saveGame(true);

    // Плавные визуальные полоски: идём от значений ДО хода и применяем эффект каждого события.
    let vPH = prePH;
    let vEH = preEH;

    for (const ev of events) {
      if (myToken !== turnGeneration) return; // бой уже сменился/сброшен
      const p = safeWorld('playEvent', ev);
      if (p && typeof p.then === 'function') {
        await Promise.race([p, sleep(2600)]);
      }
      if (myToken !== turnGeneration) return;

      const t = ev.target || (ev.actor === 'player' ? 'enemy' : 'player');
      if ((ev.type === 'attack' || ev.type === 'dot') && !ev.dodged) {
        if (t === 'enemy') vEH = Math.max(0, vEH - (ev.damage || 0));
        else vPH = Math.max(0, vPH - (ev.damage || 0));
      }
      if (ev.type === 'heal') {
        if (t === 'enemy') vEH = Math.min(battle.enemyMaxHp, vEH + (ev.amount || 0));
        else vPH = Math.min(battle.playerMaxHp, vPH + (ev.amount || 0));
      }
      safeWorld('updateBars', {
        playerHp: vPH,
        playerMaxHp: battle.playerMaxHp,
        enemyHp: vEH,
        enemyMaxHp: battle.enemyMaxHp,
        playerShield: battle.playerShield || 0,
        enemyShield: battle.enemyShield || 0,
        playerStun: battle.playerStun || 0,
        enemyStun: battle.enemyStun || 0,
      });
      // Обновляем только HP/лог в UI без перерисовки кнопок.
      const liveState = buildState();
      liveState.battle = { ...battle, playerHp: vPH, enemyHp: vEH };
      if (ui) {
        if (typeof ui.renderBattleLive === 'function') ui.renderBattleLive(liveState);
        else ui.render(liveState);
      }
    }

    if (myToken !== turnGeneration) return;
    safeWorld('updateBars', {
      playerHp: battle.playerHp,
      playerMaxHp: battle.playerMaxHp,
      enemyHp: battle.enemyHp,
      enemyMaxHp: battle.enemyMaxHp,
      playerShield: battle.playerShield || 0,
      enemyShield: battle.enemyShield || 0,
      playerStun: battle.playerStun || 0,
      enemyStun: battle.enemyStun || 0,
    });
    state.busy = false;
    state.busyText = '';
    await saveGame(true);

    if (battle.status !== 'active') {
      const r = battle.rewards || {};
      state.modal = 'battleResult';
      state.modalData = { result: battle.status, ...r };
      Platform.haptic(battle.status === 'won' ? 'medium' : 'heavy');
    }
    renderFull();
  },
  closeBattleResult() {
    leaveBattleToMap();
  },

  // --- Инвентарь, экономика, таланты ---
  buyItem(itemId) {
    if (!state.char) return;
    resultOf(E.buyItem(state.char, itemId));
  },
  sellItem(itemId) {
    if (!state.char) return;
    resultOf(E.sellItem(state.char, itemId));
  },
  equip(itemId) {
    if (!state.char) return;
    resultOf(E.equipItem(state.char, itemId));
  },
  unequip(slot) {
    if (!state.char) return;
    resultOf(E.unequipItem(state.char, slot));
  },
  usePotionOut(itemId) {
    if (!state.char) return;
    resultOf(E.usePotionOutOfCombat(state.char, itemId));
  },
  learnTalent(talentId) {
    if (!state.char) return;
    resultOf(E.learnTalent(state.char, talentId));
  },
  resetTalents() {
    if (!state.char) return;
    resultOf(E.resetTalents(state.char), 'Очки талантов возвращены');
  },
  claimQuest(questId) {
    if (!state.char) return;
    resultOf(E.claimQuest(state.char, questId));
  },
  createGuild(name) {
    if (!state.char) return;
    const val = String(name || '').trim();
    if (val.length < 3) {
      ui?.showToast('Название содружества — минимум 3 символа', 'warn');
      return;
    }
    resultOf(E.createGuild(state.char, val));
  },
  joinGuild(guildId) {
    if (!state.char) return;
    resultOf(E.joinGuild(state.char, guildId));
  },
  leaveGuild() {
    if (!state.char) return;
    resultOf(E.leaveGuild(state.char), 'Вы покинули содружество');
  },

  // --- Мульти-ростер (до 15 персонажей), уровень врага и прокачка вещей ---
  openRoster() {
    actions.openModal('roster');
  },
  switchCharacter(charId) {
    const roster = ensureRoster();
    const res = R.setActiveCharacter(roster, charId);
    if (!res || !res.ok) {
      ui?.showToast(res?.reason || 'Персонаж не найден', 'warn');
      renderFull();
      return;
    }
    turnGeneration++;
    syncActiveCharFromRoster();
    state.battle = null;
    state.busy = false;
    state.busyText = '';
    state.modal = null;
    state.modalData = null;
    state.selectedEnemyLevel = clampEnemyLevel(state.char ? state.char.level : 1, 1);
    if (state.char) {
      E.regenerateAp(state.char, Date.now());
      state.selectedRegionId = state.char.region_id || 'plains';
      state.screen = 'map';
      safeWorld('setRegionTheme', state.char.region_id || 'plains');
      safeWorld('showRegionIdle', state.char, state.char.region_id || 'plains');
      saveGame(true);
      ui?.showToast(`Выбран герой: ${state.char.name} (ур. ${state.char.level})`, 'good');
      Platform.haptic('light');
    }
    renderFull();
  },
  startCreateAdditionalHero() {
    const roster = ensureRoster();
    const count = R.listRosterCharacters(roster).length;
    const maxChars = rosterMaxCount();
    if (count >= maxChars) {
      ui?.showToast(`Достигнут лимит — ${maxChars} персонажей на аккаунте. Выберите героя из списка или удалите лишнего.`, 'warn');
      state.modal = 'roster';
      renderFull();
      return;
    }
    state.modal = null;
    state.modalData = null;
    state.battle = null;
    // Сохраняем текущих героев в ростере; state.char остаётся активным в ростере,
    // а экран 'create' показывает превью нового (previewHeroObject учитывает state.screen === 'create').
    state.creation = { ...DEFAULT_CREATION, name: '' };
    state.screen = 'create';
    normalizeCreationSelection();
    safeWorld('setRegionTheme', 'plains');
    safeWorld('showHeroPreview', previewHeroObject());
    saveGame(true);
    renderFull();
  },
  deleteCharacter(charId) {
    const roster = ensureRoster();
    const target = roster.chars && roster.chars[charId];
    if (!target) {
      ui?.showToast('Персонаж не найден', 'warn');
      renderFull();
      return;
    }
    state.modal = 'confirm';
    state.modalData = {
      title: 'Удалить персонажа?',
      text: `Персонаж «${target.name || 'Герой'}» (ур. ${target.level || 1}) и весь его прогресс будут удалены безвозвратно. Остальные герои на аккаунте останутся.`,
      actionKey: 'deleteCharacter:' + charId,
      confirmLabel: 'Удалить',
    };
    renderFull();
  },
  _performDeleteCharacter(charId) {
    const roster = ensureRoster();
    const target = roster.chars && roster.chars[charId];
    if (!target) return;
    const deletedName = target.name || 'Герой';
    const wasActive = roster.activeId === charId;
    R.removeCharacterFromRoster(roster, charId);
    turnGeneration++;
    syncActiveCharFromRoster();
    state.modal = null;
    state.modalData = null;
    state.battle = null;
    state.busy = false;
    state.busyText = '';
    saveGame(true);
    if (!state.char) {
      state.screen = 'create';
      state.creation = { ...DEFAULT_CREATION, name: '' };
      safeWorld('setRegionTheme', 'plains');
      safeWorld('showHeroPreview', previewHeroObject());
      ui?.showToast(`Герой ${deletedName} удалён. Все слоты свободны — создайте нового!`, 'info');
    } else {
      if (wasActive) {
        state.selectedEnemyLevel = clampEnemyLevel(state.char.level, 1);
        state.screen = 'map';
        safeWorld('setRegionTheme', state.char.region_id || 'plains');
        safeWorld('showRegionIdle', state.char, state.char.region_id || 'plains');
        ui?.showToast(`Герой ${deletedName} удалён. Теперь активен: ${state.char.name}`, 'info');
      } else {
        // Если удалили неактивного, остаёмся на текущем экране (модалку ростера можно открыть снова).
        if (state.modal === null && state.screen !== 'map') state.screen = 'map';
        ui?.showToast(`Герой ${deletedName} удалён`, 'info');
      }
    }
    renderFull();
  },
  setEnemyLevel(level) {
    state.selectedEnemyLevel = clampEnemyLevel(level, state.char ? state.char.level : 1);
    renderFull();
  },
  enhanceItem(itemId) {
    if (!state.char) return;
    const res = E.enhanceItem(state.char, itemId);
    const label = (D.ITEMS && D.ITEMS[itemId] && D.ITEMS[itemId].name) || 'Вещь';
    resultOf(res, res && res.ok ? `${label} прокачано до +${res.newLevel}!` : undefined);
  },

  // --- Настройки и управление профилем ---
  resetCharacter() {
    actions.startCreateAdditionalHero();
  },
  toggleMute() {
    state.muted = !state.muted;
    safeWorld('setMuted', state.muted);
    saveSettings();
    renderFull();
  },
  toggleQuality() {
    state.quality = state.quality === 'high' ? 'low' : 'high';
    safeWorld('setQuality', state.quality);
    saveSettings();
    renderFull();
  },
  toggleShake() {
    state.shake = !state.shake;
    safeWorld('setShakeEnabled', state.shake);
    saveSettings();
    renderFull();
  },
  saveNow() {
    saveGame(false).then(() => ui?.showToast('Прогресс сохранён', 'good'));
  },
  async shareGame() {
    const url = window.location.href;
    const text = 'Эпоха Разломов — фэнтези RPG о борьбе с Хаосом! Сразимся в Разломе?';
    const ok = await Platform.share(url, text);
    if (ok && !Platform._tg && !Platform._vk && Platform._lastShareMode !== 'native') {
      ui?.showToast('Ссылка скопирована — отправьте её другу!', 'good');
    }
  },
};

function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function setupKeyboard() {
  window.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) {
      if (e.code === 'Enter' && e.target && e.target.id === 'hero-name-input') {
        // Не мешаем стандартной обработке, если UI сам ловит Enter; вызываем только через кнопку.
      }
      return;
    }
    if (e.repeat) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      if (state.modal) actions.closeModal();
      return;
    }
    if (state.screen === 'battle' && !state.modal) {
      const list = state.battle && state.battle.status === 'active'
        ? (E.getPlayerActions(state.char, state.battle) || [])
        : [];
      if (e.code === 'Space') {
        e.preventDefault();
        const atk = list.find((a) => a.key === 'attack');
        if (atk && atk.enabled) actions.combatAction(atk);
        return;
      }
      // Цифры 1–9 обрабатывает сам GameUI (document keydown), чтобы ход не срабатывал дважды.
      return;
    }
    if (state.screen === 'map' && !state.busy) {
      if (e.code === 'KeyI') actions.openModal('inventory');
      else if (e.code === 'KeyT') actions.openModal('talents');
      else if (e.code === 'KeyJ') actions.openModal('quests');
      else if (e.code === 'KeyM') actions.openModal('shop');
    }
  });
}

function isValidSavedChar(c) {
  return Boolean(c && typeof c === 'object' && c.race_id && c.class_id && D.RACES[c.race_id]);
}

async function boot() {
  const loadingSub = document.getElementById('loading-sub');
  try {
    if (loadingSub) loadingSub.textContent = 'Загрузка правил мира…';
    const [dataMod, engineMod, worldMod, uiMod] = await Promise.all([
      import('./core/data.js'),
      import('./core/engine.js'),
      import('./scene/world3d.js'),
      import('./ui/screens.js'),
    ]);
    D = dataMod;
    E = engineMod;

    await Platform.init();
    state.platform = { label: Platform.platformLabel, isMobile: Platform.isMobile };

    const settings = await Platform.loadData(SETTINGS_KEY, null);
    if (settings && typeof settings === 'object') {
      state.muted = Boolean(settings.muted);
      state.quality = settings.quality === 'low' ? 'low' : 'high';
      state.shake = settings.shake !== false;
    }

    // 3D-сцена может не подняться на очень старых устройствах без WebGL — игра продолжит работать.
    try {
      if (loadingSub) loadingSub.textContent = 'Создание 3D-мира…';
      world = new worldMod.World3D(document.getElementById('scene-container'));
      await world.init();
      safeWorld('setQuality', state.quality);
      safeWorld('setMuted', state.muted);
      safeWorld('setShakeEnabled', state.shake);
    } catch (err) {
      console.warn('3D-сцена недоступна, игра работает в режиме интерфейса:', err);
      world = null;
    }

    ui = new uiMod.GameUI({
      rootEl: document.getElementById('hud-root'),
      modalEl: document.getElementById('modal-root'),
      toastEl: document.getElementById('toast-root'),
      actions,
      platform: Platform,
    });

    if (loadingSub) loadingSub.textContent = 'Проверка сохранений…';
    const saved = await Platform.loadData(SAVE_KEY, null);
    // Миграция поддерживает и старый одиночный сейв героя, и новый формат ростера v2.
    const roster = R.migrateRosterSave(saved);
    state.roster = roster;
    // На случай если в старом JSON-объекте лежали невалидные записи — оставляем только валидных героев.
    for (const k of Object.keys(roster.chars || {})) {
      const c = roster.chars[k];
      if (!isValidSavedChar(c)) delete roster.chars[k];
      else ensureCharDefaults(c);
    }
    if (!roster.chars || !Object.keys(roster.chars).length) roster.activeId = null;
    if (roster.activeId && !roster.chars[roster.activeId]) roster.activeId = Object.keys(roster.chars)[0] || null;
    syncActiveCharFromRoster();
    if (state.char) {
      E.regenerateAp(state.char, Date.now());
      state.selectedEnemyLevel = clampEnemyLevel(state.char.level || 1, 1);
      state.selectedRegionId = state.char.region_id || 'plains';
      state.screen = 'map';
      safeWorld('setRegionTheme', state.char.region_id || 'plains');
      safeWorld('showRegionIdle', state.char, state.char.region_id || 'plains');
    } else {
      state.screen = 'create';
      state.selectedRegionId = 'plains';
      if (state.creation && !state.creation.name && Platform.platform === 'telegram') {
        const tgUser = Platform.getUser();
        const cleanName = String((tgUser && tgUser.first_name) || '')
          .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
          .trim()
          .slice(0, 24)
          .trim();
        if (cleanName) {
          state.creation.name = cleanName;
          if (ui) ui.heroName = cleanName;
        }
      }
      normalizeCreationSelection();
      safeWorld('setRegionTheme', 'plains');
      safeWorld('showHeroPreview', previewHeroObject());
    }

    setupKeyboard();

    // Реактивация/переподключение: регенерация ОД и сохранение при скрытии вкладки.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveGame(true);
      else if (state.char && state.screen === 'map') {
        E.regenerateAp(state.char, Date.now());
        saveGame(true);
        renderFull();
      }
    });
    window.addEventListener('beforeunload', () => { saveGame(true); });

    setInterval(() => {
      if (!state.char || state.screen !== 'map' || state.modal || state.busy) return;
      if (isTypingTarget(document.activeElement)) return;
      const before = state.char.ap;
      E.regenerateAp(state.char, Date.now());
      if (state.char.ap !== before) {
        saveGame(true);
        renderLive();
      }
    }, 20000);

    const loadingScreen = document.getElementById('loading-screen');
    if (loadingScreen) loadingScreen.style.display = 'none';
    renderFull();

    // Публичный хендл для автотестов и отладки в консоли разработчика.
    window.__game = {
      get char() { return state.char; },
      get roster() { return state.roster; },
      get selectedEnemyLevel() { return state.selectedEnemyLevel; },
      get battle() { return state.battle; },
      get screen() { return state.screen; },
      get modal() { return state.modal; },
      get modalData() { return state.modalData; },
      get busy() { return state.busy; },
      get creation() { return state.creation; },
      get world() { return world; },
      get ui() { return ui; },
      actions,
      engine: E,
      data: D,
      saveGame,
      Platform,
    };
  } catch (err) {
    console.error('Boot failed:', err);
    if (window.__gameErrors) window.__gameErrors.push('boot: ' + (err.stack || err.message || String(err)));
    if (loadingSub) {
      loadingSub.textContent = 'Ошибка запуска: ' + (err.message || String(err));
      loadingSub.style.color = '#f87171';
    }
  }
}

boot();
