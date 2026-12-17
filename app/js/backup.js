// バックアップ：端末の中のデータ（現場・写真・元請け・設定）を1つのファイルにまとめる／ファイルから戻す。
// ファイルは端末の中で作るだけで、外部には送らない。保存先は使う人が選ぶ。

export const BACKUP_APP = 'HAKADORU';
export const BACKUP_FORMAT = 1;
export const BACKUP_STORES = ['sites', 'photos', 'contractors', 'settings'];

const BLOB_KEY = '__blob';

function bytesToBase64(bytes) {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

function base64ToBytes(b64) {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

/** 写真（Blob）を文字に変えて、ファイルに入れられる形にする */
export async function encodeValue(value) {
  if (typeof Blob !== 'undefined' && value instanceof Blob) {
    const bytes = new Uint8Array(await value.arrayBuffer());
    const out = { [BLOB_KEY]: bytesToBase64(bytes), type: value.type || '' };
    if (typeof value.name === 'string') out.name = value.name;
    return out;
  }
  if (Array.isArray(value)) return Promise.all(value.map(encodeValue));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = await encodeValue(v);
    return out;
  }
  return value;
}

/** encodeValue で文字にした写真を、元の Blob に戻す */
export function decodeValue(value) {
  if (Array.isArray(value)) return value.map(decodeValue);
  if (value && typeof value === 'object') {
    if (typeof value[BLOB_KEY] === 'string') {
      return new Blob([base64ToBytes(value[BLOB_KEY])], { type: value.type || '' });
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = decodeValue(v);
    return out;
  }
  return value;
}

/** データ一式（{sites, photos, contractors}）から、バックアップファイルの中身（文字）を作る */
export async function buildBackup(data, now = new Date()) {
  const body = { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: now.toISOString() };
  for (const store of BACKUP_STORES) body[store] = await encodeValue(data[store] || []);
  return JSON.stringify(body);
}

/** バックアップファイルの中身（文字）を読み取る。HAKADORU のファイルでなければエラー */
export function parseBackup(text) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error('NOT_BACKUP');
  }
  if (!body || body.app !== BACKUP_APP) throw new Error('NOT_BACKUP');
  if (typeof body.format !== 'number' || body.format > BACKUP_FORMAT) throw new Error('NEWER_FORMAT');
  const data = { exportedAt: body.exportedAt || '' };
  for (const store of BACKUP_STORES) {
    const list = Array.isArray(body[store]) ? body[store] : [];
    data[store] = list.filter((r) => r && typeof r === 'object' && r.id != null).map(decodeValue);
  }
  return data;
}

/** 保存するファイル名（例：HAKADORU_バックアップ_2026-12-14.json） */
export function backupFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `HAKADORU_バックアップ_${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}
