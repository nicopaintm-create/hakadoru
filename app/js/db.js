// 端末内のデータベース（IndexedDB）。データは端末の中だけに保存し、外部には送らない。

const DB_NAME = 'gencho-app';
const DB_VERSION = 3; // 2：元請け（contractors）を追加。3：設定（settings）を追加。既存の現場・写真はそのまま残る

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('sites')) {
        db.createObjectStore('sites', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('photos')) {
        // 写真：現場（siteId）・面（face）・項目（item）にひも付ける
        const photos = db.createObjectStore('photos', { keyPath: 'id' });
        photos.createIndex('siteId', 'siteId', { unique: false });
      }
      if (!db.objectStoreNames.contains('contractors')) {
        // 元請け：一度登録すると、次の現場でも候補に出る
        db.createObjectStore('contractors', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        // 設定（会社名など）：{ id: 'companyName', value: '…' } の形で1件ずつ保存する
        db.createObjectStore('settings', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別の画面で新しい版に更新されるときは、古い接続を閉じて更新を止めない
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function result(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllSites() {
  const db = await openDB();
  return result(db.transaction('sites').objectStore('sites').getAll());
}

export async function putSite(site) {
  const db = await openDB();
  const tx = db.transaction('sites', 'readwrite');
  tx.objectStore('sites').put(site);
  await done(tx);
  return site;
}

/** 一覧に出す写真：代表写真があればそれ、なければ最初に撮った写真。なければ null */
export async function getListPhoto(site) {
  const db = await openDB();
  const store = db.transaction('photos').objectStore('photos');
  if (site.coverPhotoId) {
    const cover = await result(store.get(site.coverPhotoId));
    if (cover) return cover;
  }
  const photos = await result(store.index('siteId').getAll(site.id));
  if (!photos.length) return null;
  photos.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  return photos[0];
}

export async function getSite(id) {
  const db = await openDB();
  return result(db.transaction('sites').objectStore('sites').get(id));
}

export async function getAllContractors() {
  const db = await openDB();
  const list = await result(db.transaction('contractors').objectStore('contractors').getAll());
  return list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function putContractor(contractor) {
  const db = await openDB();
  const tx = db.transaction('contractors', 'readwrite');
  tx.objectStore('contractors').put(contractor);
  await done(tx);
  return contractor;
}

/** 写真を保存（メモの添付など）。写真は端末の中だけに保存する */
export async function putPhoto(photo) {
  const db = await openDB();
  const tx = db.transaction('photos', 'readwrite');
  tx.objectStore('photos').put(photo);
  await done(tx);
  return photo;
}

export async function getPhoto(id) {
  const db = await openDB();
  return result(db.transaction('photos').objectStore('photos').get(id));
}

export async function deletePhotos(ids) {
  if (!ids.length) return;
  const db = await openDB();
  const tx = db.transaction('photos', 'readwrite');
  for (const id of ids) tx.objectStore('photos').delete(id);
  await done(tx);
}

/** 現場の写真をすべて取り出す */
export async function getSitePhotos(siteId) {
  const db = await openDB();
  return result(db.transaction('photos').objectStore('photos').index('siteId').getAll(siteId));
}

/** バックアップ用：現場・写真・元請けをすべて取り出す */
export async function getAllData() {
  const db = await openDB();
  const tx = db.transaction(['sites', 'photos', 'contractors', 'settings']);
  const [sites, photos, contractors, settings] = await Promise.all([
    result(tx.objectStore('sites').getAll()),
    result(tx.objectStore('photos').getAll()),
    result(tx.objectStore('contractors').getAll()),
    result(tx.objectStore('settings').getAll()),
  ]);
  return { sites, photos, contractors, settings };
}

/**
 * バックアップから戻す：足すだけ。同じ ID のものはファイルの内容で上書きし、
 * アプリにだけあるデータは消さない。途中で失敗したら、何も変えない。
 */
export async function importData(data) {
  const db = await openDB();
  const stores = ['sites', 'photos', 'contractors', 'settings'];
  const tx = db.transaction(stores, 'readwrite');
  for (const store of stores) {
    for (const record of data[store] || []) tx.objectStore(store).put(record);
  }
  await done(tx);
}

/** 設定を1つ読む（なければ fallback） */
export async function getSetting(id, fallback = null) {
  const db = await openDB();
  const rec = await result(db.transaction('settings').objectStore('settings').get(id));
  return rec ? rec.value : fallback;
}

export async function putSetting(id, value) {
  const db = await openDB();
  const tx = db.transaction('settings', 'readwrite');
  tx.objectStore('settings').put({ id, value });
  await done(tx);
}
