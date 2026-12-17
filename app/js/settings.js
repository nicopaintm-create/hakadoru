// 設定画面（会社名・元請け・バックアップ）
import { getAllData, importData, getSetting, putSetting, getAllContractors, putContractor, getAllSites } from './db.js';
import {
  registerContractor, activeContractors, markContractorDeleted, contractorUseCount,
} from './detail-logic.js';
import { buildBackup, parseBackup, backupFileName } from './backup.js';

const countEl = document.getElementById('backup-count');
const exportButton = document.getElementById('export-button');
const importInput = document.getElementById('import-input');
const importButton = document.getElementById('import-button');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
}

/** 件数の表示。元請けは、削除したもの（候補から外したもの）を数に入れない */
function countText(data) {
  const contractorCount = activeContractors(data.contractors || []).length;
  return `現場 ${data.sites.length}件・写真 ${data.photos.length}枚・元請け ${contractorCount}件`;
}

async function showCount() {
  try {
    countEl.textContent = `今のデータ：${countText(await getAllData())}`;
  } catch (err) {
    console.error(err);
    countEl.textContent = '';
  }
}

/** iPhone では共有の画面で保存先を選ぶ。使えないときはダウンロードで保存する */
async function saveFile(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false; // 保存をやめた
      console.error(err);
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

exportButton.addEventListener('click', async () => {
  exportButton.disabled = true;
  exportButton.textContent = '書き出し中…';
  try {
    const data = await getAllData();
    const text = await buildBackup(data);
    const now = new Date();
    const file = new File([text], backupFileName(now), { type: 'application/json' });
    const saved = await saveFile(file);
    if (saved) showToast(`書き出しました（${countText(data)}）`);
  } catch (err) {
    console.error(err);
    showToast('書き出せませんでした。もう一度お試しください');
  } finally {
    exportButton.disabled = false;
    exportButton.textContent = '書き出す';
  }
});

importInput.addEventListener('change', async () => {
  const file = importInput.files && importInput.files[0];
  importInput.value = '';
  if (!file) return;
  let data;
  try {
    data = parseBackup(await file.text());
  } catch (err) {
    showToast(err.message === 'NEWER_FORMAT'
      ? 'このファイルは新しい版のアプリで作られています。アプリを更新してください'
      : 'HAKADORU のバックアップファイルではありません');
    return;
  }
  const ok = confirm(`このファイルを読み込みますか？\n${countText(data)}\n\n同じ現場は、ファイルの内容で上書きされます。今アプリにある現場は消えません。`);
  if (!ok) return;
  importButton.classList.add('busy');
  try {
    await importData(data);
    showToast(`読み込みました（${countText(data)}）`);
    await showCount();
    await loadContractors(); // 読み込んだ元請けを一覧にも出す
  } catch (err) {
    console.error(err);
    showToast('読み込めませんでした。データは変わっていません');
  } finally {
    importButton.classList.remove('busy');
  }
});

showCount();

// 会社名：入力のたびに自動保存（少し待ってからまとめて保存）
const companyInput = document.getElementById('company-input');
let companyTimer = null;
companyInput.addEventListener('input', () => {
  clearTimeout(companyTimer);
  companyTimer = setTimeout(saveCompany, 400);
});
companyInput.addEventListener('blur', saveCompany);
window.addEventListener('pagehide', saveCompany);
async function saveCompany() {
  clearTimeout(companyTimer);
  try {
    await putSetting('companyName', companyInput.value.trim());
  } catch (err) {
    console.error(err);
    showToast('会社名を保存できませんでした');
  }
}
getSetting('companyName', '').then((v) => { companyInput.value = v || ''; }).catch((err) => console.error(err));

// ===== 元請け：登録・削除 =====
const contractorListEl = document.getElementById('contractor-list');
const contractorForm = document.getElementById('contractor-form');
const contractorInput = document.getElementById('contractor-input');
let contractors = [];

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function renderContractors() {
  const active = activeContractors(contractors);
  if (!active.length) {
    const li = document.createElement('li');
    li.className = 'contractor-empty';
    li.textContent = 'まだ登録されていません';
    contractorListEl.replaceChildren(li);
    return;
  }
  contractorListEl.replaceChildren(...active.map((c) => {
    const li = document.createElement('li');
    li.className = 'contractor-item';
    const name = document.createElement('span');
    name.className = 'contractor-name';
    name.textContent = c.name;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'contractor-delete';
    del.textContent = '削除';
    del.setAttribute('aria-label', `${c.name}を削除`);
    del.addEventListener('click', () => deleteContractor(c));
    li.append(name, del);
    return li;
  }));
}

async function loadContractors() {
  try { contractors = await getAllContractors(); } catch (err) { console.error(err); contractors = []; }
  renderContractors();
}

async function deleteContractor(c) {
  let used = 0;
  try { used = contractorUseCount(await getAllSites(), c.id); } catch (err) { console.error(err); }
  const usedText = used ? `\nこの元請けの現場：${used}件（現場の元請け欄には名前が残ります）` : '';
  if (!confirm(`「${c.name}」を削除しますか？\n元請けを選ぶときの候補から外れます。${usedText}`)) return;
  try {
    const updated = markContractorDeleted(c, new Date());
    await putContractor(updated);
    contractors = contractors.map((x) => (x.id === c.id ? updated : x));
    renderContractors();
    showCount();
    showToast(`元請け「${c.name}」を削除しました`);
  } catch (err) {
    console.error(err);
    showToast('削除できませんでした。データは変わっていません');
  }
}

contractorForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = contractorInput.value.trim();
  if (!name) { contractorInput.focus(); return; }
  try {
    const { record, changed } = registerContractor(contractors, name, new Date(), newId());
    if (!changed) {
      showToast(`「${record.name}」はもう登録されています`);
      return;
    }
    await putContractor(record);
    const i = contractors.findIndex((x) => x.id === record.id);
    if (i >= 0) contractors[i] = record; else contractors.push(record);
    contractorInput.value = '';
    renderContractors();
    showCount();
    showToast(`元請け「${record.name}」を登録しました`);
  } catch (err) {
    console.error(err);
    showToast('元請けを登録できませんでした');
  }
});

loadContractors();
