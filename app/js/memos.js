// 現調中のクイックメモ（画面や保存に依存しない部分だけ）
// 仕様書：文字・音声入力と写真添付、「あとで確認」、確認待ちの件数をメモタブに表示（0件で非表示）

export function memoList(site) {
  return (site && site.memos) || [];
}

/** 新しい順に並べたメモ */
export function sortedMemos(site) {
  return [...memoList(site)].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export function createMemo({ id, faceKey, part, now }) {
  return { id, text: '', faceKey, part, later: false, done: false, photoIds: [], createdAt: now, updatedAt: now };
}

export function addMemo(site, memo) {
  return { ...site, memos: [...memoList(site), memo] };
}

export function updateMemo(site, id, changes, now = Date.now()) {
  return { ...site, memos: memoList(site).map((m) => (m.id === id ? { ...m, ...changes, updatedAt: now } : m)) };
}

export function removeMemo(site, id) {
  return { ...site, memos: memoList(site).filter((m) => m.id !== id) };
}

/** 中身のない（文字も写真もない）メモ */
export function isEmptyMemo(memo) {
  return !memo.text.trim() && !memo.photoIds.length;
}

/** 「あとで確認」にして、まだ確認済みでないもの */
export function isPending(memo) {
  return !!memo.later && !memo.done;
}

export function pendingCount(site) {
  return memoList(site).filter(isPending).length;
}

/** 一覧に出す日時（例：12/13 14:05） */
export function memoTime(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const PART_LABELS = { wall: '外壁', accessory: '付帯部', roof: '屋根' };
export function partLabel(part) {
  return PART_LABELS[part] || '';
}
