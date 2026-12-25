import type { Categories, LastUsed, TxType, Wallet } from "../types";
import { daysAgo, today } from "./domain";

export interface QuickResult {
  amount: number; // 0 = nominal belum terbaca
  note: string;
  type: TxType;
  category: string;
  date: string;
  walletId?: number;
  hasDate?: boolean; // tanggal disebut eksplisit di kalimat
  hasCategory?: boolean; // kategori dikenali dari kalimat (bukan tebakan bawaan)
  hasWallet?: boolean; // dompet disebut eksplisit di kalimat
  reimburse?: boolean; // kata "reimburse"/"talangan" disebut: perlu diklaim
}

const INCOME_WORDS = ["gaji", "bonus", "thr", "terima", "diterima", "dapat", "masuk", "pemasukan", "dividen", "bunga", "cashback", "komisi", "refund", "untung"];

// Kata kunci untuk kategori bawaan. Nama kategori buatan user dicocokkan langsung lewat namanya.
const KEYWORDS: Record<string, string[]> = {
  Makan: ["makan", "minum", "kopi", "bakso", "nasi", "sarapan", "jajan", "resto", "warung", "gofood", "grabfood", "ayam", "mie", "teh", "snack", "kantin", "lunch", "dinner", "starbucks", "kfc", "mcdonalds", "mcdonald", "pizza", "burger", "shopeefood"],
  Transport: ["bensin", "ojek", "grab", "gojek", "tol", "parkir", "bus", "kereta", "krl", "angkot", "transport", "taksi", "bbm", "pertamax", "pertamina", "spbu"],
  Belanja: ["belanja", "beli", "indomaret", "alfamart", "shopee", "tokopedia", "baju", "sepatu", "supermarket", "alfamidi", "lawson", "circle k", "superindo", "hypermart", "giant", "carrefour", "transmart", "indogrosir", "minimarket"],
  Tagihan: ["listrik", "pln", "air", "wifi", "internet", "pulsa", "kos", "sewa", "cicilan", "tagihan", "bpjs", "token", "paket data"],
  Hiburan: ["nonton", "film", "bioskop", "game", "netflix", "spotify", "konser", "wisata", "liburan"],
  Gaji: ["gaji"],
  Bonus: ["bonus", "thr"],
  Investasi: ["dividen", "bunga", "investasi", "saham", "reksa"],
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasWord = (text: string, w: string) => new RegExp(`(^|[^a-z0-9])${esc(w)}($|[^a-z0-9])`).test(text);

// 35rb, 35k, 1,5jt, 2 juta, Rp 35.000, 35000
const AMOUNT = /(rp\.?\s*)?(\d+(?:[.,]\d+)*)\s*(rb|ribu|k|jt|juta)?(?![a-z0-9])/gi;

/** Mengubah satu kalimat ("makan siang 35rb kemarin") menjadi data transaksi. */
/** Mengubah "3x5rb" / "3 x 5k" / "2x1,5jt" menjadi nominal total (3 x 5.000 = 15.000) sebelum parsing lain. */
export function expandQuantity(text: string): string {
  return text.replace(/\b(\d{1,3})\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(rb|ribu|k|jt|juta)?(?![a-z0-9])/gi, (_m, q: string, a: string, suf?: string) => {
    const mult = suf ? (/^(jt|juta)$/i.test(suf) ? 1_000_000 : 1_000) : 1;
    const unit = parseFloat(a.replace(",", ".")) * mult;
    const total = Math.round(Number(q) * unit);
    return isFinite(total) && total > 0 ? String(total) : _m;
  });
}

export function parseQuick(input: string, cats: Categories, wallets: Wallet[], last?: LastUsed): QuickResult {
  const s = expandQuantity(input).trim();
  const lower = s.toLowerCase();

  // 1. nominal: pilih kecocokan paling meyakinkan (ada rb/jt/Rp, atau minimal 4 digit)
  let best: { idx: number; len: number; value: number; score: number } | null = null;
  for (const m of s.matchAll(AMOUNT)) {
    const raw = m[2];
    const suf = (m[3] ?? "").toLowerCase();
    let value: number;
    if (suf) value = parseFloat(raw.replace(",", ".")) * (suf === "jt" || suf === "juta" ? 1_000_000 : 1_000);
    else value = Number(raw.replace(/[.,]/g, ""));
    if (!isFinite(value) || value <= 0) continue;
    const score = suf || m[1] ? 3 : raw.replace(/[.,]/g, "").length >= 4 ? 2 : 1;
    if (!best || score >= best.score) best = { idx: m.index ?? 0, len: m[0].length, value: Math.round(value), score };
  }
  let rest = best ? s.slice(0, best.idx) + " " + s.slice(best.idx + best.len) : s;

  // 2. tanggal
  let date = today();
  let hasDate = false;
  const dayRules: [RegExp, number][] = [[/\bkemarin lusa\b/i, 2], [/\bkemarin\b/i, 1], [/\b(hari ini|tadi|barusan)\b/i, 0]];
  for (const [re, n] of dayRules) {
    if (re.test(rest)) {
      date = daysAgo(n);
      hasDate = true;
      rest = rest.replace(re, " ");
      break;
    }
  }

  // 3. dompet (disebut namanya), jika tidak pakai dompet terakhir
  let walletId: number | undefined;
  let hasWallet = false;
  for (const w of wallets) {
    const nm = w.name.trim().toLowerCase();
    if (nm.length >= 2 && hasWord(lower, nm)) {
      walletId = w.id;
      hasWallet = true;
      rest = rest.replace(new RegExp(`\\b(?:pakai|pake|via|dari|dengan)?\\s*${esc(nm)}\\b`, "i"), " ");
      break;
    }
  }
  if (walletId === undefined && last?.walletId !== undefined && wallets.some((w) => w.id === last.walletId)) walletId = last.walletId;

  // 4. jenis dan kategori
  const type: TxType = INCOME_WORDS.some((w) => hasWord(lower, w)) ? "income" : "expense";
  const list = cats[type];
  const found =
    list.find((c) => hasWord(lower, c[0].toLowerCase()))?.[0] ??
    list.find((c) => (KEYWORDS[c[0]] ?? []).some((k) => hasWord(lower, k)))?.[0];
  const category = found ?? list.find((c) => c[0] === "Lainnya")?.[0] ?? list[0]?.[0] ?? "Lainnya";

  // 4b. penanda reimburse
  const REIMB = /\b(?:reimburse(?:ment)?|reimburs|talangan|ditalangi|klaim)\b/i;
  const reimburse = REIMB.test(rest);
  if (reimburse) rest = rest.replace(new RegExp(REIMB.source, "gi"), " ");

  // 5. catatan = sisa kalimat
  let note = rest.replace(/\s+/g, " ").trim();
  if (note) note = note[0].toUpperCase() + note.slice(1);

  return { amount: best?.value ?? 0, note, type, category, date, walletId, hasDate, hasCategory: !!found, hasWallet, reimburse: reimburse && type === "expense" };
}

/**
 * Memberi titik ribuan pada angka polos saat mengetik: "makan 35000" -> "makan 35.000".
 * Angka berakhiran huruf (35rb, 1.5jt, 2k) dan angka kurang dari 4 digit dibiarkan.
 */
export function formatQuick(text: string): string {
  return text.replace(/\d[\d.]*/g, (tok, off: number, all: string) => {
    if (/[a-z]/i.test(all[off + tok.length] ?? "")) return tok;
    const trailingDot = tok.endsWith(".") ? "." : "";
    const digits = tok.replace(/\./g, "");
    if (digits.length < 4) return tok;
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + trailingDot;
  });
}

/**
 * Memecah satu kalimat menjadi beberapa transaksi: "kopi 20rb, parkir 5rb; bensin 50k".
 * Koma di antara angka (1,5jt) tidak memecah.
 */
export function splitQuick(text: string): string[] {
  return text
    .split(/[\n;]|,(?!\d)|(?<!\d),/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Mem-parse kalimat yang bisa berisi beberapa transaksi. Tanggal atau dompet yang disebut di salah satu bagian berlaku untuk bagian lain. */
export function parseMulti(text: string, cats: Categories, wallets: Wallet[], last?: LastUsed): QuickResult[] {
  const items = splitQuick(text).map((p) => parseQuick(p, cats, wallets, last));
  if (items.length > 1) {
    const d = items.find((i) => i.hasDate);
    const w = items.find((i) => i.hasWallet);
    for (const it of items) {
      if (d && !it.hasDate) {
        it.date = d.date;
        it.hasDate = true;
      }
      if (w && !it.hasWallet) {
        it.walletId = w.walletId;
        it.hasWallet = true;
      }
    }
  }
  return items;
}
