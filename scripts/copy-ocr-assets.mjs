// Menyalin mesin OCR (tesseract.js) dan data bahasa ke public/ocr agar dilayani dari domain sendiri
// (privat dan bisa dipakai offline). Dijalankan otomatis sebelum `npm run dev` dan `npm run build`.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";

const out = "public/ocr";
mkdirSync(out, { recursive: true });

const files = [
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
];

let missing = 0;
for (const [from, to] of files) {
  if (existsSync(from)) copyFileSync(from, `${out}/${to}`);
  else {
    missing++;
    console.warn(`[ocr] tidak ditemukan: ${from} (jalankan npm install)`);
  }
}
console.log(missing ? `[ocr] ${missing} file belum tersalin` : `[ocr] ${files.length} file disalin ke ${out}`);
