import { useMemo, useState } from "react";
import type { ReimburseStatus, Transaction, TxType, Wallet } from "../types";
import { fmtDate, icon, rp, today } from "../lib/domain";
import { buildCsv, STATUS_LABEL } from "../lib/csv";
import { filterTx, periodRange, totals, type Period } from "../lib/export";
import { downloadBlob } from "../lib/download";
import { getFile } from "../lib/images";
import { buildReimbursePackage } from "../lib/reimburse";
import { claimerStorage } from "../lib/storage";
import { Field, Sheet } from "./Sheets";

const PERIODS: [Period, string][] = [["month", "Bulan ini"], ["lastmonth", "Bulan lalu"], ["3m", "3 bulan"], ["year", "Tahun ini"], ["all", "Semua"]];

/** Ekspor transaksi ke CSV dengan filter periode, jenis, kategori, dan dompet. */
export function ExportSheet({ tx, wallets, onClose }: { tx: Transaction[]; wallets: Wallet[]; onClose: () => void }) {
  const [period, setPeriod] = useState<Period | "custom">("month");
  const [range, setRange] = useState(() => periodRange("month", today()));
  const [type, setType] = useState<"all" | TxType>("all");
  const [cats, setCats] = useState<string[]>([]);
  const [walletId, setWalletId] = useState<number | null>(null);
  const [sep, setSep] = useState<";" | ",">(";");

  const rows = useMemo(() => filterTx(tx, { ...range, type, cats, walletId }, wallets), [tx, range, type, cats, walletId, wallets]);
  const sum = totals(rows);
  const allCats = useMemo(() => Array.from(new Set(tx.map((t) => t.category))), [tx]);

  const pick = (p: Period) => { setPeriod(p); setRange(periodRange(p, today())); };
  const toggleCat = (c: string) => setCats((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  const download = () => {
    const csv = buildCsv(rows, { sep, wallets });
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `clearwell-transaksi-${range.from || "awal"}_${range.to || "akhir"}.csv`);
  };

  return (
    <Sheet title="Ekspor CSV" onClose={onClose}>
      <Field label="Periode">
        <div className="chips">
          {PERIODS.map(([p, l]) => (
            <button key={p} type="button" className={`chip${period === p ? " on" : ""}`} onClick={() => pick(p)}>{l}</button>
          ))}
        </div>
      </Field>
      <div className="row">
        <div style={{ flex: 1 }}><Field label="Dari"><input type="date" aria-label="Dari tanggal" value={range.from} onChange={(e) => { setPeriod("custom"); setRange((r) => ({ ...r, from: e.target.value })); }} /></Field></div>
        <div style={{ flex: 1 }}><Field label="Sampai"><input type="date" aria-label="Sampai tanggal" value={range.to} onChange={(e) => { setPeriod("custom"); setRange((r) => ({ ...r, to: e.target.value })); }} /></Field></div>
      </div>
      <Field label="Jenis">
        <div className="chips">
          {([["all", "Semua"], ["income", "Pemasukan"], ["expense", "Pengeluaran"]] as const).map(([k, l]) => (
            <button key={k} type="button" className={`chip${type === k ? " on" : ""}`} onClick={() => setType(k)}>{l}</button>
          ))}
        </div>
      </Field>
      {allCats.length > 0 && (
        <Field label={cats.length ? `Kategori (${cats.length} dipilih)` : "Kategori (kosong = semua)"}>
          <div className="chips">
            {allCats.map((c) => (
              <button key={c} type="button" className={`chip sm${cats.includes(c) ? " on" : ""}`} onClick={() => toggleCat(c)}>{c}</button>
            ))}
          </div>
        </Field>
      )}
      {wallets.length > 1 && (
        <Field label="Dompet">
          <div className="chips">
            <button type="button" className={`chip${walletId === null ? " on" : ""}`} onClick={() => setWalletId(null)}>Semua</button>
            {wallets.map((w) => (
              <button key={w.id} type="button" className={`chip${walletId === w.id ? " on" : ""}`} onClick={() => setWalletId(w.id)}>{w.icon} {w.name}</button>
            ))}
          </div>
        </Field>
      )}
      <Field label="Pemisah kolom">
        <select aria-label="Pemisah kolom" value={sep} onChange={(e) => setSep(e.target.value as ";" | ",")}>
          <option value=";">Titik koma (Excel berbahasa Indonesia)</option>
          <option value=",">Koma (Google Sheets, Excel bahasa Inggris)</option>
        </select>
      </Field>
      <div className="msg" aria-live="polite">
        {rows.length} transaksi · masuk {rp(sum.income)} · keluar {rp(sum.expense)}
      </div>
      <button className="go" disabled={rows.length === 0} onClick={download}>Unduh CSV</button>
    </Sheet>
  );
}

const TABS: [ReimburseStatus, string][] = [["open", "Belum diklaim"], ["claimed", "Diklaim"], ["paid", "Dibayar"]];
const NEXT: Partial<Record<ReimburseStatus, [ReimburseStatus, string]>> = { open: ["claimed", "Tandai diklaim"], claimed: ["paid", "Tandai dibayar"] };

/** Paket klaim reimburse: rekap (CSV + halaman cetak) dan semua bukti dalam satu ZIP. */
export function ReimburseSheet({ tx, wallets, cats, onStatus, onClose }: {
  tx: Transaction[];
  wallets: Wallet[];
  cats: Parameters<typeof icon>[0];
  onStatus: (ids: number[], s: ReimburseStatus | undefined) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ReimburseStatus>("open");
  const list = useMemo(() => tx.filter((t) => t.reimburse === tab).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id), [tx, tab]);
  const [off, setOff] = useState<Set<number>>(new Set()); // yang dikecualikan; default semua terpilih
  const chosen = list.filter((t) => !off.has(t.id));
  const sum = chosen.reduce((s, t) => s + t.amount, 0);
  const noProof = chosen.filter((t) => !t.proofs?.length).length;
  const [title, setTitle] = useState(() => `Klaim reimburse ${new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" })}`);
  const [name, setName] = useState(() => claimerStorage.load());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const anyReimburse = tx.some((t) => t.reimburse);
  const next = NEXT[tab];

  const selectTab = (t: ReimburseStatus) => { setTab(t); setOff(new Set()); setMsg(""); };
  const toggle = (id: number) => setOff((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const make = async () => {
    setBusy(true);
    setMsg("");
    try {
      const r = await buildReimbursePackage(chosen, { title: title.trim() || "Klaim reimburse", name: name.trim(), wallets, todayIso: today(), getFile });
      claimerStorage.save(name.trim());
      downloadBlob(r.blob, r.filename);
      setMsg(`Paket ${r.filename} diunduh: ${chosen.length} transaksi, ${r.fileCount} file bukti, total ${rp(r.total)}.${r.missing ? ` ${r.missing} transaksi tanpa bukti.` : ""}`);
    } catch (e) {
      setMsg("Gagal membuat paket: " + (e instanceof Error ? e.message : "kesalahan tidak dikenal"));
    } finally {
      setBusy(false);
    }
  };
  const mark = () => {
    if (!next) return;
    onStatus(chosen.map((t) => t.id), next[0]);
    setMsg(`${chosen.length} transaksi ditandai ${STATUS_LABEL[next[0]].toLowerCase()}.`);
  };

  return (
    <Sheet title="Paket reimburse" onClose={onClose}>
      {!anyReimburse ? (
        <div className="empty">
          Belum ada transaksi reimburse. Saat mencatat pengeluaran, nyalakan saklar ↩️ Reimburse di form, atau tambahkan kata “reimburse” di catat cepat, misalnya <b>makan klien 150rb reimburse</b>.
        </div>
      ) : (
        <>
          <div className="seg">
            {TABS.map(([t, l]) => (
              <button key={t} className={tab === t ? "on" : ""} onClick={() => selectTab(t)}>{l} ({tx.filter((x) => x.reimburse === t).length})</button>
            ))}
          </div>
          <div className="mlist" style={{ maxHeight: "28vh" }}>
            {list.length === 0 && <div className="empty">Tidak ada transaksi di tab ini.</div>}
            {list.map((t) => (
              <label className="rrow" key={t.id}>
                <input type="checkbox" checked={!off.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Pilih ${t.note || t.category}`} />
                <span className="rmain">
                  <b>{icon(cats, t.type, t.category)} {t.note || t.category}</b>
                  <span className="lbl">{fmtDate(t.date)} · {rp(t.amount)}</span>
                </span>
                <span className={t.proofs?.length ? "lbl" : "warnmsg"} style={{ margin: 0 }}>{t.proofs?.length ? `📎 ${t.proofs.length}` : "⚠️ tanpa bukti"}</span>
              </label>
            ))}
          </div>
          <Field label="Judul klaim"><input type="text" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Nama pengaju (opsional)"><input type="text" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="msg" aria-live="polite">
            {chosen.length} dipilih · total {rp(sum)}{noProof ? ` · ${noProof} tanpa bukti` : ""}
          </div>
          <button className="go" disabled={busy || chosen.length === 0} onClick={make}>{busy ? "Membuat paket…" : `Buat paket ZIP (${chosen.length})`}</button>
          {next && <button className="go alt" style={{ marginTop: 8 }} disabled={chosen.length === 0} onClick={mark}>{next[1]} ({chosen.length})</button>}
          {msg && <div className="msg" role="status">{msg}</div>}
          <div className="msg">ZIP berisi <b>rekap.csv</b>, <b>rekap.html</b> (buka lalu Cetak &gt; Simpan sebagai PDF), dan folder <b>bukti/</b>.</div>
        </>
      )}
    </Sheet>
  );
}
