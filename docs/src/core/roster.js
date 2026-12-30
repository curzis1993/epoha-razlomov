// Чистый модуль мульти-персонажей «Эпохи Разломов» (до 15 героев на аккаунт).
// Без DOM, Three.js, Date.now() и Math.random(). Только JSON-совместимые объекты.
// Важно: roster.chars[id] хранит ТУ ЖЕ ссылку на объект героя, которую возвращает движок.

import { MAX_CHARACTERS } from './data.js';

export { MAX_CHARACTERS } from './data.js';

const LIMIT_REASON = `Достигнут лимит: на аккаунте может быть до ${MAX_CHARACTERS} персонажей`;
const NOT_FOUND_REASON = 'Персонаж не найден';

export function createRoster() {
    return { version: 2, activeId: null, nextSeq: 1, chars: {} };
}

function ensureRosterShape(roster) {
    if (!roster || typeof roster !== 'object') return false;
    if (!roster.chars || typeof roster.chars !== 'object' || Array.isArray(roster.chars)) roster.chars = {};
    if (!Number.isInteger(roster.nextSeq) || roster.nextSeq < 1) roster.nextSeq = 1;
    return true;
}

export function addCharacterToRoster(roster, char) {
    if (!ensureRosterShape(roster) || !char || typeof char !== 'object') {
        return { ok: false, reason: 'Некорректные данные ростера или персонажа', id: null };
    }
    if (Object.keys(roster.chars).length >= MAX_CHARACTERS) {
        return { ok: false, reason: LIMIT_REASON, id: null };
    }

    // Сохраняем уже заданный свободный id, иначе выдаём hero_${nextSeq} без коллизий.
    if (typeof char.id === 'string' && char.id.length > 0 && !(char.id in roster.chars)) {
        const m = /^hero_(\d+)$/.exec(char.id);
        if (m) roster.nextSeq = Math.max(roster.nextSeq, Number(m[1]) + 1);
    } else {
        while (roster.chars[`hero_${roster.nextSeq}`] !== undefined) roster.nextSeq += 1;
        char.id = `hero_${roster.nextSeq}`;
        roster.nextSeq += 1;
    }
    while (roster.chars[`hero_${roster.nextSeq}`] !== undefined) roster.nextSeq += 1;

    roster.chars[char.id] = char;
    roster.activeId = char.id;
    return { ok: true, reason: '', id: char.id };
}

export function removeCharacterFromRoster(roster, charId) {
    if (!roster || !roster.chars || !(charId in roster.chars)) {
        return { ok: false, reason: NOT_FOUND_REASON };
    }
    delete roster.chars[charId];
    if (roster.activeId === charId || !roster.chars[roster.activeId]) {
        roster.activeId = Object.keys(roster.chars)[0] || null;
    }
    return { ok: true, reason: '' };
}

export function setActiveCharacter(roster, charId) {
    if (!roster || !roster.chars || !(charId in roster.chars)) {
        return { ok: false, reason: NOT_FOUND_REASON };
    }
    roster.activeId = charId;
    return { ok: true, reason: '' };
}

export function getActiveCharacter(roster) {
    if (!roster || !roster.chars || !roster.activeId) return null;
    return roster.chars[roster.activeId] || null;
}

export function listRosterCharacters(roster) {
    if (!roster || !roster.chars) return [];
    return Object.values(roster.chars);
}

export function migrateRosterSave(saved) {
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
        return createRoster();
    }

    // Уже ростер v2 — нормализуем поля, отсекая лишних сверх MAX_CHARACTERS.
    if (saved.version === 2 && saved.chars && typeof saved.chars === 'object' && !Array.isArray(saved.chars)) {
        const chars = {};
        const keys = Object.keys(saved.chars).slice(0, MAX_CHARACTERS);
        for (const k of keys) {
            if (saved.chars[k] && typeof saved.chars[k] === 'object') chars[k] = saved.chars[k];
        }
        let nextSeq = Number.isInteger(saved.nextSeq) && saved.nextSeq >= 1 ? saved.nextSeq : 1;
        while (chars[`hero_${nextSeq}`] !== undefined) nextSeq += 1;
        const activeId = (typeof saved.activeId === 'string' && saved.activeId in chars)
            ? saved.activeId
            : (Object.keys(chars)[0] || null);
        return { version: 2, activeId, nextSeq, chars };
    }

    // Старый формат — одиночный объект персонажа. Сохраняем ТОТ ЖЕ объект героя.
    if (typeof saved.race_id === 'string' && typeof saved.class_id === 'string') {
        const roster = createRoster();
        const id = (typeof saved.id === 'string' && saved.id.length > 0) ? saved.id : 'hero_1';
        saved.id = id;
        roster.chars[id] = saved;
        roster.activeId = id;
        const m = /^hero_(\d+)$/.exec(id);
        roster.nextSeq = m ? Math.max(2, Number(m[1]) + 1) : 2;
        return roster;
    }

    return createRoster();
}
