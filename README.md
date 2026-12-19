# Clearwell

_See your money clearly._

Pencatat keuangan pribadi dengan UI glass (gaya Apple). React 19 + Vite + TypeScript. Data disimpan di localStorage.

## Menjalankan
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + build produksi ke dist/
```

## Ekspor dan reimburse
- **Ekspor CSV** (Pengaturan > Ekspor dan reimburse): filter periode, jenis, kategori, dan dompet. Pemisah `;` untuk Excel berbahasa Indonesia atau `,`. File memakai BOM UTF-8, jumlah berupa angka polos, dan sel yang diawali `= + - @` dinetralkan agar tidak dieksekusi sebagai rumus (`lib/csv.ts`).
- **Paket reimburse:** tandai pengeluaran dengan saklar ↩️ Reimburse (atau tulis "reimburse"/"talangan" di catat cepat). Paket ZIP berisi `rekap.csv`, `rekap.html` (halaman cetak dengan total, bukti, dan kolom tanda tangan) dan folder `bukti/`. Status: belum diklaim, diklaim, dibayar. ZIP ditulis sendiri tanpa dependensi (`lib/zip.ts`).

## Panduan pengguna baru
- Tur interaktif (`components/Tour.tsx`) menyorot elemen berpenanda `data-tour="..."` dan berpindah halaman otomatis. Muncul setelah panduan awal, dan bisa dibuka lagi dari Pengaturan > Panduan. Daftar fitur lengkap ada di `components/Features.tsx`.

## Catat cepat
- **Beberapa transaksi sekaligus:** `kopi 20rb, parkir 5rb; bensin 50k` (pisah dengan koma, titik koma, atau baris baru; koma desimal seperti `1,5jt` aman). Tanggal atau dompet yang disebut di satu bagian berlaku untuk semua.
- **Cek anggaran sebelum simpan:** preview menampilkan sisa anggaran kategori, peringatan mulai 80%, dan 🚨 jika akan melebihi (`lib/budgetcheck.ts`).
- **Chip "Biasa":** transaksi yang sama (jenis, kategori, catatan, nominal) yang muncul minimal 2 kali dalam 120 hari terakhir tampil sebagai chip satu ketukan (`lib/frequent.ts`).
- **Tempel SMS atau notifikasi bank:** tempel teksnya (atau tombol "Tempel SMS bank") dan nominal, tanggal, jenis, serta penerima dibaca otomatis (`lib/receipt.ts`).

## Baca bukti otomatis (OCR)
- Gambar yang dilampirkan di kolom catat cepat dibaca di perangkat dengan tesseract.js: nominal, tanggal, jenis (masuk/keluar), dan keterangan. Tinggal tekan Catat. Yang diketik user selalu menang atas hasil bacaan.
- Mesin OCR dan data bahasa disalin ke `public/ocr` oleh `scripts/copy-ocr-assets.mjs` (otomatis sebelum `npm run dev` dan `npm run build`) dan dilayani dari domain sendiri, jadi gambar tidak pernah keluar dari perangkat. Unduhan pertama sekitar 7 MB, lalu di-cache service worker.
- Aturan pembacaan teks ada di `src/lib/receipt.ts` (bisa diuji tanpa browser). Dapat dimatikan di Pengaturan.

## Lampiran (gambar dan PDF)
- Transaksi, transfer antar dompet, dan kolom catat cepat bisa dilampiri hingga 3 file: gambar (dikompres ke JPEG, maks 1600 px) atau PDF (maks 5 MB). Disimpan di IndexedDB database `lucidly-files`; transaksi hanya menyimpan id-nya (`proofs`).
- Lampiran disimpan berdasarkan hash SHA-256 isi file: file yang sama tidak tersimpan dua kali, dan memakai file yang sudah dipakai transaksi lain memunculkan peringatan.
- Lampiran tanpa rujukan dibersihkan otomatis setelah 1 jam. Lampiran tidak ikut dalam backup JSON.

## PWA
- `public/manifest.webmanifest`, `public/sw.js`, dan `public/icons/` membuat aplikasi bisa di-install dan jalan offline.
- Service worker hanya didaftarkan pada build produksi dan butuh HTTPS (atau localhost): coba dengan `npm run build && npm run preview`.
- Naikkan nilai `CACHE` di `sw.js` jika ingin memaksa pembersihan cache lama.

## Struktur
- `src/types.ts` : tipe domain
- `src/lib/storage.ts` : adapter localStorage (ganti dengan API/backend nanti)
- `src/lib/domain.ts` : kategori, format, perhitungan, transaksi berulang, parsing backup
- `src/lib/quick.ts` : parser catat cepat ("makan siang 35rb kemarin")
- `src/components/` : Charts (SVG), Sheets (form dan bottom sheet), QuickAdd, TabBar, Manage, ThemeSheet
- `src/App.tsx` : state dan layout dashboard
- `src/styles.css` : token tema light/dark dan gaya glass

## Key localStorage
Prefix `glass-finance:` sengaja dipertahankan agar data yang sudah tersimpan tetap terbaca.

`glass-finance:v1` (transaksi), `glass-finance:budgets:v1`, `glass-finance:recurring:v1`, `glass-finance:categories:v1`, `glass-finance:wallets:v1`, `glass-finance:transfers:v1`, `glass-finance:theme:v1` (tema), `glass-finance:last:v1` (pilihan terakhir), `glass-finance:onboarded:v1` (panduan awal selesai), `glass-finance:backup:v1` (waktu backup terakhir), `glass-finance:tour:v1` (tur selesai), `glass-finance:claimer:v1` (nama pengaju klaim)
