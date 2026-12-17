// 現場データの作成・並べ替え・検索（画面や保存に依存しない計算だけ）

export const UNNAMED_SITE_LABEL = '現場名未入力';

/** 端末の日付（日本で使えば日本時間）を YYYY-MM-DD で返す */
export function toLocalDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 'YYYY-MM-DD' → '12月9日' */
export function formatSurveyDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return '';
  return `${Number(m[2])}月${Number(m[3])}日`;
}

/**
 * 新しい現場。現場名・住所・元請け・代表写真は後から登録・編集する。
 * 写真そのものは photos ストアに siteId でひも付けて保存する。
 */
export function createSiteRecord(now, id) {
  const t = now.getTime();
  return {
    id,
    name: '',
    address: '',
    contractorId: null,
    surveyDate: toLocalDateString(now),
    coverPhotoId: null,
    // 軒天（㎡）は新しい現場では最初から付帯部に入れる（2026-12-17 追加）。
    // 前からある現場の未入力が増えないよう、固定の項目ではなく追加した項目として持つ（不要なら削除できる）
    otherItems: [{ id: 'nokiten', name: '軒天', unit: '㎡' }],
    createdAt: t,
    updatedAt: t,
  };
}

export const SORT_ORDERS = ['new', 'old']; // 新しい順・古い順
export const DEFAULT_SORT_ORDER = 'new';

/**
 * 星付きの現場を先頭に、残りを現調日順に並べる（星付き同士も同じ順）。
 * order：'new' は現調日の新しい順（同じ日は作成の新しい順）、'old' は古い順（同じ日は作成の古い順）。
 * 元の配列は変えない
 */
export function sortSites(sites, order = DEFAULT_SORT_ORDER) {
  const dir = order === 'old' ? 1 : -1;
  return [...sites].sort((a, b) => {
    const starA = a.starred ? 1 : 0;
    const starB = b.starred ? 1 : 0;
    if (starA !== starB) return starB - starA;
    if (a.surveyDate !== b.surveyDate) return (a.surveyDate < b.surveyDate ? -1 : 1) * dir;
    return ((a.createdAt || 0) - (b.createdAt || 0)) * dir;
  });
}

function normalize(text) {
  return (text || '').normalize('NFKC').toLowerCase().trim();
}

/** 現場名・住所に検索語を含む現場だけを返す。空の検索語なら全件 */
export function filterSites(sites, query) {
  const q = normalize(query);
  if (!q) return [...sites];
  return sites.filter((s) => normalize(s.name).includes(q) || normalize(s.address).includes(q));
}

/**
 * 現調年月で絞り込む。year・month はどちらも null（指定なし）にできる。
 * 例：{year: 2025, month: null} → 2025年の現場、{year: null, month: 11} → どの年でも11月の現場
 */
export function filterByMonth(sites, { year = null, month = null } = {}) {
  if (!year && !month) return [...sites];
  return sites.filter((s) => {
    const m = /^(\d{4})-(\d{2})/.exec(s.surveyDate || '');
    if (!m) return false;
    if (year && Number(m[1]) !== year) return false;
    if (month && Number(m[2]) !== month) return false;
    return true;
  });
}

/** 年の候補：登録されている現場の現調年と今年（新しい年が先） */
export function surveyYears(sites, now = new Date()) {
  const years = new Set([now.getFullYear()]);
  for (const s of sites) {
    const m = /^(\d{4})-/.exec(s.surveyDate || '');
    if (m) years.add(Number(m[1]));
  }
  return [...years].sort((a, b) => b - a);
}

/** 年月の条件の表示（例：2025年11月／2025年／11月）。指定なしなら空文字 */
export function monthFilterLabel({ year = null, month = null } = {}) {
  return `${year ? `${year}年` : ''}${month ? `${month}月` : ''}`;
}

/** 保存していた検索条件を整える（壊れた値は指定なしにする） */
export function normalizeListFilter(saved) {
  const f = saved && typeof saved === 'object' ? saved : {};
  const year = Number.isInteger(f.year) && f.year >= 1900 && f.year <= 9999 ? f.year : null;
  const month = Number.isInteger(f.month) && f.month >= 1 && f.month <= 12 ? f.month : null;
  return { q: typeof f.q === 'string' ? f.q : '', year, month };
}

export function displayName(site) {
  const name = (site.name || '').trim();
  return name || UNNAMED_SITE_LABEL;
}
