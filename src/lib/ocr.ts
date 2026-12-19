import type { Worker as TesseractWorker } from "tesseract.js";
import { today } from "./domain";
import { parseReceiptText, type ReceiptInfo } from "./receipt";

// Mesin OCR dilayani dari domain sendiri (public/ocr, disalin oleh scripts/copy-ocr-assets.mjs).
const BASE = `${import.meta.env.BASE_URL}ocr/`;

let workerP: Promise<TesseractWorker> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let progressCb: ((p: number) => void) | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function getWorker(): Promise<TesseractWorker> {
  clearTimeout(idleTimer);
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = await import("tesseract.js"); // dimuat hanya saat pertama dipakai
      return createWorker("eng", 1, {
        workerPath: `${BASE}worker.min.js`,
        corePath: BASE, // folder: varian SIMD/LSTM dipilih otomatis sesuai browser
        langPath: BASE,
        cacheMethod: "none", // aset sudah di-cache oleh service worker
        logger: (m) => {
          if (m.status === "recognizing text") progressCb?.(m.progress);
        },
      });
    })().catch(() => {
      workerP = null;
      throw new Error("Mesin pembaca bukti belum bisa dimuat. Buka aplikasi online sekali agar komponennya terunduh, lalu coba lagi.");
    });
  }
  return workerP;
}

/** Menyiapkan gambar untuk OCR: perbesar jika kecil, batasi ukuran, dan balik warna untuk mode gelap. */
async function toCanvas(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const long = Math.max(bmp.width, bmp.height);
  const short = Math.min(bmp.width, bmp.height);
  let scale = short < 900 ? Math.min(2, 900 / short) : 1;
  if (long * scale > 2600) scale = 2600 / long;
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Gagal memproses gambar.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();

  // tangkapan layar mode gelap (teks terang di latar gelap) dibalik agar terbaca OCR
  const probe = document.createElement("canvas");
  probe.width = probe.height = 24;
  const pc = probe.getContext("2d");
  if (pc) {
    pc.drawImage(canvas, 0, 0, 24, 24);
    const d = pc.getImageData(0, 0, 24, 24).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (sum / (24 * 24) < 110) {
      ctx.globalCompositeOperation = "difference";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
    }
  }
  return canvas;
}

export async function stopOcr() {
  const w = workerP;
  workerP = null;
  if (w) await (await w).terminate().catch(() => undefined);
}

/** Membaca nominal, tanggal, dan keterangan dari gambar bukti. Diproses satu per satu, seluruhnya di perangkat. */
export function readReceipt(file: File, onProgress?: (p: number) => void): Promise<ReceiptInfo> {
  const run = async () => {
    const canvas = await toCanvas(file);
    const worker = await getWorker();
    progressCb = onProgress ?? null;
    try {
      const { data } = await worker.recognize(canvas);
      return parseReceiptText(data.text, today());
    } finally {
      progressCb = null;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(stopOcr, 45_000); // lepaskan memori jika tidak dipakai
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}
