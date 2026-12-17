// トップページ：新しい現調を始める・全現場・検索・現場一覧（抜粋）
import { getAllSites, getSite, putSite, getSetting, putSetting, putPhoto } from './db.js';
import { createSiteRecord, sortSites, displayName, formatSurveyDate, SORT_ORDERS, DEFAULT_SORT_ORDER } from './sites.js';
import { starButton } from './star.js';
import { resumeCard } from './resume.js';
import { PHOTO_CATEGORIES, photoItems, destinationLabel, photoTitle } from './photos.js';
import { faceList, needsCheck } from './faces.js';
import { makeThumb } from './thumb.js';
import { defaultPhotoSiteId, QUICK_PHOTO_DEST } from './quickphoto.js';

const RECENT_COUNT = 3; // トップに出す現場の数

const recentEl = document.getElementById('recent-list');
const startButton = document.getElementById('start-button');
const companyEl = document.getElementById('company-name');
const toastEl = document.getElementById('toast');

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

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

function openSite(id) {
  sessionStorage.setItem('hakadoru.siteBack', 'index.html'); // 現場詳細の「＜」でトップへ戻る
  location.href = `site.html?id=${encodeURIComponent(id)}`;
}

/** 1行分：星・現場名・住所・現調日（写真は出さない）。星と行は別々に押せる */
function recentRow(site) {
  const item = el('div', 'site-item home-item');
  const row = el('button', 'home-row');
  row.type = 'button';
  row.dataset.siteId = site.id;
  const info = el('div', 'row-info');
  const name = el('p', 'home-row-name', displayName(site));
  if (!site.name || !site.name.trim()) name.classList.add('unnamed');
  const parts = [];
  if (site.address && site.address.trim()) parts.push(site.address.trim());
  parts.push(`現調日 ${formatSurveyDate(site.surveyDate)}`);
  const sub = el('p', 'home-row-sub', parts.join(' ／ '));
  if (needsCheck(site)) sub.append(el('span', 'check-badge', '要確認'));
  info.append(name, sub);
  row.append(info);
  row.insertAdjacentHTML('beforeend', '<svg class="icon chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>');
  item.append(starButton(site, () => renderRecent()), row);
  return item;
}

async function renderRecent() {
  let sites = [];
  try {
    const saved = await getSetting('sortOrder', DEFAULT_SORT_ORDER);
    const order = SORT_ORDERS.includes(saved) ? saved : DEFAULT_SORT_ORDER;
    sites = sortSites(await getAllSites(), order).slice(0, RECENT_COUNT);
  } catch (err) {
    console.error(err);
    showToast('保存データを読み込めませんでした');
  }
  if (!sites.length) {
    const empty = el('p', 'empty');
    empty.append('現場はまだありません', document.createElement('br'), '「新しい現調を始める」から始めましょう');
    recentEl.replaceChildren(empty);
    return;
  }
  recentEl.replaceChildren(...sites.map(recentRow));
}

async function renderCompany() {
  try {
    const name = (await getSetting('companyName', '')) || '';
    companyEl.textContent = name;
    companyEl.hidden = !name;
  } catch (err) {
    console.error(err);
  }
}

recentEl.addEventListener('click', (e) => {
  const row = e.target.closest('.home-row');
  if (row) openSite(row.dataset.siteId);
});

startButton.addEventListener('click', async () => {
  startButton.disabled = true;
  try {
    const site = createSiteRecord(new Date(), newId());
    await putSite(site);
    openSite(site.id);
  } catch (err) {
    console.error(err);
    showToast('現場を作成できませんでした。もう一度お試しください');
    startButton.disabled = false;
  }
});

const resumeEl = document.getElementById('resume-card');

/** 前回の現調を再開：記録があり、その現場に未入力が残っているときだけ出す */
async function renderResume() {
  let card = null;
  try {
    const pos = await getSetting('resume', null);
    if (pos && pos.siteId) card = resumeCard(await getSite(pos.siteId), pos);
  } catch (err) {
    console.error(err);
  }
  resumeEl.hidden = !card;
  if (!card) return;
  resumeEl.href = card.href;
  document.getElementById('resume-where').textContent = `${card.title}（${card.where}）`;
  document.getElementById('resume-meta').textContent = card.meta;
}

// 再開から入った現場は、現場詳細の「＜」でトップへ戻る
resumeEl.addEventListener('click', () => { sessionStorage.setItem('hakadoru.siteBack', 'index.html'); });

// ----- 写真を追加 -----
const photoSheet = document.getElementById('photo-sheet');
const photoSiteSelect = document.getElementById('photo-site');
const photoItemSelect = document.getElementById('photo-item');
const photoSteps = document.getElementById('photo-dest-steps');
let photoSites = [];
let photoSite = null;
let dest = { ...QUICK_PHOTO_DEST };

function chip(label, pressed, onClick) {
  const b = el('button', 'chip', label);
  b.type = 'button';
  b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  b.addEventListener('click', onClick);
  return b;
}

function renderPhotoSheet() {
  photoSiteSelect.replaceChildren();
  if (!photoSites.length) {
    const o = el('option', null, '現場がありません');
    o.value = '';
    photoSiteSelect.append(o);
  }
  for (const s of photoSites) {
    const o = el('option', null, displayName(s));
    o.value = s.id;
    photoSiteSelect.append(o);
  }
  photoSiteSelect.value = photoSite ? photoSite.id : '';
  photoSiteSelect.disabled = !photoSites.length;
  photoSteps.hidden = !photoSite;
  if (!photoSite) return;

  const site = photoSite;
  document.getElementById('photo-cats').replaceChildren(...PHOTO_CATEGORIES.map((c) => chip(c.label, c.key === dest.category, () => {
    dest = { ...dest, category: c.key, item: photoItems(site, c.key)[0].key };
    renderPhotoSheet();
  })));
  const faces = [...faceList(site).map((f) => ({ key: f.key, label: f.label })), { key: null, label: '未指定' }];
  if (dest.face && !faces.some((f) => f.key === dest.face)) dest = { ...dest, face: null };
  document.getElementById('photo-faces').replaceChildren(...faces.map((f) => chip(f.label, (dest.face || null) === f.key, () => {
    dest = { ...dest, face: f.key };
    renderPhotoSheet();
  })));
  const items = photoItems(site, dest.category);
  if (!items.some((i) => i.key === dest.item)) dest = { ...dest, item: items[0].key };
  photoItemSelect.replaceChildren(...items.map((i) => { const o = el('option', null, i.label); o.value = i.key; return o; }));
  photoItemSelect.value = dest.item;
  document.getElementById('photo-dest').textContent = `${displayName(site)}：${destinationLabel(site, dest)}`;
}

photoItemSelect.addEventListener('change', () => { dest = { ...dest, item: photoItemSelect.value }; renderPhotoSheet(); });
photoSiteSelect.addEventListener('change', () => {
  photoSite = photoSites.find((s) => s.id === photoSiteSelect.value) || null;
  dest = { ...QUICK_PHOTO_DEST }; // 面や項目は現場ごとに違うので、現場を変えたら保存先は最初に戻す
  renderPhotoSheet();
});

async function openPhotoSheet() {
  try {
    const saved = await getSetting('sortOrder', DEFAULT_SORT_ORDER);
    const order = SORT_ORDERS.includes(saved) ? saved : DEFAULT_SORT_ORDER;
    photoSites = sortSites(await getAllSites(), order);
    const pos = await getSetting('resume', null);
    const id = defaultPhotoSiteId(photoSites, { photoSiteId: await getSetting('photoSite', null), resumeSiteId: pos && pos.siteId });
    photoSite = photoSites.find((s) => s.id === id) || null;
  } catch (err) {
    console.error(err);
    showToast('保存データを読み込めませんでした');
    return;
  }
  dest = { ...QUICK_PHOTO_DEST };
  renderPhotoSheet();
  photoSheet.hidden = false;
}
function closePhotoSheet() { photoSheet.hidden = true; }

document.getElementById('photo-button').addEventListener('click', openPhotoSheet);
document.getElementById('photo-sheet-close').addEventListener('click', closePhotoSheet);
photoSheet.addEventListener('click', (e) => { if (e.target === photoSheet) closePhotoSheet(); });

document.getElementById('photo-new-site').addEventListener('click', async () => {
  try {
    const site = createSiteRecord(new Date(), newId());
    await putSite(site);
    photoSites = [site, ...photoSites];
    photoSite = site;
    dest = { ...QUICK_PHOTO_DEST };
    renderPhotoSheet();
    renderRecent();
    showToast('新しい現場を作りました。現場名はあとから入れられます');
  } catch (err) {
    console.error(err);
    showToast('現場を作成できませんでした。もう一度お試しください');
  }
});

async function savePhotos(files) {
  if (!files.length || !photoSite) return;
  const site = photoSite;
  const target = { ...dest };
  closePhotoSheet();
  showToast('写真を保存しています…');
  let saved = 0;
  for (const file of files) {
    try {
      await putPhoto({
        id: `photo-${newId()}`,
        siteId: site.id, category: target.category, face: target.face, item: target.item,
        blob: file, thumb: await makeThumb(file), name: file.name || '', createdAt: Date.now(),
      });
      saved += 1;
    } catch (err) {
      console.error(err);
    }
  }
  if (!saved) { showToast('写真を保存できませんでした'); return; }
  try { await putSetting('photoSite', site.id); } catch (err) { console.error(err); }
  showToast(`${displayName(site)}の${photoTitle(site, target)}に写真を${saved}枚保存しました`);
}
for (const id of ['photo-camera', 'photo-library']) {
  document.getElementById(id).addEventListener('change', (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    savePhotos(files);
  });
}

function init() {
  startButton.disabled = false;
  renderResume();
  renderCompany();
  renderRecent();
}

init();
// 別の画面から戻ったとき（ブラウザが前の画面を覚えていた場合も）、最新の内容を読み直す
window.addEventListener('pageshow', (e) => { if (e.persisted) init(); });
