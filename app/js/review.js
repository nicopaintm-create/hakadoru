// 「次の面へ」で出す確認（画面や保存に依存しない部分だけ）
// 仕様書：必要な寸法・数量が空欄なら写真の有無にかかわらず注意を表示。
//         撮り忘れ防止として、数量があり写真がない項目に「未撮影」と表示（撮影は必須にしない）。
import {
  faceLabel, wallFor, wallMissingMessage, windowStatus, shutterStatus, shutterBoxStatus, gutterStatus, getGutter,
  otherItemList, otherMissing, otherValue, getWindowCount, faceList, sealingStatus, waterproofMissing, repairMissing,
} from './faces.js';
import { roofList, roofArea, boltCaps, flatRoofParts } from './roofs.js';
import { photosFor } from './photos.js';
import { isNoWork } from './work.js';

/**
 * その面の未入力（どの欄に戻るか付き）
 * place：面と項目、lack：不足している欄、impact：集計への影響、text：1文にまとめたもの
 */
export function faceMissingList(site, faceKey) {
  const label = faceLabel(faceKey, site);
  const list = [];
  const add = (part, anchor, item, lack, impact, text) => list.push({
    faceKey, part, anchor, place: `${label} / ${item}`, lack, impact, text: text || `${label}の${lack}です。${impact}`,
  });
  const wallMissing = wallFor(site, faceKey).missing.filter((m) => m !== '窓の数');
  if (wallMissing.length) {
    add('wall', 'wall', '外壁', `${wallMissing.join('・')}が未入力`, `${label}の面積は合計に含まれていません`,
      wallMissingMessage(label, wallMissing));
  }
  const win = windowStatus(site, faceKey);
  if (win.missing) {
    add('accessory', 'windows', '窓・サッシ', `窓の数が${win.missing}種類未入力`, `サッシ周りと${label}の外壁の面積は合計に含まれていません`);
  }
  const sh = shutterStatus(site, faceKey);
  if (sh.missing) {
    add('accessory', 'shutters', '雨戸', `雨戸の枚数が${sh.missing}か所未入力`, `${label}の雨戸は合計に含まれていません`);
  }
  const box = shutterBoxStatus(site, faceKey);
  if (box.missing) {
    add('accessory', 'shutters', 'シャッターボックス', `シャッターボックスの数が${box.missing}か所未入力`, `${label}のシャッターボックスは合計に含まれていません`);
  }
  const g = gutterStatus(site, faceKey);
  if (g.missing.length) {
    add('accessory', 'gutter', '雨樋', `${g.missing.join('・')}が未入力`, `${label}の${g.missing.join('・')}は合計に含まれていません`);
  }
  const seal = isNoWork(site, 'sealing') ? [] : sealingStatus(site, faceKey).missing;
  if (seal.length) {
    add('wall', 'sealing', 'シーリング', `${seal.join('・')}が未入力`, `${label}のその分のシーリングは合計に含まれていません`);
  }
  const rep = repairMissing(site, faceKey);
  if (rep.length) {
    const names = rep.map((x) => x.name).join('・');
    add('wall', 'repair', '補修', `${names}の数量が未入力`, `${label}の${names}は合計に含まれていません`);
  }
  for (const w of (isNoWork(site, 'waterproof') ? [] : waterproofMissing(site, faceKey))) {
    add('accessory', 'waterproof', `防水（${w.name}）`, `${w.missing.join('・')}が未入力`, `${label}の${w.name}の防水はその分が合計に含まれていません`);
  }
  const others = otherMissing(site, faceKey);
  if (others.length) {
    const names = others.map((o) => o.name).join('・');
    add('accessory', 'other', 'その他の付帯部', `${names}が未入力`, `${label}の${names}は合計に含まれていません`);
  }
  return list;
}

/** 屋根面の未入力 */
export function roofMissingList(site) {
  const list = [];
  for (const roof of roofList(site)) {
    const a = roofArea(roof);
    const b = boltCaps(roof);
    const lack = [...a.missing];
    const impact = [];
    if (a.missing.length) {
      impact.push(flatRoofParts(roof) ? `${roof.label}の平場は防水の合計に含まれていません` : `${roof.label}の面積は屋根の合計に含まれていません`);
    }
    if (b.missing) { lack.push('ボルトキャップの個数・列数'); impact.push(`${roof.label}のボルトキャップは合計に含まれていません`); }
    const flat = flatRoofParts(roof);
    if (flat && flat.missing.length) {
      lack.push(...flat.missing);
      impact.push(`${roof.label}の${flat.missing.join('・')}は防水の合計に含まれていません`);
    }
    if (!lack.length) continue;
    list.push({
      faceKey: roof.faceKey || null, part: 'roof', anchor: `roof:${roof.id}`, place: `屋根 / ${roof.label}`,
      lack: `${lack.join('・')}が未入力`, impact: impact.join('。'), text: '',
    });
  }
  return list;
}

/** 現場詳細の「要確認」：全ての面 ＋ 屋根面 */
export function siteReviewList(site) {
  return [...faceList(site).flatMap((f) => faceMissingList(site, f.key)), ...roofMissingList(site)];
}

/** 数量がある（0より大きい）項目 */
function itemsWithQuantity(site, faceKey) {
  const items = [];
  const wall = wallFor(site, faceKey);
  if (wall.area > 0) items.push({ part: 'wall', category: 'wall', item: 'wall', label: '外壁' });
  if ((site.windows || []).some((w) => getWindowCount(site, faceKey, w.id) > 0)) {
    items.push({ part: 'accessory', category: 'accessory', item: 'windows', label: '窓・サッシ' });
  }
  if (shutterStatus(site, faceKey).total > 0) items.push({ part: 'accessory', category: 'accessory', item: 'shutters', label: '雨戸' });
  const g = getGutter(site, faceKey);
  if (!g.downNone && g.down > 0) items.push({ part: 'accessory', category: 'accessory', item: 'gutterDown', label: '縦樋' });
  if (!g.horizontalNone && g.horizontal > 0) items.push({ part: 'accessory', category: 'accessory', item: 'gutterHorizontal', label: '横樋' });
  for (const o of otherItemList(site)) {
    if (otherValue(site, faceKey, o.id) > 0) items.push({ part: 'accessory', category: 'accessory', item: `other:${o.id}`, label: o.name });
  }
  return items;
}

/** 未撮影：数量があり、その面・項目の写真がないもの */
export function faceUnshotList(site, faceKey, photos) {
  return itemsWithQuantity(site, faceKey)
    .filter((i) => !photosFor(photos, { category: i.category, item: i.item, face: faceKey }).length);
}

export function faceReview(site, faceKey, photos) {
  const missing = faceMissingList(site, faceKey);
  const unshot = faceUnshotList(site, faceKey, photos);
  return { missing, unshot, ok: !missing.length && !unshot.length };
}
