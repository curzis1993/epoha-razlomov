/**
 * platform.js — единый адаптер платформ для игр.
 * Поддерживает: Telegram Mini App, VK Mini App / Игры VK, браузер ПК и мобильный браузер.
 * Экспортируется ES-модуль `Platform`. Не падает, если SDK недоступны или сеть офлайн.
 */

import { saveChunked, loadChunked } from './cloud_chunks.js';

function detectMobile() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
    (typeof window !== 'undefined' && 'ontouchstart' in window && window.innerWidth < 1024);
}

function storageGet(key) {
  try { return window.localStorage.getItem(key); } catch (e) { return null; }
}
function storageSet(key, value) {
  try { window.localStorage.setItem(key, value); return true; } catch (e) { return false; }
}
function storageRemove(key) {
  try { window.localStorage.removeItem(key); } catch (e) { /* noop */ }
}

function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(t); resolve(v === undefined ? fallback : v); },
      () => { clearTimeout(t); resolve(fallback); }
    );
  });
}

function loadScriptOnce(src, globalCheck, timeoutMs = 3000) {
  if (typeof window === 'undefined') return Promise.resolve(false);
  try { if (globalCheck()) return Promise.resolve(true); } catch (_) {}
  if (typeof document === 'undefined' || !document.createElement || !document.head) {
    return Promise.resolve(false);
  }
  return withTimeout(new Promise((resolve) => {
    try {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    } catch (_) { resolve(false); }
  }), timeoutMs, false);
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function hasTgUrlHint(search, hash) {
  const raw = `${search || ''}&${hash || ''}`;
  let dec = raw;
  try { dec = decodeURIComponent(raw); } catch (_) { /* битый процент — проверим сырой */ }
  const re = /(?:^|[#?&])tgWebApp(Data|StartParam)=/i;
  return re.test(raw) || re.test(dec) ||
    (typeof URLSearchParams !== 'undefined' && (
      new URLSearchParams(search || '').has('tgWebAppData') ||
      new URLSearchParams(search || '').has('tgWebAppStartParam') ||
      new URLSearchParams(String(hash || '').replace(/^#/, '')).has('tgWebAppData') ||
      new URLSearchParams(String(hash || '').replace(/^#/, '')).has('tgWebAppStartParam')
    ));
}

const HAPTIC_NOTIFICATIONS = ['success', 'error', 'warning'];
const HAPTIC_IMPACTS = ['light', 'medium', 'heavy', 'rigid', 'soft'];

export const Platform = {
  platform: 'pc',          // 'telegram' | 'vk' | 'pc' | 'mobile'
  isMobile: false,
  ready: false,
  _tg: null,
  _vk: null,
  _user: null,
  _backHandler: null,
  _tgBackCb: null,
  _mainBtnCb: null,
  _lastShareMode: 'none',

  async init() {
    if (this.ready) return this;
    if (typeof window === 'undefined') { this.ready = true; return this; }
    this.isMobile = detectMobile();
    const qs = new URLSearchParams(window.location?.search || '');

    // Telegram Mini App: initData (непустая строка) ИЛИ параметры tgWebAppData / tgWebAppStartParam в search/hash.
    const tgHint = hasTgUrlHint(window.location?.search || '', window.location?.hash || '');
    const hasInitData = () => Boolean(window.Telegram?.WebApp && typeof window.Telegram.WebApp.initData === 'string' && window.Telegram.WebApp.initData.length > 0);
    const tgExpected = hasInitData() || tgHint;
    if (tgExpected && !window.Telegram?.WebApp) {
      // Скрипт в index.html может быть async — догружаем с таймаутом до ~3 с, офлайн не роняет игру.
      await loadScriptOnce('https://telegram.org/js/telegram-web-app.js', () => Boolean(window.Telegram?.WebApp), 3000);
    }
    let tg = window.Telegram?.WebApp || null;
    // Если скрипт появился, но initData ещё не проставился — короткий опрос до 500 мс.
    if (tg && tgExpected && !tg.initData) {
      for (let i = 0; i < 5 && !tg.initData; i++) await sleep(100);
    }
    if (tg && (tg.initData || tgExpected)) {
      this.platform = 'telegram';
      this._tg = tg;
      try { if (typeof tg.ready === 'function') tg.ready(); } catch (e) { /* noop */ }
      try { if (typeof tg.expand === 'function') tg.expand(); } catch (e) { /* noop */ }
      try { if (typeof tg.setHeaderColor === 'function') tg.setHeaderColor('#0b101b'); } catch (e) { /* noop */ }
      try { if (typeof tg.setBackgroundColor === 'function') tg.setBackgroundColor('#0b101b'); } catch (e) { /* noop */ }
      try { if (typeof tg.disableVerticalSwipes === 'function') tg.disableVerticalSwipes(); } catch (e) { /* noop */ }
      this._user = (tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
      this.ready = true;
      return this;
    }

    // VK Mini Apps / Игры VK — грузим скрипт моста только при запуске из VK
    const isVk = qs.has('vk_app_id') || qs.has('vk_platform') || window.vkBridge;
    if (isVk) {
      const ok = await loadScriptOnce(
        'https://unpkg.com/@vkontakte/vk-bridge/dist/browser.min.js',
        () => Boolean(window.vkBridge), 3000
      );
      if (ok && window.vkBridge) {
        this.platform = 'vk';
        this._vk = window.vkBridge;
        try { await withTimeout(this._vk.send('VKWebAppInit'), 3000, null); } catch (e) {}
        const u = await withTimeout(this._vk.send('VKWebAppGetUserInfo'), 2000, null);
        if (u && u.first_name) this._user = { id: u.id, first_name: u.first_name, last_name: u.last_name || '' };
        const vp = String(qs.get('vk_platform') || '');
        if (/mobile/i.test(vp)) this.isMobile = true;
        if (/desktop|web/i.test(vp)) this.isMobile = false;
        this.ready = true;
        return this;
      }
    }

    this.platform = this.isMobile ? 'mobile' : 'pc';
    this.ready = true;
    return this;
  },

  get platformLabel() {
    return { telegram: 'Telegram Mini App', vk: 'VK Mini App', mobile: 'Мобильный', pc: 'ПК' }[this.platform] || 'ПК';
  },

  getUser() {
    return this._user || { id: 'local', first_name: 'Герой' };
  },

  setClosingConfirmation(enabled) {
    try {
      const tg = this._tg;
      if (!tg) return;
      if (enabled && typeof tg.enableClosingConfirmation === 'function') tg.enableClosingConfirmation();
      if (!enabled && typeof tg.disableClosingConfirmation === 'function') tg.disableClosingConfirmation();
    } catch (_) { /* старый клиент */ }
  },

  openLink(url) {
    try {
      if (this._tg && typeof this._tg.openLink === 'function') {
        this._tg.openLink(url);
        return true;
      }
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(url, '_blank', 'noopener');
        return true;
      }
    } catch (_) { /* noop */ }
    return false;
  },

  haptic(kind = 'light') {
    try {
      if (this._tg && this._tg.HapticFeedback) {
        const hf = this._tg.HapticFeedback;
        if (kind === 'selection') {
          if (typeof hf.selectionChanged === 'function') hf.selectionChanged();
        } else if (HAPTIC_NOTIFICATIONS.includes(kind)) {
          if (typeof hf.notificationOccurred === 'function') hf.notificationOccurred(kind);
        } else {
          const style = HAPTIC_IMPACTS.includes(kind) ? kind : 'light';
          if (typeof hf.impactOccurred === 'function') hf.impactOccurred(style);
        }
      } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(kind === 'heavy' || kind === 'error' ? 35 : 12);
      }
    } catch (e) { /* безопасно игнорируем */ }
  },

  async saveData(key, valueObj) {
    const str = valueObj === null || valueObj === undefined
      ? 'null'
      : (typeof valueObj === 'string' ? valueObj : JSON.stringify(valueObj));
    // Локальная синхронная запись — всегда первой (включая строку 'null' при удалении).
    storageSet(key, str);
    try {
      if (this._tg && this._tg.CloudStorage) {
        // valueObj === null → маркер удаления '0' в облаке + удаление старых чанков (защита от «воскрешения»).
        const payload = valueObj === null || valueObj === undefined ? null : str;
        await withTimeout(saveChunked(this._tg.CloudStorage, key, payload), 20000, null);
      } else if (this._vk) {
        await withTimeout(this._vk.send('VKWebAppStorageSet', {
          key: key.replace(/[^A-Za-z0-9_.-]/g, '_'), value: str
        }), 2000, null);
      }
    } catch (e) { /* локальная копия уже сохранена */ }
    return true;
  },

  async loadData(key, defaultValue = null) {
    const localRaw = storageGet(key);
    let cloudRaw = null;
    try {
      if (this._tg && this._tg.CloudStorage) {
        // cloudRaw: строка JSON; строка 'null' = маркер явного удаления; JS null = записи в облаке нет.
        cloudRaw = await withTimeout(loadChunked(this._tg.CloudStorage, key), 20000, null);
      } else if (this._vk) {
        const res = await withTimeout(this._vk.send('VKWebAppStorageGet', {
          keys: [key.replace(/[^A-Za-z0-9_.-]/g, '_')]
        }), 2000, null);
        if (res && Array.isArray(res.keys) && res.keys[0]) cloudRaw = res.keys[0].value || null;
      }
    } catch (e) { cloudRaw = null; }

    // (2) В облаке маркер удаления '0' (приведён к строке 'null'): результат null, НЕ defaultValue и НЕ старый localStorage.
    if (cloudRaw === 'null') {
      storageRemove(key); // чистим устаревший локальный кэш, чтобы удалённый герой не воскрес при офлайне
      return null;
    }
    // (3) В облаке есть данные — парсим; при битом JSON облака откатываемся на локальную копию.
    if (typeof cloudRaw === 'string' && cloudRaw.length > 0) {
      try { return JSON.parse(cloudRaw); } catch (e) { /* пробуем локальную */ }
    }
    // (1) В облаке записи нет (или она не читается) — берём localStorage, иначе defaultValue.
    if (localRaw) {
      try { return JSON.parse(localRaw); } catch (e) { return defaultValue; }
    }
    return defaultValue;
  },

  setMainButton(text, onClick) {
    if (this._tg && this._tg.MainButton) {
      try {
        const mb = this._tg.MainButton;
        if (this._mainBtnCb) mb.offClick(this._mainBtnCb);
        this._mainBtnCb = onClick;
        mb.setText(text);
        mb.onClick(onClick);
        mb.show();
      } catch (e) {}
    }
  },

  hideMainButton() {
    if (this._tg && this._tg.MainButton) {
      try { this._tg.MainButton.hide(); } catch (e) {}
    }
  },

  showBackButton(onClick) {
    this._backHandler = typeof onClick === 'function' ? onClick : null;
    if (this._tg && this._tg.BackButton) {
      try {
        const bb = this._tg.BackButton;
        if (this._tgBackCb && typeof bb.offClick === 'function') bb.offClick(this._tgBackCb);
        this._tgBackCb = onClick;
        if (typeof onClick === 'function') bb.onClick(onClick);
        bb.show();
      } catch (e) {}
    }
  },

  hideBackButton() {
    this._backHandler = null;
    if (this._tg && this._tg.BackButton) {
      try {
        const bb = this._tg.BackButton;
        if (this._tgBackCb && typeof bb.offClick === 'function') bb.offClick(this._tgBackCb);
        this._tgBackCb = null;
        bb.hide();
      } catch (e) {}
    }
  },

  // Для настольного/мобильного браузера вызывается при Escape
  onBack() {
    if (this._backHandler) { this._backHandler(); return true; }
    return false;
  },

  async share(url, text) {
    this._lastShareMode = 'none';
    try {
      if (this._tg) {
        if (typeof this._tg.openTelegramLink === 'function') {
          this._tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text || ''));
          this._lastShareMode = 'telegram';
          return true;
        }
        return false;
      }
      if (this._vk) {
        await this._vk.send('VKWebAppShare', { link: url });
        this._lastShareMode = 'vk';
        return true;
      }
      // Браузер ПК/мобильный: сначала буфер обмена (не открываем дубль вкладки игры!), затем системный шеринг.
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(url);
          this._lastShareMode = 'clipboard';
          return true;
        } catch (_) { /* нет доступа к буферу — пробуем navigator.share */ }
      }
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: text || 'Игра', text: text || '', url });
        this._lastShareMode = 'native';
        return true;
      }
      return false;
    } catch (e) { return false; }
  },

  close() {
    if (this._tg && typeof this._tg.close === 'function') { this._tg.close(); return; }
    if (this._vk) { this._vk.send('VKWebAppClose', { status: 'success' }).catch(() => {}); return; }
    window.close();
  }
};

export default Platform;
