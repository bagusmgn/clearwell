import type { ReimburseStatus, Transaction, Wallet } from "../types";
import { walletIdOf } from "./domain";

export const BOM = "\uFEFF"; // agar Excel membaca UTF-8 dengan benar
export const STATUS_LABEL: Record<ReimburseStatus, string> = { open: "Belum diklaim", claimed: "Diklaim", paid: "Dibayar" };
export const STATUS_TAG: Record<ReimburseStatus, string> = { open: "↩️ Belum diklaim", claimed: "📤 Diklaim", paid: "✅ Dibayar" };

/** Sel CSV: kutip jika perlu, dan awali ' pada teks yang diawali = + - @ agar tidak dieksekusi sebagai rumus oleh Excel/Sheets. */
export function csvCell(v: string | number, sep: string): string {
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (s.includes(sep) || /["\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * CSV transaksi. Pemisah ";" untuk Excel berbahasa Indonesia (pemisah daftar sistemnya titik koma), "," untuk lainnya.
 * Jumlah ditulis sebagai angka polos tanpa titik ribuan agar terbaca sebagai angka.
 */
export function buildCsv(rows: Transaction[], o: { sep: ";" | ","; wallets: Wallet[]; withStatus?: boolean }): string {
  const head = ["Tanggal", "Jenis", "Kategori", "Catatan", "Dompet", "Jumlah", "Lampiran", ...(o.withStatus ? ["Status reimburse"] : [])];
  const lines = [head.map((h) => csvCell(h, o.sep)).join(o.sep)];
  for (const t of rows) {
    const wallet = o.wallets.find((w) => w.id === walletIdOf(t, o.wallets))?.name ?? "";
    const cells: (string | number)[] = [t.date, t.type === "income" ? "Pemasukan" : "Pengeluaran", t.category, t.note ?? "", wallet, t.amount, t.proofs?.length ?? 0];
    if (o.withStatus) cells.push(t.reimburse ? STATUS_LABEL[t.reimburse] : "");
    lines.push(cells.map((c) => csvCell(c, o.sep)).join(o.sep));
  }
  return BOM + lines.join("\r\n") + "\r\n";
}
