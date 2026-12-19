import { useEffect, useRef, useState } from "react";
import type { Page } from "./TabBar";

export interface TourStep {
  page: Page;
  target?: string; // nilai atribut data-tour pada elemen yang disorot
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  { page: "home", target: "quick", title: "Catat dalam hitungan detik", body: "Ketik seperti bicara: “makan siang 35rb”. Beberapa sekaligus dipisah koma: “kopi 20rb, parkir 5rb”. Menempel SMS bank juga bisa." },
  { page: "home", target: "attach", title: "Lampirkan bukti", body: "Tekan 📎 untuk memilih foto struk, bukti transfer, atau PDF. Nominal dan tanggal dibaca otomatis di perangkatmu, tinggal tekan Catat." },
  { page: "home", target: "hero", title: "Saldo dan privasi", body: "Total saldo semua dompet. Tekan ikon mata untuk menyembunyikan nominal saat berada di tempat umum." },
  { page: "home", target: "daily", title: "Boleh dihabiskan hari ini", body: "Dihitung dari sisa anggaran dibagi sisa hari di bulan ini. Atur anggaran dulu agar angkanya muncul." },
  { page: "home", target: "fab", title: "Form lengkap", body: "Tombol + membuka form lengkap: kategori, dompet, tanggal, bukti, dan saklar ↩️ Reimburse untuk pengeluaran yang kamu talangi." },
  { page: "home", target: "tabbar", title: "Empat halaman", body: "Beranda, Transaksi (cari, filter, edit), Anggaran (laporan dan grafik), dan Pengaturan." },
  { page: "tx", target: "tx-card", title: "Riwayat transaksi", body: "Cari, filter masuk, keluar, atau reimburse, dan ganti bulan dengan panah ◀ ▶. Ketuk transaksi untuk mengedit, ketuk 📎 untuk melihat bukti." },
  { page: "budget", target: "budget", title: "Anggaran dan laporan", body: "Batas per kategori dengan peringatan mulai 80%. Di bawahnya ada komposisi pengeluaran dan tren 6 bulan." },
  { page: "settings", target: "s-wallet", title: "Dompet dan transfer", body: "Pisahkan tunai, rekening, dan e-wallet. Top up antar dompet dicatat sebagai Transfer supaya tidak terhitung dobel." },
  { page: "settings", target: "s-export", title: "Ekspor dan reimburse", body: "Unduh CSV untuk Excel, atau buat paket ZIP klaim reimburse berisi rekap dan semua bukti." },
  { page: "settings", target: "s-backup", title: "Cadangkan datamu", body: "Data tersimpan di browser ini saja. Unduh cadangan JSON secara berkala. Gambar bukti tidak ikut dalam cadangan JSON." },
  { page: "home", title: "Siap digunakan!", body: "Panduan ini bisa dibuka lagi kapan saja dari Pengaturan > Panduan, lengkap dengan daftar semua fitur." },
];

/** Tur interaktif: menyorot elemen demi elemen dan berpindah halaman otomatis. */
export function Tour({ steps, onNavigate, onClose }: { steps: TourStep[]; onNavigate: (p: Page) => void; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const step = steps[i];
  const last = i === steps.length - 1;
  const find = () => (step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null);

  // pindah halaman, tunggu elemen muncul, gulir ke tengah, lalu ukur
  useEffect(() => {
    onNavigate(step.page);
    setRect(null);
    let raf = 0;
    let tries = 0;
    const locate = () => {
      const el = find();
      if (el) {
        el.scrollIntoView({ block: "center" });
        raf = requestAnimationFrame(() => setRect(el.getBoundingClientRect()));
      } else if (step.target && tries++ < 40) raf = requestAnimationFrame(locate);
    };
    raf = requestAnimationFrame(locate);
    nextBtn.current?.focus();
    return () => cancelAnimationFrame(raf);
  }, [i]);

  // sorotan mengikuti saat layar diubah ukurannya atau digulir
  useEffect(() => {
    const remeasure = () => {
      const el = find();
      if (el) setRect(el.getBoundingClientRect());
    };
    window.addEventListener("resize", remeasure);
    window.addEventListener("scroll", remeasure, true);
    return () => {
      window.removeEventListener("resize", remeasure);
      window.removeEventListener("scroll", remeasure, true);
    };
  }, [i]);

  const next = () => (last ? onClose() : setI((n) => n + 1));
  const prev = () => setI((n) => Math.max(0, n - 1));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const vh = window.innerHeight;
  // kartu di bawah target bila muat, kalau tidak di atasnya; tanpa target: di tengah
  const place: React.CSSProperties = !rect
    ? { top: "50%", transform: "translateY(-50%)" }
    : vh - rect.bottom >= 200
      ? { top: rect.bottom + 14 }
      : rect.top >= 200
        ? { bottom: vh - rect.top + 14 }
        : { bottom: 16 };

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Panduan penggunaan">
      {rect ? (
        <div className="tour-spot" style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 }} />
      ) : (
        <div className="tour-dim" />
      )}
      <div className="tour-card glass" style={place}>
        <h3>{step.title}</h3>
        <p aria-live="polite">{step.body}</p>
        <div className="tour-nav">
          <span className="step">{i + 1} / {steps.length}</span>
          {!last && <button className="tour-skip" onClick={onClose}>Lewati</button>}
          {i > 0 && <button className="tour-btn" onClick={prev}>Kembali</button>}
          <button ref={nextBtn} className="tour-btn pri" onClick={next}>{last ? "Selesai" : "Lanjut"}</button>
        </div>
      </div>
    </div>
  );
}
