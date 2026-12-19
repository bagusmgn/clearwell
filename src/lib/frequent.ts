import type { Transaction, TxType } from "../types";

export interface Frequent {
  type: TxType;
  category: string;
  note: string;
  amount: number;
  walletId?: number;
  count: number;
}

/** 20000 -> "20rb", 1500000 -> "1,5jt", 35500 -> "35.500" */
export function shortRp(n: number): string {
  if (n >= 1_000_000 && n % 100_000 === 0) return `${String(n / 1_000_000).replace(".", ",")}jt`;
  if (n >= 1000 && n % 1000 === 0) return `${n / 1000}rb`;
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Transaksi yang sama (jenis, kategori, catatan, nominal) yang berulang dalam `days` hari terakhir. */
export function frequentTx(tx: Transaction[], todayIso: string, limit = 5, days = 120): Frequent[] {
  const d = new Date(todayIso + "T00:00:00");
  d.setDate(d.getDate() - days);
  const min = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const map = new Map<string, { f: Frequent; last: string }>();
  for (const t of tx) {
    if (t.date < min) continue;
    const key = [t.type, t.category, (t.note ?? "").trim().toLowerCase(), t.amount].join("|");
    const cur = map.get(key);
    if (!cur) map.set(key, { f: { type: t.type, category: t.category, note: (t.note ?? "").trim(), amount: t.amount, walletId: t.walletId, count: 1 }, last: t.date });
    else {
      cur.f.count++;
      if (t.date >= cur.last) {
        cur.last = t.date;
        cur.f.walletId = t.walletId; // pakai dompet pada pemakaian terbaru
      }
    }
  }
  return [...map.values()]
    .filter((x) => x.f.count >= 2)
    .sort((a, b) => b.f.count - a.f.count || b.last.localeCompare(a.last))
    .slice(0, limit)
    .map((x) => x.f);
}
