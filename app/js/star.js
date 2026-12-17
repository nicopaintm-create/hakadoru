// 星（お気に入り）：一覧とトップで使う。押すと付け外しして、その場で保存する
import { putSite } from './db.js';

const STAR_ON = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path class="star-fill" d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>';

/** 星のボタン。押すと site.starred を切り替えて保存し、onChange を呼ぶ */
export function starButton(site, onChange) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'star-button';
  btn.innerHTML = STAR_ON;
  const paint = () => {
    btn.classList.toggle('on', !!site.starred);
    btn.setAttribute('aria-pressed', site.starred ? 'true' : 'false');
    btn.setAttribute('aria-label', site.starred ? '星を外す' : '星を付ける');
  };
  paint();
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    site.starred = !site.starred;
    paint();
    try {
      await putSite(site);
      if (onChange) onChange(site);
    } catch (err) {
      console.error(err);
      site.starred = !site.starred; // 保存できなかったら元に戻す
      paint();
    }
  });
  return btn;
}
