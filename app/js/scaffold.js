// 足場と外注（画面や保存に依存しない部分だけ）。2026-12-17 追加
// 足場の面積（架面積）＝（建物の周りの長さ ＋ 8m）×（高さ ＋ 1m）。ユーザー承認の「おすすめの出し方」。
// 周りの長さは空なら全ての面の横幅の合計、高さは空ならいちばん高い外壁（高点・低点の面は高点）を使う。
import { faceList, getWall } from './faces.js';

function round2(n) { return Math.round(n * 100) / 100; }
function f2(n) { return n.toFixed(2); }

export const SCAFFOLD_EXTRA_LENGTH = 8; // 周りに足す長さ（m）
export const SCAFFOLD_EXTRA_HEIGHT = 1; // 高さに足す長さ（m）

const EMPTY_SCAFFOLD = { perimeter: null, height: null };

export function getScaffold(site) {
  return { ...EMPTY_SCAFFOLD, ...((site && site.scaffold) || {}) };
}

export function setScaffold(site, changes) {
  return { ...site, scaffold: { ...getScaffold(site), ...changes } };
}

/** 建物の周りの長さ：入力があればそれ。なければ全ての面の横幅の合計（どこかの面が空なら null） */
export function scaffoldPerimeter(site) {
  const s = getScaffold(site);
  if (s.perimeter != null) return { value: s.perimeter, auto: false };
  const widths = faceList(site).map((f) => getWall(site, f.key).width);
  if (widths.some((w) => w == null)) return { value: null, auto: true };
  return { value: round2(widths.reduce((a, w) => a + w, 0)), auto: true };
}

/** 高さ：入力があればそれ。なければ入力済みの面のうち、いちばん高い外壁（高点・低点の面は高点） */
export function scaffoldHeight(site) {
  const s = getScaffold(site);
  if (s.height != null) return { value: s.height, auto: false };
  const hs = faceList(site).map((f) => {
    const w = getWall(site, f.key);
    return w.slope ? (w.high != null ? w.high : w.height) : w.height;
  }).filter((h) => h != null);
  return { value: hs.length ? Math.max(...hs) : null, auto: true };
}

export function scaffoldArea(site) {
  const p = scaffoldPerimeter(site);
  const h = scaffoldHeight(site);
  const missing = [];
  if (p.value == null) missing.push('建物の周りの長さ');
  if (h.value == null) missing.push('高さ');
  if (missing.length) return { area: null, missing, formula: '', perimeter: p, height: h };
  const area = round2((p.value + SCAFFOLD_EXTRA_LENGTH) * (h.value + SCAFFOLD_EXTRA_HEIGHT));
  return {
    area, missing, perimeter: p, height: h,
    formula: `（${f2(p.value)} ＋ ${SCAFFOLD_EXTRA_LENGTH}）×（${f2(h.value)} ＋ ${SCAFFOLD_EXTRA_HEIGHT}）= ${f2(area)} ㎡`,
  };
}

/** 現場の合計用：足場の面積（算出できなければ未算出） */
export function scaffoldTotal(site) {
  const a = scaffoldArea(site);
  return a.area == null ? { value: null, status: 'none' } : { value: a.area, status: 'complete' };
}

// ===== 外注（足場・防水・シーリング。現場全体で1つ） =====
export const OUTSOURCE_KEYS = ['scaffold', 'waterproof', 'sealing'];

export function isOutsourced(site, key) {
  return !!(site && site.outsource && site.outsource[key]);
}

export function setOutsourced(site, key, on) {
  return { ...site, outsource: { ...((site && site.outsource) || {}), [key]: !!on } };
}
