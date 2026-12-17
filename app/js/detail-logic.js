// 現場詳細の計算・表示用の文字（画面や保存に依存しない部分だけ）
import { repairTotals, faceWaterproofRows, wallTotal, sealingTotal, shutterTotal, shutterBoxTotal, gutterDownTotal, gutterHorizontalTotal, otherTotals } from './faces.js';
import { scaffoldTotal } from './scaffold.js';
import { isNoWork } from './work.js';
import { roofTotal, boltCapTotal, waterproofTotal } from './roofs.js';

/** 元請けが「なし」の現場に入れる値（null は「未入力」） */
export const NO_CONTRACTOR = 'none';

function normalize(text) {
  return (text || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function createContractorRecord(name, now, id) {
  return { id, name: (name || '').trim(), createdAt: now.getTime() };
}

/** 同じ名前の元請け（全角半角・前後の空白の違いは無視）。なければ undefined */
export function findContractorByName(contractors, name) {
  const n = normalize(name);
  if (!n) return undefined;
  return contractors.find((c) => normalize(c.name) === n);
}

/**
 * 名前で元請けを登録する。同じ名前があればそれを使い、削除済みなら候補に戻す。
 * 戻り値：{ record, changed }（changed が true なら保存が必要）
 */
export function registerContractor(contractors, name, now, id) {
  const found = findContractorByName(contractors, name);
  if (found && !found.deleted) return { record: found, changed: false };
  if (found) {
    const { deleted, ...rest } = found;
    return { record: rest, changed: true };
  }
  return { record: createContractorRecord(name, now, id), changed: true };
}

/** 選ぶときの候補：削除した元請けは出さない（ただし、その現場で選ばれている元請けは残す） */
export function contractorChoices(contractors, currentId = null) {
  return contractors.filter((c) => !c.deleted || c.id === currentId);
}

/** 設定画面に並べる元請け（削除したものは出さない） */
export function activeContractors(contractors) {
  return contractors.filter((c) => !c.deleted);
}

/** 削除：データは消さず「削除済み」の印を付ける。過去の現場には名前が残る */
export function markContractorDeleted(contractor, now) {
  return { ...contractor, deleted: true, deletedAt: now.getTime() };
}

/**
 * 名前の変更ができるか。できるなら null、できないなら理由の文。
 * 同じ名前（全角半角・空白の違いは無視）がほかの元請けにあれば止める（削除したものも含む）
 */
export function renameContractorError(contractors, id, name) {
  if (!normalize(name)) return '名前を入れてください';
  const n = normalize(name);
  const other = contractors.find((c) => c.id !== id && normalize(c.name) === n);
  if (!other) return null;
  return other.deleted
    ? `削除した元請けに「${other.name}」があります。下の登録欄から入れると候補に戻ります`
    : `「${other.name}」はもう登録されています`;
}

/** 名前の変更：その元請けを選んでいる現場は、すべて新しい名前で表示される */
export function renameContractor(contractor, name, now) {
  return { ...contractor, name: (name || '').trim(), updatedAt: now.getTime() };
}

/** その元請けを使っている現場の数 */
export function contractorUseCount(sites, contractorId) {
  return sites.filter((s) => !s.deleted && s.contractorId === contractorId).length;
}

export function contractorLabel(site, contractors) {
  if (site.contractorId === NO_CONTRACTOR) return 'なし';
  const c = site.contractorId && contractors.find((x) => x.id === site.contractorId);
  return c ? c.name : '元請け未入力';
}

export function displayAddress(site) {
  const a = (site.address || '').trim();
  return a || '住所未入力';
}

/** 「ここまでの合計」の項目（仕様書の順と単位） */
export const TOTAL_ITEMS = [
  { key: 'wall', label: '外壁', unit: '㎡' },
  { key: 'roof', label: '屋根', unit: '㎡' },
  { key: 'sealing', label: 'シーリング', unit: 'm' },
  { key: 'shutter', label: '雨戸', unit: '枚' },
  { key: 'gutterH', label: '横樋', unit: 'm' },
  { key: 'gutterV', label: '縦樋', unit: 'm' },
  { key: 'scaffold', label: '足場', unit: '㎡' }, // 2026-12-17 追加（（周り＋8）×（高さ＋1））
];

/** 値がない（算出できない）ときは「未算出」。ゼロとして扱わない */
export function formatTotal(value, unit) {
  if (value == null || Number.isNaN(value)) return '未算出';
  const text = (unit === '枚' || unit === 'か所') ? String(Math.round(value)) : value.toFixed(2);
  return `${text} ${unit}`;
}

/**
 * 現場の項目別合計。
 * status: 'none' = すべて未算出 / 'partial' = 暫定合計 / 'complete' = 合計
 * 屋根は「幅 × 長さ × 勾配の係数」（ユーザー承認の仮の方法）。
 */
export function siteTotals(site) {
  const parts = {
    wall: wallTotal(site),
    roof: roofTotal(site),
    sealing: sealingTotal(site), // シーリング＝サッシ周り＋目地＋その他（2026-12-17）
    shutter: shutterTotal(site),
    gutterH: gutterHorizontalTotal(site),
    gutterV: gutterDownTotal(site),
    scaffold: scaffoldTotal(site),
  };
  const values = {};
  for (const item of TOTAL_ITEMS) values[item.key] = parts[item.key].value;
  // その他の付帯部（ユーザー承認により合計に追加・2026-12-13）
  const others = otherTotals(site);
  // ボルトキャップ（折板屋根があるときだけ。ユーザー承認により合計に追加）
  const boltCap = boltCapTotal(site);
  // 防水（陸屋根があるときだけ。平場・立ち上がり・ドレン。2026-12-17 ユーザー承認）
  const waterproof = waterproofTotal(site, faceWaterproofRows(site));
  // シャッターボックス（足した行があるときだけ。2026-12-17 ユーザー承認）
  const shutterBox = shutterBoxTotal(site);
  // 補修（チェックを付けた種類だけ。2026-12-17 ユーザー承認）
  const repairs = repairTotals(site); // ベランダなどの防水も一緒に（2026-12-17）
  // 'na'：その項目がない（例：屋根面が陸屋根だけなら屋根の塗装面積はない）。未算出とは数えない
  const naKeys = TOTAL_ITEMS.filter((i) => parts[i.key].status === 'na').map((i) => i.key);
  // 施工「なし」（足場・シーリング）：合計に「なし」と出し、未算出・暫定には数えない（2026-12-17）
  const noWorkKeys = TOTAL_ITEMS.filter((i) => isNoWork(site, i.key)).map((i) => i.key);
  const waterproofNone = isNoWork(site, 'waterproof');
  const statuses = [
    ...TOTAL_ITEMS.filter((i) => !naKeys.includes(i.key) && !noWorkKeys.includes(i.key)).map((i) => parts[i.key].status),
    ...others.map((o) => o.status),
    ...repairs.map((r) => r.status),
  ];
  if (boltCap) statuses.push(boltCap.status);
  if (shutterBox) statuses.push(shutterBox.status);
  if (waterproof && !waterproofNone) statuses.push(waterproof.flat.status, waterproof.upstand.status, waterproof.drains.status);
  let status = 'partial';
  if (statuses.every((x) => x === 'none')) status = 'none';
  else if (statuses.every((x) => x === 'complete')) status = 'complete';
  return { status, values, others, boltCap, waterproof: waterproofNone ? null : waterproof, waterproofNone, naKeys, noWorkKeys, shutterBox, sealingParts: noWorkKeys.includes('sealing') ? null : parts.sealing.parts, repairs };
}
