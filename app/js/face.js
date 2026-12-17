// 面の入力画面（1回目：面の切り替えと外壁）。入力のたびに端末内へ自動保存する
import { faceReview } from './review.js';
import { getSite, putSite, putPhoto, getPhoto, deletePhotos, getSitePhotos, putSetting } from './db.js';
import { createResumePosition } from './resume.js';
import { scaffoldPerimeter, scaffoldHeight, scaffoldArea, setScaffold } from './scaffold.js';
import { WORK_MODES, workMode, setWorkMode } from './work.js';
import { makeThumb } from './thumb.js';
import {
  PHOTO_CATEGORIES, photoItems, destinationLabel, photoTitle, photosFor, moveDestination, photoTime,
} from './photos.js';
import {
  sortedMemos, createMemo, addMemo, updateMemo, removeMemo, isEmptyMemo, isPending, pendingCount,
  memoTime, partLabel,
} from './memos.js';
import { displayName } from './sites.js';
import {
  PITCHES, pitchLabel, roofList, addRoof, removeRoof, updateRoof, addBoltRow, updateBoltRow,
  removeBoltRow, roofArea, boltCaps, roofsMissingCount, ROOF_KINDS, roofKind, setRoofKind, isFlatRoof, flatRoofParts,
  ROOF_SHAPES, FOLDED_PROFILES, roofRole, roofFieldNames, mainRoof, lowerRoofs, otherRoofs, addMainRoof, addLowerRoof,
  setFoldedProfile, setFoldedFactor,
} from './roofs.js';
import {
  faceList, faceLabel, isExtraFace, faceNameError, addFace, removeFace, removeWindow, getWall, setWall, parseNumber, wallFor, wallMissingMessage,
  faceMissingCount, circled, stepValue,
  WINDOW_PRESETS, DEFAULT_SIDES, createWindow, windowErrors, sashLength, sidesLabel, windowSizeLabel,
  getWindowCount, isWindowsNone, setFace, setWindowCount, stepCount, windowStatus,
  shutterStatus, getShutterCount, isShuttersNone, setShutterCount,
  windowsOnFace, SHUTTER_EXTRA_KINDS, shutterExtraKind, shutterBoxStatus, shutterExtras, addShutterExtra, updateShutterExtra, removeShutterExtra, shutterExtraName, getGutter, setGutter, gutterStatus,
  OTHER_UNITS, otherSuggestions, otherItemList, isCustomOtherItem, otherItemError, addOtherItem, removeOtherItem,
  getOther, setOther, otherMissing,
  getSealing, setSealing, addSealingItem, updateSealingItem, removeSealingItem, jointLengthFor, sealingItemName, sealingStatus,
  REPAIR_UNITS, repairItemList, isCustomRepairItem, repairItemError, addRepairItem, removeRepairItem, getRepair, setRepair, repairMissing,
  WATERPROOF_KINDS, waterproofList, addWaterproof, updateWaterproof, removeWaterproof, waterproofName, waterproofParts,
} from './faces.js';

const params = new URLSearchParams(location.search);
const siteId = params.get('id');

const backButton = document.getElementById('back-button');
const siteNameEl = document.getElementById('site-name');
const faceTabsEl = document.getElementById('face-tabs');
const partTabsEl = document.getElementById('part-tabs');
const mainEl = document.getElementById('face-main');
const wallTitle = document.getElementById('wall-title-text');
const areaValue = document.getElementById('area-value');
const formulaEl = document.getElementById('formula');
const missingEl = document.getElementById('missing-message');
const openingNoneButton = document.getElementById('opening-none');
const slopeToggle = document.getElementById('slope-toggle');
const nextButton = document.getElementById('next-button');
const toastEl = document.getElementById('toast');

const inputs = {
  width: document.getElementById('width-input'),
  height: document.getElementById('height-input'),
  high: document.getElementById('high-input'),
  opening: document.getElementById('opening-input'),
};

let site = null;
const PARTS = ['wall', 'accessory', 'roof'];
let part = PARTS.includes(params.get('part')) ? params.get('part') : 'wall';
let faceKey = params.get('face') || 'front'; // 現場を読み込んだあとで、ある面かどうか確かめる
let invalid = {}; // 数字として読めない文字が入っている欄

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

// ===== 自動保存 =====
let saveTimer = null;
let saving = Promise.resolve();

function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!site) return saving;
  site = { ...site, updatedAt: Date.now() };
  const snapshot = site;
  saving = saving.then(() => putSite(snapshot)).catch((err) => {
    console.error(err);
    showToast('保存できませんでした。もう一度入力してください');
  });
  return saving;
}
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }
function flush() { if (saveTimer) saveNow(); }

// ===== 表示 =====
function fmt(n) { return n == null ? '' : n.toFixed(2); }

function renderTabs() {
  const nodes = faceList(site).map((f) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'face-tab';
    b.dataset.face = f.key;
    const count = faceMissingCount(site, f.key);
    b.textContent = f.label;
    if (count) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = circled(count);
      b.append(badge);
    }
    b.setAttribute('aria-label', count ? `${f.label}（未入力 ${count}件）` : f.label);
    if (f.key === faceKey) b.setAttribute('aria-current', 'page');
    return b;
  });
  faceTabsEl.replaceChildren(...nodes);
  // 選んでいる面のタブが見えるように横へ動かす
  const active = faceTabsEl.querySelector('[aria-current="page"]');
  if (active) faceTabsEl.scrollLeft = Math.max(0, active.offsetLeft - (faceTabsEl.clientWidth - active.offsetWidth) / 2);
}

function renderInputs() {
  const wall = getWall(site, faceKey);
  inputs.width.value = fmt(wall.width);
  inputs.height.value = fmt(wall.height);
  inputs.high.value = fmt(wall.high);
  // 高点・低点で入れる面：「高さ」を「低点」と呼び、「高点」の欄を出す
  slopeToggle.setAttribute('aria-pressed', wall.slope ? 'true' : 'false');
  document.getElementById('high-measure').hidden = !wall.slope;
  document.getElementById('height-label').textContent = wall.slope ? '低点' : '高さ';
  inputs.opening.value = wall.openingNone ? '' : fmt(wall.opening);
  inputs.opening.disabled = wall.openingNone;
  inputs.opening.placeholder = wall.openingNone ? 'なし' : '未入力';
  openingNoneButton.setAttribute('aria-pressed', wall.openingNone ? 'true' : 'false');
}

function renderResult() {
  const label = faceLabel(faceKey, site);
  const win = windowStatus(site, faceKey);
  const r = wallFor(site, faceKey);
  wallTitle.textContent = `外壁（${label}）`;

  for (const field of Object.keys(inputs)) {
    const box = document.querySelector(`.measure[data-field="${field}"]`);
    const warn = box.querySelector('.field-warning');
    const slope = getWall(site, faceKey).slope;
    const name = { width: '横幅', height: slope ? '低点' : '高さ', high: '高点', opening: win.hasWindows ? 'その他の開口' : '開口' }[field];
    let text = '';
    if (invalid[field]) text = '⚠ 数字で入力してください';
    else if (r.missing.includes(name)) text = '⚠ 未入力';
    warn.textContent = text;
    warn.hidden = !text;
    box.classList.toggle('is-missing', !!text);
  }

  areaValue.textContent = r.area == null ? '未算出' : `${r.area.toFixed(2)} ㎡`;
  areaValue.classList.toggle('not-calculated', r.area == null);
  const formulaHint = getWall(site, faceKey).slope ? '計算式：幅 ×（低点 ＋ 高点）÷ 2 − 開口' : '計算式：幅 × 高さ − 開口';
  formulaEl.textContent = r.formula ? `計算式：${r.formula}` : formulaHint;
  formulaEl.hidden = false;
  const message = r.error || wallMissingMessage(label, r.missing);
  missingEl.textContent = message ? `⚠ ${message}` : '';
  missingEl.hidden = !message;

  // 窓を登録している現場は、窓の開口を自動で引き、手入力は「その他の開口」になる
  document.getElementById('window-opening-row').hidden = !win.hasWindows;
  const wov = document.getElementById('window-opening-value');
  wov.textContent = win.area == null ? '未算出（窓の数が未入力）' : `${win.area.toFixed(2)} ㎡`;
  wov.classList.toggle('not-calculated', win.area == null);
  document.getElementById('opening-label').textContent = win.hasWindows ? 'その他の開口' : '開口控除';
  document.getElementById('opening-hint').textContent = win.hasWindows
    ? '玄関ドアなど、窓以外で塗らない部分の面積。ない面は「なし」を押します。'
    : '窓など、塗らない部分の面積。ない面は「なし」を押します。';

  renderWindows();
  renderShutters();
  renderGutter();
  updateOthers();
  updateSealing();
  updateRepairs();
  updateScaffold();
  updateWaterproofView();
  updateRoofs();
  renderMemoBadge();

  const list = faceList(site);
  const isLast = faceKey === list[list.length - 1].key;
  const delFace = document.getElementById('delete-face-button');
  delFace.hidden = !isExtraFace(site, faceKey);
  delFace.textContent = `「${faceLabel(faceKey, site)}」を削除`;
  nextButton.textContent = isLast ? '現調を終える' : '次の面へ';
  renderTabs();
}

function updateUrl() {
  const p = new URLSearchParams(location.search);
  p.set('face', faceKey);
  p.set('part', part);
  p.delete('memo');
  p.delete('focus');
  history.replaceState(null, '', `?${p.toString()}`);
  rememberPosition();
}

/** トップの「前回の現調を再開」のために、開いている面・タブを覚えておく */
function rememberPosition() {
  if (!site) return;
  putSetting('resume', createResumePosition(site.id, faceKey, part)).catch((err) => console.error(err));
}

function renderPart() {
  document.getElementById('part-wall').hidden = part !== 'wall';
  document.getElementById('part-accessory').hidden = part !== 'accessory';
  document.getElementById('part-roof').hidden = part !== 'roof';
  document.querySelector('.face-photo').hidden = part === 'roof';
  document.querySelectorAll('.part-tab').forEach((t) => {
    if (t.dataset.part === part) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
}

function selectFace(key) {
  flush();
  faceKey = key;
  invalid = {};
  updateUrl();
  renderInputs();
  renderGutterInputs();
  buildOthers();
  buildSealing();
  buildRepairs();
  buildScaffold();
  buildWaterproof();
  buildRoofs();
  renderResult();
  renderPhotoRows();
  window.scrollTo({ top: 0 });
}

// ===== 入力 =====
function updateWall(changes) {
  site = setWall(site, faceKey, changes);
  renderResult();
  saveSoon();
}

for (const [field, input] of Object.entries(inputs)) {
  input.addEventListener('input', () => {
    const value = parseNumber(input.value);
    invalid[field] = Number.isNaN(value);
    updateWall({ [field]: Number.isNaN(value) ? null : value });
  });
  input.addEventListener('blur', () => {
    flush();
    // 入力が終わったら小数2桁にそろえて表示（数字でないときはそのまま残して直してもらう）
    if (!invalid[field]) input.value = fmt(getWall(site, faceKey)[field]);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
}

document.querySelectorAll('.step').forEach((button) => {
  button.addEventListener('click', () => {
    const field = button.closest('.measure').dataset.field;
    const next = stepValue(getWall(site, faceKey)[field], Number(button.dataset.step));
    invalid[field] = false;
    inputs[field].value = fmt(next);
    updateWall({ [field]: next });
  });
});

slopeToggle.addEventListener('click', () => {
  const slope = !getWall(site, faceKey).slope;
  invalid.high = false;
  updateWall({ slope });
  renderInputs();
});

openingNoneButton.addEventListener('click', () => {
  const none = !getWall(site, faceKey).openingNone;
  invalid.opening = false;
  updateWall({ openingNone: none, opening: null });
  renderInputs();
});

faceTabsEl.addEventListener('click', (e) => {
  const tab = e.target.closest('.face-tab');
  if (tab && tab.dataset.face !== faceKey) selectFace(tab.dataset.face);
});

partTabsEl.addEventListener('click', (e) => {
  const tab = e.target.closest('.part-tab');
  if (!tab) return;
  if (tab.dataset.part === 'memo') { openMemoSheet(); return; }
  if (!PARTS.includes(tab.dataset.part)) return;
  part = tab.dataset.part;
  updateUrl();
  renderPart();
});

async function goToDetail() {
  flush();
  await saving;
  location.href = `site.html?id=${encodeURIComponent(siteId)}`;
}

function goNext() {
  const list = faceList(site);
  const i = list.findIndex((f) => f.key === faceKey);
  if (i < list.length - 1) selectFace(list[i + 1].key);
  else goToDetail();
}

nextButton.addEventListener('click', () => {
  flush();
  const review = faceReview(site, faceKey, allPhotos);
  if (review.ok) { goNext(); return; }
  openReview(review);
});

// ===== 「次の面へ」の確認（未入力・未撮影） =====
const reviewSheet = document.getElementById('review-sheet');
const ANCHORS = { wall: '#part-wall', sealing: '#sealing-title', repair: '#repair-title', waterproof: '#waterproof-title', windows: '#window-title', shutters: '#shutter-title', gutter: '#gutter-title', other: '#other-title' };

function jumpTo(targetPart, selector) {
  closeReview();
  part = targetPart;
  updateUrl();
  renderPart();
  const el = document.querySelector(selector);
  if (el) el.scrollIntoView({ block: 'center' });
}

function reviewItem(text, onClick, extraClass) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `review-item ${extraClass || ''}`;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function openReview(review) {
  const label = faceLabel(faceKey, site);
  const list = faceList(site);
  const last = list.findIndex((f) => f.key === faceKey) === list.length - 1;
  document.getElementById('review-title').textContent = `${label}の確認`;
  document.getElementById('review-missing-block').hidden = !review.missing.length;
  document.getElementById('review-missing-head').textContent = `⚠ 未入力（${review.missing.length}件）`;
  document.getElementById('review-missing').replaceChildren(...review.missing.map((m) => reviewItem(m.text, () => jumpTo(m.part, ANCHORS[m.anchor]), 'warn')));
  document.getElementById('review-unshot-block').hidden = !review.unshot.length;
  document.getElementById('review-unshot-head').textContent = `未撮影（${review.unshot.length}項目）：数量はありますが写真がありません`;
  document.getElementById('review-unshot').replaceChildren(...review.unshot.map((u) => reviewItem(
    u.label,
    () => jumpTo(u.part, `.photo-row[data-cat="${u.category}"][data-item="${u.item}"]`),
    'unshot',
  )));
  document.getElementById('review-go').textContent = last ? 'このまま現調を終える' : 'このまま次の面へ';
  reviewSheet.hidden = false;
}
function closeReview() { reviewSheet.hidden = true; }
document.getElementById('review-close').addEventListener('click', closeReview);
document.getElementById('review-back').addEventListener('click', closeReview);
reviewSheet.addEventListener('click', (e) => { if (e.target === reviewSheet) closeReview(); });
document.getElementById('review-go').addEventListener('click', () => { closeReview(); goNext(); });

backButton.addEventListener('click', (e) => { e.preventDefault(); goToDetail(); });

window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

// ===== 付帯部：窓・サッシ周り =====
const windowListEl = document.getElementById('window-list');
const windowEmptyEl = document.getElementById('window-empty');
const windowsNoneButton = document.getElementById('windows-none');
const sashBox = document.getElementById('sash-box');
const sashLabel = document.getElementById('sash-label');
const sashValue = document.getElementById('sash-value');
const sashFormula = document.getElementById('sash-formula');
const windowMissingEl = document.getElementById('window-missing');

function svg(path) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

function windowRow(w) {
  const li = document.createElement('li');
  li.className = 'window-row';
  const count = getWindowCount(site, faceKey, w.id);
  const none = isWindowsNone(site, faceKey);
  if (count == null && !none) li.classList.add('is-missing');

  const info = document.createElement('button');
  info.type = 'button';
  info.className = 'window-info';
  info.setAttribute('aria-label', `${w.name}（${windowSizeLabel(w)}）を変更`);
  const name = document.createElement('span');
  name.className = 'window-name';
  name.textContent = w.name;
  if (w.estimated) {
    const est = document.createElement('span');
    est.className = 'estimated';
    est.textContent = '推定';
    name.append(est);
  }
  const size = document.createElement('span');
  size.className = 'window-size';
  size.textContent = `${windowSizeLabel(w)}・シーリング ${sidesLabel(w.sides)}`;
  info.append(name, size);
  info.addEventListener('click', () => openWindowSheet(w));

  const stepper = document.createElement('div');
  stepper.className = 'stepper';
  const minus = document.createElement('button');
  minus.type = 'button'; minus.textContent = '−'; minus.setAttribute('aria-label', `${w.name}を1つ減らす`);
  const value = document.createElement('span');
  value.className = 'count';
  value.textContent = none ? '0' : (count == null ? '—' : String(count));
  const plus = document.createElement('button');
  plus.type = 'button'; plus.textContent = '＋'; plus.setAttribute('aria-label', `${w.name}を1つ増やす`);
  const step = (dir) => {
    const current = isWindowsNone(site, faceKey) ? 0 : getWindowCount(site, faceKey, w.id);
    site = setWindowCount(site, faceKey, w.id, stepCount(current, dir));
    if (isWindowsNone(site, faceKey) === false && none) {
      // 「窓なし」から数を入れ直したときは、他の窓も 0 として残す
      for (const other of site.windows) {
        if (other.id !== w.id && getWindowCount(site, faceKey, other.id) == null) site = setWindowCount(site, faceKey, other.id, 0);
      }
    }
    renderResult();
    saveSoon();
  };
  minus.addEventListener('click', () => step(-1));
  plus.addEventListener('click', () => step(1));
  stepper.append(minus, value, plus);

  li.append(info, stepper);
  if (count == null && !none) {
    const warn = document.createElement('p');
    warn.className = 'field-warning';
    warn.textContent = '⚠ 数が未入力（ない場合は「−」で 0）';
    li.append(warn);
  }
  return li;
}

function renderWindows() {
  const windows = site.windows || [];
  const label = faceLabel(faceKey, site);
  const win = windowStatus(site, faceKey);
  windowEmptyEl.hidden = windows.length > 0;
  windowListEl.replaceChildren(...windows.map(windowRow));
  windowsNoneButton.hidden = windows.length === 0;
  windowsNoneButton.setAttribute('aria-pressed', isWindowsNone(site, faceKey) ? 'true' : 'false');

  sashBox.hidden = windows.length === 0;
  sashFormula.hidden = true;
  windowMissingEl.hidden = true;
  if (!windows.length) return;
  sashLabel.textContent = `サッシ周り（${label}）`;
  sashValue.textContent = win.sash == null ? '未算出' : `${win.sash.toFixed(2)} m`;
  sashValue.classList.toggle('not-calculated', win.sash == null);
  if (win.sash != null && !isWindowsNone(site, faceKey)) {
    const parts = windows
      .filter((w) => getWindowCount(site, faceKey, w.id) > 0)
      .map((w) => `${w.name} ${sashLength(w).toFixed(2)} m × ${getWindowCount(site, faceKey, w.id)}`);
    if (parts.length) {
      sashFormula.textContent = `計算式：${parts.join(' ＋ ')} = ${win.sash.toFixed(2)} m`;
      sashFormula.hidden = false;
    }
  }
  if (win.missing) {
    const names = windows.filter((w) => getWindowCount(site, faceKey, w.id) == null).map((w) => w.name);
    windowMissingEl.textContent = `⚠ ${label}の窓の数が未入力です（${names.join('・')}）。${label}のサッシ周りと外壁の面積は合計に含まれていません`;
    windowMissingEl.hidden = false;
  }
}

windowsNoneButton.addEventListener('click', () => {
  const none = !isWindowsNone(site, faceKey);
  site = setFace(site, faceKey, { windowsNone: none, windowCounts: none ? {} : (site.faces?.[faceKey]?.windowCounts || {}) });
  renderResult();
  saveSoon();
});

// ----- 窓の登録・変更シート -----
const windowSheet = document.getElementById('window-sheet');
const windowForm = document.getElementById('window-form');
const windowSheetTitle = document.getElementById('window-sheet-title');
const wName = document.getElementById('window-name');
const wWidth = document.getElementById('window-width');
const wHeight = document.getElementById('window-height');
const wEstimated = document.getElementById('window-estimated');
const wSides = document.getElementById('window-sides');
const wErrors = document.getElementById('window-errors');
const wSubmit = document.getElementById('window-submit');
const presetsEl = document.getElementById('window-presets');
let editingId = null;

presetsEl.replaceChildren(...WINDOW_PRESETS.map((name) => {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip'; b.textContent = name;
  b.addEventListener('click', () => { wName.value = name; renderPresetState(); });
  return b;
}));
function renderPresetState() {
  presetsEl.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', b.textContent === wName.value.trim() ? 'true' : 'false'));
}
wName.addEventListener('input', renderPresetState);

function openWindowSheet(w) {
  editingId = w ? w.id : null;
  windowSheetTitle.textContent = w ? '窓を変更' : '窓を登録';
  wSubmit.textContent = w ? '変更する' : '登録する';
  wName.value = w ? w.name : '';
  wWidth.value = w ? w.width.toFixed(2) : '';
  wHeight.value = w ? w.height.toFixed(2) : '';
  wEstimated.checked = w ? w.estimated : false;
  const sides = w ? w.sides : DEFAULT_SIDES;
  wSides.querySelectorAll('input').forEach((c) => { c.checked = !!sides[c.value]; });
  wErrors.hidden = true;
  document.getElementById('delete-window-button').hidden = !w;
  renderPresetState();
  windowSheet.hidden = false;
}
function closeWindowSheet() { windowSheet.hidden = true; }

document.getElementById('add-window-button').addEventListener('click', () => openWindowSheet(null));
document.getElementById('window-sheet-close').addEventListener('click', closeWindowSheet);
windowSheet.addEventListener('click', (e) => { if (e.target === windowSheet) closeWindowSheet(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !windowSheet.hidden) closeWindowSheet(); });

windowForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const sides = {};
  wSides.querySelectorAll('input').forEach((c) => { sides[c.value] = c.checked; });
  const data = {
    name: wName.value, width: parseNumber(wWidth.value), height: parseNumber(wHeight.value),
    estimated: wEstimated.checked, sides,
  };
  const errors = windowErrors(data);
  if (errors.length) {
    wErrors.textContent = `⚠ ${errors.join('。')}`;
    wErrors.hidden = false;
    return;
  }
  const windows = [...(site.windows || [])];
  if (editingId) {
    const i = windows.findIndex((w) => w.id === editingId);
    windows[i] = { ...windows[i], name: data.name.trim(), width: data.width, height: data.height, estimated: data.estimated, sides };
    showToast('窓を変更しました');
  } else {
    const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    windows.push(createWindow(data, new Date(), id));
    showToast(`「${data.name.trim()}」を登録しました。各面で数を入れてください`);
  }
  site = { ...site, windows };
  closeWindowSheet();
  renderResult();
  saveNow();
});

// ===== 付帯部：雨戸 =====
const shutterListEl = document.getElementById('shutter-list');
const shutterNote = document.getElementById('shutter-note');
const shuttersNoneButton = document.getElementById('shutters-none');
const shutterBox = document.getElementById('shutter-box');

function shutterRow(w) {
  const li = document.createElement('li');
  li.className = 'window-row';
  const none = isShuttersNone(site, faceKey);
  const count = getShutterCount(site, faceKey, w.id);
  if (count == null && !none) li.classList.add('is-missing');
  const info = document.createElement('div');
  info.className = 'window-info';
  const name = document.createElement('span');
  name.className = 'window-name';
  name.textContent = `${w.name}用`;
  const size = document.createElement('span');
  size.className = 'window-size';
  size.textContent = `参考：${windowSizeLabel(w)}・窓 ${getWindowCount(site, faceKey, w.id)}か所`;
  info.append(name, size);
  const stepper = document.createElement('div');
  stepper.className = 'stepper';
  const minus = document.createElement('button');
  minus.type = 'button'; minus.textContent = '−'; minus.setAttribute('aria-label', `${w.name}用の雨戸を1枚減らす`);
  const value = document.createElement('span');
  value.className = 'count';
  value.textContent = none ? '0' : (count == null ? '—' : String(count));
  const unit = document.createElement('span');
  unit.className = 'count-unit';
  unit.textContent = '枚';
  const plus = document.createElement('button');
  plus.type = 'button'; plus.textContent = '＋'; plus.setAttribute('aria-label', `${w.name}用の雨戸を1枚増やす`);
  const step = (dir) => {
    const current = isShuttersNone(site, faceKey) ? 0 : getShutterCount(site, faceKey, w.id);
    const wasNone = isShuttersNone(site, faceKey);
    site = setShutterCount(site, faceKey, w.id, stepCount(current, dir));
    if (wasNone) {
      for (const other of shutterStatus(site, faceKey).rows) {
        if (other.id !== w.id && getShutterCount(site, faceKey, other.id) == null) site = setShutterCount(site, faceKey, other.id, 0);
      }
      for (const x of shutterExtras(site, faceKey)) if (x.count == null) site = updateShutterExtra(site, faceKey, x.id, { count: 0 });
    }
    renderResult();
    saveSoon();
  };
  minus.addEventListener('click', () => step(-1));
  plus.addEventListener('click', () => step(1));
  stepper.append(minus, value, unit, plus);
  li.append(info, stepper);
  if (count == null && !none) {
    const warn = document.createElement('p');
    warn.className = 'field-warning';
    warn.textContent = '⚠ 枚数が未入力（ない場合は「−」で 0）';
    li.append(warn);
  }
  return li;
}

/** 窓とは別に足した雨戸の行（名前・枚数・削除） */
function shutterExtraRow(item) {
  const li = document.createElement('li');
  li.className = 'window-row shutter-extra';
  li.dataset.shutterExtra = item.id;
  const none = isShuttersNone(site, faceKey);
  if (item.count == null && !none) li.classList.add('is-missing');
  const head = document.createElement('div');
  head.className = 'seal-item-head';
  const name = document.createElement('input');
  name.type = 'text';
  name.className = 'seal-name';
  name.placeholder = '勝手口　小窓';
  name.setAttribute('aria-label', '雨戸の場所');
  name.value = item.name || '';
  name.addEventListener('input', () => {
    site = updateShutterExtra(site, faceKey, item.id, { name: name.value });
    saveSoon();
  });
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'mini-delete';
  del.textContent = '削除';
  del.setAttribute('aria-label', 'この雨戸を削除');
  del.addEventListener('click', () => {
    const cur = shutterExtras(site, faceKey).find((x) => x.id === item.id);
    const filled = cur && ((cur.name || '').trim() || cur.count != null);
    if (filled && !confirm(`「${shutterExtraName(site, faceKey, cur)}」を削除しますか？`)) return;
    site = removeShutterExtra(site, faceKey, item.id);
    renderResult(); saveNow();
  });
  head.append(name, del);
  // 雨戸かシャッターボックスか（2026-12-17）
  const kind = shutterExtraKind(item);
  const seg = document.createElement('div');
  seg.className = 'seg shutter-kind';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', '雨戸かシャッターボックスか');
  for (const k of SHUTTER_EXTRA_KINDS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-button';
    b.textContent = k.label;
    b.setAttribute('aria-pressed', k.key === kind ? 'true' : 'false');
    b.addEventListener('click', () => {
      site = updateShutterExtra(site, faceKey, item.id, { kind: k.key });
      renderResult(); saveSoon();
    });
    seg.append(b);
  }
  const stepper = document.createElement('div');
  stepper.className = 'stepper';
  const minus = document.createElement('button');
  const unitText = kind === 'box' ? '個' : '枚';
  minus.type = 'button'; minus.textContent = '−'; minus.setAttribute('aria-label', kind === 'box' ? 'シャッターボックスを1個減らす' : '雨戸を1枚減らす');
  const value = document.createElement('span');
  value.className = 'count';
  value.textContent = none ? '0' : (item.count == null ? '—' : String(item.count));
  const unit = document.createElement('span');
  unit.className = 'count-unit';
  unit.textContent = unitText;
  const plus = document.createElement('button');
  plus.type = 'button'; plus.textContent = '＋'; plus.setAttribute('aria-label', kind === 'box' ? 'シャッターボックスを1個増やす' : '雨戸を1枚増やす');
  const step = (dir) => {
    const wasNone = isShuttersNone(site, faceKey);
    const cur = shutterExtras(site, faceKey).find((x) => x.id === item.id);
    const current = wasNone ? 0 : (cur ? cur.count : null);
    if (wasNone) {
      const counts = {};
      for (const w of shutterStatus(site, faceKey).rows) counts[w.id] = 0;
      site = setFace(site, faceKey, { shuttersNone: false, shutterCounts: counts });
      for (const x of shutterExtras(site, faceKey)) site = updateShutterExtra(site, faceKey, x.id, { count: 0 });
    }
    site = updateShutterExtra(site, faceKey, item.id, { count: stepCount(current, dir) });
    renderResult(); saveSoon();
  };
  minus.addEventListener('click', () => step(-1));
  plus.addEventListener('click', () => step(1));
  stepper.append(minus, value, unit, plus);
  li.append(head, seg, stepper);
  if (item.count == null && !none) {
    const warn = document.createElement('p');
    warn.className = 'field-warning';
    warn.textContent = kind === 'box' ? '⚠ 数が未入力（ない場合は「−」で 0）' : '⚠ 枚数が未入力（ない場合は「−」で 0）';
    li.append(warn);
  }
  return li;
}

document.getElementById('shutter-add').addEventListener('click', () => {
  const id = `sh-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
  site = addShutterExtra(site, faceKey, id);
  renderResult(); saveNow();
  const input = document.querySelector(`[data-shutter-extra="${id}"] .seal-name`);
  if (input) input.focus();
});

function renderShutters() {
  const label = faceLabel(faceKey, site);
  const st = shutterStatus(site, faceKey);
  const hasWindows = (site.windows || []).length > 0;
  let note = '';
  const extras = shutterExtras(site, faceKey);
  const winCountsMissing = hasWindows && windowsOnFace(site, faceKey) == null;
  if (!hasWindows) note = extras.length ? '' : '窓を登録すると窓ごとに雨戸の枚数を入れられます。窓がなくても「＋ 雨戸・シャッターボックスを追加」で足せます。';
  else if (winCountsMissing) note = '窓ごとの雨戸は、上の「窓・サッシ」でこの面の窓の数を入れると出ます。';
  else if (st.rows.length === 0 && !extras.length) note = `${label}には窓がありません。雨戸があれば「＋ 雨戸・シャッターボックスを追加」で足せます。`;
  shutterNote.textContent = note;
  shutterNote.hidden = !note;
  shutterListEl.replaceChildren(...st.rows.map(shutterRow), ...extras.map(shutterExtraRow));
  shuttersNoneButton.hidden = false;
  shuttersNoneButton.setAttribute('aria-pressed', isShuttersNone(site, faceKey) ? 'true' : 'false');
  shutterBox.hidden = !hasWindows && !extras.length && !isShuttersNone(site, faceKey);
  document.getElementById('shutter-label').textContent = `雨戸（${label}）`;
  const v = document.getElementById('shutter-value');
  v.textContent = st.total == null ? '未算出' : `${st.total} 枚`;
  v.classList.toggle('not-calculated', st.total == null);
  // シャッターボックス（足した行があるときだけ）
  const bx = shutterBoxStatus(site, faceKey);
  const boxEl = document.getElementById('shutterbox-box');
  boxEl.hidden = !bx.count;
  document.getElementById('shutterbox-label').textContent = `シャッターボックス（${label}）`;
  const bv = document.getElementById('shutterbox-value');
  bv.textContent = bx.total == null ? '未算出' : `${bx.total} 個`;
  bv.classList.toggle('not-calculated', bx.total == null);
}

shuttersNoneButton.addEventListener('click', () => {
  const none = !isShuttersNone(site, faceKey);
  site = setFace(site, faceKey, { shuttersNone: none, shutterCounts: none ? {} : (site.faces?.[faceKey]?.shutterCounts || {}) });
  if (none) for (const x of shutterExtras(site, faceKey)) site = updateShutterExtra(site, faceKey, x.id, { count: null });
  renderResult();
  saveSoon();
});

// ===== 付帯部：雨樋（縦樋・横樋とも m で入力） =====
const GUTTER_FIELDS = {
  down: { input: document.getElementById('down-input'), none: document.getElementById('down-none'), noneKey: 'downNone', name: '縦樋' },
  horizontal: { input: document.getElementById('horizontal-input'), none: document.getElementById('horizontal-none'), noneKey: 'horizontalNone', name: '横樋' },
};
const gutterInvalid = {};

function renderGutterInputs() {
  const g = getGutter(site, faceKey);
  for (const [field, el] of Object.entries(GUTTER_FIELDS)) {
    const none = g[el.noneKey];
    el.input.value = none ? '' : fmt(g[field]);
    el.input.disabled = none;
    el.input.placeholder = none ? 'なし' : '未入力';
    el.none.setAttribute('aria-pressed', none ? 'true' : 'false');
    gutterInvalid[field] = false;
  }
}

function renderGutter() {
  const label = faceLabel(faceKey, site);
  const st = gutterStatus(site, faceKey);
  for (const [field, el] of Object.entries(GUTTER_FIELDS)) {
    const box = document.querySelector(`.measure[data-gutter="${field}"]`);
    const warn = box.querySelector('.field-warning');
    let text = '';
    if (gutterInvalid[field]) text = '⚠ 数字で入力してください';
    else if (st.missing.includes(el.name)) text = '⚠ 未入力';
    warn.textContent = text;
    warn.hidden = !text;
    box.classList.toggle('is-missing', !!text);
  }
  const gm = document.getElementById('gutter-missing');
  const msg = st.missing.length ? `⚠ ${label}の${st.missing.join('・')}が未入力です。合計に含まれていません` : '';
  gm.textContent = msg;
  gm.hidden = !msg;
}

function updateGutter(changes) {
  site = setGutter(site, faceKey, changes);
  renderResult();
  saveSoon();
}

for (const [field, el] of Object.entries(GUTTER_FIELDS)) {
  const { input } = el;
  input.addEventListener('input', () => {
    const value = parseNumber(input.value);
    gutterInvalid[field] = Number.isNaN(value);
    updateGutter({ [field]: Number.isNaN(value) ? null : value });
  });
  input.addEventListener('blur', () => {
    flush();
    if (!gutterInvalid[field]) input.value = fmt(getGutter(site, faceKey)[field]);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  el.none.addEventListener('click', () => {
    updateGutter({ [el.noneKey]: !getGutter(site, faceKey)[el.noneKey], [field]: null });
    renderGutterInputs();
  });
}

// ===== 付帯部：その他の付帯部 =====
const otherListEl = document.getElementById('other-list');
const otherInvalid = {};

function isCountUnit(unit) { return unit === 'か所'; }
function fmtOther(v, unit) { return v == null ? '' : (isCountUnit(unit) ? String(v) : v.toFixed(2)); }

/** 行を作り直す（面を切り替えた・項目を足した/消した・「なし」を押したとき）。入力中は作り直さない */
function buildOthers() {
  const rows = otherItemList(site).map((item) => {
    const o = getOther(site, faceKey, item.id);
    const box = document.createElement('div');
    box.className = 'measure';
    box.dataset.other = item.id;
    const row = document.createElement('div');
    row.className = 'measure-row';
    const label = document.createElement('span');
    label.className = 'measure-label';
    label.textContent = item.name;
    if (isCustomOtherItem(site, item.id)) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'mini-delete';
      del.textContent = '削除';
      del.setAttribute('aria-label', `項目「${item.name}」を削除`);
      del.addEventListener('click', () => {
        askDelete(`項目「${item.name}」を削除しますか？`, 'すべての面に入れたこの項目の数値も消えます。元に戻せません。', () => {
          site = removeOtherItem(site, item.id);
          buildOthers();
          renderResult();
          saveNow();
          showToast(`「${item.name}」を削除しました`);
        });
      });
      label.append(del);
    }
    row.append(label);

    if (isCountUnit(item.unit)) {
      const stepper = document.createElement('div');
      stepper.className = 'stepper';
      const minus = document.createElement('button');
      minus.type = 'button'; minus.textContent = '−'; minus.setAttribute('aria-label', `${item.name}を1つ減らす`);
      const value = document.createElement('span');
      value.className = 'count';
      value.textContent = o.none ? 'なし' : (o.value == null ? '—' : String(o.value));
      const unit = document.createElement('span');
      unit.className = 'count-unit';
      unit.textContent = 'か所';
      const plus = document.createElement('button');
      plus.type = 'button'; plus.textContent = '＋'; plus.setAttribute('aria-label', `${item.name}を1つ増やす`);
      const step = (dir) => {
        site = setOther(site, faceKey, item.id, { value: stepCount(getOther(site, faceKey, item.id).value, dir), none: false });
        buildOthers();
        renderResult();
        saveSoon();
      };
      minus.addEventListener('click', () => step(-1));
      plus.addEventListener('click', () => step(1));
      stepper.append(minus, value, unit, plus);
      row.append(stepper);
    } else {
      const nb = document.createElement('div');
      nb.className = 'number-box';
      const input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.autocomplete = 'off';
      input.enterKeyHint = 'done';
      input.setAttribute('aria-label', `${item.name}（${item.unit}）`);
      input.value = o.none ? '' : fmtOther(o.value, item.unit);
      input.placeholder = o.none ? 'なし' : '未入力';
      input.disabled = o.none;
      input.addEventListener('input', () => {
        const v = parseNumber(input.value);
        otherInvalid[item.id] = Number.isNaN(v);
        site = setOther(site, faceKey, item.id, { value: Number.isNaN(v) ? null : v });
        renderResult();
        saveSoon();
      });
      input.addEventListener('blur', () => {
        flush();
        if (!otherInvalid[item.id]) input.value = fmtOther(getOther(site, faceKey, item.id).value, item.unit);
      });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
      const unit = document.createElement('span');
      unit.className = 'unit';
      unit.textContent = item.unit;
      nb.append(input, unit);
      row.append(nb);
    }

    const none = document.createElement('button');
    none.type = 'button';
    none.className = 'none-toggle';
    none.textContent = 'なし';
    none.setAttribute('aria-pressed', o.none ? 'true' : 'false');
    none.setAttribute('aria-label', `${item.name}はなし`);
    none.addEventListener('click', () => {
      const cur = getOther(site, faceKey, item.id).none;
      site = setOther(site, faceKey, item.id, { none: !cur, value: null });
      otherInvalid[item.id] = false;
      buildOthers();
      renderResult();
      saveSoon();
    });
    row.append(none);

    const warn = document.createElement('p');
    warn.className = 'field-warning';
    warn.hidden = true;
    box.append(row, warn, photoRowEl('accessory', `other:${item.id}`));
    return box;
  });
  otherListEl.replaceChildren(...rows);
  for (const k of Object.keys(otherInvalid)) otherInvalid[k] = false;
  renderPhotoRows();
}

/** 警告だけを更新（入力欄は作り直さないので、入力中も文字が消えない） */
function updateOthers() {
  const missing = otherMissing(site, faceKey).map((x) => x.id);
  otherListEl.querySelectorAll('.measure').forEach((box) => {
    const id = box.dataset.other;
    let text = '';
    if (otherInvalid[id]) text = '⚠ 数字で入力してください';
    else if (missing.includes(id)) text = '⚠ 未入力';
    const warn = box.querySelector('.field-warning');
    warn.textContent = text;
    warn.hidden = !text;
    box.classList.toggle('is-missing', !!text);
  });
  const label = faceLabel(faceKey, site);
  const names = otherMissing(site, faceKey).map((x) => x.name);
  const el = document.getElementById('other-missing');
  el.textContent = names.length ? `⚠ ${label}の${names.join('・')}が未入力です。合計に含まれていません` : '';
  el.hidden = !names.length;
}

// ----- 項目の追加 -----
const otherSheet = document.getElementById('other-sheet');
const otherName = document.getElementById('other-name');
const otherError = document.getElementById('other-error');
const otherUnitsEl = document.getElementById('other-units');
let otherUnit = 'm';
function renderUnitChips() {
  otherUnitsEl.replaceChildren(...OTHER_UNITS.map((u) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = u;
    b.setAttribute('aria-pressed', u === otherUnit ? 'true' : 'false');
    b.addEventListener('click', () => { otherUnit = u; renderUnitChips(); });
    return b;
  }));
}
function renderSuggestChips() {
  const list = otherSuggestions(site);
  document.getElementById('other-suggest-box').hidden = !list.length;
  document.getElementById('other-suggest').replaceChildren(...list.map((x) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = x.name;
    b.setAttribute('aria-pressed', otherName.value.trim() === x.name ? 'true' : 'false');
    b.addEventListener('click', () => {
      otherName.value = x.name;
      otherUnit = x.unit;
      otherError.hidden = true;
      renderUnitChips();
      renderSuggestChips();
    });
    return b;
  }));
}
otherName.addEventListener('input', renderSuggestChips);
function closeOtherSheet() { otherSheet.hidden = true; }
document.getElementById('add-other-button').addEventListener('click', () => {
  otherName.value = '';
  otherUnit = 'm';
  renderUnitChips();
  renderSuggestChips();
  otherError.hidden = true;
  otherSheet.hidden = false;
});
document.getElementById('other-sheet-close').addEventListener('click', closeOtherSheet);
otherSheet.addEventListener('click', (e) => { if (e.target === otherSheet) closeOtherSheet(); });
document.getElementById('other-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const error = otherItemError(site, otherName.value, otherUnit);
  if (error) { otherError.textContent = `⚠ ${error}`; otherError.hidden = false; return; }
  const id = `other-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
  const name = otherName.value.trim();
  site = addOtherItem(site, name, otherUnit, id);
  closeOtherSheet();
  buildOthers();
  renderResult();
  saveNow();
  showToast(`「${name}」を追加しました。各面で入力してください`);
});

// ===== 屋根 =====
const roofListEl = document.getElementById('roof-list');
const roofInvalid = {};

function numberField(labelText, unit, value, onInput, key) {
  const box = document.createElement('div');
  box.className = 'measure';
  box.dataset.roofField = key;
  const row = document.createElement('div');
  row.className = 'measure-row';
  const label = document.createElement('span');
  label.className = 'measure-label';
  label.textContent = labelText;
  const nb = document.createElement('div');
  nb.className = 'number-box';
  const input = document.createElement('input');
  input.type = 'text'; input.inputMode = 'decimal'; input.autocomplete = 'off'; input.enterKeyHint = 'done';
  input.placeholder = '未入力';
  input.setAttribute('aria-label', labelText);
  const decimal = unit === 'm' || unit === '倍'; // 小数で入れる欄（それ以外は個数などの整数）
  input.value = value == null ? '' : (decimal ? value.toFixed(2) : String(value));
  input.addEventListener('input', () => {
    const v = parseNumber(input.value);
    const bad = Number.isNaN(v) || (!decimal && v != null && !Number.isInteger(v));
    roofInvalid[key] = bad;
    onInput(bad ? null : v);
    renderResult();
    saveSoon();
  });
  input.addEventListener('blur', () => {
    flush();
    if (!roofInvalid[key] && input.value !== '' && decimal) input.value = parseNumber(input.value).toFixed(2);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  const u = document.createElement('span');
  u.className = 'unit';
  u.textContent = unit;
  nb.append(input, u);
  row.append(label, nb);
  const warn = document.createElement('p');
  warn.className = 'field-warning';
  warn.hidden = true;
  box.append(row, warn);
  return box;
}

// ===== 外注の切り替え（足場・防水・シーリング。現場全体で1つ） =====
function outsourceRow(key) {
  const wrap = document.createElement('div');
  wrap.className = 'outsource-row';
  wrap.dataset.outsource = key;
  const label = document.createElement('span');
  label.className = 'measure-label';
  label.textContent = '施工';
  const seg = document.createElement('div');
  seg.className = 'seg';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', '自社・外注・なし');
  for (const m of WORK_MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-button';
    b.dataset.mode = m.key;
    b.textContent = m.label;
    b.addEventListener('click', () => {
      site = setWorkMode(site, key, m.key);
      renderOutsource(); saveSoon();
      if (typeof renderResult === 'function') renderResult();
    });
    seg.append(b);
  }
  const hint = document.createElement('p');
  hint.className = 'field-hint';
  hint.textContent = '現場全体で共通です（どの面から切り替えても同じ）。';
  const note = document.createElement('p');
  note.className = 'work-none-note';
  note.textContent = 'この現場では施工しません。入れた数字は残っていて、自社か外注に戻すと出てきます。';
  wrap.append(label, seg, hint, note);
  return wrap;
}

function renderOutsource() {
  document.querySelectorAll('[data-outsource]').forEach((el) => {
    const mode = workMode(site, el.dataset.outsource);
    el.querySelectorAll('.seg-button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode ? 'true' : 'false'));
    // 「なし」のときは、その欄の入力をたたむ（数字は消さない）
    if (el.parentElement) el.parentElement.classList.toggle('work-none', mode === 'none');
  });
}

// ===== 足場（外壁タブ。現場に1つ） =====
const scaffoldBody = document.getElementById('scaffold-body');

function buildScaffold() {
  const p = scaffoldPerimeter(site);
  const h = scaffoldHeight(site);
  const per = numberField('建物の周りの長さ', 'm', p.value, (v) => { site = setScaffold(site, { perimeter: v }); }, 'scf:perimeter');
  const perHint = document.createElement('p');
  perHint.className = 'field-hint';
  perHint.dataset.scfHint = 'perimeter';
  per.append(perHint);
  const hei = numberField('高さ', 'm', h.value, (v) => { site = setScaffold(site, { height: v }); }, 'scf:height');
  const heiHint = document.createElement('p');
  heiHint.className = 'field-hint';
  heiHint.dataset.scfHint = 'height';
  hei.append(heiHint);
  const box = document.createElement('div');
  box.className = 'area-box';
  box.innerHTML = '<span>足場の面積</span><strong data-scf-area></strong>';
  const formula = document.createElement('p');
  formula.className = 'formula';
  formula.dataset.scfFormula = '';
  scaffoldBody.replaceChildren(outsourceRow('scaffold'), per, hei, box, formula);
  for (const key of Object.keys(roofInvalid)) if (key.startsWith('scf:')) roofInvalid[key] = false;
}

function updateScaffold() {
  const a = scaffoldArea(site);
  const sync = (key, info, autoText, manualText) => {
    const input = scaffoldBody.querySelector(`[data-roof-field="scf:${key}"] input`);
    if (info.auto && document.activeElement !== input && !roofInvalid[`scf:${key}`]) {
      input.value = info.value == null ? '' : info.value.toFixed(2);
    }
    scaffoldBody.querySelector(`[data-scf-hint="${key}"]`).textContent = info.auto ? autoText : manualText;
    const box = scaffoldBody.querySelector(`[data-roof-field="scf:${key}"]`);
    const w = box.querySelector('.field-warning');
    const t = roofInvalid[`scf:${key}`] ? '⚠ 数字で入力してください' : '';
    w.textContent = t; w.hidden = !t;
  };
  sync('perimeter', a.perimeter, '全ての面の横幅の合計が自動で入ります。書き換えもできます。', '手入力の長さです。消すと横幅の合計に戻ります。');
  sync('height', a.height, 'いちばん高い外壁の高さ（高点）が自動で入ります。書き換えもできます。', '手入力の高さです。消すといちばん高い外壁に戻ります。');
  const el = scaffoldBody.querySelector('[data-scf-area]');
  el.textContent = a.area == null ? '未算出' : `${a.area.toFixed(2)} ㎡`;
  el.classList.toggle('not-calculated', a.area == null);
  scaffoldBody.querySelector('[data-scf-formula]').textContent = a.formula
    ? `計算式：${a.formula}`
    : `計算式：（建物の周りの長さ ＋ 8）×（高さ ＋ 1）${a.missing.length ? `　※${a.missing.join('・')}が分からないため未算出` : ''}`;
  renderOutsource();
}

// ===== 補修（外壁タブ：チェックを付けると横に数量・写真が出る） =====
const repairBody = document.getElementById('repair-body');

function repairCheck(item, on) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'check-toggle';
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.setAttribute('aria-label', `${item.name}あり`);
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  b.addEventListener('click', () => {
    site = setRepair(site, faceKey, item.id, { on: !getRepair(site, faceKey, item.id).on });
    buildRepairs(); renderResult(); saveSoon();
  });
  return b;
}

/** 補修の欄を作り直す（面の切り替え・チェック・種類の追加・削除のとき） */
function buildRepairs() {
  const nodes = [];
  for (const item of repairItemList(site)) {
    const r = getRepair(site, faceKey, item.id);
    let box;
    if (r.on) {
      box = numberField(item.name, item.unit, r.value, (v) => { site = setRepair(site, faceKey, item.id, { value: v }); }, `rep:${item.id}`);
      box.querySelector('.measure-row').prepend(repairCheck(item, true));
      box.append(photoRowEl('wall', `repair:${item.id}`));
    } else {
      box = document.createElement('div');
      box.className = 'measure';
      const row = document.createElement('div');
      row.className = 'measure-row';
      const label = document.createElement('span');
      label.className = 'measure-label';
      label.textContent = item.name;
      row.append(repairCheck(item, false), label);
      box.append(row);
    }
    box.classList.add('repair-row');
    box.dataset.repair = item.id;
    if (isCustomRepairItem(site, item.id)) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'mini-delete';
      del.textContent = '削除';
      del.setAttribute('aria-label', `補修「${item.name}」を削除`);
      del.addEventListener('click', () => {
        askDelete(`補修「${item.name}」を削除しますか？`, 'すべての面に入れたこの補修の数量も消えます。写真は残ります。元に戻せません。', () => {
          site = removeRepairItem(site, item.id);
          buildRepairs(); renderResult(); saveNow();
          showToast(`「${item.name}」を削除しました`);
        });
      });
      box.querySelector('.measure-label').append(del);
    }
    nodes.push(box);
  }

  // 種類を追加（名前と単位）
  const addBox = document.createElement('div');
  addBox.className = 'repair-add';
  const name = document.createElement('input');
  name.type = 'text';
  name.className = 'seal-name';
  name.placeholder = 'シーリング切れ　錆';
  name.setAttribute('aria-label', '追加する補修の名前');
  const unit = document.createElement('select');
  unit.className = 'select-box repair-unit';
  unit.setAttribute('aria-label', '単位');
  unit.innerHTML = REPAIR_UNITS.map((u) => `<option value="${u}">${u}</option>`).join('');
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'add-button';
  add.textContent = '＋ 追加';
  const err = document.createElement('p');
  err.className = 'field-warning';
  err.hidden = true;
  add.addEventListener('click', () => {
    const e = repairItemError(site, name.value, unit.value);
    if (e) { err.textContent = `⚠ ${e}`; err.hidden = false; return; }
    const id = `rep-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
    site = addRepairItem(site, name.value, unit.value, id);
    site = setRepair(site, faceKey, id, { on: true }); // 追加した面ではチェックを付けておく
    buildRepairs(); renderResult(); saveNow();
    const input = repairBody.querySelector(`[data-repair="${id}"] input`);
    if (input) input.focus();
  });
  const addRow = document.createElement('div');
  addRow.className = 'seal-item-head';
  addRow.append(name, unit, add);
  addBox.append(sealingSubTitle('ほかの補修を追加'), addRow, err);
  nodes.push(addBox);

  const hint = document.createElement('p');
  hint.className = 'field-hint';
  hint.textContent = 'ある補修にチェックを付けて、数量と写真を入れます。チェックしていない補修は数えません。';
  nodes.push(hint);
  repairBody.replaceChildren(...nodes);
  for (const key of Object.keys(roofInvalid)) if (key.startsWith('rep:')) roofInvalid[key] = false;
  renderPhotoRows();
}

/** 補修の注意だけを更新する */
function updateRepairs() {
  const missing = new Set(repairMissing(site, faceKey).map((x) => x.id));
  for (const item of repairItemList(site)) {
    const key = `rep:${item.id}`;
    const box = repairBody.querySelector(`[data-roof-field="${key}"]`);
    if (!box) continue;
    const w = box.querySelector('.field-warning');
    const t = roofInvalid[key] ? '⚠ 数字で入力してください' : (missing.has(item.id) ? '⚠ 未入力' : '');
    w.textContent = t; w.hidden = !t;
    box.classList.toggle('is-missing', !!t);
  }
}

// ===== 防水（付帯部タブ：ベランダ・バルコニー・庇など） =====
const waterproofBody = document.getElementById('waterproof-body');

function newWaterproofId() {
  return `wp-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
}

function autoRow(text, key) {
  const row = document.createElement('div');
  row.className = 'auto-row';
  const span = document.createElement('span');
  span.textContent = text;
  const strong = document.createElement('strong');
  strong.dataset.wpValue = key;
  row.append(span, strong);
  return row;
}

/** 防水の欄を作り直す（面の切り替え・場所の追加・削除のとき） */
function buildWaterproof() {
  const nodes = [outsourceRow('waterproof')];
  for (const item of waterproofList(site, faceKey)) {
    const box = document.createElement('div');
    box.className = 'seal-item wp-item';
    box.dataset.wpItem = item.id;
    const set = (changes) => { site = updateWaterproof(site, faceKey, item.id, changes); };
    const k = (f) => `wp:${item.id}:${f}`;

    const name = document.createElement('input');
    name.type = 'text';
    name.className = 'seal-name';
    name.placeholder = 'ベランダ　バルコニー　庇';
    name.setAttribute('aria-label', '防水の場所の名前');
    name.value = item.name || '';
    name.addEventListener('input', () => { set({ name: name.value }); renderResult(); saveSoon(); });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'mini-delete';
    del.textContent = '削除';
    del.setAttribute('aria-label', 'この場所を削除');
    del.addEventListener('click', () => {
      const cur = waterproofList(site, faceKey).find((x) => x.id === item.id);
      if (!confirm(`「${waterproofName(site, faceKey, cur)}」の防水を削除しますか？入力した数字とメモも消えます。`)) return;
      site = removeWaterproof(site, faceKey, item.id);
      buildWaterproof(); renderResult(); saveNow();
    });
    const head = document.createElement('div');
    head.className = 'seal-item-head';
    head.append(name, del);
    box.append(head);

    const kindBox = document.createElement('div');
    kindBox.className = 'measure';
    const kindRow = document.createElement('div');
    kindRow.className = 'measure-row';
    const kl = document.createElement('label');
    kl.textContent = '種類';
    const kind = document.createElement('select');
    kind.className = 'select-box roof-kind';
    kind.setAttribute('aria-label', '防水の種類');
    kind.innerHTML = '<option value="">未選択</option>' + WATERPROOF_KINDS.map((x) => `<option value="${x.key}">${x.label}</option>`).join('');
    kind.value = item.kind || '';
    kind.addEventListener('change', () => { set({ kind: kind.value || null }); saveSoon(); });
    kindRow.append(kl, kind);
    kindBox.append(kindRow);
    box.append(kindBox);

    box.append(numberField('平場の幅', 'm', item.width, (v) => set({ width: v }), k('width')));
    box.append(numberField('平場の奥行', 'm', item.depth, (v) => set({ depth: v }), k('depth')));
    box.append(autoRow('平場', 'flat'));
    box.append(numberField('周りの長さ', 'm', item.perimeter, (v) => set({ perimeter: v }), k('perimeter')));
    box.append(numberField('立ち上がりの高さ', 'm', item.upHeight, (v) => set({ upHeight: v }), k('upHeight')));
    box.append(autoRow('立ち上がり', 'upstand'));
    box.append(numberField('ドレンの数', '個', item.drains, (v) => set({ drains: v }), k('drains')));
    const formula = document.createElement('p');
    formula.className = 'formula';
    formula.dataset.wpFormula = '';
    box.append(formula);

    const noteLabel = document.createElement('label');
    noteLabel.className = 'roof-note-label';
    noteLabel.textContent = 'メモ';
    const note = document.createElement('textarea');
    note.className = 'memo-text roof-note';
    note.rows = 3;
    note.placeholder = '防水の状態など、詳しいことを入力';
    note.setAttribute('aria-label', '防水のメモ');
    note.value = item.note || '';
    note.addEventListener('input', () => { set({ note: note.value }); saveSoon(); });
    note.addEventListener('blur', () => flush());
    noteLabel.append(note);
    box.append(noteLabel);
    nodes.push(box);
  }
  const label = faceLabel(faceKey, site);
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'add-button roof-add';
  add.textContent = '＋ 防水の場所を追加';
  add.addEventListener('click', () => {
    const id = newWaterproofId();
    site = addWaterproof(site, faceKey, id);
    buildWaterproof(); renderResult(); saveNow();
    const input = waterproofBody.querySelector(`[data-wp-item="${id}"] .seal-name`);
    if (input) input.focus();
  });
  nodes.push(add);
  const hint = document.createElement('p');
  hint.className = 'field-hint';
  hint.textContent = `${label}にベランダ・バルコニー・庇などがあれば追加します。ない面は何もしなくて大丈夫です。`;
  nodes.push(hint);
  waterproofBody.replaceChildren(...nodes);
  for (const key of Object.keys(roofInvalid)) if (key.startsWith('wp:')) roofInvalid[key] = false;
}

/** 防水の数字・注意の表示だけを更新する */
function updateWaterproofView() {
  for (const item of waterproofList(site, faceKey)) {
    const box = waterproofBody.querySelector(`[data-wp-item="${item.id}"]`);
    if (!box) continue;
    const p = waterproofParts(item);
    const setVal = (key, value) => {
      const el = box.querySelector(`[data-wp-value="${key}"]`);
      el.textContent = value == null ? '未算出' : `${value.toFixed(2)} ㎡`;
      el.classList.toggle('not-calculated', value == null);
    };
    setVal('flat', p.flat);
    setVal('upstand', p.upstand);
    box.querySelector('[data-wp-formula]').textContent = `計算式：平場 ${p.flatFormula || '幅 × 奥行'}／立ち上がり ${p.upstandFormula || '周りの長さ × 高さ'}`;
    const names = { width: '幅', depth: '奥行', perimeter: '周りの長さ', upHeight: '立ち上がりの高さ', drains: 'ドレンの数' };
    for (const [field, nm] of Object.entries(names)) {
      const key = `wp:${item.id}:${field}`;
      const fbox = box.querySelector(`[data-roof-field="${key}"]`);
      const w = fbox.querySelector('.field-warning');
      const t = roofInvalid[key] ? '⚠ 数字で入力してください' : (p.missing.includes(nm) ? '⚠ 未入力' : '');
      w.textContent = t; w.hidden = !t;
      fbox.classList.toggle('is-missing', !!t);
    }
  }
}

// ===== シーリング（外壁タブ：目地・サッシ周り・その他） =====
const sealingBody = document.getElementById('sealing-body');

function sealingSubTitle(text) {
  const p = document.createElement('p');
  p.className = 'pick-title';
  p.textContent = text;
  return p;
}

function newSealingItemId() {
  return `seal-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
}

/** シーリングの欄を作り直す（面の切り替え・その他の行の追加・削除のとき） */
function buildSealing() {
  const seal = getSealing(site, faceKey);
  const nodes = [outsourceRow('sealing'), sealingSubTitle('目地')];
  nodes.push(numberField('本数', '本', seal.jointCount, (v) => { site = setSealing(site, faceKey, { jointCount: v }); }, 'seal:jointCount'));
  const len = jointLengthFor(site, faceKey);
  const lenField = numberField('1本の長さ', 'm', len.value, (v) => { site = setSealing(site, faceKey, { jointLength: v }); }, 'seal:jointLength');
  const lenHint = document.createElement('p');
  lenHint.className = 'field-hint';
  lenHint.dataset.sealHint = 'jointLength';
  lenField.append(lenHint);
  nodes.push(lenField);
  const jointRow = document.createElement('div');
  jointRow.className = 'auto-row';
  jointRow.innerHTML = '<span>目地</span><strong data-seal-value="joint"></strong>';
  nodes.push(jointRow);

  nodes.push(sealingSubTitle('サッシ周り'));
  const sashRow = document.createElement('div');
  sashRow.className = 'auto-row';
  sashRow.innerHTML = '<span>サッシ周り<small>（窓から自動）</small></span><strong data-seal-value="sash"></strong>';
  nodes.push(sashRow);

  nodes.push(sealingSubTitle('その他'));
  for (const item of seal.items) {
    const row = document.createElement('div');
    row.className = 'seal-item';
    row.dataset.sealItem = item.id;
    const name = document.createElement('input');
    name.type = 'text';
    name.className = 'seal-name';
    name.placeholder = 'カーポート上　幕板上';
    name.setAttribute('aria-label', 'シーリングの場所');
    name.value = item.name || '';
    name.addEventListener('input', () => {
      site = updateSealingItem(site, faceKey, item.id, { name: name.value });
      renderResult(); saveSoon();
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'mini-delete';
    del.textContent = '削除';
    del.setAttribute('aria-label', 'この行を削除');
    del.addEventListener('click', () => {
      const cur = getSealing(site, faceKey).items.find((x) => x.id === item.id);
      const filled = cur && ((cur.name || '').trim() || cur.length != null);
      if (filled && !confirm(`「${sealingItemName(cur)}」を削除しますか？`)) return;
      site = removeSealingItem(site, faceKey, item.id);
      buildSealing(); renderResult(); saveNow();
    });
    const head = document.createElement('div');
    head.className = 'seal-item-head';
    head.append(name, del);
    row.append(head, numberField('長さ', 'm', item.length, (v) => { site = updateSealingItem(site, faceKey, item.id, { length: v }); }, `seal:item:${item.id}`));
    nodes.push(row);
  }
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'add-button roof-add';
  add.textContent = '＋ 項目を追加';
  add.addEventListener('click', () => {
    const id = newSealingItemId();
    site = addSealingItem(site, faceKey, id);
    buildSealing(); renderResult(); saveNow();
    const input = sealingBody.querySelector(`[data-seal-item="${id}"] .seal-name`);
    if (input) input.focus();
  });
  nodes.push(add);

  const box = document.createElement('div');
  box.className = 'area-box';
  box.innerHTML = '<span data-seal-total-label></span><strong data-seal-value="total"></strong>';
  const formula = document.createElement('p');
  formula.className = 'formula';
  formula.dataset.sealFormula = '';
  const msg = document.createElement('p');
  msg.className = 'missing-message';
  msg.dataset.sealMissing = '';
  msg.hidden = true;
  nodes.push(box, formula, msg);
  sealingBody.replaceChildren(...nodes);
  for (const key of Object.keys(roofInvalid)) if (key.startsWith('seal:')) roofInvalid[key] = false;
}

/** シーリングの数字・注意の表示だけを更新する（入力中の欄は作り直さない） */
function updateSealing() {
  if (!sealingBody.firstChild) return;
  const label = faceLabel(faceKey, site);
  const st = sealingStatus(site, faceKey);
  const setVal = (key, value, emptyText) => {
    const el = sealingBody.querySelector(`[data-seal-value="${key}"]`);
    el.textContent = value == null ? emptyText : `${value.toFixed(2)} m`;
    el.classList.toggle('not-calculated', value == null);
  };
  setVal('joint', st.joint.value, st.joint.used ? '未算出' : '入力なし');
  setVal('sash', st.sash.value, !st.sash.used ? '窓を登録すると入ります' : '未算出（窓の数が未入力）');

  // 目地の1本の長さ：空のときは外壁の高さを入れておく（入力中でなければ）
  const lenInput = sealingBody.querySelector('[data-roof-field="seal:jointLength"] input');
  const len = st.joint.length;
  if (len.auto && document.activeElement !== lenInput && !roofInvalid['seal:jointLength']) {
    lenInput.value = len.value == null ? '' : len.value.toFixed(2);
  }
  sealingBody.querySelector('[data-seal-hint="jointLength"]').textContent = len.auto
    ? (len.slope ? '低点と高点の平均が自動で入ります。書き換えもできます。' : '外壁の高さが自動で入ります。書き換えもできます。')
    : '手入力の長さです。消すと外壁の高さ（高点・低点の面は平均）に戻ります。';

  // 欄ごとの注意
  const warnFor = (key, text) => {
    const box = sealingBody.querySelector(`[data-roof-field="${key}"]`);
    if (!box) return;
    const w = box.querySelector('.field-warning');
    const t = roofInvalid[key] ? '⚠ 数字で入力してください' : text;
    w.textContent = t; w.hidden = !t;
    box.classList.toggle('is-missing', !!t);
  };
  warnFor('seal:jointCount', st.missing.includes('目地の本数') ? '⚠ 未入力' : '');
  warnFor('seal:jointLength', st.missing.includes('目地の1本の長さ') ? '⚠ 未入力' : '');
  for (const x of getSealing(site, faceKey).items) {
    const used = st.items.find((i) => i.id === x.id);
    warnFor(`seal:item:${x.id}`, used && used.length == null ? '⚠ 未入力' : '');
  }

  sealingBody.querySelector('[data-seal-total-label]').textContent = `シーリング（${label}）`;
  setVal('total', st.total, '未算出');
  const formula = sealingBody.querySelector('[data-seal-formula]');
  formula.textContent = st.formula ? `計算式：${st.formula}` : '計算式：目地（本数 × 1本の長さ）＋ サッシ周り ＋ その他';
  const msg = sealingBody.querySelector('[data-seal-missing]');
  const text = st.missing.length ? `⚠ ${st.missing.join('・')}が未入力です。その分は合計に含まれていません` : '';
  msg.textContent = text; msg.hidden = !text;
}

// 屋根の形・折板の形のイラスト（線だけの簡単な絵）
const SHAPE_ICONS = {
  kirizuma: '<path d="M6 20 32 5l26 15"/><path d="M12 17v15h40V17"/>',
  yosemune: '<path d="M4 20 18 7h28l14 13z"/><path d="M10 20v12h44V20"/>',
  katanagare: '<path d="M6 18 58 6"/><path d="M10 17v15h44V8"/>',
};
const FOLD_ICONS = {
  kasane88: '<path d="M2 24h7l5-12h8l5 12h7l5-12h8l5 12h10"/>',
  kasane150: '<path d="M2 28h7l6-22h6l6 22h7l6-22h6l6 22h10"/>',
  haze: '<path d="M2 26h10V10h4v16h14V10h4v16h14V10h4v16h6"/>',
  other: '<text x="32" y="25" text-anchor="middle" font-size="20" stroke="none" fill="currentColor">？</text>',
};

/** イラスト付きのボタンを並べる（押したものが選ばれる） */
function pickGrid(items, current, icons, label, onPick) {
  const grid = document.createElement('div');
  grid.className = 'pick-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', label);
  for (const it of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick-chip';
    b.setAttribute('aria-pressed', it.key === current ? 'true' : 'false');
    b.innerHTML = `<svg viewBox="0 0 64 36" aria-hidden="true">${icons[it.key] || ''}</svg>`;
    const t = document.createElement('span');
    t.textContent = it.label;
    b.append(t);
    b.addEventListener('click', () => onPick(it.key));
    grid.append(b);
  }
  return grid;
}

function pickTitle(text) {
  const p = document.createElement('p');
  p.className = 'pick-title';
  p.textContent = text;
  return p;
}

function foldedFactorLabel(roof) {
  if (roof.foldedFactorManual) return '折板の係数（手入力）';
  return roof.foldedProfile && roof.foldedProfile !== 'other' ? '折板の係数（自動）' : '折板の係数';
}

function roofCard(roof) {
  const card = document.createElement('section');
  card.className = 'wall-card roof-card';
  card.dataset.roof = roof.id;
  const head = document.createElement('div');
  head.className = 'card-head';
  const title = document.createElement('h2');
  title.className = 'card-title';
  title.innerHTML = svg('<path d="M3 12 12 4l9 8"/><path d="M5 10v9h14v-9"/>');
  title.append(roof.label);
  const del = document.createElement('button');
  del.type = 'button'; del.className = 'mini-delete'; del.textContent = '削除';
  del.setAttribute('aria-label', `${roof.label}を削除`);
  del.addEventListener('click', () => {
    askDelete(`「${roof.label}」を削除しますか？`, 'この屋根面に入力した数値も消えます。元に戻せません。', () => {
      site = removeRoof(site, roof.id);
      buildRoofs(); renderResult(); saveNow();
      showToast(`「${roof.label}」を削除しました`);
    });
  });
  head.append(title, del);
  card.append(head);

  const k = (f) => `${roof.id}:${f}`;
  const flat = isFlatRoof(roof);
  const role = roofRole(roof);
  const names = roofFieldNames(roof);

  // 屋根の種類（種類で計算のしかたが変わる。陸屋根は防水として平場・立ち上がり・ドレンを数える）
  const kindBox = document.createElement('div');
  kindBox.className = 'measure';
  const kindRow = document.createElement('div');
  kindRow.className = 'measure-row';
  const kl = document.createElement('label');
  kl.textContent = '種類';
  const kindSelect = document.createElement('select');
  kindSelect.className = 'select-box roof-kind';
  kindSelect.setAttribute('aria-label', `${roof.label}の種類`);
  kindSelect.innerHTML = '<option value="">未選択</option>' + ROOF_KINDS.map((x) => `<option value="${x.key}">${x.label}</option>`).join('');
  kindSelect.value = roofKind(roof) || '';
  kindSelect.addEventListener('change', () => {
    site = setRoofKind(site, roof.id, kindSelect.value || null);
    buildRoofs(); renderResult(); saveSoon();
  });
  kindRow.append(kl, kindSelect);
  kindBox.append(kindRow);
  card.append(kindBox);

  // 大屋根の形（イラストで選ぶ。もう一度押すと外れる。面積の計算は変わらない）
  if (role === 'main' && !flat) {
    card.append(pickTitle('形'));
    card.append(pickGrid(ROOF_SHAPES, roof.shape, SHAPE_ICONS, `${roof.label}の形`, (key) => {
      const cur = roofList(site).find((r) => r.id === roof.id).shape;
      site = updateRoof(site, roof.id, { shape: cur === key ? null : key });
      buildRoofs(); renderResult(); saveSoon();
    }));
  }

  const widthLabel = role === 'main' ? '幅（軒先から軒先）' : names.width;
  const lengthLabel = role === 'main' ? '奥行（軒先から軒先）' : names.length;
  card.append(numberField(widthLabel, 'm', roof.width, (v) => { site = updateRoof(site, roof.id, { width: v }); }, k('width')));
  card.append(numberField(lengthLabel, 'm', roof.length, (v) => { site = updateRoof(site, roof.id, { length: v }); }, k('length')));

  const pitchBox = document.createElement('div');
  pitchBox.className = 'measure';
  pitchBox.dataset.roofField = k('pitch');
  const pitchRow = document.createElement('div');
  pitchRow.className = 'measure-row';
  const pl = document.createElement('label');
  pl.textContent = '勾配';
  const select = document.createElement('select');
  select.className = 'select-box';
  select.setAttribute('aria-label', `${roof.label}の勾配`);
  select.innerHTML = '<option value="">未入力</option>' + PITCHES.map((p) => `<option value="${p}">${pitchLabel(p)}</option>`).join('');
  select.value = roof.pitch == null ? '' : String(roof.pitch);
  select.addEventListener('change', () => {
    site = updateRoof(site, roof.id, { pitch: select.value === '' ? null : Number(select.value) });
    renderResult(); saveSoon();
  });
  pitchRow.append(pl, select);
  const pw = document.createElement('p');
  pw.className = 'field-warning'; pw.hidden = true;
  pitchBox.append(pitchRow, pw);
  if (!flat) card.append(pitchBox); // 陸屋根は勾配を聞かない

  // 折板：形をイラストで選ぶと係数が自動で入る（あとから書き換えられる）
  if (roofKind(roof) === 'folded') {
    card.append(pickTitle('折板の形'));
    card.append(pickGrid(FOLDED_PROFILES, roof.foldedProfile, FOLD_ICONS, `${roof.label}の折板の形`, (key) => {
      site = setFoldedProfile(site, roof.id, key);
      buildRoofs(); renderResult(); saveSoon();
    }));
    const ff = numberField(foldedFactorLabel(roof), '倍', roof.foldedFactor, (v) => { site = setFoldedFactor(site, roof.id, v); }, k('foldedFactor'));
    const hint = document.createElement('p');
    hint.className = 'field-hint';
    hint.textContent = '形を選ぶと自動で入ります。いつも使う値があれば書き換えてください。';
    ff.append(hint);
    card.append(ff);
  }

  const areaBox = document.createElement('div');
  areaBox.className = 'area-box';
  areaBox.innerHTML = `<span>${flat ? `${roof.label}の平場` : `${roof.label}の面積`}</span><strong data-roof-area></strong>`;
  const formula = document.createElement('p');
  formula.className = 'formula';
  formula.dataset.roofFormula = '';
  card.append(areaBox, formula);

  if (flat) {
    const box = document.createElement('div');
    box.className = 'bolt-box';
    const bt = document.createElement('p');
    bt.className = 'bolt-title';
    bt.textContent = '立ち上がり（周りの長さ × 立ち上がりの高さ）・ドレン';
    box.append(bt);
    box.append(numberField('周りの長さ', 'm', roof.perimeter, (v) => { site = updateRoof(site, roof.id, { perimeter: v }); }, k('perimeter')));
    box.append(numberField('立ち上がりの高さ', 'm', roof.upHeight, (v) => { site = updateRoof(site, roof.id, { upHeight: v }); }, k('upHeight')));
    const up = document.createElement('div');
    up.className = 'area-box';
    up.innerHTML = '<span>立ち上がり</span><strong data-upstand></strong>';
    const uf = document.createElement('p');
    uf.className = 'formula';
    uf.dataset.upstandFormula = '';
    box.append(up, uf);
    box.append(numberField('ドレンの数', '個', roof.drains, (v) => { site = updateRoof(site, roof.id, { drains: v }); }, k('drains')));
    card.append(box);
  }

  if (roof.folded) {
    const bolt = document.createElement('div');
    bolt.className = 'bolt-box';
    const bt = document.createElement('p');
    bt.className = 'bolt-title';
    bt.textContent = 'ボルトキャップ（1列の個数 × 列数）';
    bolt.append(bt);
    roof.boltRows.forEach((row, i) => {
      const line = document.createElement('div');
      line.className = 'bolt-row';
      const per = numberField(`${i + 1}行目 1列の個数`, '個', row.perRow, (v) => { site = updateBoltRow(site, roof.id, i, { perRow: v }); }, k(`per${i}`));
      const cols = numberField(`${i + 1}行目 列数`, '列', row.rows, (v) => { site = updateBoltRow(site, roof.id, i, { rows: v }); }, k(`rows${i}`));
      line.append(per, cols);
      const sub = document.createElement('p');
      sub.className = 'bolt-sub';
      sub.dataset.boltSub = String(i);
      line.append(sub);
      if (roof.boltRows.length > 1) {
        const rm = document.createElement('button');
        rm.type = 'button'; rm.className = 'mini-delete'; rm.textContent = `${i + 1}行目を消す`;
        rm.addEventListener('click', () => { site = removeBoltRow(site, roof.id, i); buildRoofs(); renderResult(); saveSoon(); });
        line.append(rm);
      }
      bolt.append(line);
    });
    const addRow = document.createElement('button');
    addRow.type = 'button'; addRow.className = 'add-button'; addRow.textContent = '＋ 計算行を追加';
    addRow.addEventListener('click', () => { site = addBoltRow(site, roof.id); buildRoofs(); renderResult(); saveSoon(); });
    bolt.append(addRow);
    bolt.append(numberField('手入力で追加（任意）', '個', roof.boltExtra, (v) => { site = updateRoof(site, roof.id, { boltExtra: v }); }, k('extra')));
    const total = document.createElement('div');
    total.className = 'area-box';
    total.innerHTML = '<span>ボルトキャップ</span><strong data-bolt-total></strong>';
    const bf = document.createElement('p');
    bf.className = 'formula';
    bf.dataset.boltFormula = '';
    bolt.append(total, bf);
    card.append(bolt);
  }
  // メモ（劣化の状態など、詳しいことを書く。入力のたびに自動保存）
  const noteLabel = document.createElement('label');
  noteLabel.className = 'roof-note-label';
  noteLabel.textContent = 'メモ';
  const note = document.createElement('textarea');
  note.className = 'memo-text roof-note';
  note.rows = 3;
  note.placeholder = '屋根の状態など、詳しいことを入力';
  note.setAttribute('aria-label', `${roof.label}のメモ`);
  note.value = roof.note || '';
  note.addEventListener('input', () => {
    site = updateRoof(site, roof.id, { note: note.value });
    saveSoon();
  });
  note.addEventListener('blur', () => flush());
  noteLabel.append(note);
  card.append(noteLabel);

  const msg = document.createElement('p');
  msg.className = 'missing-message';
  msg.dataset.roofMissing = '';
  msg.hidden = true;
  card.append(msg, photoRowEl('roof', `roof:${roof.id}`, true));
  return card;
}

function roofSectionTitle(text) {
  const h = document.createElement('h3');
  h.className = 'roof-section-title';
  h.textContent = text;
  return h;
}

function roofAddButton(text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'add-button roof-add';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function newRoofId() {
  return `roof-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
}

function afterRoofAdded(id) {
  buildRoofs(); renderResult(); saveNow();
  const card = roofListEl.querySelector(`[data-roof="${id}"]`);
  if (card) card.scrollIntoView({ block: 'start' });
}

/** 屋根の一覧を作り直す：大屋根（現場に1つ）→ 開いている面の下屋根 → その他の屋根面（前からあるもの） */
function buildRoofs() {
  const nodes = [roofSectionTitle('大屋根')];
  const main = mainRoof(site);
  if (main) nodes.push(roofCard(main));
  else nodes.push(roofAddButton('＋ 大屋根を入力', () => { const id = newRoofId(); site = addMainRoof(site, id); afterRoofAdded(id); }));

  const label = faceLabel(faceKey, site);
  const lowers = lowerRoofs(site, faceKey);
  nodes.push(roofSectionTitle(`${label}の下屋根`));
  nodes.push(...lowers.map(roofCard));
  nodes.push(roofAddButton(lowers.length ? `＋ ${label}の下屋根をもう1つ追加` : `＋ ${label}の下屋根を追加`, () => {
    const id = newRoofId();
    site = addLowerRoof(site, faceKey, label, id);
    afterRoofAdded(id);
  }));

  const others = otherRoofs(site);
  if (others.length) {
    nodes.push(roofSectionTitle('その他の屋根面'));
    nodes.push(...others.map(roofCard));
  }
  roofListEl.replaceChildren(...nodes);
  for (const key of Object.keys(roofInvalid)) roofInvalid[key] = false;
  renderPhotoRows();
}

/** 計算結果と警告だけ更新（入力欄は作り直さない） */
function updateRoofs() {
  for (const roof of roofList(site)) {
    const card = roofListEl.querySelector(`[data-roof="${roof.id}"]`);
    if (!card) continue;
    const a = roofArea(roof);
    const b = boltCaps(roof);
    const areaEl = card.querySelector('[data-roof-area]');
    areaEl.textContent = a.area == null ? '未算出' : `${a.area.toFixed(2)} ㎡`;
    areaEl.classList.toggle('not-calculated', a.area == null);
    const fp = flatRoofParts(roof);
    const hn = roofFieldNames(roof);
    const hint = fp ? `計算式：${hn.width} × ${hn.length}（平場）` : `計算式：${hn.width} × ${hn.length} × 勾配の係数${roof.kind === 'folded' ? ' × 折板の係数' : ''}`;
    card.querySelector('[data-roof-formula]').textContent = a.formula ? `計算式：${a.formula}` : hint;
    const nm = roofFieldNames(roof);
    const fieldOf = {
      [nm.width]: 'width', [nm.length]: 'length', 勾配: 'pitch', 折板の係数: 'foldedFactor',
      周りの長さ: 'perimeter', 立ち上がりの高さ: 'upHeight', ドレンの数: 'drains',
    };
    const ffLabel = card.querySelector(`[data-roof-field="${roof.id}:foldedFactor"] .measure-label`);
    if (ffLabel) ffLabel.textContent = foldedFactorLabel(roof);
    const missingFields = new Set([...a.missing, ...(fp ? fp.missing : [])].map((m) => fieldOf[m]));
    const upEl = card.querySelector('[data-upstand]');
    if (upEl && fp) {
      upEl.textContent = fp.upstand == null ? '未算出' : `${fp.upstand.toFixed(2)} ㎡`;
      upEl.classList.toggle('not-calculated', fp.upstand == null);
      card.querySelector('[data-upstand-formula]').textContent = fp.upstandFormula ? `計算式：${fp.upstandFormula}` : '計算式：周りの長さ × 立ち上がりの高さ';
    }
    card.querySelectorAll('[data-roof-field]').forEach((box) => {
      const key = box.dataset.roofField;
      const field = key.split(':')[1];
      let text = '';
      if (roofInvalid[key]) text = '⚠ 数字（個数・列数は整数）で入力してください';
      else if (missingFields.has(field)) text = '⚠ 未入力';
      else if (/^(per|rows)\d+$/.test(field)) {
        const i = Number(field.replace(/\D/g, ''));
        const row = roof.boltRows[i];
        if (row && row[field.startsWith('per') ? 'perRow' : 'rows'] == null) text = '⚠ 未入力';
      }
      const warn = box.querySelector('.field-warning');
      warn.textContent = text;
      warn.hidden = !text;
      box.classList.toggle('is-missing', !!text);
    });
    card.querySelectorAll('[data-bolt-sub]').forEach((el) => {
      const v = b.rows[Number(el.dataset.boltSub)];
      el.textContent = v == null ? '小計：未算出' : `小計：${v} 個`;
    });
    const bt = card.querySelector('[data-bolt-total]');
    if (bt) {
      bt.textContent = b.total == null ? '未算出' : `${b.total} 個`;
      bt.classList.toggle('not-calculated', b.total == null);
      card.querySelector('[data-bolt-formula]').textContent = b.formula ? `計算式：${b.formula}` : '';
    }
    const names = [...a.missing];
    if (b.missing) names.push('ボルトキャップの個数・列数');
    if (fp) names.push(...fp.missing);
    const msg = card.querySelector('[data-roof-missing]');
    msg.textContent = names.length ? `⚠ ${roof.label}の${names.join('・')}が未入力です。合計に含まれていません` : '';
    msg.hidden = !names.length;
  }
  // 部位タブの「屋根」に未入力の件数
  const roofTab = partTabsEl.querySelector('[data-part="roof"]');
  const n = roofsMissingCount(site);
  roofTab.textContent = '屋根';
  if (n) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = circled(n);
    roofTab.append(badge);
  }
}


// ===== 現調中のクイックメモ =====
const memoSheet = document.getElementById('memo-sheet');
const memoText = document.getElementById('memo-text');
const memoLater = document.getElementById('memo-later');
const memoPhotosEl = document.getElementById('memo-photos');
const memoListEl = document.getElementById('memo-list');
let memoId = null; // 入力欄で書いているメモ（まだ何も書いていなければ null）
const photoUrls = new Map();

function currentMemo() { return (site.memos || []).find((m) => m.id === memoId) || null; }
function newId(prefix) { return `${prefix}-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`; }

/** 書き始めたときに初めてメモを作る（開いて閉じただけでは空のメモを残さない） */
function ensureMemo() {
  if (!currentMemo()) {
    memoId = newId('memo');
    site = addMemo(site, createMemo({ id: memoId, faceKey, part, now: Date.now() }));
  }
  return memoId;
}

function whereLabel(m) {
  const f = (site.faces && faceList(site).some((x) => x.key === m.faceKey)) ? faceLabel(m.faceKey, site) : '';
  return [f, partLabel(m.part)].filter(Boolean).join('・');
}

function renderMemoBadge() {
  const tab = partTabsEl.querySelector('[data-part="memo"]');
  const n = pendingCount(site);
  tab.textContent = 'メモ';
  if (n) {
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = circled(n);
    badge.setAttribute('aria-label', `確認待ち${n}件`);
    tab.append(badge);
  }
}

async function photoUrl(id) {
  if (photoUrls.has(id)) return photoUrls.get(id);
  const p = await getPhoto(id);
  const url = p && p.blob ? URL.createObjectURL(p.blob) : '';
  photoUrls.set(id, url);
  return url;
}

function thumbs(ids, removable) {
  return ids.map((id) => {
    const wrap = document.createElement('div');
    wrap.className = 'memo-thumb';
    const img = document.createElement('img');
    img.alt = 'メモの写真';
    photoUrl(id).then((u) => { if (u) img.src = u; });
    wrap.append(img);
    if (removable) {
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'memo-thumb-remove'; x.textContent = '×';
      x.setAttribute('aria-label', 'この写真を外す');
      x.addEventListener('click', () => {
        askDelete('この写真を削除しますか？', 'メモに添付した写真が消えます。元に戻せません。', async () => {
          const m = currentMemo();
          if (!m) return;
          site = updateMemo(site, m.id, { photoIds: m.photoIds.filter((p) => p !== id) });
          await saveNow();
          deletePhotos([id]).catch(console.error);
          renderMemoEditor(); renderMemoList();
        });
      });
      wrap.append(x);
    }
    return wrap;
  });
}

function renderMemoEditor() {
  const m = currentMemo();
  document.getElementById('memo-where').textContent = m
    ? `${whereLabel(m)}（${memoTime(m.createdAt)}）のメモを編集中`
    : `新しいメモ：${faceLabel(faceKey, site)}・${partLabel(part)}`;
  if (document.activeElement !== memoText) memoText.value = m ? m.text : '';
  memoLater.setAttribute('aria-pressed', m && m.later ? 'true' : 'false');
  memoPhotosEl.replaceChildren(...thumbs(m ? m.photoIds : [], true));
}

function renderMemoList() {
  const list = sortedMemos(site).filter((m) => m.id !== memoId && !isEmptyMemo(m));
  document.getElementById('memo-list-title').textContent = list.length ? `これまでのメモ（${list.length}件）` : '';
  memoListEl.replaceChildren(...list.map((m) => {
    const item = document.createElement('div');
    item.className = 'memo-item';
    if (isPending(m)) item.classList.add('is-pending');
    const meta = document.createElement('p');
    meta.className = 'memo-meta';
    meta.textContent = `${whereLabel(m)}　${memoTime(m.createdAt)}`;
    const text = document.createElement('p');
    text.className = 'memo-body';
    text.textContent = m.text || '（写真のみ）';
    const ph = document.createElement('div');
    ph.className = 'memo-photos';
    ph.append(...thumbs(m.photoIds, false));
    const buttons = document.createElement('div');
    buttons.className = 'memo-item-buttons';
    if (m.later) {
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'none-toggle';
      done.textContent = m.done ? '確認済み ✓' : '確認済みにする';
      done.setAttribute('aria-pressed', m.done ? 'true' : 'false');
      done.addEventListener('click', () => {
        site = updateMemo(site, m.id, { done: !m.done });
        saveNow(); renderMemoList(); renderMemoBadge();
      });
      buttons.append(done);
    }
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'mini-edit'; edit.textContent = '編集';
    edit.addEventListener('click', () => { finishEditing(); memoId = m.id; renderMemoEditor(); renderMemoList(); memoText.focus(); });
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'mini-delete'; del.textContent = '削除';
    del.addEventListener('click', () => {
      askDelete('このメモを削除しますか？', '添付した写真も消えます。元に戻せません。', async () => {
        site = removeMemo(site, m.id);
        await saveNow();
        deletePhotos(m.photoIds).catch(console.error);
        renderMemoList(); renderMemoBadge();
        showToast('メモを削除しました');
      });
    });
    buttons.append(edit, del);
    item.append(meta, text);
    if (m.photoIds.length) item.append(ph);
    item.append(buttons);
    return item;
  }));
}

/** 書きかけのメモを確定する（空なら残さない） */
function finishEditing() {
  const m = currentMemo();
  if (m && isEmptyMemo(m)) site = removeMemo(site, m.id);
  memoId = null;
  saveNow();
}

function openMemoSheet(editId) {
  flush();
  memoId = editId && (site.memos || []).some((m) => m.id === editId) ? editId : null;
  renderMemoEditor();
  renderMemoList();
  memoSheet.hidden = false;
  if (!editId) memoText.focus();
}

function closeMemoSheet() {
  finishEditing();
  memoSheet.hidden = true;
  renderMemoBadge();
}

memoText.addEventListener('input', () => {
  ensureMemo();
  site = updateMemo(site, memoId, { text: memoText.value });
  saveSoon();
});
memoText.addEventListener('blur', flush);
memoLater.addEventListener('click', () => {
  ensureMemo();
  const m = currentMemo();
  site = updateMemo(site, m.id, { later: !m.later, done: false });
  saveSoon(); renderMemoEditor(); renderMemoBadge();
});
document.getElementById('memo-photo-input').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  ensureMemo();
  const ids = [];
  try {
    for (const file of files) {
      const id = newId('photo');
      await putPhoto({ id, siteId: site.id, memoId, face: faceKey, blob: file, createdAt: Date.now() });
      ids.push(id);
    }
  } catch (err) {
    console.error(err);
    showToast('写真を保存できませんでした');
  }
  const m = currentMemo();
  site = updateMemo(site, m.id, { photoIds: [...m.photoIds, ...ids] });
  saveNow(); renderMemoEditor();
});
document.getElementById('memo-sheet-close').addEventListener('click', closeMemoSheet);
memoSheet.addEventListener('click', (e) => { if (e.target === memoSheet) closeMemoSheet(); });

// ===== 写真（面・項目ごと） =====
// 写真は記録・確認用。写真の上に描く・囲む操作は作らない。追加しても数量は変えない。
let allPhotos = [];
const urlCache = new Map();
function photoSrc(p, full) {
  const key = `${p.id}:${full ? 'f' : 't'}`;
  if (!urlCache.has(key)) {
    const blob = full ? p.blob : (p.thumb || p.blob);
    urlCache.set(key, blob ? URL.createObjectURL(blob) : '');
  }
  return urlCache.get(key);
}
function forgetUrls(id) {
  for (const k of [`${id}:f`, `${id}:t`]) { if (urlCache.get(k)) URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
}

/** 項目の写真欄（あとから中身を入れる入れ物）。anyFace：面を問わない（屋根） */
function photoRowEl(cat, item, anyFace = false) {
  const el = document.createElement('div');
  el.className = 'photo-row';
  el.dataset.cat = cat;
  el.dataset.item = item;
  if (anyFace) el.dataset.anyFace = '1';
  return el;
}

function rowQuery(el) {
  return { category: el.dataset.cat, item: el.dataset.item, face: el.dataset.anyFace ? null : faceKey };
}

function renderPhotoRows() {
  document.querySelectorAll('.photo-row').forEach((el) => {
    const q = rowQuery(el);
    const list = photosFor(allPhotos, q);
    const nodes = [];
    const label = document.createElement('span');
    label.className = 'photo-row-label';
    label.textContent = list.length ? `写真 ${list.length}枚` : '写真なし';
    if (el.dataset.label) { const n = document.createElement('small'); n.textContent = el.dataset.label; label.prepend(n); }
    nodes.push(label);
    const strip = document.createElement('div');
    strip.className = 'photo-strip';
    const MAX = 3;
    list.slice(0, MAX).forEach((p, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'photo-thumb';
      b.setAttribute('aria-label', `${photoTitle(site, p)}の写真 ${i + 1}枚目を見る`);
      const img = document.createElement('img');
      img.src = photoSrc(p);
      img.alt = '';
      b.append(img);
      if (i === MAX - 1 && list.length > MAX) {
        const more = document.createElement('span');
        more.className = 'photo-more';
        more.textContent = `＋${list.length - MAX}`;
        b.append(more);
      }
      b.addEventListener('click', () => openViewer(q, i));
      strip.append(b);
    });
    nodes.push(strip);
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'photo-add-chip';
    add.textContent = '＋写真を追加';
    add.addEventListener('click', () => openPhotoSheet({ category: q.category, item: q.item, face: q.face }));
    nodes.push(add);
    el.replaceChildren(...nodes);
  });
  renderFacePhoto();
}

function renderFacePhoto() {
  const list = photosFor(allPhotos, { category: 'wall', item: 'overview', face: faceKey });
  const view = document.getElementById('face-photo-view');
  document.getElementById('face-photo-empty').hidden = list.length > 0;
  view.hidden = !list.length;
  if (list.length) {
    document.getElementById('face-photo-img').src = photoSrc(list[list.length - 1]);
    document.getElementById('face-photo-count').textContent = `全景 ${list.length}枚`;
  }
}
document.getElementById('face-photo-view').addEventListener('click', () => {
  const q = { category: 'wall', item: 'overview', face: faceKey };
  openViewer(q, photosFor(allPhotos, q).length - 1);
});
document.querySelector('.face-photo-add').addEventListener('click', () => openPhotoSheet({ category: 'wall', item: 'overview', face: faceKey }));


// ----- 写真の追加画面 -----
const photoSheet = document.getElementById('photo-sheet');
const photoItemSelect = document.getElementById('photo-item');
let dest = { category: 'wall', face: null, item: 'overview' };
let movingId = null; // 保存先を変える写真（追加のときは null）

function chip(label, pressed, onClick) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip'; b.textContent = label;
  b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  b.addEventListener('click', onClick);
  return b;
}

function renderPhotoSheet() {
  document.getElementById('photo-cats').replaceChildren(...PHOTO_CATEGORIES.map((c) => chip(c.label, c.key === dest.category, () => {
    dest = { ...dest, category: c.key, item: photoItems(site, c.key)[0].key };
    renderPhotoSheet();
  })));
  const faces = [...faceList(site).map((f) => ({ key: f.key, label: f.label })), { key: null, label: '未指定' }];
  document.getElementById('photo-faces').replaceChildren(...faces.map((f) => chip(f.label, (dest.face || null) === f.key, () => {
    dest = { ...dest, face: f.key };
    renderPhotoSheet();
  })));
  const items = photoItems(site, dest.category);
  if (!items.some((i) => i.key === dest.item)) dest = { ...dest, item: items[0].key };
  photoItemSelect.innerHTML = '';
  for (const i of items) {
    const o = document.createElement('option');
    o.value = i.key; o.textContent = i.label;
    photoItemSelect.append(o);
  }
  photoItemSelect.value = dest.item;
  document.getElementById('photo-dest').textContent = destinationLabel(site, dest);
}
photoItemSelect.addEventListener('change', () => { dest = { ...dest, item: photoItemSelect.value }; renderPhotoSheet(); });

function openPhotoSheet(initial, moveId = null) {
  flush();
  dest = { category: initial.category, item: initial.item, face: initial.face || null };
  movingId = moveId;
  document.getElementById('photo-sheet-title').textContent = moveId ? '保存先の変更' : '写真の追加';
  document.getElementById('photo-dest-note').textContent = moveId ? 'この写真の保存先を上記の項目に変えます。' : '撮影した写真を上記の項目に登録します。';
  document.getElementById('photo-add-buttons').hidden = !!moveId;
  document.getElementById('photo-move').hidden = !moveId;
  renderPhotoSheet();
  photoSheet.hidden = false;
}
function closePhotoSheet() { photoSheet.hidden = true; movingId = null; }
document.getElementById('photo-sheet-close').addEventListener('click', closePhotoSheet);
photoSheet.addEventListener('click', (e) => { if (e.target === photoSheet) closePhotoSheet(); });

async function savePhotos(files) {
  if (!files.length) return;
  const target = { ...dest };
  closePhotoSheet();
  showToast('写真を保存しています…');
  let saved = 0;
  for (const file of files) {
    try {
      const photo = {
        id: `photo-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`,
        siteId: site.id, category: target.category, face: target.face, item: target.item,
        blob: file, thumb: await makeThumb(file), name: file.name || '', createdAt: Date.now(),
      };
      await putPhoto(photo);
      allPhotos.push(photo);
      saved += 1;
    } catch (err) {
      console.error(err);
    }
  }
  renderPhotoRows();
  if (!saved) { showToast('写真を保存できませんでした'); return; }
  showToast(`${photoTitle(site, target)}に写真を${saved}枚保存しました`);
  // 撮影した項目の欄に戻る
  const rowEl = [...document.querySelectorAll('.photo-row')].find((el) => {
    const q = rowQuery(el);
    return q.category === target.category && q.item === target.item && (q.face === null || q.face === target.face);
  });
  if (rowEl && rowEl.offsetParent) rowEl.scrollIntoView({ block: 'center' });
  else if (target.category === 'wall' && target.item === 'overview') window.scrollTo({ top: 0 });
}
for (const id of ['photo-camera', 'photo-library']) {
  document.getElementById(id).addEventListener('change', (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    savePhotos(files);
  });
}

document.getElementById('photo-move').addEventListener('click', async () => {
  const p = allPhotos.find((x) => x.id === movingId);
  if (!p) { closePhotoSheet(); return; }
  const moved = moveDestination(p, dest);
  try {
    await putPhoto(moved);
  } catch (err) {
    console.error(err);
    showToast('保存先を変更できませんでした');
    return;
  }
  allPhotos = allPhotos.map((x) => (x.id === moved.id ? moved : x));
  closePhotoSheet();
  renderPhotoRows();
  showToast(`保存先を「${destinationLabel(site, moved)}」に変更しました`);
  refreshViewer();
});

// ----- 写真の表示画面 -----
const viewer = document.getElementById('viewer');
const viewerInfo = document.getElementById('viewer-info');
let viewerQuery = null;
let viewerIndex = 0;
function viewerList() { return viewerQuery ? photosFor(allPhotos, viewerQuery) : []; }

function openViewer(q, index) {
  viewerQuery = q;
  viewerIndex = Math.max(0, index);
  viewerInfo.hidden = true;
  document.getElementById('viewer-detail').setAttribute('aria-pressed', 'false');
  viewer.hidden = false;
  document.body.classList.add('no-scroll');
  renderViewer();
}
function closeViewer() {
  viewer.hidden = true;
  viewerQuery = null;
  document.body.classList.remove('no-scroll');
}
function refreshViewer() {
  if (viewer.hidden) return;
  const list = viewerList();
  if (!list.length) { closeViewer(); return; }
  viewerIndex = Math.min(viewerIndex, list.length - 1);
  renderViewer();
}
function renderViewer() {
  const list = viewerList();
  const p = list[viewerIndex];
  if (!p) { closeViewer(); return; }
  document.getElementById('viewer-title').textContent = photoTitle(site, p);
  document.getElementById('viewer-count').textContent = `${viewerIndex + 1} / ${list.length}`;
  const img = document.getElementById('viewer-img');
  img.src = photoSrc(p, true);
  img.alt = `${photoTitle(site, p)}の写真`;
  document.getElementById('viewer-prev').hidden = viewerIndex === 0;
  document.getElementById('viewer-next').hidden = viewerIndex >= list.length - 1;
  const rows = [['保存先', destinationLabel(site, p)], ['追加した日時', photoTime(p.createdAt)]];
  if (p.name) rows.push(['ファイル名', p.name]);
  viewerInfo.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    return [dt, dd];
  }));
}
function step(dir) {
  const n = viewerList().length;
  const i = viewerIndex + dir;
  if (i < 0 || i >= n) return;
  viewerIndex = i;
  renderViewer();
}
document.getElementById('viewer-close').addEventListener('click', closeViewer);
document.getElementById('viewer-prev').addEventListener('click', () => step(-1));
document.getElementById('viewer-next').addEventListener('click', () => step(1));
let touchX = null;
const stage = document.getElementById('viewer-stage');
stage.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
stage.addEventListener('touchend', (e) => {
  if (touchX == null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
});
document.getElementById('viewer-detail').addEventListener('click', (e) => {
  viewerInfo.hidden = !viewerInfo.hidden;
  e.currentTarget.setAttribute('aria-pressed', viewerInfo.hidden ? 'false' : 'true');
});
document.getElementById('viewer-edit').addEventListener('click', () => {
  const p = viewerList()[viewerIndex];
  if (p) openPhotoSheet({ category: p.category, item: p.item, face: p.face }, p.id);
});
document.getElementById('viewer-delete').addEventListener('click', () => {
  const p = viewerList()[viewerIndex];
  if (!p) return;
  askDelete('この写真を削除しますか？', `${photoTitle(site, p)}の写真が消えます。元に戻せません。数量は変わりません。`, async () => {
    try {
      await deletePhotos([p.id]);
    } catch (err) {
      console.error(err);
      showToast('削除できませんでした');
      return;
    }
    allPhotos = allPhotos.filter((x) => x.id !== p.id);
    forgetUrls(p.id);
    if (site.coverPhotoId === p.id) { site = { ...site, coverPhotoId: null }; saveNow(); }
    renderPhotoRows();
    refreshViewer();
    showToast('写真を削除しました');
  });
});

// ===== 削除の確認 =====
const confirmSheet = document.getElementById('confirm-sheet');
let confirmAction = null;
function askDelete(title, text, action) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-text').textContent = text;
  confirmAction = action;
  confirmSheet.hidden = false;
  document.getElementById('confirm-cancel').focus();
}
function closeConfirm() { confirmSheet.hidden = true; confirmAction = null; }
document.getElementById('confirm-cancel').addEventListener('click', closeConfirm);
confirmSheet.addEventListener('click', (e) => { if (e.target === confirmSheet) closeConfirm(); });
document.getElementById('confirm-ok').addEventListener('click', () => {
  const action = confirmAction;
  closeConfirm();
  if (action) action();
});

document.getElementById('delete-window-button').addEventListener('click', () => {
  const w = (site.windows || []).find((x) => x.id === editingId);
  if (!w) return;
  askDelete(`「${w.name}」を削除しますか？`, 'すべての面に入れたこの窓の数も消えます。元に戻せません。', () => {
    site = removeWindow(site, w.id);
    closeWindowSheet();
    renderResult();
    saveNow();
    showToast(`「${w.name}」を削除しました`);
  });
});

// ===== 面の追加・削除 =====
const faceSheet = document.getElementById('face-sheet');
const faceNameInput = document.getElementById('face-name');
const faceError = document.getElementById('face-error');
function closeFaceSheet() { faceSheet.hidden = true; }
document.getElementById('add-face-button').addEventListener('click', () => {
  faceNameInput.value = '';
  faceError.hidden = true;
  faceSheet.hidden = false;
  faceNameInput.focus();
});
document.getElementById('face-sheet-close').addEventListener('click', closeFaceSheet);
faceSheet.addEventListener('click', (e) => { if (e.target === faceSheet) closeFaceSheet(); });
document.getElementById('face-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const error = faceNameError(site, faceNameInput.value);
  if (error) { faceError.textContent = `⚠ ${error}`; faceError.hidden = false; return; }
  const key = `face-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`;
  const label = faceNameInput.value.trim();
  site = addFace(site, label, key);
  closeFaceSheet();
  saveNow();
  selectFace(key);
  showToast(`「${label}」を追加しました`);
});

document.getElementById('delete-face-button').addEventListener('click', () => {
  const key = faceKey;
  const label = faceLabel(key, site);
  askDelete(`「${label}」を削除しますか？`, 'この面に入力した数値も消えます。元に戻せません。', () => {
    site = removeFace(site, key);
    saveNow();
    selectFace('front');
    showToast(`「${label}」を削除しました`);
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!confirmSheet.hidden) closeConfirm();
  else if (!reviewSheet.hidden) closeReview();
  else if (!photoSheet.hidden) closePhotoSheet();
  else if (!viewer.hidden) closeViewer();
  else if (!memoSheet.hidden) closeMemoSheet();
  else if (!faceSheet.hidden) closeFaceSheet();
  else if (!otherSheet.hidden) closeOtherSheet();
});

async function init() {
  try { site = siteId ? await getSite(siteId) : null; } catch (err) { console.error(err); }
  if (!site) {
    showToast('現場が見つかりません。一覧へ戻ります');
    setTimeout(() => { location.replace('list.html'); }, 1500);
    return;
  }
  if (!faceList(site).some((f) => f.key === faceKey)) faceKey = 'front';
  backButton.href = `site.html?id=${encodeURIComponent(siteId)}`;
  siteNameEl.textContent = displayName(site);
  document.title = `面の入力｜${displayName(site)}`;
  renderInputs();
  renderGutterInputs();
  buildOthers();
  buildSealing();
  buildRepairs();
  buildScaffold();
  buildWaterproof();
  buildRoofs();
  renderResult();
  renderPart();
  rememberPosition();
  mainEl.hidden = false;
  if (params.has('memo')) { openMemoSheet(params.get('memo')); updateUrl(); }
  try { allPhotos = await getSitePhotos(site.id); } catch (err) { console.error(err); }
  renderPhotoRows();
  // 現場詳細の「要確認」から来たときは、その欄へ移動
  const focus = params.get('focus');
  if (focus) {
    const sel = focus.startsWith('roof:') ? `[data-roof="${focus.slice(5)}"]` : ANCHORS[focus];
    const el = sel && document.querySelector(sel);
    if (el) el.scrollIntoView({ block: focus === 'wall' || focus.startsWith('roof:') ? 'start' : 'center' });
    updateUrl();
  }
}

init();
