// Penyimpanan lampiran (gambar bukti dan PDF) di IndexedDB.
// Transaksi/transfer hanya menyimpan id; blob-nya ada di database "lucidly-files".
// Lampiran disimpan berdasarkan isi (hash), sehingga file yang sama tidak tersimpan dua kali dan bisa dideteksi dobel.
const DB = "lucidly-files";
const STORE = "images";

interface FileRecord {
  id: string;
  blob: Blob;
  name?: string;
  hash?: string; // SHA-256 dari file asli
  createdAt: number;
}

let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        const store = db.objectStoreNames.contains(STORE)
          ? (req.transaction as IDBTransaction).objectStore(STORE)
          : db.createObjectStore(STORE, { keyPath: "id" });
        if (!store.indexNames.contains("hash")) store.createIndex("hash", "hash");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbp = null;
        reject(req.error);
      };
    });
  }
  return dbp;
}

const wrap = <T,>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/**
 * Menyimpan lampiran. Jika isi yang sama sudah ada, id lama dipakai ulang (existed = true)
 * dan waktu simpannya diperbarui agar tidak ikut terhapus pembersihan otomatis.
 */
export async function putFile(blob: Blob, name: string, hash: string): Promise<{ id: string; existed: boolean }> {
  const db = await open();
  const existing = (await wrap(db.transaction(STORE, "readonly").objectStore(STORE).index("hash").get(hash))) as FileRecord | undefined;
  if (existing) {
    await wrap(db.transaction(STORE, "readwrite").objectStore(STORE).put({ ...existing, createdAt: Date.now() }));
    return { id: existing.id, existed: true };
  }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const rec: FileRecord = { id, blob, name, hash, createdAt: Date.now() };
  await wrap(db.transaction(STORE, "readwrite").objectStore(STORE).put(rec));
  return { id, existed: false };
}

export async function getFile(id: string): Promise<{ blob: Blob; name?: string } | undefined> {
  const db = await open();
  const rec = (await wrap(db.transaction(STORE, "readonly").objectStore(STORE).get(id))) as FileRecord | undefined;
  return rec ? { blob: rec.blob, name: rec.name } : undefined;
}

/** Menghapus lampiran yang tidak dirujuk transaksi/transfer mana pun (dan sudah lebih tua dari masa tenggang). */
export async function gcImages(referenced: Set<string>, graceMs = 3_600_000): Promise<void> {
  const db = await open();
  const stale: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return resolve();
      const rec = cur.value as FileRecord;
      if (!referenced.has(rec.id) && Date.now() - rec.createdAt > graceMs) stale.push(rec.id);
      cur.continue();
    };
    req.onerror = () => reject(req.error);
  });
  if (!stale.length) return;
  const t = db.transaction(STORE, "readwrite");
  const store = t.objectStore(STORE);
  stale.forEach((id) => store.delete(id));
  await new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

/** Menghapus seluruh database lampiran. */
export async function wipeImages(): Promise<void> {
  try {
    if (dbp) (await dbp).close();
  } catch {
    /* abaikan */
  }
  dbp = null;
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase(DB);
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
}

/* ---------------- persiapan file sebelum disimpan ---------------- */
export const MAX_PDF = 5 * 1024 * 1024;
const isPdf = (f: { type: string; name: string }) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

async function sha256(buf: ArrayBuffer): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const d = await globalThis.crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  // cadangan untuk konteks non-HTTPS: FNV-1a (cukup untuk peringatan dobel)
  const u = new Uint8Array(buf);
  let h = 0x811c9dc5;
  for (let i = 0; i < u.length; i++) {
    h ^= u[i];
    h = Math.imul(h, 0x01000193);
  }
  return "f" + (h >>> 0).toString(16) + "-" + u.length.toString(16);
}

/** Gambar dikompres ke JPEG; PDF disimpan apa adanya (maks 5 MB). Hash dihitung dari file asli. */
export async function prepareFile(file: File): Promise<{ blob: Blob; name: string; hash: string }> {
  const pdf = isPdf(file);
  if (!pdf && !file.type.startsWith("image/")) throw new Error("Hanya gambar atau PDF yang didukung.");
  if (pdf && file.size > MAX_PDF) throw new Error("Ukuran PDF maksimal 5 MB.");
  const hash = await sha256(await file.arrayBuffer());
  if (pdf) {
    const blob = file.type === "application/pdf" ? file : new Blob([file], { type: "application/pdf" });
    return { blob, name: file.name || "dokumen.pdf", hash };
  }
  const blob = await compressImage(file);
  return { blob, name: (file.name || "gambar").replace(/\.[^.]+$/, "") + ".jpg", hash };
}

/** Memperkecil gambar (maks 1600 px) dan mengubahnya ke JPEG agar hemat ruang. */
export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("File harus berupa gambar.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Ukuran gambar maksimal 20 MB.");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("Format gambar ini tidak didukung browser (misalnya HEIC). Coba screenshot atau foto dalam format JPG/PNG.");
  }
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Gagal memproses gambar.");
  ctx.fillStyle = "#fff"; // PNG transparan jadi latar putih
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("Gagal memproses gambar.");
  return blob;
}
