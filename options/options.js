'use strict';

const DEFAULTS = {
  emails: true,
  phones: true,
  cards: true,
  names: true,
  checkUpdates: true,
  extraWords: '',
  blur: 8
};

const MAX_WORDS = 200;
const GITHUB_REPO = 'pythonistavp2/blur-shield';
const LATEST_RELEASE_URL = 'https://api.github.com/repos/' + GITHUB_REPO + '/releases/latest';

const $ = (id) => document.getElementById(id);
const els = {
  emails: $('opt-emails'),
  phones: $('opt-phones'),
  cards: $('opt-cards'),
  names: $('opt-names'),
  checkUpdates: $('opt-check-updates'),
  words: $('opt-words'),
  blur: $('opt-blur'),
  blurValue: $('blur-value'),
  wordsCount: $('words-count'),
  reset: $('reset'),
  saveState: $('save-state'),
  currentVersion: $('current-version'),
  checkNow: $('check-now'),
  updateResult: $('update-result'),
  updateBanner: $('update-banner'),
  bannerVersion: $('banner-version'),
  bannerCurrent: $('banner-current'),
  bannerAllow: $('banner-allow'),
  bannerLater: $('banner-later'),
  bannerRelease: $('banner-release'),
  bannerStatus: $('banner-status')
};

let saveTimer = null;
let hideTimer = null;
let checking = false;
let latestRelease = null;
let latestVersion = '';
let currentVersion = '1.1.0';

try {
  if (typeof browser !== 'undefined' && browser.runtime && typeof browser.runtime.getManifest === 'function') {
    const manifest = browser.runtime.getManifest();
    if (manifest && manifest.version) currentVersion = String(manifest.version);
  }
} catch (e) { /* остаётся значение по умолчанию */ }

function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const blur = Number(src.blur);
  return {
    emails: src.emails !== false,
    phones: src.phones !== false,
    cards: src.cards !== false,
    names: src.names !== false,
    checkUpdates: src.checkUpdates !== false,
    extraWords: typeof src.extraWords === 'string' ? src.extraWords : '',
    blur: Number.isFinite(blur) ? Math.min(16, Math.max(4, Math.round(blur))) : DEFAULTS.blur
  };
}

function wordLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function countWords(text) {
  return Math.min(MAX_WORDS, new Set(wordLines(text).map((w) => w.toLowerCase())).size);
}

function collect() {
  const lines = wordLines(els.words.value).slice(0, MAX_WORDS);
  return {
    emails: els.emails.checked,
    phones: els.phones.checked,
    cards: els.cards.checked,
    names: els.names.checked,
    checkUpdates: els.checkUpdates.checked,
    extraWords: lines.join('\n'),
    blur: Math.min(16, Math.max(4, Number(els.blur.value) || DEFAULTS.blur))
  };
}

function applyToUI(settings, syncTextarea) {
  const s = normalize(settings);
  els.emails.checked = s.emails;
  els.phones.checked = s.phones;
  els.cards.checked = s.cards;
  els.names.checked = s.names;
  els.checkUpdates.checked = s.checkUpdates;
  if (syncTextarea) els.words.value = s.extraWords;
  els.blur.value = String(s.blur);
  els.blurValue.textContent = s.blur + ' px';
  els.wordsCount.textContent = countWords(syncTextarea ? s.extraWords : els.words.value) + ' / ' + MAX_WORDS;
}

function flashSaved() {
  els.saveState.textContent = '✓ Сохранено';
  els.saveState.classList.add('show');
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(() => els.saveState.classList.remove('show'), 1600);
}

async function saveNow() {
  const settings = collect();
  // Если фраз больше лимита — молча обрезаем и синхронизируем поле.
  const lines = wordLines(els.words.value);
  if (lines.length > MAX_WORDS) {
    els.words.value = lines.slice(0, MAX_WORDS).join('\n');
  }
  els.wordsCount.textContent = countWords(els.words.value) + ' / ' + MAX_WORDS;
  try {
    await browser.storage.local.set({ settings });
    flashSaved();
  } catch (err) {
    els.saveState.textContent = 'Не удалось сохранить';
    els.saveState.classList.add('show');
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; void saveNow(); }, 220);
}

/* ------------------------------ обновления ------------------------------ */

function parseVersion(v) {
  return String(v || '').replace(/^v/i, '').trim().split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function releaseVersion(rel) {
  if (!rel) return '';
  let v = String(rel.tag_name || rel.name || '').trim().replace(/^v/i, '');
  const m = v.match(/^\d+(?:\.\d+){0,2}/);
  return m ? m[0] : '';
}

function setUpdateResult(text, kind) {
  els.updateResult.textContent = text || '';
  els.updateResult.className = 'update-result' + (kind ? ' ' + kind : '');
}

function setBannerStatus(text) {
  if (!text) {
    els.bannerStatus.hidden = true;
    els.bannerStatus.textContent = '';
    return;
  }
  els.bannerStatus.hidden = false;
  els.bannerStatus.textContent = text;
}

function hideBanner() {
  els.updateBanner.hidden = true;
  setBannerStatus('');
  els.bannerAllow.disabled = false;
  els.bannerLater.disabled = false;
}

function showBanner(rel, latest, current) {
  els.bannerVersion.textContent = latest;
  els.bannerCurrent.textContent = current;
  els.bannerAllow.disabled = false;
  els.bannerLater.disabled = false;
  setBannerStatus('');
  let href = '';
  try {
    const u = new URL(rel && rel.html_url ? rel.html_url : '');
    if (u.protocol === 'https:' && u.hostname === 'github.com') href = u.href;
  } catch (e) { href = ''; }
  if (href) {
    els.bannerRelease.href = href;
    els.bannerRelease.hidden = false;
  } else {
    els.bannerRelease.removeAttribute('href');
    els.bannerRelease.hidden = true;
  }
  els.updateBanner.hidden = false;
  try { els.updateBanner.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* ignore */ }
}

async function fetchLatestRelease() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(LATEST_RELEASE_URL, {
      method: 'GET',
      headers: { 'Accept': 'application/vnd.github+json' },
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) {
      if (res.status === 404) {
        const noRelease = new Error('релизы ещё не публиковались');
        noRelease.code = 'NO_RELEASE';
        throw noRelease;
      }
      if (res.status === 403) throw new Error('GitHub ограничил частоту запросов (HTTP 403)');
      throw new Error('HTTP ' + res.status);
    }
    return await res.json();
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('превышено время ожидания');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function checkForUpdates(manual) {
  if (checking) return;
  if (!manual && !collect().checkUpdates) return;
  checking = true;
  els.checkNow.disabled = true;
  els.checkNow.textContent = 'Проверяю…';
  setUpdateResult('Проверяю обновления на GitHub…', '');
  try {
    const rel = await fetchLatestRelease();
    const latest = releaseVersion(rel);
    if (!latest) throw new Error('в последнем релизе не указан номер версии');
    latestRelease = rel;
    latestVersion = latest;
    if (compareVersions(latest, currentVersion) > 0) {
      setUpdateResult('Доступно обновление ' + latest + ' (установлена ' + currentVersion + ').', 'warn');
      showBanner(rel, latest, currentVersion);
    } else {
      latestVersion = '';
      hideBanner();
      setUpdateResult('У вас последняя версия — ' + currentVersion + '.', 'ok');
    }
  } catch (err) {
    if (err && err.code === 'NO_RELEASE') {
      latestVersion = '';
      hideBanner();
      setUpdateResult('Опубликованных релизов пока нет — у вас актуальная версия ' + currentVersion + '.', 'ok');
    } else {
      const msg = err && err.message ? err.message : String(err);
      setUpdateResult('Не удалось проверить обновления: ' + msg + '. Попробуйте позже.', 'err');
    }
  } finally {
    checking = false;
    els.checkNow.disabled = false;
    els.checkNow.textContent = 'Проверить сейчас';
  }
}

async function allowUpdate() {
  if (!latestVersion) return;
  const version = latestVersion;
  els.bannerAllow.disabled = true;
  els.bannerLater.disabled = true;
  setBannerStatus('Сохраняю разрешение…');
  try {
    await browser.storage.local.set({ updateConsent: { version, approvedAt: Date.now() } });
  } catch (err) {
    setBannerStatus('Не удалось сохранить разрешение: ' + (err && err.message ? err.message : String(err)));
    els.bannerAllow.disabled = false;
    els.bannerLater.disabled = false;
    return;
  }

  let applied = false;
  try {
    const resp = await browser.runtime.sendMessage({ type: 'bs-apply-update', version });
    if (resp && resp.reloading) {
      applied = true;
      setBannerStatus('Разрешение получено. Обновление применяется — страница настроек сейчас перезагрузится…');
      setUpdateResult('Обновление ' + version + ' применяется…', 'ok');
    }
  } catch (e) { /* ignore */ }

  if (!applied) {
    setBannerStatus('Разрешение сохранено. Firefox применит обновление ' + version + ', когда получит его (при следующей проверке обновлений или после перезапуска браузера).');
    setUpdateResult('Разрешение на обновление ' + version + ' сохранено.', 'ok');
  }

  els.bannerLater.disabled = false;
  if (!applied) els.bannerAllow.disabled = false;
}

/* -------------------------------- загрузка ------------------------------- */

async function load() {
  try {
    const data = await browser.storage.local.get('settings');
    applyToUI(data && data.settings ? data.settings : DEFAULTS, true);
  } catch (err) {
    applyToUI(DEFAULTS, true);
  }
  els.currentVersion.textContent = currentVersion;
  if (els.checkUpdates.checked) {
    setTimeout(() => { void checkForUpdates(false); }, 200);
  }
}

function bind() {
  for (const key of ['emails', 'phones', 'cards', 'names', 'checkUpdates']) {
    els[key].addEventListener('change', scheduleSave);
  }
  els.checkUpdates.addEventListener('change', () => {
    if (els.checkUpdates.checked) {
      void checkForUpdates(false);
    } else {
      hideBanner();
      setUpdateResult('Проверка обновлений отключена.', '');
    }
  });
  els.checkNow.addEventListener('click', () => { void checkForUpdates(true); });
  els.bannerAllow.addEventListener('click', () => { void allowUpdate(); });
  els.bannerLater.addEventListener('click', () => {
    hideBanner();
    if (latestVersion) {
      setUpdateResult('Обновление ' + latestVersion + ' доступно. Напомним при следующем открытии настроек.', 'warn');
    }
  });
  els.words.addEventListener('input', () => {
    els.wordsCount.textContent = countWords(els.words.value) + ' / ' + MAX_WORDS;
    scheduleSave();
  });
  els.blur.addEventListener('input', () => {
    els.blurValue.textContent = Math.min(16, Math.max(4, Number(els.blur.value) || 8)) + ' px';
    scheduleSave();
  });
  els.reset.addEventListener('click', async () => {
    applyToUI(DEFAULTS, true);
    hideBanner();
    setUpdateResult('', '');
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    await saveNow();
    if (els.checkUpdates.checked) void checkForUpdates(false);
  });
}

bind();
void load();
