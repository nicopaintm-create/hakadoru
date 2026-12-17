// 現場一覧画面
import { getAllSites, putSite, getListPhoto, getSetting, putSetting } from './db.js';
import {
  createSiteRecord, sortSites, filterSites, displayName, formatSurveyDate, SORT_ORDERS, DEFAULT_SORT_ORDER,
  filterByMonth, surveyYears, monthFilterLabel, normalizeListFilter,
} from './sites.js';
import { starButton } from './star.js';
import { needsCheck } from './faces.js';

const listEl = document.getElementById('site-list');
const searchInput = document.getElementById('search-input');
const newSiteButton = document.getElementById('new-site-button');
const toastEl = document.getElementById('toast');

let allSites = [];
let sortOrder = DEFAULT_SORT_ORDER;
const sortButtons = [...document.querySelectorAll('.sort-toggle button')];
let objectUrls = [];
let monthFilter = { year: null, month: null }; // 現調年月の条件（指定なしは null）

const ICONS = {
  calendar: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  chevron: '<svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  house: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></svg>',
};

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function nameNode(site) {
  const h = el('h2', 'site-name', displayName(site));
  if (!site.name || !site.name.trim()) h.classList.add('unnamed');
  return h;
}

function dateNode(site) {
  const p = el('p', 'date-line');
  p.innerHTML = ICONS.calendar;
  p.append(el('span', 'date-text', `現調日 ${formatSurveyDate(site.surveyDate)}`));
  if (needsCheck(site)) p.append(el('span', 'check-badge', '要確認'));
  return p;
}

function noPhotoNode() {
  const div = el('div', 'no-photo');
  div.innerHTML = ICONS.house;
  div.append(el('span', '', '写真なし'));
  return div;
}

async function photoNode(site) {
  const photo = await getListPhoto(site);
  if (!photo || !photo.blob) return noPhotoNode();
  const url = URL.createObjectURL(photo.blob);
  objectUrls.push(url);
  const img = el('img', 'photo');
  img.src = url;
  img.alt = '';
  return img;
}

/** 1件分の行：星・写真・住所・現場名（大きく）・現調日。星と行は別々に押せる */
async function rowCard(site) {
  const item = el('div', 'site-item');
  const card = el('button', 'site-card site-row');
  card.type = 'button';
  card.dataset.siteId = site.id;
  card.setAttribute('aria-label', `${displayName(site)}　現調日 ${formatSurveyDate(site.surveyDate)}${needsCheck(site) ? '　要確認' : ''}`);
  const thumb = el('div', 'thumb');
  thumb.append(await photoNode(site));
  const info = el('div', 'row-info');
  if (site.address && site.address.trim()) info.append(el('p', 'row-address', site.address.trim()));
  info.append(nameNode(site), dateNode(site));
  card.append(thumb, info);
  card.insertAdjacentHTML('beforeend', ICONS.chevron);
  item.append(starButton(site, () => render()), card);
  return item;
}

let renderSeq = 0;

async function render() {
  const seq = ++renderSeq;
  const query = searchInput.value;
  const sites = filterByMonth(filterSites(sortSites(allSites, sortOrder), query), monthFilter);
  renderFilterStatus(sites.length);

  const nodes = [];
  if (allSites.length === 0) {
    const empty = el('p', 'empty');
    empty.append('現場はまだありません', document.createElement('br'), '「＋ 新しい現場」から始めましょう');
    nodes.push(empty);
  } else if (sites.length === 0) {
    const empty = el('div', 'empty');
    empty.append(el('p', null, '条件に合う現場はありません'));
    const clear = el('button', 'secondary-button empty-clear', '条件をクリア');
    clear.type = 'button';
    clear.addEventListener('click', clearAllFilters);
    empty.append(clear);
    nodes.push(empty);
  } else {
    for (let i = 0; i < sites.length; i++) {
      nodes.push(await rowCard(sites[i]));
    }
  }

  if (seq !== renderSeq) return; // 入力中に新しい描画が始まった場合は古い結果を捨てる
  objectUrls.forEach((u) => URL.revokeObjectURL(u));
  objectUrls = [];
  listEl.replaceChildren(...nodes);
}

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

/**
 * 新しい現場を作ったあとの撮影への入口。
 * カメラ機能を作るときに、ここから撮影画面へ進める（今回は何もしない）。
 */
function startCapture(siteId) { // eslint-disable-line no-unused-vars
}

async function createNewSite() {
  newSiteButton.disabled = true;
  try {
    const site = createSiteRecord(new Date(), newId());
    await putSite(site);
    allSites.push(site);
    // 作った現場が検索で隠れないようにする
    searchInput.value = '';
    monthFilter = { year: null, month: null };
    saveFilter();
    await render();
    window.scrollTo({ top: 0 });
    showToast('新しい現場を作成しました');
    startCapture(site.id);
  } catch (err) {
    console.error(err);
    showToast('現場を作成できませんでした。もう一度お試しください');
  } finally {
    newSiteButton.disabled = false;
  }
}

listEl.addEventListener('click', (e) => {
  const card = e.target.closest('.site-card');
  if (!card) return;
  sessionStorage.setItem('hakadoru.siteBack', 'list.html'); // 現場詳細の「＜」で一覧へ戻る
  location.href = `site.html?id=${encodeURIComponent(card.dataset.siteId)}`;
});

// ----- 検索条件（文字・現調年月）。開き直しても残す -----
const filterStatus = document.getElementById('filter-status');
const monthChip = document.getElementById('month-chip');
const filterCount = document.getElementById('filter-count');
const monthSheet = document.getElementById('month-sheet');
const yearSelect = document.getElementById('year-select');
const monthSelect = document.getElementById('month-select');

function renderFilterStatus(count) {
  const label = monthFilterLabel(monthFilter);
  const filtering = !!label || !!searchInput.value.trim();
  filterStatus.hidden = !filtering || allSites.length === 0;
  monthChip.hidden = !label;
  monthChip.textContent = label ? `${label} ✕` : '';
  monthChip.setAttribute('aria-label', `現調年月「${label}」の条件を外す`);
  filterCount.textContent = `絞り込み中：${count}件`;
}

let saveTimer = null;
function saveFilter() {
  clearTimeout(saveTimer);
  saveTimer = null;
  putSetting('listFilter', { q: searchInput.value, ...monthFilter }).catch((err) => console.error(err));
}
function saveFilterSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveFilter, 400);
}
window.addEventListener('pagehide', () => { if (saveTimer) saveFilter(); });

function clearAllFilters() {
  searchInput.value = '';
  monthFilter = { year: null, month: null };
  saveFilter();
  render();
}

function option(value, label) {
  const o = el('option', null, label);
  o.value = value;
  return o;
}
function openMonthSheet() {
  const years = surveyYears(allSites);
  if (monthFilter.year && !years.includes(monthFilter.year)) years.push(monthFilter.year);
  yearSelect.replaceChildren(option('', '指定なし'), ...years.map((y) => option(String(y), `${y}年`)));
  monthSelect.replaceChildren(option('', '指定なし'), ...Array.from({ length: 12 }, (_, i) => option(String(i + 1), `${i + 1}月`)));
  yearSelect.value = monthFilter.year ? String(monthFilter.year) : '';
  monthSelect.value = monthFilter.month ? String(monthFilter.month) : '';
  monthSheet.hidden = false;
}
function closeMonthSheet() { monthSheet.hidden = true; }

document.getElementById('month-button').addEventListener('click', openMonthSheet);
document.getElementById('month-sheet-close').addEventListener('click', closeMonthSheet);
monthSheet.addEventListener('click', (e) => { if (e.target === monthSheet) closeMonthSheet(); });
document.getElementById('month-apply').addEventListener('click', () => {
  monthFilter = { year: yearSelect.value ? Number(yearSelect.value) : null, month: monthSelect.value ? Number(monthSelect.value) : null };
  closeMonthSheet();
  saveFilter();
  render();
});
document.getElementById('month-clear').addEventListener('click', () => {
  monthFilter = { year: null, month: null };
  closeMonthSheet();
  saveFilter();
  render();
});
monthChip.addEventListener('click', () => {
  monthFilter = { year: null, month: null };
  saveFilter();
  render();
});

searchInput.addEventListener('input', () => { render(); saveFilterSoon(); });

function paintSort() {
  for (const b of sortButtons) b.setAttribute('aria-pressed', b.dataset.order === sortOrder ? 'true' : 'false');
}
for (const b of sortButtons) {
  b.addEventListener('click', () => {
    if (sortOrder === b.dataset.order) return;
    sortOrder = b.dataset.order;
    paintSort();
    render();
    putSetting('sortOrder', sortOrder).catch((err) => console.error(err)); // 開き直しても残す
  });
}
newSiteButton.addEventListener('click', createNewSite);

const params = new URLSearchParams(location.search);
let firstLoad = true;

async function init() {
  // 前回の検索条件を戻す。トップの検索欄から来たときは、文字だけその言葉に入れ替える（年月は残す）
  if (firstLoad) {
    try {
      const saved = normalizeListFilter(await getSetting('listFilter', null));
      searchInput.value = saved.q;
      monthFilter = { year: saved.year, month: saved.month };
    } catch (err) {
      console.error(err);
    }
    if (params.has('q')) {
      searchInput.value = params.get('q') || '';
      saveFilter();
    }
  }
  try {
    const saved = await getSetting('sortOrder', DEFAULT_SORT_ORDER);
    sortOrder = SORT_ORDERS.includes(saved) ? saved : DEFAULT_SORT_ORDER;
  } catch (err) {
    console.error(err);
  }
  paintSort();
  try {
    allSites = await getAllSites();
  } catch (err) {
    console.error(err);
    showToast('保存データを読み込めませんでした');
    allSites = [];
  }
  await render();
  // トップの「現調年月で探す」から来たときは、選ぶ画面を開いておく
  if (firstLoad && params.get('ym') === '1') openMonthSheet();
  firstLoad = false;
}

init();

// 詳細画面から戻ったとき（ブラウザが前の画面を覚えていた場合も）、最新の内容を読み直す
window.addEventListener('pageshow', (e) => { if (e.persisted) init(); });
