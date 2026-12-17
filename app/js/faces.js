// 面ごとの入力データと外壁の計算（画面や保存に依存しない部分だけ）
import { roofsMissingCount, removeLowerRoofsOf } from './roofs.js';
import { isNoWork } from './work.js';

/** 面（デザイン案の順）。左右は建物の正面に向かって決める */
export const FACES = [
  { key: 'front', label: '正面' },
  { key: 'right', label: '右面' },
  { key: 'back', label: '裏面' },
  { key: 'left', label: '左面' },
];

/** その現場の面：常に表示する4面 ＋ 追加した面（追加した順） */
export function faceList(site) {
  return [...FACES, ...((site && site.extraFaces) || [])];
}

export function faceLabel(key, site) {
  const f = faceList(site).find((x) => x.key === key);
  return f ? f.label : '';
}

export function isExtraFace(site, key) {
  return ((site && site.extraFaces) || []).some((f) => f.key === key);
}

/** 追加する面の名前の問題（なければ空文字） */
export function faceNameError(site, label) {
  const name = (label || '').trim();
  if (!name) return '面の名前を入力してください';
  const n = name.normalize('NFKC');
  if (faceList(site).some((f) => f.label.normalize('NFKC') === n)) return `「${name}」はもうあります。別の名前にしてください`;
  return '';
}

export function addFace(site, label, key) {
  return { ...site, extraFaces: [...(site.extraFaces || []), { key, label: label.trim() }] };
}

/** 追加した面を削除（入力した数値も消える）。常に表示する4面は消せない */
export function removeFace(site, key) {
  if (!isExtraFace(site, key)) return site;
  const faces = { ...(site.faces || {}) };
  delete faces[key];
  // その面の下屋根も一緒に消す
  return removeLowerRoofsOf({ ...site, extraFaces: site.extraFaces.filter((f) => f.key !== key), faces }, key);
}

// slope：高点・低点で入れる面（切妻の妻側・片流れの側面など）。true のとき height は低点、high は高点
const EMPTY_WALL = { width: null, height: null, opening: null, openingNone: false, slope: false, high: null };

export function getWall(site, faceKey) {
  const wall = site.faces && site.faces[faceKey] && site.faces[faceKey].wall;
  return { ...EMPTY_WALL, ...(wall || {}) };
}

/** 指定した面の外壁だけを変えた新しい現場を返す（元の現場は変えない） */
export function setWall(site, faceKey, changes) {
  const faces = { ...(site.faces || {}) };
  const face = { ...(faces[faceKey] || {}) };
  face.wall = { ...getWall(site, faceKey), ...changes };
  faces[faceKey] = face;
  return { ...site, faces };
}

/** 入力欄の文字 → 数値。空なら null（未入力）。数字として読めない・マイナスなら NaN */
export function parseNumber(text) {
  const t = (text || '').normalize('NFKC').replace(/[、，,]/g, '.').trim();
  if (!t) return null;
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return NaN;
  return Number(t);
}

function round2(n) { return Math.round(n * 100) / 100; }
function f2(n) { return n.toFixed(2); }

const NO_WINDOWS = { hasWindows: false, area: 0, sash: null, missing: 0 };

/**
 * 外壁の面積 = 幅 × 高さ − 開口（仕様書どおり）
 * 高点・低点で入れる面は 幅 ×（低点 ＋ 高点）÷ 2 − 開口（2026-12-17 ユーザー承認）
 * 開口 = 窓（幅×高さ×数）＋ その他の開口。窓を登録していない現場は「開口」を直接入力。
 * 未入力の欄があれば算出しない（ゼロ扱いしない）。
 */
export function wallResult(wall, win = NO_WINDOWS) {
  const missing = [];
  if (wall.width == null) missing.push('横幅');
  if (wall.height == null) missing.push(wall.slope ? '低点' : '高さ');
  if (wall.slope && wall.high == null) missing.push('高点');
  if (win.missing > 0) missing.push('窓の数');
  if (!wall.openingNone && wall.opening == null) missing.push(win.hasWindows ? 'その他の開口' : '開口');
  if (missing.length) return { area: null, missing, error: null, formula: '' };

  if (wall.slope && wall.high < wall.height) {
    return { area: null, missing, error: '高点が低点より低くなっています。数字を確認してください', formula: '' };
  }
  const gross = wall.slope ? wall.width * (wall.height + wall.high) / 2 : wall.width * wall.height;
  const other = wall.openingNone ? 0 : wall.opening;
  const opening = round2(win.area + other);
  if (opening > gross) {
    return { area: null, missing, error: '開口が外壁の面積より大きくなっています。数字を確認してください', formula: '' };
  }
  const area = round2(gross - opening);
  const base = wall.slope
    ? `${f2(wall.width)} ×（${f2(wall.height)} ＋ ${f2(wall.high)}）÷ 2`
    : `${f2(wall.width)} × ${f2(wall.height)}`;
  let formula;
  if (opening === 0) formula = `${base} = ${f2(area)} ㎡`;
  else if (!win.hasWindows) formula = `${base} − ${f2(other)} = ${f2(area)} ㎡`;
  else formula = `${base} − ${f2(opening)}（窓 ${f2(win.area)} ＋ その他 ${f2(other)}）= ${f2(area)} ㎡`;
  return { area, missing, error: null, formula };
}

// ===== 窓・サッシ周り =====

/** 窓の種類のよく使う名前（仕様書の例） */
export const WINDOW_PRESETS = ['掃き出し窓', '腰窓', '小窓'];

/** サッシ周りの施工辺：標準は上と左右の三方 */
export const DEFAULT_SIDES = { top: true, left: true, right: true, bottom: false };
const SIDE_LABELS = { top: '上', left: '左', right: '右', bottom: '下' };

export function createWindow({ name, width, height, estimated = false, sides = DEFAULT_SIDES }, now, id) {
  return { id, name: (name || '').trim(), width, height, estimated: !!estimated, sides: { ...sides }, createdAt: now.getTime() };
}

/** 登録できない理由（なければ空の配列） */
export function windowErrors({ name, width, height, sides }) {
  const errors = [];
  if (!(name || '').trim()) errors.push('窓の種類を入力してください');
  if (width == null || Number.isNaN(width) || width <= 0) errors.push('幅を数字で入力してください');
  if (height == null || Number.isNaN(height) || height <= 0) errors.push('高さを数字で入力してください');
  if (sides && !Object.values(sides).some(Boolean)) errors.push('シーリングを打つ辺を1つ以上選んでください');
  return errors;
}

/** 窓1つのサッシ周り（m）：上・下は幅、左・右は高さを足す。三方なら 幅＋高さ×2 */
export function sashLength(win) {
  const s = win.sides || DEFAULT_SIDES;
  return round2((s.top ? win.width : 0) + (s.bottom ? win.width : 0) + (s.left ? win.height : 0) + (s.right ? win.height : 0));
}

export function sidesLabel(sides) {
  const list = Object.keys(SIDE_LABELS).filter((k) => sides && sides[k]).map((k) => SIDE_LABELS[k]);
  return list.length === 3 && !sides.bottom ? '三方（上・左・右）' : list.join('・');
}

export function windowSizeLabel(win) {
  return `${f2(win.width)} × ${f2(win.height)} m`;
}

function faceData(site, faceKey) {
  return (site.faces && site.faces[faceKey]) || {};
}

export function getWindowCount(site, faceKey, windowId) {
  const counts = faceData(site, faceKey).windowCounts || {};
  return counts[windowId] == null ? null : counts[windowId];
}

export function isWindowsNone(site, faceKey) {
  return !!faceData(site, faceKey).windowsNone;
}

/** 指定した面のデータを変えた新しい現場を返す（元の現場は変えない） */
export function setFace(site, faceKey, changes) {
  const faces = { ...(site.faces || {}) };
  faces[faceKey] = { ...(faces[faceKey] || {}), ...changes };
  return { ...site, faces };
}

/** 窓の種類を削除（全ての面のその窓の数も消える） */
export function removeWindow(site, windowId) {
  const faces = {};
  for (const [key, face] of Object.entries(site.faces || {})) {
    const counts = { ...(face.windowCounts || {}) };
    delete counts[windowId];
    faces[key] = { ...face, windowCounts: counts };
  }
  return { ...site, windows: (site.windows || []).filter((w) => w.id !== windowId), faces };
}

export function setWindowCount(site, faceKey, windowId, count) {
  const counts = { ...(faceData(site, faceKey).windowCounts || {}) };
  if (count == null) delete counts[windowId]; else counts[windowId] = count;
  return setFace(site, faceKey, { windowCounts: counts, windowsNone: false });
}

/** 窓の数を「−」「＋」で1つずつ。空から「−」は 0、「＋」は 1 */
export function stepCount(count, direction) {
  if (count == null) return direction > 0 ? 1 : 0;
  return Math.max(0, count + direction);
}

/**
 * その面の窓の状態。
 * area：窓の開口面積（㎡）、sash：サッシ周り（m）、missing：数が未入力の窓の種類の数。
 * 未入力があれば area・sash は null（算出しない）。
 */
export function windowStatus(site, faceKey) {
  const windows = site.windows || [];
  if (!windows.length) return NO_WINDOWS;
  if (isWindowsNone(site, faceKey)) return { hasWindows: true, area: 0, sash: 0, missing: 0 };
  let area = 0; let sash = 0; let missing = 0;
  for (const w of windows) {
    const c = getWindowCount(site, faceKey, w.id);
    if (c == null) { missing += 1; continue; }
    area += w.width * w.height * c;
    sash += sashLength(w) * c;
  }
  if (missing) return { hasWindows: true, area: null, sash: null, missing };
  return { hasWindows: true, area: round2(area), sash: round2(sash), missing: 0 };
}

export function wallFor(site, faceKey) {
  return wallResult(getWall(site, faceKey), windowStatus(site, faceKey));
}

// ===== 雨戸 =====

/** その面に付いている窓（数が1以上）。窓の数が未入力のときは null（まだ決められない） */
export function windowsOnFace(site, faceKey) {
  const windows = site.windows || [];
  if (isWindowsNone(site, faceKey)) return [];
  if (windows.some((w) => getWindowCount(site, faceKey, w.id) == null)) return null;
  return windows.filter((w) => getWindowCount(site, faceKey, w.id) > 0);
}

// 窓とは別に足す雨戸（2026-12-17 追加）：面ごとに { id, name, count }。窓を登録していなくても足せる
export function shutterExtras(site, faceKey) {
  return faceData(site, faceKey).shutterExtras || [];
}

/** 足した行の種類：'shutter' 雨戸（枚）/ 'box' シャッターボックス（個）。2026-12-17 追加 */
export const SHUTTER_EXTRA_KINDS = [
  { key: 'shutter', label: '雨戸', unit: '枚' },
  { key: 'box', label: 'シャッターボックス', unit: '個' },
];

export function shutterExtraKind(item) {
  return item && item.kind === 'box' ? 'box' : 'shutter';
}

function extrasOfKind(site, faceKey, kind) {
  return shutterExtras(site, faceKey).filter((x) => shutterExtraKind(x) === kind);
}

/** その面のシャッターボックス（個）。行がなければ total は null（出さない）。空欄は未入力 */
export function shutterBoxStatus(site, faceKey) {
  const rows = extrasOfKind(site, faceKey, 'box');
  if (!rows.length) return { total: null, missing: 0, count: 0 };
  if (isShuttersNone(site, faceKey)) return { total: 0, missing: 0, count: rows.length };
  const missing = rows.filter((x) => x.count == null).length;
  const total = rows.reduce((a, x) => a + (x.count || 0), 0);
  return { total: missing ? null : total, known: total, missing, count: rows.length };
}

/** 現場のシャッターボックス合計。どの面にも行がなければ null（合計に出さない） */
export function shutterBoxTotal(site) {
  const list = faceList(site).map((f) => shutterBoxStatus(site, f.key)).filter((s) => s.count);
  if (!list.length) return null;
  const value = list.reduce((a, s) => a + (s.total != null ? s.total : s.known), 0);
  const missing = list.some((s) => s.missing);
  const allMissing = list.every((s) => s.total == null && s.known === 0 && s.missing === s.count);
  if (allMissing) return { value: null, status: 'none' };
  return { value, status: missing ? 'partial' : 'complete' };
}

export function addShutterExtra(site, faceKey, id) {
  const list = [...shutterExtras(site, faceKey), { id, name: '', count: null }];
  const changes = { shutterExtras: list };
  // 「この面は雨戸なし」中に足したら、なしを外し、窓の分の空欄は 0 にする
  if (isShuttersNone(site, faceKey)) {
    changes.shuttersNone = false;
    const counts = {};
    for (const w of windowsOnFace(site, faceKey) || []) counts[w.id] = 0;
    changes.shutterCounts = counts;
  }
  return setFace(site, faceKey, changes);
}

export function updateShutterExtra(site, faceKey, id, changes) {
  const list = shutterExtras(site, faceKey).map((x) => (x.id === id ? { ...x, ...changes } : x));
  return setFace(site, faceKey, { shutterExtras: list });
}

export function removeShutterExtra(site, faceKey, id) {
  return setFace(site, faceKey, { shutterExtras: shutterExtras(site, faceKey).filter((x) => x.id !== id) });
}

/** 追加した雨戸の表示名（名前が空なら「雨戸N」） */
export function shutterExtraName(site, faceKey, item) {
  const name = (item.name || '').trim();
  if (name) return name;
  const kind = shutterExtraKind(item);
  const label = kind === 'box' ? 'シャッターボックス' : '雨戸';
  return `${label}${extrasOfKind(site, faceKey, kind).findIndex((x) => x.id === item.id) + 1}`;
}

export function getShutterCount(site, faceKey, windowId) {
  const counts = faceData(site, faceKey).shutterCounts || {};
  return counts[windowId] == null ? null : counts[windowId];
}

export function isShuttersNone(site, faceKey) {
  return !!faceData(site, faceKey).shuttersNone;
}

export function setShutterCount(site, faceKey, windowId, count) {
  const counts = { ...(faceData(site, faceKey).shutterCounts || {}) };
  if (count == null) delete counts[windowId]; else counts[windowId] = count;
  return setFace(site, faceKey, { shutterCounts: counts, shuttersNone: false });
}

/**
 * その面の雨戸（枚）。窓にひも付けて、実際の枚数を入力する（窓の数からは決めない）。
 * total：合計枚数（算出できなければ null）、missing：枚数が未入力の窓の種類の数。
 */
export function shutterStatus(site, faceKey) {
  const extras = extrasOfKind(site, faceKey, 'shutter'); // シャッターボックスは別に数える
  const hasWindows = (site.windows || []).length > 0;
  const rows = hasWindows ? windowsOnFace(site, faceKey) : [];
  if (isShuttersNone(site, faceKey)) return { total: 0, missing: 0, rows: rows || [] };
  // 窓も追加した雨戸もなければ、今までどおり（窓がなければ未算出・未入力には数えない）
  if (!hasWindows && !extras.length) return { total: null, missing: 0, rows: [] };
  let total = 0; let missing = 0;
  if (rows == null) total = null; // 窓の数の未入力は窓のほうで数える
  for (const w of rows || []) {
    const c = getShutterCount(site, faceKey, w.id);
    if (c == null) missing += 1; else if (total != null) total += c;
  }
  // 窓とは別に足した雨戸（2026-12-17）
  for (const x of extras) {
    if (x.count == null) missing += 1; else if (total != null) total += x.count;
  }
  return { total: missing || total == null ? null : total, missing, rows: rows || [] };
}

// ===== 雨樋 =====

const EMPTY_GUTTER = { down: null, downNone: false, horizontal: null, horizontalNone: false };

export function getGutter(site, faceKey) {
  return { ...EMPTY_GUTTER, ...(faceData(site, faceKey).gutter || {}) };
}

export function setGutter(site, faceKey, changes) {
  return setFace(site, faceKey, { gutter: { ...getGutter(site, faceKey), ...changes } });
}

/**
 * 縦樋・横樋は、どちらも面ごとに m で直接入力する（2026-12-14 変更）。
 * 「なし」は 0、未入力は 0 にせず null（合計に含めない）。
 */
export function gutterStatus(site, faceKey) {
  const g = getGutter(site, faceKey);
  const missing = [];
  if (!g.downNone && g.down == null) missing.push('縦樋');
  if (!g.horizontalNone && g.horizontal == null) missing.push('横樋');
  const down = g.downNone ? 0 : g.down;
  const horizontal = g.horizontalNone ? 0 : g.horizontal;
  return { down: down == null ? null : down, horizontal: horizontal == null ? null : horizontal, missing };
}

// ===== その他の付帯部 =====

/** 最初から置く項目（デザイン案）。長さ（m）で入れる */
export const OTHER_PRESETS = [
  { id: 'hafu', name: '破風板', unit: 'm' },
  { id: 'hanakakushi', name: '鼻隠し', unit: 'm' },
  { id: 'mizukiri', name: '水切り', unit: 'm' },
  { id: 'makuita', name: '幕板', unit: 'm' },
];
export const OTHER_UNITS = ['m', '㎡', 'か所'];

/** その現場の「その他の付帯部」の項目：最初からの4つ ＋ 追加した項目 */
export function otherItemList(site) {
  return [...OTHER_PRESETS, ...((site && site.otherItems) || [])];
}

export function isCustomOtherItem(site, id) {
  return ((site && site.otherItems) || []).some((x) => x.id === id);
}

/** 「項目を追加」でワンタップで選べる候補（2026-12-14 追加）。単位は選んだあとに変えられる */
export const OTHER_SUGGESTIONS = [
  { name: '軒天', unit: '㎡' },
  { name: 'シャッターボックス', unit: 'か所' },
  { name: '換気ボックス', unit: 'か所' },
  { name: '換気口', unit: 'か所' },
  { name: 'パイプ', unit: 'm' },
  { name: '庇', unit: 'か所' },
  { name: 'ベランダ笠木', unit: 'm' },
];

/** 候補のうち、この現場にまだない項目だけ */
export function otherSuggestions(site) {
  const names = new Set(otherItemList(site).map((x) => x.name.normalize('NFKC')));
  return OTHER_SUGGESTIONS.filter((x) => !names.has(x.name.normalize('NFKC')));
}

export function otherItemError(site, name, unit) {
  const n = (name || '').trim();
  if (!n) return '項目の名前を入力してください';
  if (!OTHER_UNITS.includes(unit)) return '単位を選んでください';
  const key = n.normalize('NFKC');
  if (otherItemList(site).some((x) => x.name.normalize('NFKC') === key)) return `「${n}」はもうあります`;
  return '';
}

export function addOtherItem(site, name, unit, id) {
  return { ...site, otherItems: [...(site.otherItems || []), { id, name: name.trim(), unit }] };
}

/** 追加した項目を削除（全ての面の入力も消える）。最初からの4つは消せない */
export function removeOtherItem(site, id) {
  if (!isCustomOtherItem(site, id)) return site;
  const faces = {};
  for (const [key, face] of Object.entries(site.faces || {})) {
    const others = { ...(face.others || {}) };
    delete others[id];
    faces[key] = { ...face, others };
  }
  return { ...site, otherItems: site.otherItems.filter((x) => x.id !== id), faces };
}

export function getOther(site, faceKey, id) {
  const o = (faceData(site, faceKey).others || {})[id];
  return { value: null, none: false, ...(o || {}) };
}

export function setOther(site, faceKey, id, changes) {
  const others = { ...(faceData(site, faceKey).others || {}) };
  others[id] = { ...getOther(site, faceKey, id), ...changes };
  return setFace(site, faceKey, { others });
}

/** その面の値（「なし」は 0、空欄は null＝未入力） */
export function otherValue(site, faceKey, id) {
  const o = getOther(site, faceKey, id);
  return o.none ? 0 : o.value;
}

export function otherMissing(site, faceKey) {
  return otherItemList(site).filter((x) => otherValue(site, faceKey, x.id) == null);
}

// ===== シーリング（目地・サッシ周り・その他。2026-12-17 追加） =====
// 面ごとに face.sealing = { jointCount, jointLength, items: [{ id, name, length }] }
// 目地の1本の長さは、空ならその面の外壁の高さを使う。何も入れていない欄は未入力に数えない。

const EMPTY_SEALING = { jointCount: null, jointLength: null, items: [] };

export function getSealing(site, faceKey) {
  const s = faceData(site, faceKey).sealing || {};
  return { ...EMPTY_SEALING, ...s, items: s.items || [] };
}

export function setSealing(site, faceKey, changes) {
  return setFace(site, faceKey, { sealing: { ...getSealing(site, faceKey), ...changes } });
}

export function addSealingItem(site, faceKey, id) {
  return setSealing(site, faceKey, { items: [...getSealing(site, faceKey).items, { id, name: '', length: null }] });
}

export function updateSealingItem(site, faceKey, id, changes) {
  return setSealing(site, faceKey, {
    items: getSealing(site, faceKey).items.map((x) => (x.id === id ? { ...x, ...changes } : x)),
  });
}

export function removeSealingItem(site, faceKey, id) {
  return setSealing(site, faceKey, { items: getSealing(site, faceKey).items.filter((x) => x.id !== id) });
}

/**
 * 目地の1本の長さ：入力があればそれ、なければ外壁の高さ（auto: true）。
 * 高点・低点の面は（低点＋高点）÷ 2（平均の長さ。どちらかが空なら null）
 */
export function jointLengthFor(site, faceKey) {
  const s = getSealing(site, faceKey);
  if (s.jointLength != null) return { value: s.jointLength, auto: false, slope: false };
  const w = getWall(site, faceKey);
  if (w.slope) {
    const v = w.height == null || w.high == null ? null : round2((w.height + w.high) / 2);
    return { value: v, auto: true, slope: true };
  }
  return { value: w.height == null ? null : w.height, auto: true, slope: false };
}

/** その他の項目の表示名（名前が空なら「その他」） */
export function sealingItemName(item) {
  return (item.name || '').trim() || 'その他';
}

/**
 * その面のシーリング。
 * joint：目地（m。本数を入れていなければ used:false で数えない）
 * sash：サッシ周り（窓から自動。窓を登録していなければ used:false）
 * items：その他（名前か長さを入れた行だけ）
 * missing：途中まで入れて足りない欄（未入力に数える）
 * total：分かっている分の合計、partial：足りない分があるか
 */
export function sealingStatus(site, faceKey) {
  const s = getSealing(site, faceKey);
  const missing = [];
  const len = jointLengthFor(site, faceKey);
  const jointUsed = s.jointCount != null || s.jointLength != null;
  let jointValue = null;
  if (jointUsed) {
    if (s.jointCount == null) missing.push('目地の本数');
    else if (len.value == null) missing.push('目地の1本の長さ');
    else jointValue = round2(s.jointCount * len.value);
  }
  const win = windowStatus(site, faceKey);
  const items = s.items
    .filter((x) => (x.name || '').trim() || x.length != null)
    .map((x) => ({ ...x, label: sealingItemName(x) }));
  for (const x of items) if (x.length == null) missing.push(`${x.label}の長さ`);

  const parts = [];
  if (jointUsed) parts.push({ key: 'joint', label: '目地', value: jointValue });
  if (win.hasWindows) parts.push({ key: 'sash', label: 'サッシ周り', value: win.sash });
  for (const x of items) parts.push({ key: `item:${x.id}`, label: x.label, value: x.length });
  const known = parts.filter((p) => p.value != null);
  const total = known.length ? round2(known.reduce((a, p) => a + p.value, 0)) : null;
  const partial = known.length !== parts.length;
  let formula = '';
  if (known.length) {
    const terms = known.map((p) => (p.key === 'joint'
      ? `目地 ${s.jointCount}本 × ${f2(len.value)}`
      : `${p.label} ${f2(p.value)}`));
    formula = `${terms.join(' ＋ ')} = ${f2(total)} m`;
  }
  return {
    joint: { used: jointUsed, value: jointValue, count: s.jointCount, length: len },
    sash: { used: win.hasWindows, value: win.sash },
    items, missing, total, partial, formula,
  };
}

// ===== 防水（付帯部タブ：ベランダ・バルコニー・庇など。2026-12-17 追加） =====
// 面ごとに face.waterproofs = [{ id, name, kind, width, depth, perimeter, upHeight, drains, note }]
// 追加した場所だけ数える（ない面は何もしない）。追加した場所の空欄は未入力に数える。

export const WATERPROOF_KINDS = [
  { key: 'urethane', label: 'ウレタン' },
  { key: 'frp', label: 'FRP' },
  { key: 'sheet', label: 'シート' },
  { key: 'other', label: 'その他' },
];

export function waterproofList(site, faceKey) {
  return faceData(site, faceKey).waterproofs || [];
}

export function addWaterproof(site, faceKey, id) {
  const item = { id, name: '', kind: null, width: null, depth: null, perimeter: null, upHeight: null, drains: null, note: '' };
  return setFace(site, faceKey, { waterproofs: [...waterproofList(site, faceKey), item] });
}

export function updateWaterproof(site, faceKey, id, changes) {
  return setFace(site, faceKey, {
    waterproofs: waterproofList(site, faceKey).map((x) => (x.id === id ? { ...x, ...changes } : x)),
  });
}

export function removeWaterproof(site, faceKey, id) {
  return setFace(site, faceKey, { waterproofs: waterproofList(site, faceKey).filter((x) => x.id !== id) });
}

/** 表示名（名前が空なら「防水1」「防水2」…） */
export function waterproofName(site, faceKey, item) {
  const n = (item.name || '').trim();
  if (n) return n;
  return `防水${waterproofList(site, faceKey).findIndex((x) => x.id === item.id) + 1}`;
}

/** 1か所の防水：平場＝幅×奥行、立ち上がり＝周りの長さ×高さ（㎡）、ドレン（個） */
export function waterproofParts(item) {
  const missing = [];
  if (item.width == null) missing.push('幅');
  if (item.depth == null) missing.push('奥行');
  if (item.perimeter == null) missing.push('周りの長さ');
  if (item.upHeight == null) missing.push('立ち上がりの高さ');
  if (item.drains == null) missing.push('ドレンの数');
  const flat = item.width != null && item.depth != null ? round2(item.width * item.depth) : null;
  const upstand = item.perimeter != null && item.upHeight != null ? round2(item.perimeter * item.upHeight) : null;
  return {
    flat, upstand, drains: item.drains == null ? null : item.drains, missing,
    flatFormula: flat == null ? '' : `${f2(item.width)} × ${f2(item.depth)} = ${f2(flat)} ㎡`,
    upstandFormula: upstand == null ? '' : `${f2(item.perimeter)} × ${f2(item.upHeight)} = ${f2(upstand)} ㎡`,
  };
}

/** その面の防水の未入力（場所の名前つき） */
export function waterproofMissing(site, faceKey) {
  return waterproofList(site, faceKey)
    .map((x) => ({ name: waterproofName(site, faceKey, x), missing: waterproofParts(x).missing }))
    .filter((x) => x.missing.length);
}

/** 全ての面の防水（現場の合計で陸屋根と一緒に足す） */
export function faceWaterproofRows(site) {
  return faceList(site).flatMap((f) => waterproofList(site, f.key).map(waterproofParts));
}

// ===== 補修（外壁タブ：チェックを付けた補修だけ数量を入れる。2026-12-17 追加） =====
// 種類は現場ごと（最初からの5つ ＋ 追加した種類 site.repairItems）。面ごとに face.repairs[id] = { on, value }
// チェックなし＝その面にはない（数えない）。チェックありで数量が空なら未入力。

export const REPAIR_PRESETS = [
  { id: 'crack', name: 'クラック', unit: 'm' },
  { id: 'bakuretsu', name: '爆裂', unit: 'か所' },
  { id: 'uki', name: '浮き', unit: '㎡' },
  { id: 'hagare', name: '剥がれ', unit: '㎡' },
  { id: 'kake', name: '欠け', unit: 'か所' },
];
export const REPAIR_UNITS = ['m', '㎡', 'か所'];

export function repairItemList(site) {
  return [...REPAIR_PRESETS, ...((site && site.repairItems) || [])];
}

export function isCustomRepairItem(site, id) {
  return ((site && site.repairItems) || []).some((x) => x.id === id);
}

export function repairItemError(site, name, unit) {
  const n = (name || '').trim();
  if (!n) return '補修の名前を入力してください';
  if (!REPAIR_UNITS.includes(unit)) return '単位を選んでください';
  const key = n.normalize('NFKC');
  if (repairItemList(site).some((x) => x.name.normalize('NFKC') === key)) return `「${n}」はもうあります`;
  return '';
}

export function addRepairItem(site, name, unit, id) {
  return { ...site, repairItems: [...(site.repairItems || []), { id, name: name.trim(), unit }] };
}

/** 追加した種類を削除（全ての面の入力も消える）。最初からの5つは消せない */
export function removeRepairItem(site, id) {
  if (!isCustomRepairItem(site, id)) return site;
  const faces = {};
  for (const [key, face] of Object.entries(site.faces || {})) {
    const repairs = { ...(face.repairs || {}) };
    delete repairs[id];
    faces[key] = { ...face, repairs };
  }
  return { ...site, repairItems: site.repairItems.filter((x) => x.id !== id), faces };
}

export function getRepair(site, faceKey, id) {
  return { on: false, value: null, ...((faceData(site, faceKey).repairs || {})[id] || {}) };
}

export function setRepair(site, faceKey, id, changes) {
  const repairs = { ...(faceData(site, faceKey).repairs || {}) };
  repairs[id] = { ...getRepair(site, faceKey, id), ...changes };
  return setFace(site, faceKey, { repairs });
}

/** チェックを付けたのに数量が空の補修 */
export function repairMissing(site, faceKey) {
  return repairItemList(site).filter((x) => {
    const r = getRepair(site, faceKey, x.id);
    return r.on && r.value == null;
  });
}

/** 補修の種類ごとの合計（どこかの面でチェックを付けた種類だけ） */
export function repairTotals(site) {
  return repairItemList(site).flatMap((item) => {
    const vals = faceList(site).map((f) => getRepair(site, f.key, item.id)).filter((r) => r.on).map((r) => r.value);
    return vals.length ? [{ ...item, ...sumFaces(vals) }] : [];
  });
}

export function wallMissingMessage(label, missing) {
  if (!missing.length) return '';
  return `${label}の外壁は${missing.join('・')}が未入力です。${label}の面積は合計に含まれていません`;
}

/** その面の未入力の件数：外壁の欄（横幅・高さ・開口）＋ 数が未入力の窓の種類 */
export function faceMissingCount(site, faceKey) {
  const wallMissing = wallFor(site, faceKey).missing.filter((m) => m !== '窓の数').length;
  return wallMissing + windowStatus(site, faceKey).missing
    + shutterStatus(site, faceKey).missing + shutterBoxStatus(site, faceKey).missing + gutterStatus(site, faceKey).missing.length
    + otherMissing(site, faceKey).length
    // 施工「なし」のシーリング・防水は未入力に数えない（2026-12-17）
    + (isNoWork(site, 'sealing') ? 0 : sealingStatus(site, faceKey).missing.length)
    + (isNoWork(site, 'waterproof') ? 0 : waterproofMissing(site, faceKey).reduce((a, x) => a + x.missing.length, 0))
    + repairMissing(site, faceKey).length;
}

/** 現場全体の未入力件数：全ての面 ＋ 屋根面 */
export function siteMissingCount(site) {
  return faceList(site).reduce((sum, f) => sum + faceMissingCount(site, f.key), 0) + roofsMissingCount(site);
}

/** 一覧の「要確認」バッジ：未入力の項目が1件でもあれば true（メモの「あとで確認」は含めない） */
export function needsCheck(site) {
  return siteMissingCount(site) > 0;
}

export function firstMissingFace(site) {
  const f = faceList(site).find((x) => faceMissingCount(site, x.key) > 0);
  return f ? f.key : null;
}

/** 面ごとの値の合計。status: 'none' 未算出 / 'partial' 暫定 / 'complete' 全面算出 */
function sumFaces(values) {
  const known = values.filter((a) => a != null);
  if (!known.length) return { value: null, status: 'none' };
  const value = round2(known.reduce((s, a) => s + a, 0));
  return { value, status: known.length === values.length ? 'complete' : 'partial' };
}

/** 全ての面のサッシ周り合計（＝シーリング）。窓を登録していなければ未算出 */
export function sashTotal(site) {
  if (!(site.windows || []).length) return { value: null, status: 'none' };
  return sumFaces(faceList(site).map((f) => windowStatus(site, f.key).sash));
}

/**
 * シーリングの合計（m）＝ サッシ周り ＋ 目地 ＋ その他。
 * 目地・その他をどの面にも入れていなければ、今までどおりサッシ周りの合計だけ（parts は null）。
 */
export function sealingTotal(site) {
  const sash = sashTotal(site);
  const faces = faceList(site).map((f) => sealingStatus(site, f.key));
  const jointFaces = faces.filter((x) => x.joint.used);
  const items = faces.flatMap((x) => x.items);
  if (!jointFaces.length && !items.length) return { ...sash, parts: null };
  const joint = jointFaces.length ? sumFaces(jointFaces.map((x) => x.joint.value)) : null;
  const other = items.length ? sumFaces(items.map((x) => x.length)) : null;
  const comps = [sash, joint, other].filter(Boolean);
  const known = comps.filter((c) => c.value != null);
  const value = known.length ? round2(known.reduce((a, c) => a + c.value, 0)) : null;
  let status = 'partial';
  if (comps.every((c) => c.status === 'none')) status = 'none';
  else if (comps.every((c) => c.status === 'complete')) status = 'complete';
  return { value, status, parts: { joint, sash, other } };
}

/** 雨戸の合計（枚）。窓を登録していなければ未算出 */
export function shutterTotal(site) {
  const any = (site.windows || []).length || faceList(site).some((f) => extrasOfKind(site, f.key, 'shutter').length || isShuttersNone(site, f.key));
  if (!any) return { value: null, status: 'none' };
  return sumFaces(faceList(site).map((f) => shutterStatus(site, f.key).total));
}

export function gutterDownTotal(site) {
  return sumFaces(faceList(site).map((f) => gutterStatus(site, f.key).down));
}

export function gutterHorizontalTotal(site) {
  return sumFaces(faceList(site).map((f) => gutterStatus(site, f.key).horizontal));
}

/** その他の付帯部の項目ごとの合計 */
export function otherTotals(site) {
  return otherItemList(site).map((item) => ({
    ...item,
    ...sumFaces(faceList(site).map((f) => otherValue(site, f.key, item.id))),
  }));
}

/** 全ての面の外壁合計 */
export function wallTotal(site) {
  return sumFaces(faceList(site).map((f) => wallFor(site, f.key).area));
}

export function circled(n) {
  if (!n || n < 1) return '';
  if (n <= 20) return String.fromCharCode(0x2460 + n - 1);
  return `(${n})`;
}

/** 「−」「＋」：0.1 ずつ。0 未満にはしない。空のときは「＋」で 0.1、「−」では何もしない */
export function stepValue(value, direction) {
  if (value == null) return direction > 0 ? 0.1 : null;
  return Math.max(0, round2(value + direction * 0.1));
}
