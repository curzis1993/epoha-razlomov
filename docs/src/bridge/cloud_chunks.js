// Чанкование JSON-сейва под лимит Telegram CloudStorage (4096 байт на value, ключи 1..128 символов).
// Чистые функции + адаптер хранилища { setItem(key, value, cb), getItem(key, cb), removeItem(key, cb) }.
//
// ВАЖНО про соглашение возвращаемых значений loadChunked():
//   - строка 'null' — это МАРКЕР ЯВНОГО УДАЛЕНИЯ (в облаке под baseKey записан '0');
//     JSON.parse('null') даёт null, поэтому вызывающий код корректно видит удалённый сейв
//     и НЕ воскрешает старый сейв из localStorage / defaultValue.
//   - null (JS null, не строка) — записи в облаке НЕТ (ключ отсутствует, пустая строка,
//     таймаут или ошибка чтения). В этом случае вызывающий код использует localStorage.
//   - любая другая строка — JSON-данные сохранения (чанки уже склеены, либо старый цельный сейв).

export const CHUNK_SIZE = 3600; // запас под 4096 байт UTF-8 (кириллица = 2 байта на символ!)
// 250 чанков × ~3.6 КБ ≈ до 900 КБ JSON — хватает на ростер из 15 прокачанных героев с запасом.
// При лимите Telegram 1024 ключа на пользователя 250 ключей сейва + несколько ключей настроек укладываются безопасно.
export const MAX_CHUNKS = 250;
// Пакетная параллельная запись/чтение: быстрее на мобильной сети и не упирается в таймауты.
const IO_BATCH_SIZE = 12;

async function mapConcurrent(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function runOne() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = [];
  for (let k = 0; k < Math.min(limit, items.length); k++) runners.push(runOne());
  await Promise.all(runners);
  return results;
}

// ВАЖНО: лимит Telegram 4096 БАЙТ, а не символов. Считаем байты UTF-8.
export function utf8ByteLength(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
  return unescape(encodeURIComponent(str)).length;
}

export function splitUtf8Chunks(str, maxBytes = CHUNK_SIZE) {
  const chunks = [];
  let cur = '';
  for (const ch of String(str)) {
    const nextLen = utf8ByteLength(cur + ch);
    if (nextLen > maxBytes && cur) {
      chunks.push(cur);
      cur = ch;
    } else {
      cur += ch;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

function callStore(method, args, timeoutMs = 2500) {
  return new Promise((resolve) => {
    if (typeof method !== 'function') { resolve({ ok: false, error: 'method missing' }); return; }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; resolve({ ok: false, timeout: true }); }
    }, timeoutMs);
    try {
      method(...args, (...cbArgs) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const err = cbArgs[0];
        resolve(err ? { ok: false, error: String(err) } : { ok: true, value: cbArgs[1] });
      });
    } catch (e) {
      if (!settled) { settled = true; clearTimeout(timer); resolve({ ok: false, error: String(e) }); }
    }
  });
}

/**
 * Сохраняет строковое значение в CloudStorage чанками.
 * Манифест под ключом baseKey хранит JSON { v:1, n: число_чанков } или '0' при удалении (value === null).
 * Возвращает { ok: boolean, mode: 'cloud'|'skipped' } — при сбое облака вызывающий код уже сохранил в localStorage.
 */
export async function saveChunked(cs, baseKey, valueStr) {
  const cleanBase = String(baseKey).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 100);
  if (!cs || typeof cs.setItem !== 'function') return { ok: false, mode: 'skipped', reason: 'no CloudStorage' };
  if (valueStr == null) {
    // Явное удаление: сначала чистим чанки (чтобы не осталось «хвостов»), затем ставим маркер '0'.
    const prevKeys = await loadManifest(cs, cleanBase);
    const idxList = Array.from({ length: prevKeys }, (_, i) => i);
    await mapConcurrent(idxList, IO_BATCH_SIZE, (i) => callStore(cs.removeItem.bind(cs), [`${cleanBase}_${i}`]));
    const r = await callStore(cs.setItem.bind(cs), [cleanBase, '0']);
    return { ok: r.ok, mode: r.ok ? 'cloud' : 'skipped' };
  }
  const chunks = splitUtf8Chunks(String(valueStr));
  if (chunks.length === 0) chunks.push('');
  if (chunks.length > MAX_CHUNKS) return { ok: false, mode: 'skipped', reason: 'save too large for CloudStorage' };
  const idxList = Array.from({ length: chunks.length }, (_, i) => i);
  const writes = await mapConcurrent(idxList, IO_BATCH_SIZE, (i) => callStore(cs.setItem.bind(cs), [`${cleanBase}_${i}`, chunks[i]]));
  const failed = writes.find((w) => !w.ok);
  if (failed) return { ok: false, mode: 'skipped', reason: failed.error || 'write failed' };
  // Сначала записаны все чанки — только потом атомарный манифест (не остаётся битого полусейва).
  const prev = await loadManifest(cs, cleanBase);
  const manifest = JSON.stringify({ v: 1, n: chunks.length });
  const m = await callStore(cs.setItem.bind(cs), [cleanBase, manifest]);
  // Удаляем старые лишние чанки.
  const tail = [];
  for (let i = chunks.length; i < prev; i++) tail.push(i);
  await mapConcurrent(tail, IO_BATCH_SIZE, (i) => callStore(cs.removeItem.bind(cs), [`${cleanBase}_${i}`]));
  return { ok: m.ok, mode: m.ok ? 'cloud' : 'skipped' };
}

async function loadManifest(cs, cleanBase) {
  const r = await callStore(cs.getItem.bind(cs), [cleanBase]);
  if (!r.ok || !r.value) return 0;
  try {
    const j = JSON.parse(r.value);
    if (j && j.v === 1 && typeof j.n === 'number' && j.n >= 0 && j.n <= MAX_CHUNKS) return j.n;
  } catch (_) { /* старый формат или маркер '0' */ }
  return 0;
}

/**
 * Читает сейв обратно.
 * Возвращает:
 *   - строку JSON (или 'null' при маркере удаления '0'),
 *   - null (JS null), если записи в облаке нет или чанк не удалось прочитать (откат на localStorage).
 */
export async function loadChunked(cs, baseKey) {
  const cleanBase = String(baseKey).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 100);
  if (!cs || typeof cs.getItem !== 'function') return null;
  const head = await callStore(cs.getItem.bind(cs), [cleanBase]);
  if (!head.ok || !head.value || typeof head.value !== 'string') return null; // undefined / '' / ошибка = нет записи
  if (head.value === '0') return 'null'; // маркер явного удаления (НЕ путать с отсутствием ключа!)
  let m = null;
  try { m = JSON.parse(head.value); } catch (_) { m = null; }
  // Манифестом считаем ТОЛЬКО наш формат { v: 1, n: ... }. Любой другой JSON (даже валидный объект)
  // под базовым ключом — это старый цельный сейв без чанков: возвращаем его как есть.
  if (!m || typeof m !== 'object' || m.v !== 1 || typeof m.n !== 'number') {
    return head.value;
  }
  const n = m.n;
  if (n <= 0 || n > MAX_CHUNKS) return null;
  const idxList = Array.from({ length: n }, (_, i) => i);
  const reads = await mapConcurrent(idxList, IO_BATCH_SIZE, (i) => callStore(cs.getItem.bind(cs), [`${cleanBase}_${i}`]));
  for (const r of reads) {
    if (!r.ok || typeof r.value !== 'string') return null; // недочитали чанк — пусть вызывающий возьмёт localStorage
  }
  return reads.map((r) => r.value).join('');
}
