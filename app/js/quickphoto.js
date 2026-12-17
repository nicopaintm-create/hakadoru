// トップの「写真を追加」：追加先の現場と、最初に選んでおく保存先（画面や保存に依存しない部分だけ）

/** 最初に選ばれている保存先：その他／未指定 */
export const QUICK_PHOTO_DEST = { category: 'other', face: null, item: 'other' };

/**
 * 最初に選んでおく現場（前回の現場）。
 * 前回トップから写真を入れた現場 → 前回の現調を再開の現場 → 最後に更新した現場 の順。
 * 消された現場は飛ばす。現場が1件もなければ null。
 */
export function defaultPhotoSiteId(sites, { photoSiteId = null, resumeSiteId = null } = {}) {
  const ids = new Set(sites.map((s) => s.id));
  if (photoSiteId && ids.has(photoSiteId)) return photoSiteId;
  if (resumeSiteId && ids.has(resumeSiteId)) return resumeSiteId;
  if (!sites.length) return null;
  const latest = [...sites].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))[0];
  return latest.id;
}
