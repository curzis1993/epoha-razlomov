// Центральный интегратор «Эпохи Разломов»: связывает движок (core), 3D-сцену (scene),
// интерфейс (ui) и платформенный мост (bridge) для ПК, мобильных, Telegram и VK.

import { Platform } from './bridge/platform.js';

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
    if (state.char) await Platform.saveData(SAVE_KEY, state.char);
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
  const reg = D.REGIONS[char.region_id];
  if (kind !== 'arena' && reg && reg.safe) {
    ui?.showToast('В безопасном городе нет врагов — отправляйтесь в соседний регион', 'info');
    return;
  }
  try {
    let battle;
    if (kind === 'pvp') {
      battle = E.startArenaBattle(char);
    } else {
      let targetId = enemyId;
      if (!targetId) {
        const pool = (reg && reg.enemies && reg.enemies.length)
          ? reg.enemies
          : (D.CHAOS_ENEMIES || []).map((e) => e.id);
        targetId = pool[Math.floor(Math.random() * pool.length)];
      }
      battle = E.startBattle(char, targetId, kind || 'mob');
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
    ui?.showToast('Не удалось начать бой: ' + err.message, 'error');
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
      const char = E.createCharacter(name.slice(0, 24), c.raceId, c.subraceId, c.classId, school);
      if (!char || !char.race_id) throw new Error('Ошибка создания персонажа');
      state.char = char;
      state.selectedRegionId = char.region_id;
      state.screen = 'map';
      state.modal = null;
      state.modalData = null;
      E.regenerateAp(state.char, Date.now());
      saveGame(true);
      safeWorld('setRegionTheme', char.region_id);
      safeWorld('showRegionIdle', char, char.region_id);
      ui?.showToast(`Герой ${char.name} вступает в Эпоху Разломов!`, 'good');
      Platform.haptic('medium');
      renderFull();
    } catch (err) {
      ui?.showToast('Не удалось создать героя: ' + err.message, 'error');
    }
  },

  // --- Навигация и модальные окна ---
  goScreen(name) {
    if (name !== 'map' && name !== 'create') return;
    if (name === 'create' && state.char) {
      actions.resetCharacter();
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
    if (actionKey === 'resetCharacter') {
      turnGeneration++;
      state.char = null;
      state.battle = null;
      state.screen = 'create';
      state.creation = { ...DEFAULT_CREATION };
      Platform.saveData(SAVE_KEY, null);
      safeWorld('showHeroPreview', previewHeroObject());
      renderFull();
      ui?.showToast('Герой сброшен. Создайте нового!', 'info');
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
  startFight(kind = 'mob', enemyId = null) {
    startBattleCommon(state.char, enemyId, kind);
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

  // --- Настройки и управление профилем ---
  resetCharacter() {
    state.modal = 'confirm';
    state.modalData = {
      title: 'Создать нового героя?',
      text: 'Текущий персонаж, его уровень, снаряжение и содружество будут удалены без возможности восстановления.',
      actionKey: 'resetCharacter',
    };
    renderFull();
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
    if (isValidSavedChar(saved)) {
      state.char = saved;
      E.regenerateAp(state.char, Date.now());
      // Дозаполняем поля, которые могли отсутствовать в старых сейвах.
      if (!state.char.equipment) state.char.equipment = { weapon: null, armor: null, helmet: null, cloak: null, ring: null, trinket: null };
      if (!state.char.inventory) state.char.inventory = { health_potion: 2 };
      state.selectedRegionId = state.char.region_id || 'plains';
      state.screen = 'map';
      safeWorld('setRegionTheme', state.char.region_id);
      safeWorld('showRegionIdle', state.char, state.char.region_id);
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
