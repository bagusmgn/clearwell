import type { Transaction, TxType, Wallet } from "../types";
import { walletIdOf } from "./domain";

export type Period = "month" | "lastmonth" | "3m" | "year" | "all";
export interface ExportFilters {
  from: string; // "" = tanpa batas
  to: string;
  type: "all" | TxType;
  cats: string[]; // kosong = semua kategori
  walletId: number | null; // null = semua dompet
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate(); // m = 1..12

export function periodRange(p: Period, todayIso: string): { from: string; to: string } {
  const [y, m] = todayIso.split("-").map(Number);
  if (p === "all") return { from: "", to: "" };
  if (p === "month") return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
  if (p === "lastmonth") {
    const d = new Date(y, m - 2, 1);
    const yy = d.getFullYear(), mm = d.getMonth() + 1;
    return { from: `${yy}-${pad(mm)}-01`, to: `${yy}-${pad(mm)}-${pad(lastDay(yy, mm))}` };
  }
  if (p === "3m") {
    const d = new Date(y, m - 3, 1);
    return { from: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
  }
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

/** Transaksi terfilter, urut tanggal naik (kronologis) untuk laporan. */
export function filterTx(tx: Transaction[], f: ExportFilters, wallets: Wallet[]): Transaction[] {
  return tx
    .filter(
      (t) =>
        (!f.from || t.date >= f.from) &&
        (!f.to || t.date <= f.to) &&
        (f.type === "all" || t.type === f.type) &&
        (f.cats.length === 0 || f.cats.includes(t.category)) &&
        (f.walletId === null || walletIdOf(t, wallets) === f.walletId),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
}

export function totals(rows: Transaction[]) {
  let income = 0, expense = 0;
  for (const t of rows) t.type === "income" ? (income += t.amount) : (expense += t.amount);
  return { income, expense };
}
