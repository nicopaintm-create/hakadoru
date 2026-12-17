// 「前回の現調を再開」：最後に開いていた現場・面・タブの表示と進捗（画面や保存に依存しない計算だけ）
import { faceList, faceLabel, faceMissingCount, siteMissingCount } from './faces.js';
import { displayName } from './sites.js';
import { partLabel } from './memos.js';

/** 保存する再開位置 */
export function createResumePosition(siteId, face, part, now = Date.now()) {
  return { siteId, face, part, at: now };
}

/** 面ごとの進捗：未入力が0件の面を「完了」と数える */
export function faceProgress(site) {
  const faces = faceList(site);
  const done = faces.filter((f) => faceMissingCount(site, f.key) === 0).length;
  return { done, total: faces.length };
}

/** 'M/D HH:MM'（端末の時刻） */
export function formatUpdatedAt(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 再開カードに出す内容。出さないとき（記録なし・現場が消えた・未入力が0件）は null
 * 例：{ title: '中村様邸', where: '右面・付帯部から', meta: '最終更新 12/14 15:30・4面中2面完了', href }
 */
export function resumeCard(site, pos) {
  if (!site || !pos || pos.siteId !== site.id) return null;
  if (siteMissingCount(site) === 0) return null;
  const hasFace = faceList(site).some((f) => f.key === pos.face);
  const face = hasFace ? pos.face : 'front';
  const part = ['wall', 'accessory', 'roof'].includes(pos.part) ? pos.part : 'wall';
  const where = part === 'roof' ? '屋根から' : `${faceLabel(face, site)}・${partLabel(part)}から`;
  const { done, total } = faceProgress(site);
  const updated = formatUpdatedAt(site.updatedAt || pos.at);
  const meta = [updated && `最終更新 ${updated}`, `${total}面中${done}面完了`].filter(Boolean).join('・');
  const href = `face.html?id=${encodeURIComponent(site.id)}&face=${encodeURIComponent(face)}&part=${part}`;
  return { title: displayName(site), where, meta, href };
}
