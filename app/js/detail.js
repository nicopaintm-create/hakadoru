// 現場詳細画面（入力のたびに端末内へ自動保存。外部には送らない）
import { getSite, putSite, putPhoto, getListPhoto, getAllContractors, putContractor } from './db.js';
import { makeThumb } from './thumb.js';
import { formatAddress } from './address.js';
import { Capacitor, registerPlugin } from './vendor/capacitor-core.js';
import {
  NO_CONTRACTOR, registerContractor, contractorChoices, contractorLabel,
  TOTAL_ITEMS, formatTotal, siteTotals,
} from './detail-logic.js';
import { siteMissingCount, faceList, faceLabel } from './faces.js';
import { siteReviewList } from './review.js';
import { isOutsourced } from './scaffold.js';
import { sortedMemos, isEmptyMemo, isPending, pendingCount, memoTime, partLabel } from './memos.js';

const heroEl = document.getElementById('hero');
const detailEl = document.getElementById('detail');
const nameInput = document.getElementById('name-input');
const addressInput = document.getElementById('address-input');
const dateInput = document.getElementById('date-input');
const contractorButton = document.getElementById('contractor-button');
const contractorValue = document.getElementById('contractor-value');
const totalsStatus = document.getElementById('totals-status');
const totalsList = document.getElementById('totals-list');
const continueButton = document.getElementById('continue-button');
const sheet = document.getElementById('contractor-sheet');
const sheetClose = document.getElementById('sheet-close');
const optionsEl = document.getElementById('contractor-options');
const newContractorForm = document.getElementById('new-contractor-form');
const newContractorInput = document.getElementById('new-contractor-input');
const toastEl = document.getElementById('toast');
const heroPhotoInput = document.getElementById('hero-photo-input');
const heroPhotoLabel = document.getElementById('hero-photo-label');

let site = null;
let contractors = [];

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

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

async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!site) return;
  site.updatedAt = Date.now();
  const snapshot = { ...site };
  saving = saving.then(() => putSite(snapshot)).catch((err) => {
    console.error(err);
    showToast('保存できませんでした。もう一度入力してください');
  });
  return saving;
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}

function flush() { if (saveTimer) saveNow(); }

// ===== 表示 =====
function renderHero(photo) {
  if (photo && photo.blob) {
    const img = document.createElement('img');
    img.src = URL.createObjectURL(photo.blob);
    img.alt = '';
    heroEl.replaceChildren(img);
    heroEl.classList.add('has-photo');
    heroPhotoLabel.textContent = '写真を変更';
  } else {
    heroPhotoLabel.textContent = '写真を追加';
    heroEl.innerHTML = '<div class="no-photo"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></svg><span>写真なし</span></div>';
  }
}

function renderContractor() {
  contractorValue.textContent = contractorLabel(site, contractors);
  contractorValue.classList.toggle('placeholder', site.contractorId == null);
}

function renderTotals() {
  const totals = siteTotals(site);
  const status = { none: '未算出', partial: '暫定合計', complete: '' }[totals.status];
  totalsStatus.textContent = status;
  totalsStatus.hidden = !status;
  totalsStatus.dataset.status = totals.status;
  const nodes = [];
  for (const item of TOTAL_ITEMS) {
    const row = document.createElement('div');
    row.className = 'totals-row';
    const dt = document.createElement('dt');
    dt.textContent = item.label + (isOutsourced(site, item.key) ? '（外注）' : '');
    const dd = document.createElement('dd');
    const value = totals.values[item.key];
    if (totals.noWorkKeys && totals.noWorkKeys.includes(item.key)) {
      dd.textContent = 'なし';
    } else if (totals.naKeys && totals.naKeys.includes(item.key)) {
      dd.textContent = 'なし（陸屋根のみ）';
    } else {
      dd.textContent = formatTotal(value, item.unit);
      if (value == null) dd.classList.add('not-calculated');
    }
    row.append(dt, dd);
    nodes.push(row);
    // シーリングの内訳（目地・その他を入れたときだけ）
    if (item.key === 'sealing' && totals.sealingParts) {
      const p = totals.sealingParts;
      for (const [label, part] of [['目地', p.joint], ['サッシ周り', p.sash], ['その他', p.other]]) {
        if (!part) continue;
        const r = document.createElement('div');
        r.className = 'totals-row';
        const t = document.createElement('dt');
        t.textContent = `　${label}`;
        const v = document.createElement('dd');
        v.textContent = formatTotal(part.value, 'm');
        if (part.value == null) v.classList.add('not-calculated');
        r.append(t, v);
        nodes.push(r);
      }
    }
    // シャッターボックス（足した行があるときだけ、雨戸のすぐ下）
    if (item.key === 'shutter' && totals.shutterBox) {
      const r = document.createElement('div');
      r.className = 'totals-row';
      const t = document.createElement('dt');
      t.textContent = 'シャッターボックス';
      const v = document.createElement('dd');
      v.textContent = totals.shutterBox.value == null ? '未算出' : `${totals.shutterBox.value} 個`;
      if (totals.shutterBox.value == null) v.classList.add('not-calculated');
      r.append(t, v);
      nodes.push(r);
    }
    // ボルトキャップ（折板屋根があるときだけ、屋根のすぐ下）
    if (item.key === 'roof' && totals.boltCap) {
      const r = document.createElement('div');
      r.className = 'totals-row';
      const t = document.createElement('dt');
      t.textContent = '　ボルトキャップ';
      const v = document.createElement('dd');
      v.textContent = totals.boltCap.value == null ? '未算出' : `${totals.boltCap.value} 個`;
      if (totals.boltCap.value == null) v.classList.add('not-calculated');
      r.append(t, v);
      nodes.push(r);
    }
  }
  // 防水（陸屋根・ベランダなどがあるときだけ。独立した見出しで出す。2026-12-17 変更）
  if (totals.waterproof) {
    const w = totals.waterproof;
    const head = document.createElement('div');
    head.className = 'totals-subhead';
    head.textContent = `防水${isOutsourced(site, 'waterproof') ? '（外注）' : ''}`;
    nodes.push(head);
    for (const [label, part, unit] of [['平場', w.flat, '㎡'], ['立ち上がり', w.upstand, '㎡'], ['ドレン', w.drains, '個']]) {
      const r = document.createElement('div');
      r.className = 'totals-row';
      const t = document.createElement('dt');
      t.textContent = label;
      const v = document.createElement('dd');
      if (part.value == null) { v.textContent = '未算出'; v.classList.add('not-calculated'); }
      else v.textContent = unit === '個' ? `${part.value} 個` : formatTotal(part.value, unit);
      r.append(t, v);
      nodes.push(r);
    }
  }
  // 防水の施工「なし」（2026-12-17）
  if (totals.waterproofNone) {
    const row = document.createElement('div');
    row.className = 'totals-row';
    const dt = document.createElement('dt');
    dt.textContent = '防水';
    const dd = document.createElement('dd');
    dd.textContent = 'なし';
    row.append(dt, dd);
    nodes.push(row);
  }
  // その他の付帯部（ユーザー承認により合計に追加）
  if (totals.others && totals.others.length) {
    const head = document.createElement('div');
    head.className = 'totals-subhead';
    head.textContent = 'その他の付帯部';
    nodes.push(head);
    for (const o of totals.others) {
      const row = document.createElement('div');
      row.className = 'totals-row';
      const dt = document.createElement('dt');
      dt.textContent = o.name;
      const dd = document.createElement('dd');
      dd.textContent = formatTotal(o.value, o.unit);
      if (o.value == null) dd.classList.add('not-calculated');
      row.append(dt, dd);
      nodes.push(row);
    }
  }
  // 補修（チェックを付けた種類だけ）
  if (totals.repairs && totals.repairs.length) {
    const head = document.createElement('div');
    head.className = 'totals-subhead';
    head.textContent = '補修';
    nodes.push(head);
    for (const o of totals.repairs) {
      const row = document.createElement('div');
      row.className = 'totals-row';
      const dt = document.createElement('dt');
      dt.textContent = o.name;
      const dd = document.createElement('dd');
      dd.textContent = formatTotal(o.value, o.unit);
      if (o.value == null) dd.classList.add('not-calculated');
      row.append(dt, dd);
      nodes.push(row);
    }
  }
  totalsList.replaceChildren(...nodes);
}

// ===== 要確認（面・項目・不足欄・集計への影響。押すとその欄へ戻る） =====
const REVIEW_SHOW = 5;
let reviewExpanded = false;
function renderMissing() {
  const list = siteReviewList(site);
  const count = siteMissingCount(site);
  const card = document.getElementById('review-card');
  card.hidden = list.length === 0; // 該当なしは表示しない
  document.getElementById('review-count').textContent = `未入力 ${count}件`;
  const shown = reviewExpanded ? list : list.slice(0, REVIEW_SHOW);
  document.getElementById('review-list').replaceChildren(...shown.map((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'review-row';
    const place = document.createElement('span');
    place.className = 'review-place';
    place.textContent = m.place;
    const lack = document.createElement('span');
    lack.className = 'review-lack';
    lack.textContent = m.lack;
    const impact = document.createElement('span');
    impact.className = 'review-impact';
    impact.textContent = m.impact;
    b.append(place, lack, impact);
    b.addEventListener('click', () => openFace(m.faceKey, m.part, null, m.anchor));
    return b;
  }));
  const more = document.getElementById('review-more');
  more.hidden = list.length <= REVIEW_SHOW;
  more.textContent = reviewExpanded ? '閉じる' : `すべて表示（あと${list.length - REVIEW_SHOW}項目）`;
}
document.getElementById('review-more').addEventListener('click', () => { reviewExpanded = !reviewExpanded; renderMissing(); });

// ===== メモ一覧（見積作成時にも参照できるように） =====
function renderMemos() {
  const list = sortedMemos(site).filter((m) => !isEmptyMemo(m));
  document.getElementById('memo-empty').hidden = list.length > 0;
  const n = pendingCount(site);
  const badge = document.getElementById('memo-pending');
  badge.textContent = `確認待ち ${n}件`;
  badge.hidden = !n;
  document.getElementById('memo-list').replaceChildren(...list.map((m) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'memo-item memo-link';
    if (isPending(m)) b.classList.add('is-pending');
    const face = faceList(site).some((f) => f.key === m.faceKey) ? faceLabel(m.faceKey, site) : '';
    const state = m.later ? (m.done ? '　確認済み ✓' : '　⚠ 確認待ち') : '';
    const meta = document.createElement('span');
    meta.className = 'memo-meta';
    meta.textContent = `${[face, partLabel(m.part)].filter(Boolean).join('・')}　${memoTime(m.createdAt)}${m.photoIds.length ? `　写真${m.photoIds.length}枚` : ''}${state}`;
    const body = document.createElement('span');
    body.className = 'memo-body';
    body.textContent = m.text || '（写真のみ）';
    b.append(meta, body);
    b.addEventListener('click', () => openFace(m.faceKey, m.part, m.id));
    return b;
  }));
}

function openFace(faceKey, part, memo, focus) {
  flush();
  saving.then(() => {
    const q = new URLSearchParams({ id: site.id });
    if (faceKey) q.set('face', faceKey);
    if (part) q.set('part', part);
    if (memo) q.set('memo', memo);
    if (focus) q.set('focus', focus);
    location.href = `face.html?${q.toString()}`;
  });
}

function renderAll() {
  nameInput.value = site.name || '';
  addressInput.value = site.address || '';
  dateInput.value = site.surveyDate || '';
  renderContractor();
  renderMissing();
  renderTotals();
  renderMemos();
  document.title = `${site.name || '現場名未入力'}｜現調アプリ`;
}

// ===== 元請けシート =====
function optionButton(label, selected, onPick, extraClass) {
  const li = document.createElement('li');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `option${extraClass ? ` ${extraClass}` : ''}`;
  b.textContent = label;
  b.setAttribute('aria-pressed', selected ? 'true' : 'false');
  b.addEventListener('click', onPick);
  li.append(b);
  return li;
}

function renderOptions() {
  const items = contractorChoices(contractors, site.contractorId).map((c) =>
    optionButton(c.name, site.contractorId === c.id, () => pickContractor(c.id)));
  items.push(optionButton('なし', site.contractorId === NO_CONTRACTOR, () => pickContractor(NO_CONTRACTOR), 'option--none'));
  optionsEl.replaceChildren(...items);
}

function openSheet() {
  renderOptions();
  newContractorInput.value = '';
  sheet.hidden = false;
}

function closeSheet() {
  sheet.hidden = true;
  contractorButton.focus();
}

async function pickContractor(id) {
  site.contractorId = id;
  renderContractor();
  closeSheet();
  await saveNow();
}

newContractorForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = newContractorInput.value.trim();
  if (!name) { newContractorInput.focus(); return; }
  try {
    const { record: c, changed } = registerContractor(contractors, name, new Date(), newId());
    if (changed) {
      await putContractor(c);
      const i = contractors.findIndex((x) => x.id === c.id);
      if (i >= 0) contractors[i] = c; else contractors.push(c);
    }
    await pickContractor(c.id);
    showToast(`元請け「${c.name}」を登録しました`);
  } catch (err) {
    console.error(err);
    showToast('元請けを登録できませんでした');
  }
});

contractorButton.addEventListener('click', openSheet);
sheetClose.addEventListener('click', closeSheet);
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

// ===== 入力 =====
nameInput.addEventListener('input', () => {
  site.name = nameInput.value;
  document.title = `${site.name.trim() || '現場名未入力'}｜現調アプリ`;
  saveSoon();
});
addressInput.addEventListener('input', () => { site.address = addressInput.value; saveSoon(); });
[nameInput, addressInput].forEach((input) => {
  input.addEventListener('blur', flush);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
});

dateInput.addEventListener('change', () => {
  // 現調日は空にできない。空にされたら元の日付に戻す
  if (!dateInput.value) { dateInput.value = site.surveyDate; return; }
  site.surveyDate = dateInput.value;
  saveNow();
});

continueButton.addEventListener('click', () => openFace(null));

// ブラウザの「戻る」で表示したときも、最新の内容を読み直す
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

/** 「＜」の戻り先：トップから開いたらトップ、それ以外は現場一覧 */
function backTarget() {
  return sessionStorage.getItem('hakadoru.siteBack') === 'index.html' ? 'index.html' : 'list.html';
}

// 「＜」で戻るときは、保存が終わってから一覧へ移る
document.querySelector('.back-button').addEventListener('click', async (e) => {
  e.preventDefault();
  if (saveTimer) saveNow();
  await saving;
  location.href = backTarget();
});

// 画面を離れる・アプリを切り替えるときは、待っている保存をすぐ行う
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

async function init() {
  const id = new URLSearchParams(location.search).get('id');
  try {
    site = id ? await getSite(id) : null;
  } catch (err) {
    console.error(err);
  }
  if (!site) {
    showToast('現場が見つかりません。一覧へ戻ります');
    setTimeout(() => { location.replace('list.html'); }, 1500);
    renderHero(null);
    return;
  }
  try { contractors = await getAllContractors(); } catch (err) { console.error(err); contractors = []; }
  renderAll();
  detailEl.hidden = false;
  try { renderHero(await getListPhoto(site)); } catch (err) { console.error(err); renderHero(null); }
}

// ===== 一番上の写真（家の写真）を追加・変更する =====
// 全景（面は未指定）の写真として保存し、この現場の一番上の写真にする
heroPhotoInput.addEventListener('change', async () => {
  const file = heroPhotoInput.files && heroPhotoInput.files[0];
  heroPhotoInput.value = '';
  if (!file || !site) return;
  showToast('写真を保存しています…');
  try {
    const photo = {
      id: `photo-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`,
      siteId: site.id, category: 'wall', face: null, item: 'overview',
      blob: file, thumb: await makeThumb(file), name: file.name || '', createdAt: Date.now(),
    };
    await putPhoto(photo);
    site = { ...site, coverPhotoId: photo.id };
    await saveNow();
    renderHero(photo);
    showToast('一番上の写真を保存しました');
  } catch (err) {
    console.error(err);
    showToast('写真を保存できませんでした');
  }
});

// ===== 現在地から住所を入れる（iPhone アプリ版だけ。Apple の住所検索を使う） =====
const locateButton = document.getElementById('locate-button');
const locateLabel = document.getElementById('locate-label');
const SiteLocation = Capacitor.isNativePlatform() ? registerPlugin('SiteLocation') : null;
locateButton.hidden = !SiteLocation;

locateButton.addEventListener('click', async (e) => {
  e.preventDefault();
  if (!SiteLocation || !site || locateButton.disabled) return;
  if ((site.address || '').trim() && !window.confirm('今の住所を、現在地の住所に置き換えますか？')) return;
  locateButton.disabled = true;
  locateLabel.textContent = '取得中…';
  try {
    const address = formatAddress(await SiteLocation.currentAddress());
    if (!address) throw Object.assign(new Error('empty'), { code: 'NOT_FOUND' });
    site.address = address;
    addressInput.value = address;
    await saveNow();
    showToast('現在地の住所を入れました。番地を確かめてください');
  } catch (err) {
    console.error(err);
    if (err && err.code === 'DENIED') showToast('位置情報が許可されていません。「設定」→「HAKADORU」→「位置情報」で許可してください');
    else if (err && err.code === 'NOT_FOUND') showToast('住所が見つかりませんでした。手で入力してください');
    else showToast('現在地を取得できませんでした。電波のよい場所でもう一度押してください');
  } finally {
    locateButton.disabled = false;
    locateLabel.textContent = '現在地';
  }
});

init();
