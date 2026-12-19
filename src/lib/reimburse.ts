import type { Transaction, Wallet } from "../types";
import { buildCsv } from "./csv";
import { makeZip, type ZipFile } from "./zip";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rpNum = (n: number) => n.toLocaleString("id-ID");
const fmtD = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

/** Nama aman untuk file: huruf/angka/strip saja. */
export function slug(s: string, max = 30): string {
  const t = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return (t || "transaksi").slice(0, max).replace(/-+$/g, "");
}

const extOf = (blob: Blob, name?: string) =>
  blob.type === "image/jpeg" ? "jpg" : blob.type === "image/png" ? "png" : blob.type === "application/pdf" ? "pdf" : (name?.match(/\.([A-Za-z0-9]{2,4})$/)?.[1]?.toLowerCase() ?? "bin");

export interface ReportItem {
  t: Transaction;
  files: string[]; // path relatif di dalam ZIP
}

/** Halaman rekap yang siap dicetak (Cetak > Simpan sebagai PDF). Gambar dirujuk relatif ke folder bukti/. */
export function buildReportHtml(items: ReportItem[], o: { title: string; name: string; todayIso: string }): string {
  const total = items.reduce((s, i) => s + i.t.amount, 0);
  const rows = items
    .map(
      (it, n) => `<tr><td class="c">${n + 1}</td><td>${esc(fmtD(it.t.date))}</td><td>${esc(it.t.note || it.t.category)}</td><td>${esc(it.t.category)}</td><td class="r">${rpNum(it.t.amount)}</td><td class="c">${it.files.length ? `${it.files.length} file` : '<span class="miss">tanpa bukti</span>'}</td></tr>`,
    )
    .join("\n");
  const figures = items
    .filter((i) => i.files.length)
    .map((it) => {
      const n = items.indexOf(it) + 1;
      const cap = `No. ${n} · ${esc(it.t.note || it.t.category)} · Rp ${rpNum(it.t.amount)}`;
      return `<section class="fig"><h3>${cap}</h3>${it.files
        .map((f) => (/\.pdf$/i.test(f) ? `<p><a href="${esc(f)}">Buka ${esc(f.split("/").pop() ?? f)}</a></p>` : `<img src="${esc(f)}" alt="${cap}">`))
        .join("")}</section>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>${esc(o.title)}</title>
<style>
body{font:14px/1.5 -apple-system,"Segoe UI",Arial,sans-serif;color:#111;max-width:820px;margin:32px auto;padding:0 20px}
h1{font-size:22px;margin:0 0 4px}.meta{color:#555;margin:0 0 20px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#f0f0f4}.r{text-align:right}.c{text-align:center}tfoot td{font-weight:700;background:#f7f7fa}.miss{color:#b00020}
h2{margin:28px 0 8px;font-size:16px}.fig{break-inside:avoid;margin:0 0 18px}.fig h3{font-size:13px;margin:0 0 6px}
.fig img{max-width:100%;max-height:560px;border:1px solid #ccc}
.sign{display:flex;gap:40px;margin-top:40px}.sign div{flex:1;border-top:1px solid #333;padding-top:4px;font-size:12px;color:#444}
.foot{margin-top:30px;color:#777;font-size:12px}@media print{body{margin:0}.foot{display:none}}
</style></head><body>
<h1>${esc(o.title)}</h1>
<p class="meta">${o.name ? `Diajukan oleh: ${esc(o.name)} · ` : ""}Dibuat ${esc(fmtD(o.todayIso))} · ${items.length} transaksi</p>
<table><thead><tr><th class="c">No</th><th>Tanggal</th><th>Keterangan</th><th>Kategori</th><th class="r">Jumlah (Rp)</th><th class="c">Bukti</th></tr></thead>
<tbody>
${rows}
</tbody><tfoot><tr><td colspan="4">Total</td><td class="r">${rpNum(total)}</td><td></td></tr></tfoot></table>
${figures ? `<h2>Lampiran bukti</h2>\n${figures}` : ""}
<div class="sign"><div>Pengaju</div><div>Disetujui</div></div>
<p class="foot">Dibuat dengan Clearwell. Buka file ini dari folder hasil ekstrak agar gambar tampil, lalu pilih Cetak &gt; Simpan sebagai PDF.</p>
</body></html>
`;
}

export interface PackageResult {
  blob: Blob;
  filename: string;
  fileCount: number; // jumlah file bukti
  missing: number; // transaksi tanpa bukti
  total: number;
}

/** Paket klaim: rekap.csv, rekap.html, dan folder bukti/ berisi semua lampiran. */
export async function buildReimbursePackage(
  rows: Transaction[],
  o: { title: string; name: string; wallets: Wallet[]; todayIso: string; getFile: (id: string) => Promise<{ blob: Blob; name?: string } | undefined> },
): Promise<PackageResult> {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const files: ZipFile[] = [];
  const items: ReportItem[] = [];
  let fileCount = 0;
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    const paths: string[] = [];
    const ids = t.proofs ?? [];
    for (let k = 0; k < ids.length; k++) {
      const f = await o.getFile(ids[k]);
      if (!f) continue;
      const path = `bukti/${String(i + 1).padStart(3, "0")}-${t.date}-${slug(t.note || t.category)}${ids.length > 1 ? `-${k + 1}` : ""}.${extOf(f.blob, f.name)}`;
      files.push({ name: path, data: new Uint8Array(await f.blob.arrayBuffer()) });
      paths.push(path);
      fileCount++;
    }
    items.push({ t, files: paths });
  }
  const enc = new TextEncoder();
  files.unshift(
    { name: "rekap.csv", data: enc.encode(buildCsv(sorted, { sep: ";", wallets: o.wallets, withStatus: true })) },
    { name: "rekap.html", data: enc.encode(buildReportHtml(items, { title: o.title, name: o.name, todayIso: o.todayIso })) },
  );
  const first = sorted[0]?.date ?? o.todayIso;
  const last = sorted[sorted.length - 1]?.date ?? o.todayIso;
  return {
    blob: makeZip(files),
    filename: `reimburse-${first}_${last}.zip`,
    fileCount,
    missing: items.filter((i) => i.files.length === 0).length,
    total: sorted.reduce((s, t) => s + t.amount, 0),
  };
}
