// 屋根面の面積とボルトキャップ（画面や保存に依存しない部分だけ）
//
// 仕様書では屋根面積の拾い方が未決定（次回確認すること）。
// まず使って確かめるため、ユーザー承認のうえ「幅 × 長さ × 勾配の係数」で計算する（2026-12-13）。

function round2(n) { return Math.round(n * 100) / 100; }
function f2(n) { return n.toFixed(2); }

/** 勾配の選択肢（寸）。0 は平ら */
export const PITCHES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** 勾配の係数 = √(1 + (寸/10)²)。小数3桁 */
export function pitchFactor(pitch) {
  return Math.round(Math.sqrt(1 + (pitch / 10) ** 2) * 1000) / 1000;
}

export function pitchLabel(pitch) {
  return pitch === 0 ? '0寸（平ら）' : `${pitch}寸`;
}

/**
 * 屋根の種類（2026-12-17 ユーザー承認）。
 * 陸屋根は防水として、平場（幅 × 長さ・勾配なし）・立ち上がり・ドレンを数え、屋根の塗装面積とは分けて合計する。
 */
export const ROOF_KINDS = [
  { key: 'slate', label: 'スレート（カラーベスト・コロニアル）' },
  { key: 'metal', label: '金属屋根（ガルバリウム・トタン・瓦棒）' },
  { key: 'cement', label: 'セメント瓦・モニエル瓦' },
  { key: 'folded', label: '折板' },
  { key: 'flat', label: '陸屋根（防水）' },
];

/** 屋根の形（大屋根で選ぶ。記録用で、面積の計算は変わらない） */
export const ROOF_SHAPES = [
  { key: 'kirizuma', label: '切妻' },
  { key: 'yosemune', label: '寄棟' },
  { key: 'katanagare', label: '片流れ' },
];

/**
 * 折板の形と係数（山の分だけ実際の面積が増える割合）。
 * 係数は仮の値（2026-12-17 ユーザー承認。あとから画面で書き換えられる）。
 */
export const FOLDED_PROFILES = [
  { key: 'kasane88', label: '重ね式（山高88）', factor: 1.5 },
  { key: 'kasane150', label: '重ね式（山高150）', factor: 1.7 },
  { key: 'haze', label: 'はぜ締め式・嵌合式', factor: 1.4 },
  { key: 'other', label: 'その他', factor: null },
];

/**
 * 屋根の役割：'main' 大屋根（現場に1つ）／'lower' 下屋根（外壁の面ごと）／'other' その他の屋根面（前からある屋根1、屋根2…）
 */
export function roofRole(roof) {
  return roof.role === 'main' || roof.role === 'lower' ? roof.role : 'other';
}

/** 幅・長さの欄の呼び名（大屋根は幅・奥行、下屋根は長さ・出幅） */
export function roofFieldNames(roof) {
  const role = roofRole(roof);
  if (role === 'main') return { width: '幅', length: '奥行' };
  if (role === 'lower') return { width: '長さ', length: '出幅' };
  return { width: '幅', length: '長さ' };
}

export function mainRoof(site) {
  return roofList(site).find((r) => roofRole(r) === 'main') || null;
}

export function lowerRoofs(site, faceKey) {
  return roofList(site).filter((r) => roofRole(r) === 'lower' && r.faceKey === faceKey);
}

export function otherRoofs(site) {
  return roofList(site).filter((r) => roofRole(r) === 'other');
}

/** 屋根の種類。まだ選んでいない屋根面は null（前からある「折板屋根」の印は折板として扱う） */
export function roofKind(roof) {
  if (roof.kind) return roof.kind;
  return roof.folded ? 'folded' : null;
}

export function roofKindLabel(kind) {
  const k = ROOF_KINDS.find((x) => x.key === kind);
  return k ? k.label : '';
}

export function isFlatRoof(roof) {
  return roofKind(roof) === 'flat';
}

export function roofList(site) {
  return (site && site.roofs) || [];
}

/** 次の屋根面の名前（屋根1、屋根2…で使われていない番号） */
export function nextRoofLabel(site) {
  const used = new Set(roofList(site).map((r) => r.label));
  let n = 1;
  while (used.has(`屋根${n}`)) n += 1;
  return `屋根${n}`;
}

export function createRoof(label, id) {
  return {
    id, label, kind: null, width: null, length: null, pitch: null, folded: false, boltRows: [], boltExtra: null,
    perimeter: null, upHeight: null, drains: null, note: '',
  };
}

/** 大屋根を作る（現場に1つだけ） */
export function addMainRoof(site, id) {
  if (mainRoof(site)) return site;
  return { ...site, roofs: [...roofList(site), { ...createRoof('大屋根', id), role: 'main', shape: null }] };
}

/** その面の下屋根を作る。名前は「正面の下屋根」、2つ目からは「正面の下屋根2」 */
export function addLowerRoof(site, faceKey, faceLabelText, id) {
  const base = `${faceLabelText}の下屋根`;
  const used = new Set(roofList(site).map((r) => r.label));
  let label = base;
  let n = 2;
  while (used.has(label)) { label = `${base}${n}`; n += 1; }
  return { ...site, roofs: [...roofList(site), { ...createRoof(label, id), role: 'lower', faceKey }] };
}

/** 面を削除したとき、その面の下屋根も消す */
export function removeLowerRoofsOf(site, faceKey) {
  if (!site.roofs) return site;
  return { ...site, roofs: roofList(site).filter((r) => !(roofRole(r) === 'lower' && r.faceKey === faceKey)) };
}

/** 折板の形を選ぶ：係数を自動で入れる（その他は空にして自分で入れてもらう） */
export function setFoldedProfile(site, id, profileKey) {
  const p = FOLDED_PROFILES.find((x) => x.key === profileKey);
  // 前からある「折板屋根」の印だけの屋根面も、形を選んだら種類を折板にして係数を掛ける
  return updateRoof(site, id, { kind: 'folded', folded: true, foldedProfile: profileKey, foldedFactor: p ? p.factor : null, foldedFactorManual: false });
}

/** 折板の係数を自分で書き換える */
export function setFoldedFactor(site, id, factor) {
  return updateRoof(site, id, { foldedFactor: factor, foldedFactorManual: true });
}

export function addRoof(site, id) {
  return { ...site, roofs: [...roofList(site), createRoof(nextRoofLabel(site), id)] };
}

export function removeRoof(site, id) {
  return { ...site, roofs: roofList(site).filter((r) => r.id !== id) };
}

export function updateRoof(site, id, changes) {
  return { ...site, roofs: roofList(site).map((r) => (r.id === id ? { ...r, ...changes } : r)) };
}

/** 折板屋根にしたとき、計算行が1つもなければ1行目を用意する */
export function setFolded(site, id, folded) {
  const roof = roofList(site).find((r) => r.id === id);
  const boltRows = folded && !roof.boltRows.length ? [{ perRow: null, rows: null }] : roof.boltRows;
  return updateRoof(site, id, { folded, boltRows });
}

/** 屋根の種類を変える。折板にしたときはボルトキャップの計算行を用意する */
export function setRoofKind(site, id, kind) {
  const roof = roofList(site).find((r) => r.id === id);
  const folded = kind === 'folded';
  const boltRows = folded && !roof.boltRows.length ? [{ perRow: null, rows: null }] : roof.boltRows;
  return updateRoof(site, id, { kind, folded, boltRows });
}

export function addBoltRow(site, id) {
  const roof = roofList(site).find((r) => r.id === id);
  return updateRoof(site, id, { boltRows: [...roof.boltRows, { perRow: null, rows: null }] });
}

export function updateBoltRow(site, id, index, changes) {
  const roof = roofList(site).find((r) => r.id === id);
  return updateRoof(site, id, { boltRows: roof.boltRows.map((row, i) => (i === index ? { ...row, ...changes } : row)) });
}

export function removeBoltRow(site, id, index) {
  const roof = roofList(site).find((r) => r.id === id);
  return updateRoof(site, id, { boltRows: roof.boltRows.filter((_, i) => i !== index) });
}

/**
 * 屋根面の面積 = 幅 × 長さ × 勾配の係数。未入力があれば算出しない（ゼロ扱いしない）。
 * 陸屋根（防水）は平場 = 幅 × 長さ（勾配なし）。
 */
export function roofArea(roof) {
  const missing = [];
  const names = roofFieldNames(roof);
  if (roof.width == null) missing.push(names.width);
  if (roof.length == null) missing.push(names.length);
  if (isFlatRoof(roof)) {
    if (missing.length) return { area: null, missing, formula: '' };
    const flat = round2(roof.width * roof.length);
    return { area: flat, missing, formula: `${f2(roof.width)} × ${f2(roof.length)} = ${f2(flat)} ㎡（平場）` };
  }
  if (roof.pitch == null) missing.push('勾配');
  // 折板（種類で選んだもの）は折板の係数も掛ける。前からある「折板屋根」の印だけの屋根面は今までどおり掛けない
  const folded = roof.kind === 'folded';
  if (folded && roof.foldedFactor == null) missing.push('折板の係数');
  if (missing.length) return { area: null, missing, formula: '' };
  const factor = pitchFactor(roof.pitch);
  const fold = folded ? roof.foldedFactor : 1;
  const area = round2(roof.width * roof.length * factor * fold);
  let expr = roof.pitch === 0
    ? `${f2(roof.width)} × ${f2(roof.length)}`
    : `${f2(roof.width)} × ${f2(roof.length)} × ${factor.toFixed(3)}（${roof.pitch}寸）`;
  if (folded) expr += ` × ${f2(fold)}（折板）`;
  // 「（4寸）= 43.08 ㎡」のように、かっこの後ろは前と同じく空白を入れない
  return { area, missing, formula: `${expr}${expr.endsWith('）') ? '' : ' '}= ${f2(area)} ㎡` };
}

/**
 * 折板屋根のボルトキャップ（仕様書どおり）
 * 各行「1列の個数 × 列数」の小計 ＋ 手入力の追加分（任意）。
 * 必須の個数・列数が未入力なら算出しない。
 */
export function boltCaps(roof) {
  if (!roof.folded) return { total: null, missing: 0, rows: [], formula: '' };
  let missing = 0;
  const rows = roof.boltRows.map((r) => {
    if (r.perRow == null) missing += 1;
    if (r.rows == null) missing += 1;
    return r.perRow != null && r.rows != null ? r.perRow * r.rows : null;
  });
  if (!roof.boltRows.length) missing += 1;
  if (missing) return { total: null, missing, rows, formula: '' };
  const extra = roof.boltExtra || 0; // 手入力の追加分は任意（仕様書）
  const total = rows.reduce((s, v) => s + v, 0) + extra;
  const parts = roof.boltRows.map((r) => `${r.perRow}個×${r.rows}列`);
  if (extra) parts.push(`手入力${extra}個`);
  return { total, missing, rows, formula: `${parts.join('＋')}＝${total}個` };
}

/**
 * 陸屋根（防水）の立ち上がりとドレン。陸屋根でなければ null。
 * 立ち上がり = 周りの長さ × 立ち上がりの高さ。ドレンは個数（0 も入力として扱う）。
 */
export function flatRoofParts(roof) {
  if (!isFlatRoof(roof)) return null;
  const missing = [];
  if (roof.perimeter == null) missing.push('周りの長さ');
  if (roof.upHeight == null) missing.push('立ち上がりの高さ');
  const upstand = roof.perimeter != null && roof.upHeight != null ? round2(roof.perimeter * roof.upHeight) : null;
  if (roof.drains == null) missing.push('ドレンの数');
  return {
    upstand,
    upstandFormula: upstand == null ? '' : `${f2(roof.perimeter)} × ${f2(roof.upHeight)} = ${f2(upstand)} ㎡（立ち上がり）`,
    drains: roof.drains == null ? null : roof.drains,
    missing,
  };
}

/** 屋根面ごとの未入力件数（幅・長さ・勾配＋ボルトキャップの個数・列数＋陸屋根の立ち上がり・ドレン） */
export function roofMissingCount(roof) {
  const flat = flatRoofParts(roof);
  return roofArea(roof).missing.length + boltCaps(roof).missing + (flat ? flat.missing.length : 0);
}

export function roofsMissingCount(site) {
  return roofList(site).reduce((s, r) => s + roofMissingCount(r), 0);
}

function sum(values) {
  const known = values.filter((v) => v != null);
  if (!known.length) return { value: null, status: 'none' };
  return { value: round2(known.reduce((s, v) => s + v, 0)), status: known.length === values.length ? 'complete' : 'partial' };
}

/**
 * 屋根面積の合計（陸屋根は防水として別に数えるので入れない）。屋根面がなければ未算出。
 * 屋根面が陸屋根だけのときは status 'na'（屋根の塗装面積はない）。
 */
export function roofTotal(site) {
  const roofs = roofList(site);
  const pitched = roofs.filter((r) => !isFlatRoof(r));
  if (roofs.length && !pitched.length) return { value: null, status: 'na' };
  return sum(pitched.map((r) => roofArea(r).area));
}

/** 防水（陸屋根）の合計：平場・立ち上がり（㎡）・ドレン（個）。陸屋根がなければ null（表示しない） */
// extra：ベランダなど面ごとの防水 [{ flat, upstand, drains }]（2026-12-17 追加）
export function waterproofTotal(site, extra = []) {
  const rows = [
    ...roofList(site).filter(isFlatRoof).map((r) => ({ flat: roofArea(r).area, ...flatRoofParts(r) })),
    ...extra,
  ];
  if (!rows.length) return null;
  return {
    flat: sum(rows.map((x) => x.flat)),
    upstand: sum(rows.map((x) => x.upstand)),
    drains: sum(rows.map((x) => x.drains)),
  };
}

/** ボルトキャップの合計（折板屋根の屋根面だけ）。折板屋根がなければ null（表示しない） */
export function boltCapTotal(site) {
  const folded = roofList(site).filter((r) => r.folded);
  if (!folded.length) return null;
  return sum(folded.map((r) => boltCaps(r).total));
}
