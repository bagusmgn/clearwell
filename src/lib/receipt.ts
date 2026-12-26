import type { Categories, TxType } from "../types";
import { parseQuick, type QuickResult } from "./quick";

export interface ReceiptInfo {
  amount?: number;
  date?: string; // YYYY-MM-DD
  type?: TxType;
  note?: string;
  topup?: boolean;
}

/** "350.000", "350.000,00", "1,250,000.00", "350000" -> angka rupiah, atau null jika bukan format uang. */
export function parseRupiah(raw: string): number | null {
  const s = raw.replace(/\s+/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const parts = s.split(/[.,]/);
  if (parts.length === 1) {
    const n = Number(parts[0]);
    return n > 0 && n < 1e12 ? n : null;
  }
  const hasDecimals = parts[parts.length - 1].length === 2;
  const ints = hasDecimals ? parts.slice(0, -1) : parts;
  if (ints.slice(1).some((p) => p.length !== 3)) return null;
  const n = Number(ints.join(""));
  return n > 0 && n < 1e12 ? n : null;
}

const NUM = String.raw`\d{1,3}(?:\s?[.,]\s?\d{3})+(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?`;
const RP_RE = new RegExp(String.raw`\b(?:rp|idr)\.?\s*(${NUM})`, "gi");
const BARE_RE = new RegExp(String.raw`(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d{4,9})(?![\d])`, "g");

// "SUBTOTAL" bukan total akhir (struk dengan diskon): dihitung sebagai label biasa
const isTotal = (s: string) => /total/i.test(s.replace(/sub\s*-?\s*total/gi, ""));
const LABEL_AMOUNT = /nominal|jumlah|amount|tagihan|harga|pembayaran|bayar|transfer|trf|trx|transaksi|belanja|sub\s*-?\s*total/i;
const NEGATIVE = /saldo|sisa|biaya|admin|fee|cashback|diskon|potongan|promo|poin|point|kembali|referen|ref\.|rekening|rek\.|no\.|tunai|cash|kartu|debit|kredit|dibayar|ppn|pajak|tax|change/i;
const hasLabel = (s: string) => isTotal(s) || LABEL_AMOUNT.test(s);

interface Candidate {
  value: number;
  score: number;
  line: number;
}

function findAmount(lines: string[]): number | undefined {
  const cands: Candidate[] = [];
  lines.forEach((line, i) => {
    // Label ada di baris yang sama, atau di baris sebelumnya jika baris itu hanya berisi label (layout label di atas isi).
    // Baris sebelumnya yang berisi angka sendiri (mis. "TOTAL 59.500" sebelum "TUNAI 100.000") tidak dipakai sebagai label.
    const prev = i > 0 && !/\d{3,}/.test(lines[i - 1]) ? lines[i - 1] : "";
    const rpMatches = [...line.matchAll(RP_RE)];
    const crowded = rpMatches.length >= 2; // beberapa nominal dalam satu baris (SMS): nilai konteks per angka
    const score = (value: number, grouped: boolean, hasRp: boolean, idx: number) => {
      const ctx = crowded ? line.slice(Math.max(0, idx - 32), idx) : line;
      const own = hasLabel(ctx);
      const labelCtx = own ? ctx : prev;
      let sc = (hasRp ? 3 : 0) + (grouped ? 3 : 0);
      if (isTotal(labelCtx)) sc += 6;
      else if (LABEL_AMOUNT.test(labelCtx)) sc += 5;
      if (NEGATIVE.test(ctx) || (!own && NEGATIVE.test(prev))) sc -= 6;
      if (value < 1000) sc -= 2;
      if (value >= 1_000_000_000) sc -= 3;
      return sc;
    };
    const seen = new Set<number>();
    for (const m of rpMatches) {
      const value = parseRupiah(m[1]);
      if (!value) continue;
      seen.add(value);
      cands.push({ value, line: i, score: score(value, /[.,]/.test(m[1]), true, m.index ?? 0) });
    }
    // angka tanpa "Rp" (struk toko), hanya jika ada kata label
    if (hasLabel(line) || hasLabel(prev)) {
      for (const m of line.matchAll(BARE_RE)) {
        const value = parseRupiah(m[1]);
        if (!value || seen.has(value)) continue;
        cands.push({ value, line: i, score: score(value, /[.,]/.test(m[1]), false, m.index ?? 0) });
      }
    }
  });
  const best = cands.filter((c) => c.score >= 1).sort((a, b) => b.score - a.score || a.line - b.line)[0];
  return best?.value;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
const MONTH_WORD = "(jan|feb|mar|apr|mei|may|jun|jul|agu|agt|ags|aug|sep|okt|oct|nov|des|dec)[a-z]*";
const DATE_PATTERNS: { re: RegExp; pick: (m: RegExpMatchArray) => [number, number, number]; noYear?: boolean }[] = [
  { re: new RegExp(String.raw`\b(\d{1,2})[\s\-/.]*${MONTH_WORD}[\s,\-/.]*(\d{4}|\d{2})\b`, "i"), pick: (m) => [Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1])] },
  { re: /\b(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})\b/, pick: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  { re: /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})\b/, pick: (m) => [Number(m[3]), Number(m[2]), Number(m[1])] },
  // tanpa tahun, diikuti jam: "11/12 14:32"
  { re: /\b(\d{1,2})[/\-.](\d{1,2})(?=\s+\d{1,2}[:.]\d{2})/, pick: (m) => [0, Number(m[2]), Number(m[1])], noYear: true },
  // "11 Des 14:32" atau "11 Des" di akhir
  { re: new RegExp(String.raw`\b(\d{1,2})\s*${MONTH_WORD}(?=\s+\d{1,2}[:.]\d{2}|\s*$|[.,])`, "i"), pick: (m) => [0, MONTHS[m[2].toLowerCase()], Number(m[1])], noYear: true },
];
const pad = (n: number) => String(n).padStart(2, "0");

function findDate(text: string, todayIso: string): string | undefined {
  const t = new Date(todayIso + "T00:00:00").getTime();
  const min = t - 400 * 86_400_000;
  const max = t + 86_400_000;
  const thisYear = Number(todayIso.slice(0, 4));
  for (const { re, pick, noYear } of DATE_PATTERNS) {
    for (const m of text.matchAll(new RegExp(re.source, re.flags + "g"))) {
      let [y, mo, d] = pick(m);
      if (noYear) {
        y = thisYear;
        if (new Date(y, mo - 1, d).getTime() > max) y -= 1; // tanggal yang belum terjadi berarti tahun lalu
      }
      if (y < 100) y += 2000;
      const dt = new Date(y, mo - 1, d);
      if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) continue;
      if (dt.getTime() < min || dt.getTime() > max) continue;
      return `${y}-${pad(mo)}-${pad(d)}`;
    }
  }
  return undefined;
}

// Penanda pemasukan: kata kuat (gaji, bonus, dll) atau kombinasi "masuk"/"diterima".
const INCOME_STRONG = /\b(gaji|upah|salary|payroll|bonus|thr|penghasilan|refund|cashback|dividen|bunga\s+(?:tabungan|deposito)|setoran|diterima|menerima|received|dana\s+masuk|uang\s+masuk|saldo\s+masuk|pemasukan|incoming\s+money)\b/i;
const INCOME_MASUK = /\b(transfer|trf|mutasi|kredit|credit|dana|uang|saldo|pembayaran|setoran|transaksi)\s+masuk\b|\bmasuk\s+(?:ke|ke\s+rekening)\b|\bsaldo\s+bertambah\b/i;
// Penanda pengeluaran: kalau ada, pemasukan tidak diambil (mencegah bukti bayar salah jadi pemasukan)
const EXPENSE_RE = /\b(bayar|pembayaran|belanja|debit|tarik\s+tunai|kirim\s+ke|transfer\s+ke|trf\s+ke|dibayar|pembelian|qris|top\s?-?up|tagihan)\b/i;
const INCOME_RE = { test: (t: string) => (INCOME_STRONG.test(t) || INCOME_MASUK.test(t)) && !(EXPENSE_RE.test(t) && !/\b(gaji|upah|salary|payroll|bonus|thr|refund|cashback|diterima|menerima|received)\b/i.test(t)) };
const PURPOSE_LABEL = /^(?:keterangan|berita|catatan|pesan|deskripsi)\b\s*[:：-]?\s*(.*)$/i;
const PARTY_LABEL = /^(?:nama\s+merchant|merchant|nama\s+penerima|penerima|kepada|tujuan|ke|to)\b\s*[:：-]?\s*(.*)$/i;
// kata label yang bukan isi (jika nilai kosong dan baris berikutnya ternyata label lain)
const IS_LABEL = /^(?:nominal|total|jumlah|biaya|saldo|tanggal|waktu|status|penerima|bank|nomor|no\b|keterangan|berita|catatan|pesan|deskripsi|merchant|kepada|tujuan)/i;
const MERCHANTS = ["indomaret", "alfamart", "alfamidi", "lawson", "circle k", "superindo", "hypermart", "giant", "carrefour", "transmart", "lotte mart", "indogrosir", "starbucks", "kfc", "mcdonalds", "mcdonald", "pizza hut", "burger king", "janji jiwa", "kopi kenangan", "gofood", "grabfood", "shopeefood", "tokopedia", "shopee", "pertamina", "spbu"];
const CLEAN_NAME = /^[A-Za-z][A-Za-z0-9 .,'&-]{2,38}$/;

const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim();

const PARTY_STOP = new Set(["berhasil", "pada", "tgl", "tanggal", "saldo", "ref", "dengan", "sebesar", "rp", "idr", "via", "melalui", "bank", "no", "nomor", "jam", "dan", "karena", "untuk", "rekening", "rek", "akun", "kartu", "atm", "sebagai", "telah", "sudah", "anda", "kami"]);
/** "...transfer Rp 350.000 ke BUDI SANTOSO pada 11/12" -> "Budi Santoso" */
function inlineParty(text: string): string | undefined {
  for (const m of text.matchAll(/\b(?:a\.?\s?n\.?|ke|kepada|di|dari|merchant|penerima)\s+([^\n]{3,80})/gi)) {
    const take: string[] = [];
    for (const tok of m[1].split(/\s+/)) {
      const w = tok.replace(/[.,;:]+$/, "");
      if (!w || PARTY_STOP.has(w.toLowerCase()) || /\d{3,}|\*/.test(w) || /^(?:rp|idr)/i.test(w) || !/^[A-Za-z][A-Za-z0-9.&'-]*$/.test(w)) break;
      take.push(w);
      if (take.length >= 4 || /[.,;:]$/.test(tok)) break;
    }
    const v = take.join(" ");
    if (v.length >= 3 && (v.match(/[A-Za-z]/g) ?? []).length >= 3 && !IS_LABEL.test(v)) return titleCase(v);
  }
  return undefined;
}

function findNote(lines: string[], text: string, income = false): string | undefined {
  // nilai bisa satu baris dengan label ("Penerima: Budi") atau di baris berikutnya (label di atas isi)
  const pick = (re: RegExp) => {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(re);
      if (!m) continue;
      const raw = (m[1] ?? "").trim() || (lines[i + 1] ?? "").trim();
      const v = raw.replace(/[.,:;]+$/, "");
      if (v && !IS_LABEL.test(v) && CLEAN_NAME.test(v) && (v.match(/[A-Za-z]/g) ?? []).length >= 3) return titleCase(v);
    }
    return undefined;
  };
  const purpose = pick(PURPOSE_LABEL);
  if (purpose) return purpose;
  const chain = MERCHANTS.find((m) => new RegExp(`(^|[^a-z0-9])${m}($|[^a-z0-9])`, "i").test(text));
  if (chain) return chain.length <= 3 ? chain.toUpperCase() : titleCase(chain);
  const party = pick(PARTY_LABEL) ?? inlineParty(text);
  if (/top\s?-?up/i.test(text)) return party ? `Top up ${party}` : "Top up";
  if (party && /transfer|trf|bi-?fast/i.test(text)) return income ? `Transfer dari ${party}` : `Transfer ke ${party}`;
  if (party && income) return `Dari ${party}`;
  if (party) return party;
  if (/transfer/i.test(text)) return "Transfer";
  return undefined;
}

/** Membaca nominal, tanggal, jenis, dan keterangan dari teks hasil OCR bukti transfer/pembayaran. */
export function parseReceiptText(text: string, todayIso: string): ReceiptInfo {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const info: ReceiptInfo = {};
  const amount = findAmount(lines);
  if (amount) info.amount = amount;
  const date = findDate(text, todayIso);
  if (date) info.date = date;
  if (INCOME_RE.test(text)) info.type = "income";
  if (/top\s?-?up/i.test(text)) info.topup = true;
  const note = findNote(lines, text, info.type === "income");
  if (note) info.note = note;
  return info;
}

/** Menggabungkan hasil baca bukti ke hasil kalimat: yang diketik user selalu menang. */
export function mergeReceipt(base: QuickResult, info: ReceiptInfo | undefined, cats: Categories): QuickResult {
  if (!info) return base;
  const out: QuickResult = { ...base };
  if (base.amount <= 0 && info.amount) out.amount = info.amount;
  if (!base.hasDate && info.date) out.date = info.date;
  if (base.type !== "income" && info.type && info.type !== base.type) {
    out.type = info.type;
    const kw = info.note ?? "";
    const gaji = cats.income.find((c) => /gaji|salary/i.test(c[0]) && /gaji|salary/i.test(kw + " " + (base.note ?? "")));
    out.category = gaji?.[0] ?? cats[info.type].find((c) => c[0] === "Lainnya")?.[0] ?? cats[info.type][0]?.[0] ?? "Lainnya";
  }
  if (!base.note && info.note) out.note = info.note;
  if (!base.hasCategory && info.note) {
    const g = parseQuick(info.note, cats, []);
    if (g.hasCategory && g.type === out.type) out.category = g.category;
  }
  return out;
}

/** Apakah teks tampak seperti SMS atau notifikasi bank/e-wallet (bukan kalimat catatan biasa)? */
export function looksLikeBankText(t: string): boolean {
  return (
    t.trim().length >= 25 &&
    /\b(?:rp|idr)\s?\.?\s?\d/i.test(t) &&
    /(transfer|trf|trx|transaksi|pembayaran|bayar|debit|kredit|saldo|mutasi|top\s?-?up|bi-?fast|qris|tarik tunai|menerima|diterima|berhasil)/i.test(t)
  );
}
