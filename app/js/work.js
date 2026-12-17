// 施工のしかた（足場・防水・シーリング。現場全体で1つ）：自社／外注／なし
// 2026-12-17 追加。前の「外注する（true）」はそのまま外注として読む

export const WORK_KEYS = ['scaffold', 'waterproof', 'sealing'];
export const WORK_MODES = [
  { key: 'self', label: '自社' },
  { key: 'out', label: '外注' },
  { key: 'none', label: 'なし' },
];

/** 'self' 自社 / 'out' 外注 / 'none' この現場では施工しない */
export function workMode(site, key) {
  const v = site && site.outsource ? site.outsource[key] : undefined;
  if (v === true || v === 'out') return 'out';
  if (v === 'none') return 'none';
  return 'self';
}

export function setWorkMode(site, key, mode) {
  const v = mode === 'out' ? 'out' : mode === 'none' ? 'none' : 'self';
  return { ...site, outsource: { ...((site && site.outsource) || {}), [key]: v } };
}

/** 「なし」を選んでいれば true（入力・合計・未入力の数に入れない） */
export function isNoWork(site, key) {
  return workMode(site, key) === 'none';
}
