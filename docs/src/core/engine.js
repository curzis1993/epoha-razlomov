// Чистое JS-ядро «Эпохи Разломов». Без DOM, Three.js и Math.random().

import {
    SCHOOL_NAMES, RACES, CLASSES, MAGE_SCHOOL_BRANCHES,
    C_BRANCHES, SHAMAN_ALLOWED, CHAOS_ENEMIES, CHAOS_BOSSES,
    ITEMS, EQUIP_SLOTS, LOOT_TABLES, XP_REWARD, GOLD_REWARD,
    xpForLevel, REGIONS, QUESTS,
    BATTLE_AP_COST, AP_POTION_DROP_CHANCE, GRADE_NAMES, MAX_ITEM_UPGRADE,
    ENEMY_LEVEL_SCALE, XP_LEVEL_GROWTH, ELITE_XP_MULT,
} from './data.js';

export { QUESTS } from './data.js';

// ---------- Детерминированный RNG (mulberry32) ----------

function mulberry32(a) {
    return function () {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

let _rng = mulberry32(0x9e3779b9);

export function setSeed(seed) {
    _rng = mulberry32((seed >>> 0) || 0);
}

const rand = () => _rng();
const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

const MAX_PER_BRANCH = 25;
const MAX_LEVEL = 60;
const BRANCH_C_REASON = 'Ветка C открывается с 10 уровня и после вложения 5 очков в ветки A или B';

// ---------- Валидация ----------

export function validateCharacter(raceId, subId, classId, school = null) {
    const errors = [];
    const race = RACES[raceId];
    if (!race) return [`Раса '${raceId}' не найдена`];
    const sub = race.subraces.find(s => s.id === subId);
    if (!sub) return [`Подраса '${subId}' не найдена для расы '${race.name}'`];

    if (!CLASSES[classId]) {
        errors.push(`Класс '${classId}' не найден`);
        return errors;
    }

    if (sub.blocked_classes.includes(classId)) {
        errors.push(`Класс '${CLASSES[classId].name}' недоступен для подрасы '${sub.name}'`);
    }

    if (classId === 'shaman' && !SHAMAN_ALLOWED.includes(`${raceId}:${subId}`)) {
        errors.push('Шаман доступен только лесным эльфам и диким оркам');
    }

    if (classId === 'mage') {
        if (!race.has_mages) errors.push(`Раса '${race.name}' не может быть магом`);
        const allowed = sub.allowed_mage_schools ?? race.allowed_mage_schools;
        if (!Array.isArray(allowed) || allowed.length === 0) {
            errors.push('У этой подрасы нет доступных школ магии');
        } else if (!school || !allowed.includes(school)) {
            errors.push(`Школа '${school}' недоступна (доступны: ${allowed.map(s => SCHOOL_NAMES[s] || s).join(', ')})`);
        }
    }
    return errors;
}

// ---------- Ветки и таланты ----------

function getBranchA(char) {
    if (char.class_id === 'mage') return MAGE_SCHOOL_BRANCHES[char.mage_school] || null;
    return CLASSES[char.class_id]?.A || null;
}
function getBranchB(char) {
    return CLASSES[char.class_id]?.B || null;
}
function getBranchC(char) {
    return C_BRANCHES[char.subrace_id] || null;
}
function getAllTalents(char) {
    const out = [];
    for (const br of [getBranchA(char), getBranchB(char), getBranchC(char)]) {
        if (br && Array.isArray(br.talents)) out.push(...br.talents);
    }
    return out;
}
function findTalent(char, talentId) {
    if (!talentId) return null;
    return getAllTalents(char).find(t => t.id === talentId) || null;
}
function talentBranchKey(char, talentId) {
    if ((getBranchA(char)?.talents || []).some(t => t.id === talentId)) return 'A';
    if ((getBranchB(char)?.talents || []).some(t => t.id === talentId)) return 'B';
    if ((getBranchC(char)?.talents || []).some(t => t.id === talentId)) return 'C';
    return null;
}

export function getTalentBranchPoints(char) {
    const pts = { A: 0, B: 0, C: 0 };
    const seen = new Set();
    for (const tid of char.learnedTalents || []) {
        if (seen.has(tid)) continue;
        seen.add(tid);
        const k = talentBranchKey(char, tid);
        if (k) pts[k] += 1;
    }
    return pts;
}

export function getBranchesInfo(char) {
    const pts = getTalentBranchPoints(char);
    const cUnlocked = char.level >= 10 && (pts.A + pts.B) >= 5;
    return [
        { key: 'A', branch: getBranchA(char), points: pts.A, maxPoints: MAX_PER_BRANCH },
        { key: 'B', branch: getBranchB(char), points: pts.B, maxPoints: MAX_PER_BRANCH },
        { key: 'C', branch: getBranchC(char), points: pts.C, maxPoints: MAX_PER_BRANCH, unlockedC: cUnlocked },
    ];
}

export function canLearnTalent(char, talentId) {
    const branchKey = talentBranchKey(char, talentId);
    if (!branchKey) return { ok: false, reason: 'Этот талант не принадлежит веткам вашего героя' };
    const t = findTalent(char, talentId);
    if (!t) return { ok: false, reason: 'Талант не найден' };
    if ((char.learnedTalents || []).includes(talentId)) {
        return { ok: false, reason: 'Талант уже изучен' };
    }
    if ((char.talent_points || 0) < 1) return { ok: false, reason: 'Нет очков талантов' };

    const pts = getTalentBranchPoints(char);
    if (pts[branchKey] >= MAX_PER_BRANCH) {
        return { ok: false, reason: `В ветке ${branchKey} максимум ${MAX_PER_BRANCH} очков` };
    }
    if (branchKey === 'C' && !(char.level >= 10 && (pts.A + pts.B) >= 5)) {
        return { ok: false, reason: BRANCH_C_REASON };
    }
    return { ok: true, reason: '' };
}

export function learnTalent(char, talentId) {
    const check = canLearnTalent(char, talentId);
    if (!check.ok) return check;
    if (!Array.isArray(char.learnedTalents)) char.learnedTalents = [];
    if (!char.learnedTalents.includes(talentId)) char.learnedTalents.push(talentId);
    char.talent_points = Math.max(0, (char.talent_points || 0) - 1);
    return { ok: true, reason: '' };
}

export function resetTalents(char) {
    const total = Array.isArray(char.learnedTalents) ? char.learnedTalents.length : 0;
    char.learnedTalents = [];
    char.talent_points = (char.talent_points || 0) + total;
    return { ok: true, refunded: total };
}

export function getPlayerTalentsInfo(char) {
    const learned = new Set(char.learnedTalents || []);
    return getAllTalents(char)
        .filter(t => t.kind === 'active' && learned.has(t.id))
        .map(t => ({ id: t.id, name: t.name, cooldown: t.cooldown, desc: t.desc, effect: { ...t.effect } }));
}

// ---------- Создание персонажа и статы ----------

const START_WEAPONS = {
    warrior: 'rusty_sword',
    mage: 'bone_staff',
    shaman: 'bone_staff',
    rogue: 'rogue_daggers',
    hunter: 'short_bow',
};

export function createCharacter(name, raceId, subId, classId, school = null) {
    const errors = validateCharacter(raceId, subId, classId, school);
    if (errors.length) throw new Error(errors.join('; '));

    const startWeapon = START_WEAPONS[classId] || 'rusty_sword';
    const char = {
        name: (name && String(name).trim()) || 'Безымянный',
        race_id: raceId,
        subrace_id: subId,
        class_id: classId,
        mage_school: classId === 'mage' ? school : null,
        level: 1,
        xp: 0,
        talent_points: 1,
        learnedTalents: [],
        hp: 1,
        ap: 100,
        max_ap: 100,
        last_ap_ts: 0,
        region_id: 'plains',
        gold: 60,
        kills: 0,
        totalKills: 0,
        bossKills: 0,
        pvp_wins: 0,
        pvp_rating: 1000,
        inventory: { health_potion: 2 },
        equipment: {
            weapon: startWeapon,
            armor: null,
            helmet: null,
            cloak: null,
            ring: null,
            trinket: null,
        },
        questKills: {},
        questRegions: {},
        claimedQuests: [],
        guild: null,
        item_upgrades: {},
    };
    char.hp = computeStats(char).hp;
    return char;
}

const ITEM_FIELD_TO_STAT = { atk: 'attack', def: 'defense' };
const ITEM_NON_STAT_FIELDS = new Set([
    'id', 'name', 'slot', 'value', 'rarity', 'grade', 'level', 'icon', 'desc',
    'heal', 'shield', 'mana', 'ap_restore',
]);

export function computeStats(char) {
    char = char || {};
    const level = Math.max(1, Number(char.level) || 1);
    const race = RACES[char.race_id] || RACES.human;
    const sub = race.subraces.find(s => s.id === char.subrace_id) || race.subraces[0];

    const s = {
        hp: 100 + level * 12,
        attack: 10 + level * 2,
        defense: 5 + level,
        spell_power: 5 + level,
        crit: 0.05,
        dodge: 0.05,
        armor: 0,
        lifesteal: 0,
        aoe_resist: 0,
        magic_resist: 0,
        ice_resist: 0,
        cc_reduction: 0,
        damage_mult: 0,
        low_hp_damage: 0,
        execute_damage: 0,
        melee_damage: 0,
        ranged_damage: 0,
        magic_damage_mult: 0,
        fire_damage_mult: 0,
        dark_damage_flat: 0,
        poison_on_hit: 0,
        regen_per_round: 0,
        regen_ooc: 0,
        heal_amp: 0,
        curse_defense: 0,
        shop_discount: 0,
        craft_discount: 0,
        node_bonus: 0,
        mining_bonus: 0,
        steal_gold: 0,
        forest_speed: 0,
        ally_defense: 0,
        mount_bonus_dmg: 0,
        // булевы флаги — не складываем с числами
        slow_immune: false,
        mount_bonus: false,
        see_secrets: false,
        see_stealth: false,
        forest_stealth: false,
    };

    const applyMods = (mods) => {
        for (const [k, v] of Object.entries(mods || {})) {
            if (typeof v === 'boolean') s[k] = Boolean(s[k] || v);
            else if (typeof v === 'number' && Number.isFinite(v)) s[k] = (typeof s[k] === 'number' ? s[k] : 0) + v;
        }
    };

    applyMods(race.racial_bonus.mods);
    if (sub) applyMods(sub.bonus.mods);

    if (char.guild) {
        applyMods(char.guild.bonus || { damage_mult: 0.03 });
    }

    const learned = new Set(char.learnedTalents || []);
    for (const tid of learned) {
        const t = findTalent(char, tid);
        if (t && t.kind === 'passive') applyMods(t.mods);
    }

    const upgrades = char.item_upgrades || {};
    for (const itemId of Object.values(char.equipment || {})) {
        if (!itemId) continue;
        const item = ITEMS[itemId];
        if (!item) continue;
        const u = Math.max(0, Math.floor(Number(upgrades[itemId]) || 0));
        const flatMult = 1 + 0.10 * u;
        const chanceMult = 1 + 0.05 * u;
        for (const [k, v] of Object.entries(item)) {
            if (ITEM_NON_STAT_FIELDS.has(k) || typeof v !== 'number') continue;
            const statKey = ITEM_FIELD_TO_STAT[k] || k;
            let add = v;
            // Округляем вклад каждой вещи отдельно — ровно так же, как в getItemView.statsText,
            // чтобы сумма подписей в сумке всегда совпадала с приростом характеристик.
            if (k === 'atk' || k === 'def' || k === 'spell_power' || k === 'hp') add = Math.round(v * flatMult);
            else if (k === 'crit' || k === 'dodge') add = v * chanceMult;
            s[statKey] = (typeof s[statKey] === 'number' ? s[statKey] : 0) + add;
        }
        if (item.mods) applyMods(item.mods);
    }

    s.defense += s.ally_defense || 0;
    s.crit = Math.min(0.95, Math.max(0, s.crit));
    s.hp = Math.max(1, Math.round(s.hp));
    s.attack = Math.max(1, Math.round(s.attack));
    s.defense = Math.max(0, Math.round(s.defense));
    s.spell_power = Math.max(0, Math.round(s.spell_power));
    return s;
}

export function grantXp(char, amount) {
    const gain = Math.max(0, Math.floor(Number(amount) || 0));
    let levelsUp = 0;
    if (gain <= 0) return { levelsUp: 0, level: char.level };
    char.xp = (char.xp || 0) + gain;
    while (char.level < MAX_LEVEL) {
        const need = xpForLevel(char.level);
        if (char.xp < need) break;
        const oldMaxHp = computeStats(char).hp;
        char.xp -= need;
        char.level += 1;
        char.talent_points = (char.talent_points || 0) + 1;
        levelsUp += 1;
        const newMaxHp = computeStats(char).hp;
        char.hp = Math.min(newMaxHp, (char.hp || 1) + Math.max(0, newMaxHp - oldMaxHp));
    }
    if (char.level >= MAX_LEVEL) char.xp = Math.min(char.xp, xpForLevel(MAX_LEVEL));
    return { levelsUp, level: char.level };
}

// ---------- Инвентарь и экипировка ----------

function addItemToInventory(char, itemId, qty = 1) {
    if (!char.inventory) char.inventory = {};
    char.inventory[itemId] = (char.inventory[itemId] || 0) + qty;
    if (char.inventory[itemId] <= 0) delete char.inventory[itemId];
}

function removeItemFromInventory(char, itemId, qty = 1) {
    if (!char.inventory) return false;
    const cur = char.inventory[itemId] || 0;
    if (cur < qty) return false;
    addItemToInventory(char, itemId, -qty);
    return true;
}

export function equipItem(char, itemId) {
    const item = ITEMS[itemId];
    if (!item) return { ok: false, reason: 'Предмет не найден' };
    if (!EQUIP_SLOTS.includes(item.slot)) return { ok: false, reason: 'Этот предмет нельзя надеть' };
    if (!char.inventory || (char.inventory[itemId] || 0) < 1) {
        return { ok: false, reason: 'Предмета нет в сумке' };
    }
    if (!char.equipment) {
        char.equipment = { weapon: null, armor: null, helmet: null, cloak: null, ring: null, trinket: null };
    }

    const oldMaxHp = computeStats(char).hp;
    removeItemFromInventory(char, itemId, 1);
    const prev = char.equipment[item.slot];
    if (prev) addItemToInventory(char, prev, 1);
    char.equipment[item.slot] = itemId;

    const newMaxHp = computeStats(char).hp;
    const maxHpDelta = newMaxHp - oldMaxHp;
    char.hp = Math.min(Math.max(1, (char.hp || 1) + Math.max(0, maxHpDelta)), newMaxHp);
    return { ok: true, reason: '' };
}

export function unequipItem(char, slot) {
    if (!EQUIP_SLOTS.includes(slot)) return { ok: false, reason: 'Неизвестный слот экипировки' };
    const cur = char.equipment ? char.equipment[slot] : null;
    if (!cur) return { ok: false, reason: 'Слот пуст' };

    char.equipment[slot] = null;
    addItemToInventory(char, cur, 1);
    const newMaxHp = computeStats(char).hp;
    char.hp = Math.max(1, Math.min(char.hp || 1, newMaxHp));
    return { ok: true, reason: '' };
}

export function usePotionOutOfCombat(char, itemId) {
    const item = ITEMS[itemId];
    if (!item || item.slot !== 'consumable' || (!(item.heal > 0) && !(item.ap_restore > 0))) {
        return { ok: false, reason: 'Это зелье нельзя выпить вне боя' };
    }
    if (!char.inventory || (char.inventory[itemId] || 0) < 1) {
        return { ok: false, reason: 'Зелья нет в сумке' };
    }

    if (item.ap_restore > 0) {
        const maxAp = char.max_ap || 100;
        if ((char.ap || 0) >= maxAp) return { ok: false, reason: 'Очки действия уже полные' };
        char.ap = Math.min(maxAp, (char.ap || 0) + item.ap_restore);
        removeItemFromInventory(char, itemId, 1);
        return { ok: true, reason: '' };
    }

    const maxHp = computeStats(char).hp;
    if (char.hp >= maxHp) return { ok: false, reason: 'Здоровье уже полное' };

    char.hp = Math.min(maxHp, char.hp + item.heal);
    removeItemFromInventory(char, itemId, 1);
    return { ok: true, reason: '' };
}

// ---------- Прокачка и карточка предмета (грейды, уровень вещи, +1..+15) ----------

function isOwnedItem(char, item) {
    if (!char) return false;
    const equipped = char.equipment && char.equipment[item.slot] === item.id;
    const inBag = Boolean(char.inventory && (char.inventory[item.id] || 0) > 0);
    return equipped || inBag;
}

export function getEnhanceInfo(char, itemId) {
    const item = ITEMS[itemId];
    if (!item) {
        return { level: 0, maxLevel: MAX_ITEM_UPGRADE, cost: 0, canEnhance: false, ok: false, reason: 'Предмет не найден', itemLevel: 0 };
    }
    const rawPlus = char && char.item_upgrades ? char.item_upgrades[itemId] : 0;
    const plus = char ? Math.max(0, Math.floor(Number(rawPlus) || 0)) : 0;
    const maxLevel = MAX_ITEM_UPGRADE;
    const itemLevel = item.level + plus;
    const cost = plus >= maxLevel ? 0 : Math.max(8, Math.round((item.value || 20) * 0.5 * (plus + 1)));

    const info = { level: plus, maxLevel, cost, canEnhance: false, ok: false, reason: '', itemLevel };
    if (!char) {
        info.reason = 'Сначала создайте героя';
        return info;
    }
    if (!EQUIP_SLOTS.includes(item.slot)) {
        info.reason = 'Этот предмет нельзя прокачать';
        return info;
    }
    if (!isOwnedItem(char, item)) {
        info.reason = 'Предмет у вас отсутствует';
        return info;
    }
    if (plus >= maxLevel) {
        info.cost = 0;
        info.reason = `Достигнут максимум прокачки (+${maxLevel})`;
        return info;
    }
    if ((char.gold || 0) < cost) {
        info.reason = 'Недостаточно золота';
        return info;
    }
    info.canEnhance = true;
    info.ok = true;
    return info;
}

export function enhanceItem(char, itemId) {
    const info = getEnhanceInfo(char, itemId);
    if (!info.canEnhance) {
        return { ok: false, reason: info.reason, cost: info.cost, newLevel: info.level };
    }
    if (!char.item_upgrades || typeof char.item_upgrades !== 'object') char.item_upgrades = {};
    const oldMaxHp = computeStats(char).hp;
    char.gold -= info.cost;
    char.item_upgrades[itemId] = info.level + 1;
    const newMaxHp = computeStats(char).hp;
    const maxHpDelta = newMaxHp - oldMaxHp;
    char.hp = Math.min(Math.max(1, (char.hp || 1) + Math.max(0, maxHpDelta)), newMaxHp);
    return { ok: true, reason: '', cost: info.cost, newLevel: info.level + 1 };
}

const STAT_SHORT_NAMES = {
    atk: 'АТК',
    def: 'ЗАЩ',
    hp: 'HP',
    spell_power: 'СИЛА ЗАКЛ',
    magic_resist: 'сопр. магии',
};

export function getItemView(itemId, char = null) {
    const base = ITEMS[itemId];
    if (!base) return null;
    const rawPlus = char && char.item_upgrades ? char.item_upgrades[itemId] : 0;
    const plus = char ? Math.max(0, Math.floor(Number(rawPlus) || 0)) : 0;
    const grade = GRADE_NAMES[base.grade] ? base.grade : 'common';

    const parts = [];
    if (base.slot === 'consumable') {
        if (base.heal > 0) parts.push(`Лечит ${base.heal} HP`);
        if (base.shield > 0) parts.push(`Щит +${base.shield}`);
        if (base.ap_restore > 0) parts.push(`Восстанавливает +${base.ap_restore} ОД (пьётся вне боя)`);
    } else {
        for (const k of ['atk', 'def', 'hp', 'spell_power']) {
            if (typeof base[k] === 'number' && base[k] !== 0) {
                const val = Math.round(base[k] * (1 + 0.10 * plus));
                parts.push(`+${val} ${STAT_SHORT_NAMES[k]}`);
            }
        }
        for (const k of ['crit', 'dodge']) {
            if (typeof base[k] === 'number' && base[k] !== 0) {
                const pct = Math.round(base[k] * (1 + 0.05 * plus) * 1000) / 10;
                parts.push(k === 'crit' ? `+${pct}% крит` : `+${pct}% укл`);
            }
        }
        if (typeof base.magic_resist === 'number' && base.magic_resist !== 0) {
            parts.push(`+${Math.round(base.magic_resist * 100)}% сопр. магии`);
        }
    }

    return {
        id: itemId,
        name: plus > 0 ? `${base.name} +${plus}` : base.name,
        baseName: base.name,
        icon: base.icon,
        slot: base.slot,
        grade,
        gradeName: GRADE_NAMES[grade] || GRADE_NAMES.common,
        rarity: grade,
        level: base.level + plus,
        baseLevel: base.level,
        plus,
        value: base.value,
        heal: base.heal || 0,
        shield: base.shield || 0,
        ap_restore: base.ap_restore || 0,
        statsText: parts.join(', '),
        upgrade: getEnhanceInfo(char, itemId),
    };
}

// ---------- Магазин и крафт ----------

export function getShopItems(char) {
    const st = computeStats(char);
    const discount = Math.min(0.9, Math.max(0, st.shop_discount || 0));
    const out = [];
    for (const item of Object.values(ITEMS)) {
        const isPotion = item.slot === 'consumable';
        const isGear = EQUIP_SLOTS.includes(item.slot) && item.rarity !== 'legendary';
        if (!isPotion && !isGear) continue;
        const basePrice = item.value || 10;
        const price = Math.max(1, Math.round(basePrice * (1 - discount)));
        out.push({ id: item.id, item, price, basePrice, discount });
    }
    return out;
}

export function buyItem(char, itemId) {
    const shopEntry = getShopItems(char).find(s => s.id === itemId);
    if (!shopEntry) return { ok: false, reason: 'Этот товар не продаётся в магазине' };
    if ((char.gold || 0) < shopEntry.price) return { ok: false, reason: 'Не хватает золота' };
    char.gold -= shopEntry.price;
    addItemToInventory(char, itemId, 1);
    return { ok: true, reason: '' };
}

export function sellItem(char, itemId) {
    const item = ITEMS[itemId];
    if (!item) return { ok: false, reason: 'Предмет не найден' };
    if (!char.inventory || (char.inventory[itemId] || 0) < 1) {
        return { ok: false, reason: 'Предмета нет в сумке' };
    }
    const price = Math.max(1, Math.round((item.value || 1) * 0.5));
    removeItemFromInventory(char, itemId, 1);
    char.gold = (char.gold || 0) + price;
    return { ok: true, reason: '' };
}

// Крафт за золото: реальное применение пассивного бонуса craft_discount
export function craftItem(char, itemId) {
    const item = ITEMS[itemId];
    if (!item || !EQUIP_SLOTS.includes(item.slot)) return { ok: false, reason: 'Этот предмет нельзя изготовить' };
    const st = computeStats(char);
    const price = Math.max(1, Math.round((item.value || 10) * 1.2 * (1 - Math.min(0.9, st.craft_discount || 0))));
    if ((char.gold || 0) < price) return { ok: false, reason: `Нужно ${price} золота для кузнечного крафта` };
    char.gold -= price;
    addItemToInventory(char, itemId, 1);
    return { ok: true, reason: '', price };
}

// ---------- Карта, ОД и отдых ----------

export function regenerateAp(char, nowMs = null) {
    const now = nowMs == null ? Date.now() : Number(nowMs);
    if (!Number.isFinite(now)) return char.ap || 0;
    char.max_ap = char.max_ap || 100;
    char.ap = Math.min(char.max_ap, Math.max(0, char.ap || 0));

    if (!char.last_ap_ts) {
        char.last_ap_ts = now;
        return char.ap;
    }
    const elapsed = now - char.last_ap_ts;
    if (elapsed < 30000) return char.ap;
    const gained = Math.floor(elapsed / 30000); // 2 ОД в минуту
    char.ap = Math.min(char.max_ap, char.ap + gained);
    char.last_ap_ts = now - (elapsed % 30000);
    return char.ap;
}

export function getTravelCost(char, targetRegionId) {
    void char;
    const target = REGIONS[targetRegionId];
    return target ? (target.ap_cost || 0) : 0;
}

export function travelRegion(char, targetRegionId) {
    const current = REGIONS[char.region_id];
    if (!current) return { ok: false, reason: 'Текущий регион неизвестен' };
    const target = REGIONS[targetRegionId];
    if (!target) return { ok: false, reason: 'Регион не найден' };
    if (!Array.isArray(current.neighbors) || !current.neighbors.includes(targetRegionId)) {
        return { ok: false, reason: 'Можно перейти только в соседний регион' };
    }
    const cost = getTravelCost(char, targetRegionId);
    if ((char.ap || 0) < cost) return { ok: false, reason: `Недостаточно ОД (нужно ${cost})` };

    char.ap -= cost;
    char.region_id = targetRegionId;
    if (!char.questRegions) char.questRegions = {};
    char.questRegions[targetRegionId] = (char.questRegions[targetRegionId] || 0) + 1;

    const st = computeStats(char);
    if (st.regen_ooc > 0) {
        char.hp = Math.min(st.hp, (char.hp || 1) + st.regen_ooc);
    }
    if (!target.safe && cost > 0) {
        // Добыча по пути: node_bonus и mining_bonus приносят дополнительное золото с узлов добычи
        const gatherGold = (st.node_bonus || 0) * 2 + (st.mining_bonus || 0) * 3;
        if (gatherGold > 0) char.gold = (char.gold || 0) + gatherGold;
    }
    return { ok: true, reason: '' };
}

export function restAtCamp(char) {
    const region = REGIONS[char.region_id];
    const st = computeStats(char);
    if (region && (region.rest_free || region.safe || char.region_id === 'town')) {
        char.hp = st.hp;
        char.ap = char.max_ap || 100;
        return { ok: true, reason: '' };
    }
    if ((char.hp || 1) >= st.hp) return { ok: false, reason: 'Здоровье уже полное' };
    if ((char.ap || 0) < 15) return { ok: false, reason: 'Нужно 15 ОД для привала' };
    char.ap -= 15;
    char.hp = st.hp;
    return { ok: true, reason: '' };
}

// ---------- Задания ----------

function questRawProgress(char, q) {
    if (q.type === 'kill') {
        if (q.enemyId && q.enemyId !== '*') return (char.questKills && char.questKills[q.enemyId]) || 0;
        return char.totalKills || 0;
    }
    if (q.type === 'boss') return char.bossKills || 0;
    if (q.type === 'travel') {
        if (q.regionId) return (char.questRegions && char.questRegions[q.regionId]) || 0;
        return Object.values(char.questRegions || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    }
    if (q.type === 'pvp') return char.pvp_wins || 0;
    return 0;
}

function questRewardText(q) {
    const parts = [`+${q.rewardXp || 0} опыта`, `+${q.rewardGold || 0} золота`];
    for (const id of q.rewardItems || []) {
        if (ITEMS[id]) parts.push(ITEMS[id].name);
    }
    return parts.join(', ');
}

export function getQuestsInfo(char) {
    const claimed = Array.isArray(char.claimedQuests) ? char.claimedQuests : [];
    return QUESTS.map(q => {
        const raw = questRawProgress(char, q);
        const progress = Math.min(q.target, raw);
        const isClaimed = claimed.includes(q.id);
        return {
            id: q.id,
            title: q.title,
            desc: q.desc,
            progress,
            target: q.target,
            done: raw >= q.target,
            claimed: isClaimed,
            claimable: raw >= q.target && !isClaimed,
            rewardText: questRewardText(q),
        };
    });
}

export function claimQuest(char, questId) {
    const q = QUESTS.find(item => item.id === questId);
    if (!q) return { ok: false, reason: 'Задание не найдено' };
    if (!Array.isArray(char.claimedQuests)) char.claimedQuests = [];
    if (char.claimedQuests.includes(q.id)) return { ok: false, reason: 'Награда уже получена' };
    if (questRawProgress(char, q) < q.target) return { ok: false, reason: 'Задание ещё не выполнено' };

    char.claimedQuests.push(q.id);
    char.gold = (char.gold || 0) + (q.rewardGold || 0);
    if (q.rewardXp > 0) grantXp(char, q.rewardXp);
    for (const itemId of q.rewardItems || []) {
        if (ITEMS[itemId]) addItemToInventory(char, itemId, 1);
    }
    return { ok: true, reason: '' };
}

// ---------- Содружества ----------

const NPC_GUILDS = [
    { id: 'rift_guard', name: 'Стражи Разлома', bonusDesc: '+3 к защите всем членам содружества', membersCount: 42, bonus: { defense: 3 } },
    { id: 'silver_oath', name: 'Орден Серебряной Клятвы', bonusDesc: '+3% к урону членам содружества', membersCount: 37, bonus: { damage_mult: 0.03 } },
    { id: 'trade_conclave', name: 'Торговый Конклав', bonusDesc: '+5% скидки в магазине членам содружества', membersCount: 51, bonus: { shop_discount: 0.05 } },
    { id: 'free_companions', name: 'Вольная Дружина', bonusDesc: '+3% к шансу критического удара', membersCount: 29, bonus: { crit: 0.03 } },
];

export function getAvailableGuilds() {
    return NPC_GUILDS.map(g => ({ ...g, bonus: { ...g.bonus } }));
}

function shortHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

export function createGuild(char, name) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (char.guild) return { ok: false, reason: 'Вы уже состоите в содружестве' };
    if (cleanName.length < 3) return { ok: false, reason: 'Название содружества должно быть не короче 3 символов' };
    if ((char.gold || 0) < 150) return { ok: false, reason: 'Для основания содружества нужно 150 золота' };

    char.gold -= 150;
    char.guild = {
        id: 'custom_' + shortHash(cleanName + ':' + char.name),
        name: cleanName,
        level: 1,
        membersCount: 1,
        role: 'leader',
        bonus: { damage_mult: 0.03 },
        bonusDesc: '+3% к урону членам содружества',
    };
    return { ok: true, reason: '' };
}

export function joinGuild(char, guildId) {
    if (char.guild) return { ok: false, reason: 'Вы уже состоите в содружестве' };
    const g = NPC_GUILDS.find(item => item.id === guildId);
    if (!g) return { ok: false, reason: 'Содружество не найдено' };
    char.guild = {
        id: g.id,
        name: g.name,
        level: 1,
        membersCount: g.membersCount,
        role: 'member',
        bonus: { ...g.bonus },
        bonusDesc: g.bonusDesc,
    };
    return { ok: true, reason: '' };
}

export function leaveGuild(char) {
    char.guild = null;
    return { ok: true };
}

// ---------- Бой: построение врага, намерения и состояния ----------

const ALLOWED_EVENT_TYPES = new Set([
    'attack', 'heal', 'shield', 'buff', 'stun', 'dot', 'summon', 'status', 'end',
]);

function logLine(battle, text) {
    if (!Array.isArray(battle.log)) battle.log = [];
    battle.log.push(text);
    if (battle.log.length > 80) battle.log.splice(0, battle.log.length - 80);
}

function emit(battle, events, ev) {
    events.push(ev);
    if (ev.text) logLine(battle, ev.text);
    else if (ev.type === 'attack') logLine(battle, `${ev.skillName || 'Атака'}: ${ev.dodged ? 'уклонение' : (ev.damage || 0) + ' урона'}`);
    else if (ev.type === 'dot') logLine(battle, `Яд/DoT по цели: ${ev.amount} урона`);
    return ev;
}

function getBuffSum(battle, stat) {
    let sum = 0;
    for (const b of battle.buffs || []) {
        if (b.stat === stat && b.turnsLeft > 0) sum += b.value;
    }
    return sum;
}

function findEnemyTemplate(enemyId) {
    return CHAOS_ENEMIES.find(e => e.id === enemyId)
        || CHAOS_BOSSES.find(e => e.id === enemyId)
        || null;
}

// Общий расчёт входящего урона по игроку (используется и для enemyIntent.damage, и при ударе!)
function computeIncomingDamage(battle, st, raw, opts = {}) {
    if (raw <= 0) return 0;
    const effDef = Math.max(0, (st.defense || 0) + getBuffSum(battle, 'defense'));
    let dmg = raw * (100 / (100 + effDef));
    if (opts.magic) {
        dmg *= (1 - Math.min(0.85, Math.max(0, st.magic_resist || 0)));
    } else {
        const armorFrac = Math.min(0.75, Math.max(0, (st.armor || 0) + getBuffSum(battle, 'armor')));
        dmg *= (1 - armorFrac);
    }
    if (opts.element === 'ice' && st.ice_resist > 0) dmg = Math.max(0, dmg - st.ice_resist);
    if (opts.aoe && st.aoe_resist > 0) dmg *= (1 - Math.min(0.85, st.aoe_resist));
    if ((battle.defendTurns || 0) > 0) dmg *= 0.5;
    return Math.max(1, Math.round(dmg));
}

function makeEnemyIntent(battle, char) {
    const st = computeStats(char);
    const enemy = battle.enemy;
    const r = rand(); // ровно 1 бросок на генерацию намерения
    const round = battle.round || 1;

    const build = (spec) => {
        const baseStat = spec.useSpellPower ? (enemy.spell_power || enemy.attack) : enemy.attack;
        let raw = baseStat * (spec.baseMult ?? 1);
        if (enemy.id === 'khorne' && battle.enemyHp < battle.enemyMaxHp * 0.5) raw *= 1.25;
        for (const eb of battle.enemyBuffs || []) {
            if (eb.stat === 'damage_mult' && eb.turnsLeft > 0) raw *= (1 + eb.value);
        }
        const damage = computeIncomingDamage(battle, st, raw, {
            magic: !!spec.magic, element: spec.element || null, aoe: !!spec.aoe,
        });
        return {
            type: spec.type || 'attack',
            label: spec.label,
            damage,
            baseMult: spec.baseMult ?? 1,
            useSpellPower: !!spec.useSpellPower,
            magic: !!spec.magic,
            element: spec.element || null,
            school: spec.school || null,
            aoe: !!spec.aoe,
            selfShield: spec.selfShield || 0,
            selfShieldDuration: spec.selfShieldDuration || 2,
            dotDamage: spec.dotDamage || 0,
            dotDuration: spec.dotDuration || 0,
            causeSlow: !!spec.causeSlow,
            stunDuration: spec.stunDuration || 0,
            enemyAttackBuff: spec.enemyAttackBuff || 0,
        };
    };

    if (enemy.id === 'pvp_rival') {
        if (enemy.magicClass || enemy.school) {
            if (r < 0.38) {
                return build({ type: 'skill', label: 'Боевое заклинание', baseMult: 1.35, magic: true, useSpellPower: true, school: enemy.school || 'dark' });
            }
            if (r < 0.5) return build({ type: 'heavy', label: 'Мощный выпад', baseMult: 1.3 });
        } else if (r < 0.28) {
            return build({ type: 'heavy', label: 'Мощный удар', baseMult: 1.4 });
        }
        return build({ type: 'attack', label: 'Атака соперника', baseMult: 1.0 });
    }

    const dotScale = 1 + 0.10 * (((enemy.level || 1) - 1));
    switch (enemy.id) {
        case 'sorcerer':
            if (r < 0.35) {
                return build({ type: 'skill', label: 'Ледяное копьё (магия льда)', baseMult: 1.2, magic: true, useSpellPower: true, element: 'ice', school: 'dark' });
            }
            if (r < 0.7) {
                return build({ type: 'skill', label: 'Чародейский разряд (магия)', baseMult: 1.25, magic: true, useSpellPower: true, school: 'dark' });
            }
            return build({ type: 'attack', label: 'Удар посохом', baseMult: 1.0 });
        case 'plaguebearer':
            if (r < 0.3) {
                return build({ type: 'curse', label: 'Чумной тесак (яд)', baseMult: 0.85, dotDamage: Math.max(4, Math.round(4 * dotScale)), dotDuration: 2 });
            }
            return build({ type: 'attack', label: 'Удар тесаком', baseMult: 1.0 });
        case 'berserker':
            if (r < 0.3) return build({ type: 'heavy', label: 'Яростный взмах', baseMult: 1.4, aoe: true });
            return build({ type: 'attack', label: 'Удар топора', baseMult: 1.0 });
        case 'daemonette':
            if (r < 0.25) return build({ type: 'skill', label: 'Стремительные когти', baseMult: 1.25 });
            return build({ type: 'attack', label: 'Когти демона', baseMult: 1.0 });
        case 'cultist':
            if (r < 0.2) return build({ type: 'skill', label: 'Ритуальный удар', baseMult: 1.3 });
            return build({ type: 'attack', label: 'Удар кинжалом', baseMult: 1.0 });
        case 'warrior':
            if (r < 0.25) return build({ type: 'heavy', label: 'Тяжёлый взмах', baseMult: 1.4 });
            return build({ type: 'attack', label: 'Взмах меча Хаоса', baseMult: 1.0 });
        // ---- Боссы Хаоса ----
        case 'tzinch':
            if (round % 4 === 0) {
                return build({
                    type: 'skill', label: 'Щит Перемен: щит врага и разряд', baseMult: 0.55, magic: true, school: 'dark',
                    selfShield: Math.round(battle.enemyMaxHp * 0.12), selfShieldDuration: 2,
                });
            }
            if (r < 0.35) return build({ type: 'skill', label: 'Ледяное копьё (магия льда)', baseMult: 1.15, magic: true, useSpellPower: true, element: 'ice', school: 'dark' });
            if (r < 0.68) return build({ type: 'skill', label: 'Тёмное пламя (магия)', baseMult: 1.3, magic: true, useSpellPower: true, school: 'dark' });
            return build({ type: 'attack', label: 'Удар посохом', baseMult: 1.0 });
        case 'khorne':
            if (round % 3 === 0 || r < 0.18) return build({ type: 'heavy', label: 'Кровавый прыжок', baseMult: 1.65, aoe: true });
            return build({ type: 'attack', label: 'Топор Кхорна', baseMult: 1.0 });
        case 'nurgle':
            if (round % 3 === 2 || r < 0.25) {
                return build({
                    type: 'curse', label: 'Ядовитые испарения (магия и яд)', baseMult: 0.55,
                    magic: true, useSpellPower: false, dotDamage: Math.max(8, Math.round(8 * dotScale)), dotDuration: 3, causeSlow: true, school: 'dark',
                });
            }
            return build({ type: 'attack', label: 'Тесак Нечистого', baseMult: 1.05 });
        case 'slaanesh':
            if (round % 4 === 3 || r < 0.18) {
                return build({ type: 'skill', label: 'Чарующий взгляд (оглушение)', baseMult: 0.75, magic: true, stunDuration: 1 });
            }
            if (r < 0.55) return build({ type: 'heavy', label: 'Танец клинков', baseMult: 1.3 });
            return build({ type: 'attack', label: 'Когти Слаанеш', baseMult: 1.0 });
        case 'archaon':
            if (round % 3 === 1) {
                return build({
                    type: 'skill', label: 'Печать Разлома: щит врага и удар', baseMult: 0.5,
                    selfShield: Math.round(battle.enemyMaxHp * 0.08), selfShieldDuration: 2, enemyAttackBuff: 0.15,
                });
            }
            if (round % 3 === 0) return build({ type: 'heavy', label: 'Роковой удар Архаона', baseMult: 1.7 });
            return build({ type: 'attack', label: 'Меч Вечного Войны', baseMult: 1.1 });
        default:
            if (r < 0.2) return build({ type: 'heavy', label: 'Тяжёлая атака', baseMult: 1.35 });
            return build({ type: 'attack', label: 'Атака', baseMult: 1.0 });
    }
}

function buildBattleObject(char, enemyCopy, kind) {
    const st = computeStats(char);
    const startHp = Math.max(1, Math.min(st.hp, Math.round(char.hp || st.hp)));
    const battle = {
        status: 'active',
        kind,
        regionId: char.region_id,
        round: 1,
        turns: 0,
        enemy: enemyCopy,
        enemyHp: enemyCopy.maxHp || enemyCopy.hp,
        enemyMaxHp: enemyCopy.maxHp || enemyCopy.hp,
        enemyShield: 0,
        enemyShieldTurns: 0,
        playerHp: startHp,
        playerMaxHp: st.hp,
        playerShield: 0,
        playerShieldTurns: 0,
        playerStun: 0,
        enemyStun: 0,
        cooldowns: {},
        buffs: [],
        enemyBuffs: [],
        enemyDots: [],
        playerDots: [],
        summons: [],
        defendTurns: 0,
        tauntTurns: 0,
        slowTurns: 0,
        stolenGold: 0,
        effectsState: { dodgeAll: 0, dodgeEnemy: 0 },
        log: [],
        rewards: null,
        enemyIntent: null,
    };
    battle.enemyIntent = makeEnemyIntent(battle, char);
    logLine(battle, `⚔ ${char.name} вступает в бой: ${enemyCopy.name}!`);
    return battle;
}

export function getBattleApCost(kind) {
    return Object.prototype.hasOwnProperty.call(BATTLE_AP_COST, kind) ? BATTLE_AP_COST[kind] : BATTLE_AP_COST.mob;
}

export function canStartBattle(char, kind = 'mob') {
    const cost = getBattleApCost(kind);
    if (!char) return { ok: false, reason: 'Сначала создайте героя', cost };
    const ap = Number(char.ap) || 0;
    if (ap < cost) {
        return { ok: false, reason: `Недостаточно ОД (нужно ${cost}, сейчас ${char.ap})`, cost };
    }
    const mobKind = kind === 'mob' || kind === 'elite' || kind === 'boss' || !BATTLE_AP_COST[kind];
    if (mobKind && REGIONS[char.region_id]?.safe) {
        return { ok: false, reason: 'В безопасном городе нет врагов — отправляйтесь в соседний регион', cost };
    }
    return { ok: true, reason: '', cost };
}

function normalizeEnemyLevel(enemyLevel, char) {
    const def = Math.min(MAX_LEVEL, Math.max(1, Math.round(Number(char?.level) || 1)));
    if (enemyLevel == null) return def;
    const n = Number(enemyLevel);
    if (!Number.isFinite(n)) return def;
    return Math.min(MAX_LEVEL, Math.max(1, Math.round(n)));
}

export function startBattle(char, enemyId, kind = 'mob', enemyLevel = null) {
    const apCheck = canStartBattle(char, kind);
    if (!apCheck.ok) throw new Error(apCheck.reason);

    if (!enemyId) {
        const reg = REGIONS[char.region_id];
        const pool = reg && reg.enemies.length ? reg.enemies : CHAOS_ENEMIES.map(e => e.id);
        enemyId = pool[Math.floor(rand() * pool.length)];
    }
    let effectiveKind = kind || 'mob';
    let template = null;
    if (effectiveKind === 'boss') {
        template = CHAOS_BOSSES.find(b => b.id === enemyId) || null;
    } else {
        template = CHAOS_ENEMIES.find(e => e.id === enemyId) || null;
    }
    if (!template) template = findEnemyTemplate(enemyId);
    if (!template) throw new Error(`Враг '${enemyId}' не найден`);
    if (CHAOS_BOSSES.some(b => b.id === template.id)) effectiveKind = 'boss';

    const level = normalizeEnemyLevel(enemyLevel, char);
    const lvK = level - 1;
    const isBossTemplate = effectiveKind === 'boss';
    const kHp = isBossTemplate ? ENEMY_LEVEL_SCALE.bossHp : ENEMY_LEVEL_SCALE.hp;
    const kAtk = isBossTemplate ? ENEMY_LEVEL_SCALE.bossAttack : ENEMY_LEVEL_SCALE.attack;
    const kDef = isBossTemplate ? ENEMY_LEVEL_SCALE.bossDefense : ENEMY_LEVEL_SCALE.defense;
    const eliteHpMult = effectiveKind === 'elite' ? ENEMY_LEVEL_SCALE.eliteHp : 1;
    const eliteAtkMult = effectiveKind === 'elite' ? ENEMY_LEVEL_SCALE.eliteAtk : 1;
    const hpMult = ENEMY_LEVEL_SCALE.hpBase * (1 + kHp * lvK) * eliteHpMult;
    const atkMult = ENEMY_LEVEL_SCALE.atkBase * (1 + kAtk * lvK) * eliteAtkMult;
    const defMult = ENEMY_LEVEL_SCALE.defBase * (1 + kDef * lvK) * eliteAtkMult;

    const hp = Math.round(template.hp * hpMult);
    const enemyCopy = {
        ...template,
        level,
        hp,
        maxHp: hp,
        attack: Math.round(template.attack * atkMult),
        defense: Math.round((template.defense || 0) * defMult),
        tier: effectiveKind === 'boss' ? 'boss' : (effectiveKind === 'elite' ? 'elite' : 'mob'),
        dodge: template.id === 'daemonette' ? 0.06 : (template.id === 'slaanesh' ? 0.12 : 0),
    };
    if (enemyCopy.spell_power) enemyCopy.spell_power = Math.round(template.spell_power * atkMult);

    // ОД списывается ровно один раз при старте боя (performTurn ОД не тратит).
    char.ap -= apCheck.cost;
    const battle = buildBattleObject(char, enemyCopy, effectiveKind);
    battle.enemyLevel = level;
    battle.apCost = apCheck.cost;
    return battle;
}

const ARENA_PRESETS = [
    ['Сигурд Стальной Лев', 'human', 'empire', 'warrior', null],
    ['Гуннар Кровавый Лёд', 'human', 'kislev', 'mage', 'fire'],
    ['Рекхард фон Кройц', 'human', 'bretonnia', 'warrior', null],
    ['Торин Камнепад', 'dwarf', 'blackbeard', 'warrior', null],
    ['Бранн Рыжая Борода', 'dwarf', 'redbeard', 'warrior', null],
    ['Ульрик Древний Рун', 'dwarf', 'whitebeard', 'hunter', null],
    ['Владислава Жатва', 'vampire', 'thirst', 'rogue', null],
    ['Касимир Ядовитый Коготь', 'vampire', 'poison', 'rogue', null],
    ['Настра Душегуб', 'vampire', 'necronomicon', 'mage', 'dark'],
    ['Аэлорин Лиственный Шаг', 'elf', 'wood', 'mage', 'beast'],
    ['Фэлариэль Шёпот Рощи', 'elf', 'wood', 'shaman', null],
    ['Лаэрон Звёздный Свет', 'elf', 'high', 'mage', 'light'],
    ['Мэлкира Тень Клинка', 'elf', 'dark', 'rogue', null],
    ['Горгах Мощь Вааагх', 'greenskin', 'green_ork', 'warrior', null],
    ['Сникч Быстрая Пакость', 'greenskin', 'goblin', 'hunter', null],
    ['Грумхар Дикий Тотем', 'greenskin', 'wild_ork', 'shaman', null],
];

export function startArenaBattle(char, enemyLevel = null) {
    const apCheck = canStartBattle(char, 'pvp');
    if (!apCheck.ok) throw new Error(apCheck.reason);

    const validPresets = ARENA_PRESETS.filter(p => validateCharacter(p[1], p[2], p[3], p[4]).length === 0);
    const preset = validPresets[Math.floor(rand() * validPresets.length)] || ARENA_PRESETS[0];
    const level = enemyLevel == null
        ? Math.min(MAX_LEVEL, Math.max(1, Math.round(char.level || 1)))
        : normalizeEnemyLevel(enemyLevel, char);
    const rival = createCharacter(preset[0], preset[1], preset[2], preset[3], preset[4]);
    rival.level = level;

    // Экипировка соперника соответствует его уровню (без легендарок)
    const magicUser = rival.class_id === 'mage' || rival.class_id === 'shaman';
    rival.equipment.weapon = magicUser
        ? (level >= 12 ? 'crystal_staff' : 'bone_staff')
        : (level >= 12 ? 'master_sword' : 'iron_sword');
    if (level >= 4) rival.equipment.armor = level >= 14 ? 'daemon_plate' : 'iron_armor';
    if (level >= 6) rival.equipment.ring = magicUser ? 'copper_ring' : 'ruby_ring';

    // Распределяем таланты легально через learnTalent
    rival.talent_points = level;
    const brA = getBranchA(rival)?.talents || [];
    const brB = getBranchB(rival)?.talents || [];
    const brC = level >= 10 ? (getBranchC(rival)?.talents || []) : [];
    let order = [];
    for (let i = 0; i < Math.max(brA.length, brB.length); i++) {
        if (brA[i]) order.push(brA[i].id);
        if (brB[i]) order.push(brB[i].id);
    }
    for (const t of brC) order.push(t.id);
    let progressed = true;
    let guard = 0;
    while (progressed && rival.talent_points > 0 && guard++ < 20) {
        progressed = false;
        for (const tid of order) {
            if (rival.talent_points <= 0) break;
            if (learnTalent(rival, tid).ok) progressed = true;
        }
        if (!progressed) break;
        // C таланты доступны после 5 очков в A/B — порядок уже позволяет это на следующей итерации
        if (rival.talent_points <= 0) break;
    }

    const rivalSt = computeStats(rival);
    const enemyCopy = {
        id: 'pvp_rival',
        name: rival.name,
        level: rival.level,
        tier: 'pvp',
        hp: rivalSt.hp,
        maxHp: rivalSt.hp,
        attack: rivalSt.attack,
        defense: rivalSt.defense,
        spell_power: rivalSt.spell_power,
        dodge: rivalSt.dodge,
        crit: rivalSt.crit,
        magicClass: rival.class_id === 'mage' || rival.class_id === 'shaman',
        school: rival.mage_school || (rival.class_id === 'shaman' ? 'greenskin' : null),
        classId: rival.class_id,
        visualChar: {
            race_id: rival.race_id,
            subrace_id: rival.subrace_id,
            class_id: rival.class_id,
            mage_school: rival.mage_school,
            name: rival.name,
        },
    };
    char.ap -= apCheck.cost;
    const battle = buildBattleObject(char, enemyCopy, 'pvp');
    battle.enemyLevel = level;
    battle.apCost = apCheck.cost;
    return battle;
}

// ---------- Действия игрока (кнопки UI) ----------

export function getPlayerActions(char, battle) {
    if (!battle) return [];
    const st = computeStats(char);
    const active = battle.status === 'active';
    const stunned = (battle.playerStun || 0) > 0 || battle.playerHp <= 0;
    const canAct = active && !stunned;
    const blockedReason = !active ? 'Бой уже завершён' : (stunned ? 'Герой оглушён и пропускает ход' : '');

    const actions = [{
        key: 'attack', id: null, label: 'Атака', kind: 'attack',
        enabled: canAct, reason: canAct ? '' : blockedReason, cooldown: 0,
    }];

    for (const t of getAllTalents(char)) {
        if (t.kind !== 'active' || !(char.learnedTalents || []).includes(t.id)) continue;
        const cd = battle.cooldowns[t.id] || 0;
        const enabled = canAct && cd === 0;
        actions.push({
            key: 'skill', id: t.id, label: t.name, kind: 'skill',
            cooldown: cd,
            enabled,
            reason: enabled ? '' : (canAct ? `Перезарядка: ${cd} х.` : blockedReason),
        });
    }

    let potionsShown = 0;
    for (const [itemId, qty] of Object.entries(char.inventory || {})) {
        if (potionsShown >= 3) break;
        const item = ITEMS[itemId];
        if (!item || item.slot !== 'consumable' || qty <= 0) continue;
        if (item.ap_restore != null || (!(item.heal > 0) && !(item.shield > 0))) continue;
        actions.push({
            key: 'potion', id: itemId, label: `${item.name} ×${qty}`, kind: 'potion',
            cooldown: 0, enabled: canAct, reason: canAct ? '' : blockedReason,
        });
        potionsShown += 1;
    }

    actions.push({
        key: 'defend', id: null, label: 'Защита', kind: 'defend',
        enabled: canAct, reason: canAct ? '' : blockedReason, cooldown: 0,
    });

    const fleeBoss = battle.kind === 'boss' || battle.enemy?.tier === 'boss';
    actions.push({
        key: 'flee', id: null, label: 'Сбежать', kind: 'flee',
        enabled: canAct && !fleeBoss,
        reason: fleeBoss ? 'От босса нельзя сбежать' : (canAct ? '' : blockedReason),
        cooldown: 0,
    });
    void st;
    return actions;
}

function validatePlayerAction(char, battle, key, id) {
    if (key === 'attack' || key === 'defend') return { ok: true };
    if (key === 'flee') {
        if (battle.kind === 'boss' || battle.enemy?.tier === 'boss') {
            return { ok: false, reason: 'От босса нельзя сбежать' };
        }
        return { ok: true };
    }
    if (key === 'skill') {
        const t = findTalent(char, id);
        if (!t || t.kind !== 'active' || !(char.learnedTalents || []).includes(id)) {
            return { ok: false, reason: 'Умение не изучено или недоступно' };
        }
        const cd = battle.cooldowns[id] || 0;
        if (cd > 0) return { ok: false, reason: `Перезарядка: ${cd} х.` };
        return { ok: true, talent: t };
    }
    if (key === 'potion') {
        const item = ITEMS[id];
        if (!item || item.slot !== 'consumable' || item.ap_restore != null || (!(item.heal > 0) && !(item.shield > 0))) {
            return { ok: false, reason: 'Это зелье нельзя выпить в бою' };
        }
        if (!char.inventory || (char.inventory[id] || 0) < 1) {
            return { ok: false, reason: 'Зелья больше нет в сумке' };
        }
        return { ok: true, item };
    }
    return { ok: false, reason: 'Неизвестное действие' };
}

// ---------- Расчёт урона игрока и помощники эффектов ----------

function getEnemyEffectiveDefense(battle, st) {
    return Math.max(0, (battle.enemy.defense || 0) - (st.curse_defense || 0));
}

function rollPlayerDamage(char, battle, st, opts) {
    // Фиксированные 2 броска RNG для любого уронного действия (крит, уклонение врага)
    const critRoll = rand();
    const dodgeRoll = rand();
    const enemyDodge = Math.max(0, (battle.enemy.dodge || 0) * (st.see_stealth ? 0.5 : 1));
    if (dodgeRoll < enemyDodge) {
        return { dodged: true, damage: 0, crit: false, hpDmg: 0, absorbed: 0 };
    }

    let bonusMult = st.damage_mult + getBuffSum(battle, 'damage_mult');
    if (opts.magic) {
        bonusMult += st.magic_damage_mult || 0;
        if (opts.school === 'fire') bonusMult += st.fire_damage_mult || 0;
    } else {
        bonusMult += st.melee_damage || 0;
        if (char.class_id === 'hunter') bonusMult += st.ranged_damage || 0;
    }
    bonusMult += st.mount_bonus_dmg || 0;
    if (st.mount_bonus) bonusMult += 0.02;
    // Лесной шаг: +скорость и натиск в лесах (+5% урона за пункт forest_speed в лесных боях)
    if (battle.regionId === 'forest' && (st.forest_speed || 0) > 0) bonusMult += 0.05 * st.forest_speed;
    if ((battle.slowTurns || 0) > 0) bonusMult -= 0.15;
    if (battle.playerHp < battle.playerMaxHp * 0.5) bonusMult += st.low_hp_damage || 0;
    if (battle.enemyHp < battle.enemyMaxHp * 0.5) bonusMult += st.execute_damage || 0;

    const crit = critRoll < (st.crit || 0);
    let raw = (opts.base || 0) * (opts.mult || 1) * Math.max(0.2, 1 + bonusMult);
    if (crit) raw *= 2;

    const enemyDef = getEnemyEffectiveDefense(battle, st);
    let dmg = Math.max(1, Math.round(raw * (100 / (100 + enemyDef))));
    if ((opts.magic || opts.school === 'dark') && st.dark_damage_flat > 0) dmg += st.dark_damage_flat;

    // Щит врага поглощает урон до HP
    let absorbed = 0;
    if (battle.enemyShield > 0 && dmg > 0) {
        absorbed = Math.min(battle.enemyShield, dmg);
        battle.enemyShield -= absorbed;
        dmg -= absorbed;
        if (battle.enemyShield <= 0) {
            battle.enemyShield = 0;
            battle.enemyShieldTurns = 0;
        }
    }
    const hpDmg = Math.max(0, dmg);
    battle.enemyHp = Math.max(0, battle.enemyHp - hpDmg);
    return { dodged: false, damage: dmg, crit, hpDmg, absorbed };
}

function healPlayer(battle, amount, st) {
    const maxHp = battle.playerMaxHp || st.hp;
    const before = battle.playerHp;
    battle.playerHp = Math.min(maxHp, Math.max(0, battle.playerHp + Math.max(0, amount)));
    return battle.playerHp - before;
}

function dealPlayerHit(char, battle, st, events, opts) {
    const r = rollPlayerDamage(char, battle, st, opts);
    if (r.dodged) {
        emit(battle, events, {
            type: 'attack', actor: 'player', target: 'enemy',
            skillName: opts.skillName || 'Атака', magic: !!opts.magic, school: opts.school || undefined,
            damage: 0, amount: 0, dodged: true, crit: false,
            text: `${battle.enemy.name} уклоняется от «${opts.skillName || 'Атака'}»`,
        });
        return r;
    }

    let healTotal = 0;
    const lsFrac = Math.min(0.85, Math.max(0, (st.lifesteal || 0) + (opts.lifesteal || 0)));
    if (lsFrac > 0 && r.hpDmg > 0) {
        healTotal += healPlayer(battle, Math.round(r.hpDmg * lsFrac), st);
    }
    if (opts.heal_pct > 0) {
        healTotal += healPlayer(battle, Math.round(battle.playerMaxHp * opts.heal_pct * (1 + (st.heal_amp || 0))), st);
    }

    const ev = {
        type: 'attack', actor: 'player', target: 'enemy',
        skillName: opts.skillName || 'Атака', magic: !!opts.magic, school: opts.school || undefined,
        damage: r.hpDmg, amount: r.hpDmg, crit: r.crit,
        text: `${opts.skillName || 'Атака'}: ${r.crit ? 'КРИТ! ' : ''}${r.hpDmg} урона` + (r.absorbed > 0 ? ` (щит врага поглотил ${r.absorbed})` : ''),
    };
    emit(battle, events, ev);
    if (r.absorbed > 0) logLine(battle, `Щит врага поглотил ${r.absorbed} урона`);
    if (healTotal > 0) {
        emit(battle, events, {
            type: 'heal', actor: 'player', target: 'player', amount: healTotal,
            skillName: 'Вампиризм', text: `Вампиризм/исцеление: +${healTotal} HP герою`,
        });
    }

    // Яд на оружии (пассивный poison_on_hit) — на обычной и физической атаке
    if (!opts.magic && (st.poison_on_hit || 0) > 0 && battle.enemyDots.length < 6 && battle.enemyHp > 0) {
        const perTurn = Math.max(1, 2 * st.poison_on_hit);
        battle.enemyDots.push({ damagePerTurn: perTurn, turnsLeft: 2 });
        logLine(battle, `Яд на клинке отравляет врага: ${perTurn} урона в раунд (2 раунда)`);
    }
    // Кража золота (гоблин)
    if (st.steal_gold > 0) {
        char.gold = (char.gold || 0) + st.steal_gold;
        battle.stolenGold = (battle.stolenGold || 0) + st.steal_gold;
        logLine(battle, `Хитрость гоблина: украдено ${st.steal_gold} золота`);
    }
    return r;
}

function addShieldToPlayer(battle, amount, duration) {
    const cap = Math.max(amount, Math.round(battle.playerMaxHp * 0.8));
    battle.playerShield = Math.min(cap, (battle.playerShield || 0) + amount);
    battle.playerShieldTurns = Math.max(battle.playerShieldTurns || 0, duration);
}

function executeSkillEffect(char, battle, st, t, events) {
    const eff = t.effect || {};
    const dur = eff.duration || 1;
    switch (eff.type) {
        case 'damage': {
            const base = eff.magic ? st.spell_power : st.attack;
            dealPlayerHit(char, battle, st, events, {
                base, mult: eff.mult || 1, magic: !!eff.magic, school: eff.school || null,
                lifesteal: eff.lifesteal || 0, heal_pct: eff.heal_pct || 0, skillName: t.name,
            });
            break;
        }
        case 'heal': {
            const raw = Math.round(battle.playerMaxHp * (eff.pct || 0.25) * (1 + (st.heal_amp || 0)));
            const healed = healPlayer(battle, raw, st);
            emit(battle, events, {
                type: 'heal', actor: 'player', target: 'player', amount: healed, skillName: t.name,
                text: `${t.name}: восстановлено ${healed} HP`,
            });
            break;
        }
        case 'shield': {
            const amount = Math.max(1, Math.round(battle.playerMaxHp * (eff.pct || 0.2)));
            addShieldToPlayer(battle, amount, dur);
            emit(battle, events, {
                type: 'shield', target: 'player', amount, duration: dur, skillName: t.name,
                text: `Щит героя +${amount} на ${dur} раунд(а)`,
            });
            break;
        }
        case 'stun': {
            battle.enemyStun = Math.max(battle.enemyStun || 0, dur);
            emit(battle, events, {
                type: 'stun', target: 'enemy', duration: battle.enemyStun, skillName: t.name,
                text: `${battle.enemy.name} оглушён на ${battle.enemyStun} раунд(а)!`,
            });
            break;
        }
        case 'buff': {
            const stat = eff.stat || 'damage_mult';
            const value = eff.value || 0;
            battle.buffs.push({ stat, value, turnsLeft: dur, castRound: battle.round });
            const pctText = `${value >= 0 ? '+' : ''}${Math.round(value * 100)}%`;
            emit(battle, events, {
                type: 'buff', target: 'player', label: t.name, skillName: t.name,
                text: `${t.name}: бонус ${pctText} на ${dur} раунд(а)`,
            });
            break;
        }
        case 'taunt': {
            // Полезно в 1×1 всегда: щит 15% HP + удар 80% атаки; при живом призыве враг бьёт призыв
            const shieldAmount = Math.max(1, Math.round(battle.playerMaxHp * 0.15));
            addShieldToPlayer(battle, shieldAmount, Math.max(1, dur));
            battle.tauntTurns = Math.max(battle.tauntTurns || 0, dur);
            emit(battle, events, {
                type: 'shield', target: 'player', amount: shieldAmount, duration: Math.max(1, dur), skillName: t.name,
            });
            emit(battle, events, {
                type: 'buff', target: 'player', label: 'Провокация', skillName: t.name,
                text: `Враг спровоцирован! Щит +${shieldAmount}, вызов на ${dur} раунд(а)`,
            });
            dealPlayerHit(char, battle, st, events, {
                base: st.attack, mult: 0.8, magic: false, skillName: t.name,
            });
            break;
        }
        case 'dot': {
            const damagePerTurn = eff.damage || 8;
            const duration = eff.duration || 2;
            battle.enemyDots.push({ damagePerTurn, turnsLeft: duration });
            emit(battle, events, {
                type: 'buff', target: 'enemy', label: 'Яд', skillName: t.name,
                text: `${t.name}: на врага наложен яд (${damagePerTurn} урона в раунд на ${duration} раунда)`,
            });
            break;
        }
        case 'summon': {
            const summonType = eff.summonType || (t.id.includes('raise') ? 'skeleton' : 'wolf');
            const duration = eff.duration || 2;
            const hp = eff.hp || 30;
            const damage = eff.damage || Math.max(8, Math.round(Math.max(st.attack, st.spell_power) * 0.45));
            const name = summonType === 'skeleton' ? 'Скелет-воин' : 'Волк';
            battle.summons.push({
                name, hp, maxHp: hp, damage, turnsLeft: duration, castRound: battle.round, summonType,
            });
            emit(battle, events, {
                type: 'summon', actor: 'player', name, summonType, duration,
                text: `Призван союзник: ${name} (урон ${damage}/раунд, ${duration} раунда)`,
            });
            break;
        }
        case 'dispel': {
            if (eff.target === 'enemy') {
                const hadShield = battle.enemyShield > 0;
                const hadBuffs = (battle.enemyBuffs || []).length > 0;
                battle.enemyShield = 0;
                battle.enemyShieldTurns = 0;
                battle.enemyBuffs = [];
                battle.effectsState.dodgeEnemy = 0;
                emit(battle, events, {
                    type: 'buff', target: 'enemy', label: 'Развеивание', skillName: t.name,
                    text: hadShield || hadBuffs ? 'Щит и усиления врага развеяны!' : `${t.name}: вражеские чары рассеяны`,
                });
            } else {
                const removed = (battle.playerDots || []).length + ((battle.playerStun || 0) > 0 ? 1 : 0) + ((battle.slowTurns || 0) > 0 ? 1 : 0);
                battle.playerDots = [];
                battle.playerStun = 0;
                battle.slowTurns = 0;
                emit(battle, events, {
                    type: 'buff', target: 'player', label: 'Очищение', skillName: t.name,
                    text: removed > 0 ? 'Яд, замедление и оглушение сняты с героя!' : `${t.name}: герой очищен духами`,
                });
            }
            break;
        }
        case 'dodge_all': {
            battle.effectsState.dodgeAll = Math.max(battle.effectsState.dodgeAll || 0, dur);
            battle.playerDodgeAll = battle.effectsState.dodgeAll;
            emit(battle, events, {
                type: 'buff', target: 'player', label: 'Уклонение от всех атак', skillName: t.name,
                text: `Герой окутан дымкой: следующие атаки врага будут промахами (${dur} раунд)`,
            });
            break;
        }
        default:
            emit(battle, events, { type: 'status', text: `Эффект «${t.name}» временно недоступен` });
    }
}

// ---------- Ход врага, призывы, тики и завершение ----------

function dealSummonAttack(char, battle, st, summon, events) {
    if (battle.enemyHp <= 0 || summon.hp <= 0) return;
    let dmg = Math.max(1, Math.round(summon.damage));
    if (battle.enemyShield > 0) {
        const absorbed = Math.min(battle.enemyShield, dmg);
        battle.enemyShield -= absorbed;
        dmg -= absorbed;
        if (battle.enemyShield <= 0) {
            battle.enemyShield = 0;
            battle.enemyShieldTurns = 0;
        }
    }
    battle.enemyHp = Math.max(0, battle.enemyHp - dmg);
    emit(battle, events, {
        type: 'attack', actor: 'summon', target: 'enemy', skillName: summon.name,
        damage: dmg, amount: dmg, crit: false,
        text: `${summon.name} атакует врага: ${dmg} урона`,
    });
}

function executeEnemyTurn(char, battle, st, events) {
    const intent = battle.enemyIntent || makeEnemyIntent(battle, char);
    const enemy = battle.enemy;

    if (intent.selfShield > 0) {
        const cap = Math.round(battle.enemyMaxHp * 0.6);
        battle.enemyShield = Math.min(cap, (battle.enemyShield || 0) + intent.selfShield);
        battle.enemyShieldTurns = Math.max(battle.enemyShieldTurns || 0, intent.selfShieldDuration || 2);
        emit(battle, events, {
            type: 'shield', target: 'enemy', amount: intent.selfShield,
            duration: intent.selfShieldDuration || 2, skillName: intent.label,
            text: `${enemy.name} создаёт щит (${intent.selfShield})`,
        });
    }
    if (intent.enemyAttackBuff > 0) {
        battle.enemyBuffs.push({ stat: 'damage_mult', value: intent.enemyAttackBuff, turnsLeft: 2 });
        emit(battle, events, {
            type: 'buff', target: 'enemy', label: intent.label,
            text: `${enemy.name} усиливает свою ярость (+${Math.round(intent.enemyAttackBuff * 100)}% урона)`,
        });
    }

    if ((intent.baseMult || 0) <= 0) {
        if (intent.selfShield <= 0 && intent.enemyAttackBuff <= 0) {
            emit(battle, events, { type: 'status', text: `${enemy.name} готовит заклинание...` });
        }
        return;
    }

    const baseStat = intent.useSpellPower ? (enemy.spell_power || enemy.attack) : enemy.attack;
    let raw = baseStat * intent.baseMult;
    if (enemy.id === 'khorne' && battle.enemyHp < battle.enemyMaxHp * 0.5) raw *= 1.25;
    for (const eb of battle.enemyBuffs || []) {
        if (eb.stat === 'damage_mult' && eb.turnsLeft > 0) raw *= (1 + eb.value);
    }
    const dmg = computeIncomingDamage(battle, st, raw, {
        magic: intent.magic, element: intent.element, aoe: intent.aoe,
    });

    const dodgeRoll = rand();
    const forestStealthBonus = st.forest_stealth && battle.regionId === 'forest' ? 0.12 : 0;
    const dodgeChance = Math.min(0.6, Math.max(0, (st.dodge || 0) + forestStealthBonus));
    const dodgeAllActive = (battle.effectsState?.dodgeAll || battle.playerDodgeAll || 0) > 0;
    const dodged = dodgeAllActive || dodgeRoll < dodgeChance;

    // Провокация с призывом: враг бьёт призыв вместо героя
    if (!dodged && (battle.tauntTurns || 0) > 0 && battle.summons.length > 0) {
        const targetSummon = battle.summons[0];
        targetSummon.hp -= dmg;
        emit(battle, events, {
            type: 'status',
            text: `${targetSummon.name} берёт удар врага на себя (-${dmg} HP призыва)`,
        });
        if (targetSummon.hp <= 0) {
            battle.summons = battle.summons.filter(s => s !== targetSummon);
            emit(battle, events, { type: 'status', text: `${targetSummon.name} пал, защищая героя` });
        }
        return;
    }

    if (dodged) {
        emit(battle, events, {
            type: 'attack', actor: 'enemy', target: 'player', skillName: intent.label,
            magic: !!intent.magic, school: intent.school || undefined,
            damage: 0, amount: 0, dodged: true, crit: false,
            text: dodgeAllActive ? 'Герой ловко уходит от атаки (дымовая завеса)!' : `${char.name} уклоняется от удара!`,
        });
        return;
    }

    // Щит поглощает урон до HP
    let absorbed = 0;
    if (battle.playerShield > 0 && dmg > 0) {
        absorbed = Math.min(battle.playerShield, dmg);
        battle.playerShield -= absorbed;
        if (battle.playerShield <= 0) {
            battle.playerShield = 0;
            battle.playerShieldTurns = 0;
        }
    }
    const hpLoss = Math.max(0, dmg - absorbed);
    battle.playerHp = Math.max(0, battle.playerHp - hpLoss);

    emit(battle, events, {
        type: 'attack', actor: 'enemy', target: 'player', skillName: intent.label,
        magic: !!intent.magic, school: intent.school || undefined,
        damage: hpLoss, amount: hpLoss, crit: false,
        text: `${enemy.name} — ${intent.label}: ${hpLoss} урона` + (absorbed > 0 ? ` (щит поглотил ${absorbed})` : ''),
    });

    if (intent.dotDamage > 0 && battle.playerHp > 0) {
        battle.playerDots.push({ damagePerTurn: intent.dotDamage, turnsLeft: intent.dotDuration || 2 });
        emit(battle, events, {
            type: 'status',
            text: `Герой отравлен: ${intent.dotDamage} урона ядом в раунд (${intent.dotDuration || 2} раунда)`,
        });
    }
    if (intent.causeSlow && battle.playerHp > 0) {
        if (st.slow_immune) {
            logLine(battle, 'Закалка стужей защищает от замедления');
        } else {
            battle.slowTurns = Math.max(battle.slowTurns || 0, 2);
            logLine(battle, 'Замедление Нурга: -15% к вашему урону на 2 раунда');
        }
    }
    if (intent.stunDuration > 0 && battle.playerHp > 0) {
        const stunDur = Math.max(0, intent.stunDuration - (st.cc_reduction || 0));
        if (stunDur > 0) {
            battle.playerStun = Math.max(battle.playerStun || 0, stunDur);
            emit(battle, events, {
                type: 'stun', target: 'player', duration: stunDur,
                text: `${char.name} оглушён чарами на ${stunDur} раунд!`,
            });
        } else {
            emit(battle, events, { type: 'status', text: 'Дисциплина героя полностью сопротивляется контролю!' });
        }
    }
}

function tickEndOfRound(char, battle, st, events) {
    // 1. DoT по врагу — ровно damagePerTurn урона за тик
    if (battle.enemyDots.length > 0) {
        for (const d of battle.enemyDots) {
            const amount = Math.max(0, Math.round(d.damagePerTurn));
            battle.enemyHp = Math.max(0, battle.enemyHp - amount);
            emit(battle, events, { type: 'dot', target: 'enemy', amount, damage: amount });
            d.turnsLeft -= 1;
        }
        battle.enemyDots = battle.enemyDots.filter(d => d.turnsLeft > 0);
        if (battle.enemyHp <= 0) {
            finishWon(char, battle, events);
            return;
        }
    }

    // 2. DoT по игроку
    if (battle.playerDots.length > 0) {
        for (const d of battle.playerDots) {
            const amount = Math.max(0, Math.round(d.damagePerTurn));
            battle.playerHp = Math.max(0, battle.playerHp - amount);
            emit(battle, events, { type: 'dot', target: 'player', amount, damage: amount });
            d.turnsLeft -= 1;
        }
        battle.playerDots = battle.playerDots.filter(d => d.turnsLeft > 0);
        if (battle.playerHp <= 0) {
            battle.playerHp = 0;
            finishLost(char, battle, events);
            return;
        }
    }

    // 3. Регенерация героя
    if ((st.regen_per_round || 0) > 0 && battle.playerHp > 0) {
        const healed = healPlayer(battle, st.regen_per_round, st);
        if (healed > 0) {
            emit(battle, events, { type: 'heal', actor: 'player', target: 'player', amount: healed, skillName: 'Регенерация', text: `Регенерация: +${healed} HP` });
        }
    }

    // 4. Длительности баффов и призывов: не тикают в раунд каста (живут ровно duration раундов после каста)
    battle.buffs.forEach(b => { if (b.castRound < battle.round) b.turnsLeft -= 1; });
    battle.buffs = battle.buffs.filter(b => b.turnsLeft > 0);

    battle.enemyBuffs.forEach(b => { if (b.turnsLeft !== undefined) b.turnsLeft -= 1; });
    battle.enemyBuffs = battle.enemyBuffs.filter(b => b.turnsLeft > 0);

    const beforeSummons = battle.summons.length;
    battle.summons.forEach(s => { if (s.castRound < battle.round) s.turnsLeft -= 1; });
    battle.summons = battle.summons.filter(s => s.turnsLeft > 0 && s.hp > 0);
    if (battle.summons.length < beforeSummons) {
        logLine(battle, 'Срок жизни призванного союзника истёк');
    }

    // Щиты: duration раундов защиты начиная с текущего раунда
    if (battle.playerShieldTurns > 0) {
        battle.playerShieldTurns -= 1;
        if (battle.playerShieldTurns <= 0) {
            battle.playerShieldTurns = 0;
            battle.playerShield = 0;
        }
    }
    if (battle.enemyShieldTurns > 0) {
        battle.enemyShieldTurns -= 1;
        if (battle.enemyShieldTurns <= 0) {
            battle.enemyShieldTurns = 0;
            battle.enemyShield = 0;
        }
    }

    if (battle.effectsState.dodgeAll > 0) battle.effectsState.dodgeAll -= 1;
    battle.playerDodgeAll = battle.effectsState.dodgeAll;
    if ((battle.tauntTurns || 0) > 0) battle.tauntTurns -= 1;
    if ((battle.slowTurns || 0) > 0) battle.slowTurns -= 1;
    if ((battle.defendTurns || 0) > 0) battle.defendTurns -= 1;

    // 5. Кулдауны
    for (const k of Object.keys(battle.cooldowns)) {
        battle.cooldowns[k] = Math.max(0, (battle.cooldowns[k] || 0) - 1);
        if (battle.cooldowns[k] <= 0) delete battle.cooldowns[k];
    }
}

function syncPlayerHpFromBattle(char, battle) {
    battle.playerHp = Math.round(battle.playerHp);
    char.hp = Math.max(1, Math.round(battle.playerHp));
}

// Взвешенный бросок грейда дополнительной добычи: чем выше уровень врага и ранг, тем выше шанс редкого грейда.
function rollLootGrade(enemyLevel, kind) {
    const L = Math.max(1, Number(enemyLevel) || 1);
    const rankMult = kind === 'boss' ? 2.0 : (kind === 'elite' ? 1.3 : 1.0);
    const w = [
        Math.max(0.05, 0.55 - 0.006 * L) / rankMult,
        0.25,
        (0.12 + 0.004 * L) * rankMult,
        (0.05 + 0.003 * L) * rankMult,
        Math.min(0.12, 0.006 + 0.0012 * L) * rankMult,
    ];
    const order = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
    const total = w.reduce((a, b) => a + b, 0);
    let r = rand() * total;
    for (let i = 0; i < order.length; i++) {
        r -= w[i];
        if (r <= 0) return order[i];
    }
    return 'common';
}

function pickGearByLevel(grade, enemyLevel) {
    const all = Object.values(ITEMS).filter(it => EQUIP_SLOTS.includes(it.slot) && it.grade === grade);
    if (!all.length) return null;
    const near = all.filter(it => it.level <= enemyLevel + 6 && it.level >= Math.max(1, enemyLevel - 15));
    const pool = near.length ? near : all;
    return pool[Math.floor(rand() * pool.length)];
}

function finishWon(char, battle, events) {
    battle.status = 'won';
    battle.enemyHp = Math.max(0, battle.enemyHp);
    const stBefore = computeStats(char);
    battle.playerHp = Math.max(1, Math.min(battle.playerMaxHp || stBefore.hp, Math.round(battle.playerHp)));
    syncPlayerHpFromBattle(char, battle);

    const enemyId = battle.enemy.id;
    const enemyLevel = battle.enemyLevel ?? battle.enemy.level ?? 1;
    const apCost = battle.apCost ?? 0;
    // Разница уровней считается по уровню героя НА МОМЕНТ ПОБЕДЫ (до grantXp).
    const d = (char.level || 1) - enemyLevel;

    let baseXp = 0;
    let xp = 0;
    let gold = 0;
    let xpBonusPct = 0;
    let xpNote = '';
    const loot = [];
    const lootNames = [];
    let ratingDelta;

    if (battle.kind === 'pvp') {
        char.pvp_wins = (char.pvp_wins || 0) + 1;
        char.pvp_rating = (char.pvp_rating || 1000) + 25;
        ratingDelta = 25;
        baseXp = Math.max(1, Math.round(28 * (1 + 0.12 * (enemyLevel - 1))));
        gold = Math.max(1, Math.round(20 * (1 + 0.08 * (enemyLevel - 1))));
    } else {
        const bossDef = CHAOS_BOSSES.find(b => b.id === enemyId);
        const isBoss = battle.kind === 'boss' || battle.enemy.tier === 'boss' || !!bossDef;
        const rawBase = isBoss ? (bossDef?.xp_reward || XP_REWARD[enemyId] || 150) : (XP_REWARD[enemyId] || 20);
        let scaledXp = rawBase * (1 + XP_LEVEL_GROWTH * (enemyLevel - 1));
        if (battle.kind === 'elite') scaledXp *= ELITE_XP_MULT;
        baseXp = Math.max(1, Math.round(scaledXp));

        const goldBase = isBoss ? (bossDef?.gold_reward || GOLD_REWARD[enemyId] || 180) : (GOLD_REWARD[enemyId] || 15);
        gold = Math.max(1, Math.round(goldBase * (1 + 0.08 * (enemyLevel - 1))));
        if (battle.kind === 'elite') gold *= 2;

        char.kills = (char.kills || 0) + 1;
        char.totalKills = (char.totalKills || 0) + 1;
        if (!char.questKills) char.questKills = {};
        char.questKills[enemyId] = (char.questKills[enemyId] || 0) + 1;
        if (isBoss) char.bossKills = (char.bossKills || 0) + 1;

        const table = LOOT_TABLES[enemyId] || [];
        for (const [itemId, chance] of table) {
            if (!ITEMS[itemId]) continue;
            if (rand() < chance) {
                addItemToInventory(char, itemId, 1);
                loot.push(itemId);
                lootNames.push(ITEMS[itemId].name);
            }
        }
        // Дополнительный шанс на предмет экипировки по грейду (растёт от уровня и ранга врага)
        const gearChance = isBoss ? 0.35 : (battle.kind === 'elite' ? 0.28 : 0.18);
        if (rand() < gearChance) {
            const gear = pickGearByLevel(rollLootGrade(enemyLevel, battle.kind), enemyLevel);
            if (gear) {
                addItemToInventory(char, gear.id, 1);
                loot.push(gear.id);
                lootNames.push(gear.name);
            }
        }
        const stAfterMods = computeStats(char);
        if (stAfterMods.see_secrets && rand() < 0.5) {
            gold += 15; // скрытый тайник за проходом
            logLine(battle, 'Глаза Черноборода заметили скрытый тайник: +15 золота');
        }
    }

    // Независимый бросок эликсира бодрости (ОД). Средний возврат моба 0.15*20 = 3 ОД < 5 ОД траты — вечного двигателя нет.
    const apDropChance = AP_POTION_DROP_CHANCE[battle.kind] || 0;
    if (apDropChance > 0 && rand() < apDropChance && !loot.includes('ap_potion')) {
        addItemToInventory(char, 'ap_potion', 1);
        loot.push('ap_potion');
        lootNames.push(ITEMS.ap_potion.name);
    }

    let levelsUp = 0;
    if (d >= 5) {
        // Враг слабее на 5+ уровней: опыт и уровень героя НЕ меняются, золото/лут/киллы уже начислены.
        xp = 0;
        levelsUp = 0;
        xpBonusPct = 0;
        xpNote = 'Противник ниже на 5+ уровней — опыт не начисляется';
    } else if (d <= -5) {
        const bonusFrac = 0.10 + rand() * 0.10; // строго [0.10, 0.20) через seeded RNG
        xp = Math.round(baseXp * (1 + bonusFrac));
        xpBonusPct = Math.round(bonusFrac * 100);
        xpNote = 'Бонус за сильного противника';
        levelsUp = grantXp(char, xp).levelsUp;
    } else {
        xp = baseXp;
        levelsUp = grantXp(char, xp).levelsUp;
    }

    char.gold = (char.gold || 0) + gold;
    battle.playerMaxHp = computeStats(char).hp;
    battle.playerHp = char.hp;

    let xpPart;
    if (d >= 5) xpPart = `+0 опыта (противник ниже на 5+ уровней — опыт не получен из-за разницы уровней)`;
    else if (d <= -5) xpPart = `+${xp} опыта (бонус +${xpBonusPct}% за сильного противника)`;
    else xpPart = `+${xp} опыта`;

    const parts = [`Победа! ${xpPart}, +${gold} золота`];
    if (battle.kind === 'pvp' && ratingDelta !== undefined) parts.push(`рейтинг +${ratingDelta}`);
    if (levelsUp > 0) parts.push(`новый уровень: ${char.level}!`);
    if (lootNames.length) parts.push(`добыча: ${lootNames.join(', ')}`);
    if (battle.stolenGold > 0) parts.push(`украдено за бой: ${battle.stolenGold} золота`);

    battle.rewards = {
        result: 'won', xp, baseXp, xpBonusPct, xpNote, gold, levelsUp, loot, lootNames,
        apCost, enemyLevel,
        ...(ratingDelta !== undefined ? { ratingDelta } : {}),
        summary: parts.join(', '),
    };
    logLine(battle, battle.rewards.summary);
    events.push({ type: 'end', result: battle.status, rewards: battle.rewards });
}

function finishLost(char, battle, events) {
    battle.status = 'lost';
    battle.playerHp = 0;
    char.hp = 1; // герой не умирает насовсем — остаётся минимум 1 HP
    let penalty = 0;
    let ratingDelta;
    if (battle.kind === 'pvp') {
        char.pvp_rating = Math.max(0, (char.pvp_rating || 1000) - 20);
        ratingDelta = -20;
    } else {
        penalty = Math.min(char.gold || 0, Math.floor((char.gold || 0) * 0.15));
        char.gold = (char.gold || 0) - penalty;
    }
    battle.rewards = {
        result: 'lost', xp: 0, baseXp: 0, xpBonusPct: 0, xpNote: '', gold: -penalty, levelsUp: 0, loot: [], lootNames: [],
        apCost: battle.apCost ?? 0, enemyLevel: battle.enemyLevel ?? 1,
        ...(ratingDelta !== undefined ? { ratingDelta } : {}),
        summary: battle.kind === 'pvp'
            ? `Поражение в дуэли. Рейтинг ${ratingDelta} (теперь ${char.pvp_rating}). Здоровье: 1 HP — выпейте зелье или отдохните.`
            : `Поражение. Потеряно ${penalty} золота, вы вырвались с 1 HP — перед следующим боем восстановите здоровье!`,
    };
    logLine(battle, battle.rewards.summary);
    events.push({ type: 'end', result: battle.status, rewards: battle.rewards });
}

function finishFled(char, battle, events) {
    battle.status = 'fled';
    syncPlayerHpFromBattle(char, battle);
    battle.rewards = {
        result: 'fled', xp: 0, baseXp: 0, xpBonusPct: 0, xpNote: '', gold: 0, levelsUp: 0, loot: [], lootNames: [],
        apCost: battle.apCost ?? 0, enemyLevel: battle.enemyLevel ?? 1,
        summary: `Вы отступили из боя с ${battle.enemy.name}. Здоровье (${char.hp} HP) и золото сохранены.`,
    };
    logLine(battle, battle.rewards.summary);
    events.push({ type: 'end', result: battle.status, rewards: battle.rewards });
}

// ---------- Основной шаг боя ----------

export function performTurn(char, battle, key, id = null) {
    if (!battle || battle.status !== 'active') return { events: [], battle };
    if (key && typeof key === 'object') {
        id = key.id ?? id;
        key = key.key;
    }

    const events = [];
    let st = computeStats(char);
    battle.playerMaxHp = st.hp;

    if ((battle.playerStun || 0) > 0) {
        battle.playerStun = Math.max(0, battle.playerStun - 1);
        emit(battle, events, { type: 'status', text: 'Герой оглушён и пропускает ход' });
        battle.turns += 1;
    } else {
        const check = validatePlayerAction(char, battle, key, id);
        if (!check.ok) {
            emit(battle, events, { type: 'status', text: check.reason });
            return { events, battle };
        }

        // --- Ход игрока ---
        if (key === 'attack') {
            dealPlayerHit(char, battle, st, events, {
                base: st.attack, mult: 1, magic: false, skillName: 'Атака',
            });
            battle.turns += 1;
        } else if (key === 'skill') {
            const t = check.talent;
            logLine(battle, `${char.name} использует «${t.name}»`);
            executeSkillEffect(char, battle, st, t, events);
            // КД: cd + 1 при касте, в конце каждого полного раунда -1 -> отдых ровно cooldown своих ходов
            battle.cooldowns[t.id] = Math.max(0, t.cooldown || 0) + 1;
            battle.turns += 1;
        } else if (key === 'potion') {
            const item = check.item;
            removeItemFromInventory(char, id, 1);
            logLine(battle, `Герой выпивает «${item.name}»`);
            if (item.heal > 0) {
                const healed = healPlayer(battle, item.heal, st);
                emit(battle, events, {
                    type: 'heal', actor: 'player', target: 'player', amount: healed, skillName: item.name,
                    text: `${item.name}: +${healed} HP`,
                });
            }
            if (item.shield > 0) {
                addShieldToPlayer(battle, item.shield, 2);
                emit(battle, events, {
                    type: 'shield', target: 'player', amount: item.shield, duration: 2, skillName: item.name,
                    text: `Зелье щита: +${item.shield} к щиту на 2 раунда`,
                });
            }
            battle.turns += 1;
        } else if (key === 'defend') {
            battle.defendTurns = 1;
            const shieldAmount = Math.max(1, Math.round(battle.playerMaxHp * 0.10));
            addShieldToPlayer(battle, shieldAmount, 1);
            emit(battle, events, {
                type: 'shield', target: 'player', amount: shieldAmount, duration: 1, skillName: 'Защита',
                text: `Защитная стойка: -50% входящего урона и щит +${shieldAmount}`,
            });
            battle.turns += 1;
        } else if (key === 'flee') {
            battle.turns += 1;
            finishFled(char, battle, events);
            return { events, battle };
        }

        if (battle.enemyHp <= 0) {
            finishWon(char, battle, events);
            return { events, battle };
        }
    }

    // --- Фаза 4: атаки призванных союзников (кроме призванных в этом раунде) ---
    for (const s of [...battle.summons]) {
        if (s.castRound === battle.round) continue;
        dealSummonAttack(char, battle, st, s, events);
        if (battle.enemyHp <= 0) break;
    }
    if (battle.enemyHp <= 0) {
        finishWon(char, battle, events);
        return { events, battle };
    }

    // --- Фаза 5: ход врага (если жив и не оглушён) ---
    if ((battle.enemyStun || 0) > 0) {
        battle.enemyStun -= 1;
        emit(battle, events, { type: 'status', text: `${battle.enemy.name} оглушён и пропускает ход` });
    } else {
        executeEnemyTurn(char, battle, st, events);
    }
    if (battle.playerHp <= 0) {
        battle.playerHp = 0;
        finishLost(char, battle, events);
        return { events, battle };
    }

    // --- Фаза 6: тики конца раунда, длительности, КД, новое намерение ---
    tickEndOfRound(char, battle, st, events);
    if (battle.status !== 'active') return { events, battle };

    battle.round += 1;
    st = computeStats(char);
    battle.playerMaxHp = st.hp;
    syncPlayerHpFromBattle(char, battle);
    battle.enemyIntent = makeEnemyIntent(battle, char);
    return { events, battle };
}

void ALLOWED_EVENT_TYPES;
