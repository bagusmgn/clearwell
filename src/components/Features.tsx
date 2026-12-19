import { Sheet } from "./Sheets";

const GROUPS: { title: string; items: [string, string, string][] }[] = [
  { title: "Mencatat dengan cepat", items: [
    ["⌨️", "Catat dengan kalimat", "Ketik “makan siang 35rb kemarin”. Kategori, tanggal, dan dompet dikenali otomatis."],
    ["🧾", "Beberapa transaksi sekaligus", "Pisahkan dengan koma: “kopi 20rb, parkir 5rb, bensin 50k”. Urungkan menarik semuanya."],
    ["📎", "Bukti dan struk", "Lampirkan foto atau PDF. Nominal dan tanggal gambar dibaca otomatis di perangkatmu, untuk struk toko maupun bukti transfer."],
    ["📩", "Tempel SMS bank", "Tempel SMS atau notifikasi bank dan e-wallet. Nominal, tanggal, dan penerima terbaca sendiri."],
    ["⚡", "Chip “Biasa”", "Transaksi yang sering berulang menjadi chip satu ketukan di bawah kolom catat cepat."],
  ] },
  { title: "Memantau", items: [
    ["📆", "Boleh dihabiskan hari ini", "Sisa anggaran dibagi sisa hari bulan ini, tampil di Beranda."],
    ["🎯", "Anggaran per kategori", "Preview menunjukkan dampaknya ke anggaran sebelum disimpan, dengan peringatan mulai 80%."],
    ["📊", "Laporan dan tren", "Komposisi pengeluaran dan tren 6 bulan. Ganti bulan dengan panah ◀ ▶."],
    ["🔔", "Tagihan mendatang", "Transaksi berulang yang jatuh tempo dalam 7 hari tampil di Beranda."],
  ] },
  { title: "Mengatur uang", items: [
    ["👛", "Banyak dompet dan transfer", "Tunai, rekening, e-wallet. Top up antar dompet dicatat sebagai Transfer, bukan pengeluaran."],
    ["🏷️", "Kategori kustom", "Tambah atau hapus kategori sendiri, lengkap dengan ikon."],
    ["🔁", "Transaksi berulang", "Gaji, sewa, dan langganan tercatat otomatis pada tanggalnya."],
  ] },
  { title: "Dokumen dan data", items: [
    ["📄", "Ekspor CSV", "Filter periode, jenis, kategori, dan dompet. Tersedia pemisah titik koma untuk Excel berbahasa Indonesia."],
    ["↩️", "Paket reimburse", "Tandai pengeluaran yang kamu talangi (atau tulis “reimburse” saat mencatat), lalu unduh ZIP berisi rekap dan semua bukti."],
    ["💾", "Cadangan JSON", "Simpan salinan data secara berkala. Aplikasi mengingatkan jika sudah lama tidak dicadangkan."],
    ["📲", "Pasang dan offline", "Pasang ke layar utama agar terbuka seperti aplikasi dan tetap bisa dipakai tanpa internet."],
  ] },
  { title: "Tampilan dan privasi", items: [
    ["🎨", "Tema kustom", "Mode terang atau gelap, warna sendiri, dan efek kaca yang bisa diatur."],
    ["👁️", "Sembunyikan nominal", "Ikon mata di kartu saldo menyamarkan angka saat di tempat umum."],
    ["🔒", "Data di perangkatmu", "Semua data dan pembacaan bukti terjadi di perangkat ini, tidak dikirim ke server."],
  ] },
];

export function FeaturesSheet({ onStartTour, onClose }: { onStartTour: () => void; onClose: () => void }) {
  return (
    <Sheet title="Daftar fitur" onClose={onClose}>
      <button className="go" onClick={onStartTour}>Mulai tur interaktif</button>
      <div className="featlist">
        {GROUPS.map((g) => (
          <div key={g.title}>
            <div className="fg">{g.title}</div>
            {g.items.map(([ic, t, d]) => (
              <div className="feat" key={t}>
                <div className="fi" aria-hidden="true">{ic}</div>
                <div><b>{t}</b><span>{d}</span></div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Sheet>
  );
}
