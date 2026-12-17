// 位置情報（Apple の住所検索）の結果を、住所の文字にする

/**
 * Apple の住所の部品（都道府県・市区町村・町名・丁目・番地）を順につなぐ。
 * 次の部品が前の部品を含むとき（例：町名「千里山西」と「千里山西1丁目」）は前を省く。
 * 全角の数字は半角にそろえる。
 */
export function formatAddress(parts) {
  if (!parts) return '';
  const pieces = ['administrativeArea', 'locality', 'subLocality', 'thoroughfare', 'subThoroughfare']
    .map((k) => String(parts[k] || '').normalize('NFKC').trim())
    .filter(Boolean);
  let result = '';
  pieces.forEach((p, i) => {
    const next = pieces[i + 1];
    if (next && next.startsWith(p)) return;
    if (result.includes(p)) return;
    result += p;
  });
  return result;
}
