import type { Budgets, TxType } from "../types";

export interface BudgetNote {
  category: string;
  budget: number;
  spent: number; // terpakai bulan ini sebelum transaksi ini
  after: number; // terpakai setelah transaksi ini
  level: "ok" | "warn" | "over";
}

/**
 * Dampak transaksi yang akan disimpan terhadap anggaran bulan berjalan.
 * Hanya pengeluaran di bulan monthKey pada kategori yang punya anggaran.
 */
export function budgetNotes(
  items: { type: TxType; category: string; amount: number; date: string }[],
  budgets: Budgets,
  monthSpent: Record<string, number>,
  monthKey: string,
): BudgetNote[] {
  const added: Record<string, number> = {};
  const order: string[] = [];
  for (const it of items) {
    if (it.type !== "expense" || it.amount <= 0 || it.date.slice(0, 7) !== monthKey) continue;
    if (budgets[it.category] === undefined) continue;
    if (!(it.category in added)) order.push(it.category);
    added[it.category] = (added[it.category] ?? 0) + it.amount;
  }
  return order.map((category) => {
    const budget = budgets[category];
    const spent = monthSpent[category] ?? 0;
    const after = spent + added[category];
    const level = after > budget ? "over" : after / budget >= 0.8 ? "warn" : "ok";
    return { category, budget, spent, after, level };
  });
}
