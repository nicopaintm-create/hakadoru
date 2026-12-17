// 写真の保存先（分類・面・項目）の扱い（画面や保存に依存しない部分だけ）
// 仕様書：撮影または端末から選んだ複数の写真を、現場・面・項目にひも付けて自動保存する。写真を追加しても数量は増やさない。
// 写真は記録・確認用。写真の上に描く・囲む操作は作らない（CLAUDE.md）。
import { faceList, faceLabel, otherItemList, repairItemList } from './faces.js';
import { roofList } from './roofs.js';

export const PHOTO_CATEGORIES = [
  { key: 'wall', label: '外壁' },
  { key: 'accessory', label: '付帯部' },
  { key: 'roof', label: '屋根' },
  { key: 'other', label: 'その他' },
];

export function categoryLabel(key) {
  const c = PHOTO_CATEGORIES.find((x) => x.key === key);
  return c ? c.label : '';
}

/** 分類ごとの詳細項目 */
export function photoItems(site, category) {
  if (category === 'wall') {
    return [
      { key: 'overview', label: '全景' }, { key: 'wall', label: '外壁' },
      ...repairItemList(site).map((r) => ({ key: `repair:${r.id}`, label: `補修：${r.name}` })),
    ];
  }
  if (category === 'accessory') {
    return [
      { key: 'windows', label: '窓・サッシ' },
      { key: 'shutters', label: '雨戸' },
      { key: 'gutterDown', label: '縦樋' },
      { key: 'gutterHorizontal', label: '横樋' },
      ...otherItemList(site).map((o) => ({ key: `other:${o.id}`, label: o.name })),
    ];
  }
  if (category === 'roof') {
    const roofs = roofList(site).map((r) => ({ key: `roof:${r.id}`, label: r.label }));
    return roofs.length ? roofs : [{ key: 'roof', label: '屋根' }];
  }
  return [{ key: 'other', label: 'その他' }];
}

/** 項目の名前。消した項目なら分類名で代用 */
export function itemLabel(site, category, item) {
  const found = photoItems(site, category).find((i) => i.key === item);
  return found ? found.label : categoryLabel(category);
}

/** 面の名前。面を指定しない・消した面は「未指定」 */
export function photoFaceLabel(site, face) {
  if (!face || !faceList(site).some((f) => f.key === face)) return '未指定';
  return faceLabel(face, site);
}

/** 例：付帯部 / 正面 / 縦樋 */
export function destinationLabel(site, { category, face, item }) {
  return `${categoryLabel(category)} / ${photoFaceLabel(site, face)} / ${itemLabel(site, category, item)}`;
}

/** 例：縦樋（正面）。面が未指定なら項目名だけ */
export function photoTitle(site, photo) {
  const label = itemLabel(site, photo.category, photo.item);
  const face = photoFaceLabel(site, photo.face);
  return face === '未指定' ? label : `${label}（${face}）`;
}

/** 項目に付けた写真か（メモの添付写真などは含めない） */
export function isItemPhoto(p) {
  return !!p.category && !p.memoId;
}

/** その面・項目の写真（古い順）。face を null にすると面を問わない（屋根など） */
export function photosFor(photos, { category, item, face }) {
  return photos
    .filter((p) => isItemPhoto(p) && p.category === category && p.item === item && (face === null || (p.face || null) === (face || null)))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

/** 保存先を変える */
export function moveDestination(photo, { category, face, item }) {
  return { ...photo, category, face: face || null, item };
}

/** 追加日時（例：2026/12/13 14:05） */
export function photoTime(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
