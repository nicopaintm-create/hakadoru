/** 表示用の小さい画像（元の写真はそのまま残す）。作れないときは null */
export async function makeThumb(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    return await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.8));
  } catch (err) {
    console.error(err);
    return null;
  }
}
