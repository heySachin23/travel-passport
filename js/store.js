// Draft storage. Everything, photos included, stays in this browser.
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('travel-passport', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((res, rej) => {
      const tx = db.transaction('kv', mode), q = fn(tx.objectStore('kv'));
      tx.oncomplete = () => res(q.result); tx.onerror = tx.onabort = () => rej(tx.error);
    });
  } finally { db.close(); }
}
export const loadDraft = () => run('readonly', s => s.get('draft')).catch(() => null);
export const saveDraft = d => run('readwrite', s => s.put(d, 'draft')).catch(() => {});
export const clearDraft = () => run('readwrite', s => s.delete('draft')).catch(() => {});

/** Reads a photo, fixes rotation, and shrinks it to what the passport needs. */
export async function readPhoto(file, max = 1500) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error("This browser can't open that photo. Try a JPG or PNG instead."); }
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const img = document.createElement('canvas');
  img.width = Math.max(1, Math.round(bmp.width * s)); img.height = Math.max(1, Math.round(bmp.height * s));
  img.getContext('2d').drawImage(bmp, 0, 0, img.width, img.height); bmp.close();
  const blob = await new Promise(r => img.toBlob(r, 'image/jpeg', .9));
  return { img, blob };
}
